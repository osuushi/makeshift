import type { ScriptOperation, ScriptResult } from "../agent-script/api.js";
import { pruneGuides } from "../guides/model.js";
import type { Bench } from "../model/benches.js";
import { validateSmartLinks } from "../model/smart-object.js";
import type { SketchDocument } from "../sketch/document.js";
import type { DecoratorSession } from "./decorator-session.js";
import { validateDocument } from "./document-validation.js";
import type { DrawingBenches } from "./drawing-benches.js";
import type { NativeSolver } from "./native-solver.js";
import { scriptDecorator } from "./script-decorators.js";
import { scriptOperation } from "./script-operation.js";
import { isSmartObjectScript, scriptSmartObject } from "./script-smart-objects.js";
import type { SolidCalculator } from "./solid-calculator.js";
import type { SolidEdits } from "./solid-edits.js";

/** Owner's one temporary script candidate. No accepted data or separate Undo store. */
export class ScriptEdits {
  private candidate: SketchDocument | null = null;
  private sources: Bench[] = [];
  private name = "";
  private pending: Promise<unknown> | null = null;
  private cancelled = false;
  private stopping: Promise<void> | null = null;
  private count = 0;
  private decoratorSession: DecoratorSession | null = null;
  constructor(
    private drawingBenches: () => DrawingBenches,
    private solids: SolidEdits,
    private kernel: SolidCalculator,
    private solver: NativeSolver,
    private decorators: DecoratorSession,
  ) {}
  get busy(): boolean {
    return this.candidate !== null;
  }
  begin(name: string): void {
    if (this.busy) throw new Error("Another script is running");
    this.name = name;
    this.decoratorSession = this.decorators.fork();
    this.candidate = this.drawingBenches().store.data;
    this.cancelled = false;
    this.count = 0;
    this.kernel.begin();
  }
  async step(operation: ScriptOperation): Promise<unknown> {
    if (!this.candidate || this.cancelled) throw new Error("Script has ended");
    if (this.pending)
      throw new Error("Await each script operation; parallel edits are unsupported");
    if (++this.count > 100) throw new Error("Script exceeds 100 modeling operations");
    const session = this.decoratorSession;
    if (!session) throw new Error("Script has ended");
    const pending = this.run(this.candidate, operation, session);
    this.pending = pending;
    try {
      const result = await pending;
      if (this.cancelled) throw new Error("Script cancelled");
      result.document = await session.continue(result.document, this.candidate);
      result.document = pruneGuides(result.document);
      if (this.cancelled) throw new Error("Script cancelled");
      validateDocument(result.document);
      if (result.sources?.length || this.candidate.smartObjects !== result.document.smartObjects)
        validateSmartLinks(this.snapshot(result.document, result.sources));
      this.candidate = result.document;
      if (result.sources) this.sources = [...this.sources, ...result.sources];
      return result.result;
    } finally {
      this.pending = null;
    }
  }
  private snapshot(document: SketchDocument, sources: readonly Bench[] = []) {
    const drawing = this.drawingBenches().snapshot(document);
    return { ...drawing, benches: [...drawing.benches, ...this.sources, ...sources] };
  }
  private async run(
    document: SketchDocument,
    operation: ScriptOperation,
    session: DecoratorSession,
  ): Promise<{ document: SketchDocument; result: ScriptResult; sources?: Bench[] }> {
    if (isSmartObjectScript(operation))
      return scriptSmartObject(document, operation, {
        drawing: this.snapshot(document),
        bench: this.drawingBenches().editing,
        kernel: this.kernel,
        checkCancellation: () => {
          if (this.cancelled) throw new Error("Script cancelled");
        },
      });
    if (
      operation?.kind === "decorators" ||
      operation?.kind === "editDecorator" ||
      operation?.kind === "editDecoratorDefinition" ||
      operation?.kind === "enableDecorator" ||
      operation?.kind === "inspectDecorator"
    )
      return scriptDecorator(document, operation, session);
    return scriptOperation(document, operation, this.solids, this.solver, this.kernel);
  }
  finish(): boolean {
    if (!this.candidate || this.cancelled || this.pending)
      throw new Error("Script is not ready to finish");
    const changed = this.drawingBenches().acceptWithSources(this.candidate, this.sources, {
      kind: "script",
      parameters: { name: this.name, operations: this.count },
    });
    if (this.decoratorSession) this.decorators.adopt(this.decoratorSession);
    for (const source of this.sources) this.decorators.convertedSource(source.id, source.document);
    this.decoratorSession = null;
    this.candidate = null;
    this.sources = [];
    return changed;
  }
  cancel(error = "Script cancelled"): Promise<void> {
    if (this.stopping) return this.stopping;
    this.cancelled = true;
    this.stopping = this.discard(error).finally(() => {
      this.stopping = null;
    });
    return this.stopping;
  }
  private async discard(error: string): Promise<void> {
    await Promise.allSettled([this.kernel.cancel(), this.solver.cancel(), this.pending]);
    if (this.candidate)
      this.drawingBenches().store.record(
        { kind: "script", parameters: { name: this.name, operations: this.count } },
        error === "Script cancelled" ? "cancelled" : "failed",
        error,
      );
    this.candidate = null;
    this.sources = [];
    this.decoratorSession = null;
  }
}
