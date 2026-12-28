import type { DisplayDocument } from "../model/display-document.js";
import {
  decoratorPreviewMode,
  onDecoratorDisplayChange,
} from "../preferences/decorator-display.js";
import type { SketchEditor } from "../sketch/editor.js";
import { decoratorPreviewInput } from "../smart-objects/decorator-preview.js";
import { isBuiltinDecorator } from "./builtins.js";
import { effectiveDecoratorDisplay } from "./display-mode.js";
import { DecoratorCameraPreview } from "./preview-camera.js";
import { PreviewOverlaySurfaces } from "./preview-overlay-surfaces.js";
import { PreviewQueue } from "./preview-queue.js";
import {
  PreviewSignatureCache,
  previewDisplaySignatures,
  previewFingerprint,
} from "./preview-signatures.js";
import { PreviewStatus } from "./preview-status.js";

class DecoratorOverlay {
  private readonly surfaces: PreviewOverlaySurfaces;
  private readonly status = new PreviewStatus();
  private readonly signatureCache = new PreviewSignatureCache();
  private readonly queue: PreviewQueue;
  private readonly disposePreference: () => void;
  private previous: DisplayDocument | null = null;
  private linked?: SketchEditor["store"]["linkedBenches"];
  private input?: ReturnType<typeof decoratorPreviewInput>;
  private localSourcesKey = "";
  private signatureKey = "";
  private currentSignatures = new Map<string, string>();
  private previousLive = false;
  private busy = false;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly editor: SketchEditor) {
    this.surfaces = new PreviewOverlaySurfaces(editor);
    editor.world.decoratorCameraPreview = new DecoratorCameraPreview(
      editor,
      () => this.input?.document.decorators,
      this.surfaces.linked.visible,
    );
    this.queue = new PreviewQueue(
      (response, request) => {
        this.surfaces.replace(
          response.meshes ?? [],
          response.processedIds ?? [],
          request.signatures,
          this.currentSignatures,
        );
        if (response.error) {
          editor.notice = `Decorator preview: ${response.error}`;
          editor.refresh();
        }
      },
      () => {
        editor.notice = "Decorator preview unavailable";
        editor.refresh();
      },
      (busy) => {
        this.busy = busy;
        this.updateStatus();
      },
    );
    this.disposePreference = onDecoratorDisplayChange(() => {
      // Re-enter Detailed after clearing the worker even when document bytes are unchanged.
      this.previous = null;
      this.update();
      editor.world.requestDraw();
    });
    editor.world.changed.add(this.update);
  }

  private updateStatus(): void {
    const visible =
      this.editor.bodiesVisible &&
      (this.input?.document.decorators ?? []).some(
        (instance) =>
          !instance.problem &&
          effectiveDecoratorDisplay(instance, decoratorPreviewMode()) !== "color-only" &&
          instance.faces.some((face) => this.surfaces.linked.visible(face.body)),
      );
    this.status.update(this.busy, visible);
  }

  private readonly update = () => {
    this.surfaces.updateVisibility();
    const { display, store } = this.editor;
    const localSourcesKey = JSON.stringify(store.decoratorSources);
    if (
      display === this.previous &&
      this.linked === store.linkedBenches &&
      localSourcesKey === this.localSourcesKey
    ) {
      this.updateStatus();
      return;
    }
    this.localSourcesKey = localSourcesKey;
    this.input = decoratorPreviewInput(this.editor);
    const { document, sources, placements } = this.input;
    this.surfaces.linked.placements = placements;
    this.updateStatus();
    const nextSources = JSON.stringify(sources);
    const signatures = previewDisplaySignatures(
      document,
      nextSources,
      decoratorPreviewMode(),
      this.signatureCache,
    );
    const nextSignatureKey = previewFingerprint(signatures, false);
    const live = this.editor.candidate !== null;
    const needsPreview =
      this.previous === null ||
      nextSignatureKey !== this.signatureKey ||
      (!live && this.previousLive);
    this.surfaces.sync(signatures, document);
    this.previous = display;
    this.linked = store.linkedBenches;
    this.signatureKey = nextSignatureKey;
    this.currentSignatures = signatures;
    this.previousLive = live;
    if (!needsPreview) return;
    clearTimeout(this.settleTimer);
    const generated = document.decorators?.some(
      (instance) =>
        !instance.problem &&
        effectiveDecoratorDisplay(instance, decoratorPreviewMode()) !== "color-only",
    );
    if (!signatures.size || !generated) {
      this.queue.clear();
      if (!signatures.size) this.surfaces.clear();
      return;
    }
    const hasCustom =
      document.decorators?.some((instance) => !isBuiltinDecorator(instance.definition)) ?? false;
    this.queue.submit(document, sources, live, hasCustom, signatures);
    if (live) this.scheduleSettled(signatures, hasCustom);
  };

  private scheduleSettled(signatures: Map<string, string>, custom: boolean): void {
    this.settleTimer = setTimeout(
      () => {
        if (this.input)
          this.queue.submit(this.input.document, this.input.sources, false, false, signatures);
      },
      custom ? 100 : 250,
    );
  }

  dispose(): void {
    clearTimeout(this.settleTimer);
    this.disposePreference();
    this.editor.world.decoratorCameraPreview?.cancelSettle();
    this.editor.world.decoratorCameraPreview = null;
    this.queue.dispose();
    this.surfaces.dispose();
    this.status.dispose();
    this.editor.world.changed.delete(this.update);
  }
}

export function decoratorOverlay(editor: SketchEditor): () => void {
  const overlay = new DecoratorOverlay(editor);
  return () => overlay.dispose();
}
