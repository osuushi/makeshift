import type { Drawing } from "../model/benches.js";
import { CalculationFailure } from "../model/calculation-failure.js";
import { cancellableCalculation } from "../sketch/calculation-state.js";
import type { ModelReply, ModelRequest, ModelView } from "../sketch/model-api.js";
import { describeOperation, type HistoryOperation } from "../sketch/operation-history.js";
import { acceptedParameters } from "./accepted-parameters.js";
import { DecoratorSession } from "./decorator-session.js";
import { editPresentation } from "./deferred-edit.js";
import { DocumentCommands } from "./document-commands.js";
import { editDocument, isDirectDocumentEdit } from "./document-edits.js";
import { documentFailure } from "./document-failure.js";
import { isPreviewRequest, type PreviewRequest, previewDocument } from "./document-preview.js";
import { DocumentSession } from "./document-session.js";
import { documentView, drawingQuery, isDrawingQuery } from "./document-view.js";
import { GeometryQueries, isGeometryQuery } from "./geometry-queries.js";
import { NativeSolver } from "./native-solver.js";
import { ProfileEdits } from "./profile-edits.js";
import { ScriptEdits } from "./script-edits.js";
import { SolidCalculator } from "./solid-calculator.js";
import { isSolidRequest, SolidEdits } from "./solid-edits.js";

export class DocumentOwner {
  private kernel: SolidCalculator;
  private decorators = new DecoratorSession();
  private queries: GeometryQueries;
  private solids: SolidEdits;
  private commands: DocumentCommands;
  private profiles: ProfileEdits;
  private session = new DocumentSession();
  private active: { kind: ModelRequest["kind"]; promise: Promise<ModelReply> } | null = null;
  private cancelling = false;
  private initialization: Promise<void> | undefined;
  readonly scripts: ScriptEdits;
  constructor(
    private solver = new NativeSolver(),
    kernelExecutable?: string,
  ) {
    this.kernel = new SolidCalculator(kernelExecutable);
    this.queries = new GeometryQueries(() => this.drawing, kernelExecutable);
    this.solids = new SolidEdits(this.kernel);
    this.profiles = new ProfileEdits(
      this.kernel,
      new SolidCalculator(kernelExecutable),
      solver,
      () => this.checkCancellation(),
    );
    this.commands = new DocumentCommands(
      this.session,
      this.solids,
      this.kernel,
      this.decorators,
      () => this.view,
      () => this.checkCancellation(),
    );
    this.scripts = new ScriptEdits(
      () => this.session.benches,
      this.solids,
      this.kernel,
      solver,
      this.decorators,
    );
  }
  /** Load the existing calculators without creating geometry or changing history. */
  initialize(): Promise<void> {
    this.initialization ??= Promise.all([
      this.solver.solve({ points: [], radii: [], constraints: [] }),
      this.kernel.calculate({ kind: "inspect", bodies: [] }),
    ])
      .then(() => {})
      .catch((error: unknown) => {
        this.solver.close();
        this.kernel.close();
        this.initialization = undefined;
        throw error;
      });
    return this.initialization;
  }
  beginScript(name: string): void {
    if (
      this.active ||
      this.cancelling ||
      this.session.candidate ||
      this.session.visualPreview ||
      this.profiles.active
    )
      throw new Error("Finish the current edit first");
    this.scripts.begin(name);
  }
  setDecoratorAuthorization(authorize: (drawing: Drawing) => Promise<boolean>): void {
    this.decorators.authorize = (document) => authorize(this.session.benches.snapshot(document));
  }
  get drawing(): Drawing {
    return this.session.benches.snapshot();
  }
  get view(): ModelView {
    return documentView(this.session, this.solids, this.decorators, {
      planeCutAvailable: this.commands.planeCutAvailable,
      cleanupAvailable: this.commands.cleanupAvailable,
      profileEdit: this.profiles.view,
    });
  }

  private async preview(request: PreviewRequest): Promise<void> {
    const result = await previewDocument(
      this.session.store.data,
      request,
      this.kernel,
      this.solver,
    );
    this.session.preview(result);
    if (request.kind === "edit") await this.commands.accept();
  }
  private checkCancellation(): void {
    if (this.cancelling) throw new CalculationFailure("cancelled", "Calculation cancelled");
  }
  async call(request: ModelRequest): Promise<ModelReply> {
    if (request.kind === "read-profile-preview") {
      await this.profiles.settle();
      return { view: this.view };
    }
    if (isDrawingQuery(request)) return drawingQuery(this.view, this.session.benches, request);
    if (isGeometryQuery(request) && request.kind.startsWith("cancel-"))
      return this.queries.call(this.view, request);
    if (request.kind === "decorator-inspect" || request.kind === "decorator-draft")
      return {
        view: this.view,
        ...(await this.decorators.query(this.session.store.data, request)),
      };
    if (this.scripts.busy && request.kind !== "read" && request.kind !== "read-history")
      return { view: this.view, error: "Finish or cancel the running script first" };
    if (isGeometryQuery(request)) return this.queries.call(this.view, request);
    if (request.kind === "read-history")
      return { view: this.view, history: this.session.store.history };
    if (request.kind === "supersede-preview") {
      if (
        request.interrupt &&
        this.active &&
        ["extrude", "erode", "check-cleanup", "complete-preview"].includes(this.active.kind)
      ) {
        this.kernel.supersede();
        await this.kernel.cancel();
        await this.active?.promise;
      }
      if (this.active && ["finish-edges", "offset-faces"].includes(this.active.kind))
        this.kernel.supersede();
      return { view: this.view };
    }
    if (request.kind === "cancel-preview") return this.cancelPreview();
    if (this.active || this.cancelling) {
      const error = "Finish the current edit first";
      this.session.store.record(describeOperation(request), "failed", error);
      return { view: this.view, error };
    }
    if (request.kind === "selection") {
      if (!this.profiles.active) this.session.store.selections(request.changes);
      return { view: this.view };
    }
    if (request.kind === "bench" || request.kind === "smart-object") {
      if (this.profiles.active)
        return { view: this.view, error: "Apply or cancel Edit Profile first" };
      if (this.session.pendingOperation)
        return { view: this.view, error: "Finish or cancel the current edit first" };
    }
    this.kernel.begin();
    const promise = this.execute(request);
    this.active = { kind: request.kind, promise };
    try {
      return await promise;
    } finally {
      this.active = null;
    }
  }
  private async cancelPreview(): Promise<ModelReply> {
    if (this.cancelling || (this.active && !cancellableCalculation(this.active.kind)))
      return { view: this.view, error: "Finish the current edit first" };
    this.cancelling = true;
    try {
      await Promise.all([
        this.kernel.cancel(),
        this.solver.cancel(),
        this.queries.cancelSnaps(),
        this.active?.promise,
      ]);
      this.session.discard();
      this.profiles.discardSketchPreview();
      return { view: this.view };
    } finally {
      this.cancelling = false;
    }
  }
  private async execute(request: ModelRequest): Promise<ModelReply> {
    const store = this.session.store;
    const before = store.data;
    const profileDraft = this.profiles.active && request.kind !== "apply-profile-edit";
    const operation = this.session.operation(request);
    try {
      let appliedProfile: ModelReply["appliedProfile"];
      let conversionOrigin: ModelReply["conversionOrigin"];
      if (request.kind === "apply-profile-edit")
        appliedProfile = await this.profiles.apply(this.session, operation, (profile) =>
          this.commands.accept(false, profile),
        );
      else if (request.kind === "smart-object")
        conversionOrigin = await this.commands.editSmartObject(request.edit, operation);
      else await this.dispatch(request, operation);
      if (this.session.candidate && !this.session.reopenedPreview)
        this.session.refine(await this.decorators.continue(this.session.candidate, before));
      if (request.kind === "complete-preview" && this.kernel.wasSuperseded)
        throw new CalculationFailure("superseded", "Preview superseded");
      this.checkCancellation();
      const documentChanged =
        before !== store.data || request.kind === "new" || request.kind === "open";
      return {
        view: this.view,
        documentChanged,
        ...(appliedProfile ? { appliedProfile } : {}),
        ...(conversionOrigin ? { conversionOrigin } : {}),
      };
    } catch (error) {
      const { outcome, ...failure } = documentFailure(
        error,
        request,
        this.cancelling,
        this.kernel.wasSuperseded,
      );
      if (!profileDraft) this.session.store.record(operation, outcome, failure.error);
      if (request.kind !== "accept" && request.kind !== "check-cleanup") {
        await this.kernel.cancel();
        this.session.clearPreview();
      }
      return { view: this.view, ...failure };
    }
  }
  private async dispatch(request: ModelRequest, operation: HistoryOperation): Promise<void> {
    if (request.kind === "bench" || request.kind === "check-plane-cut")
      return this.commands.run(request, operation);
    const profileEdit = this.profiles.handle(this.session, request);
    if (profileEdit) return profileEdit;
    this.commands.cleanupAvailable = false;
    if (await editPresentation(this.session, this.kernel, this.solids, request, operation)) return;
    if (!["read", "accept"].includes(request.kind)) {
      if (
        this.session.deferredEdit &&
        request.kind !== "extrude" &&
        request.kind !== "move-faces" &&
        request.kind !== "move-edges"
      )
        await this.kernel.cancel();
    }
    if (!["read", "reopen", "accept"].includes(request.kind))
      this.session.leavePresentation(
        ["check-cleanup", "navigation-history", "sketch-grid"].includes(request.kind),
      );
    if (request.kind === "sketch-grid") {
      this.session.store.setGrid(request.grid, request.initialize);
      if (this.session.candidate)
        this.session.refine({
          ...this.session.candidate,
          sketchGrid: this.session.store.data.sketchGrid,
        });
      return;
    }
    const decoratorEdit =
      request.kind === "decorator" || request.kind === "decorator-enable"
        ? await this.decorators.edit(this.session.store.data, request)
        : null;
    const direct =
      decoratorEdit ??
      (isDirectDocumentEdit(request) ? editDocument(this.session.store.data, request) : null);
    if (direct) {
      this.session.clearPreview();
      this.session.store.accept(direct, operation);
      return;
    }
    if (isSolidRequest(request)) {
      this.session.begin(operation);
      const candidate = await this.solids.calculate(this.session.store.data, request);
      this.session.complete(
        candidate,
        acceptedParameters(operation, {
          edgeSize: this.solids.edgeSize,
          offsetDistance: this.solids.offsetEdit.view.offsetDistance,
        }),
      );
      if (request.kind === "transform-bodies") await this.commands.accept();
      return;
    }
    if (isPreviewRequest(request)) {
      this.session.begin(operation);
      await this.preview(request);
      return;
    }
    await this.commands.run(request, operation);
    if (request.kind === "reopen") this.profiles.reopen(this.session);
    if (request.kind === "new" || request.kind === "open") this.profiles.cancel();
  }
  close(): void {
    this.profiles.cancel();
    this.queries.close();
    this.solver.close();
    this.kernel.close();
  }
}
