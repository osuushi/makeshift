import type { SketchEditor } from "../sketch/editor.js";
import type { PlaneFrame, Point } from "../sketch/planes.js";
import { type CutFacePicker, pickCutReference } from "./cut-face-reference.js";
import { MirrorReferenceView } from "./mirror-reference-view.js";
import { planePatchVertices } from "./plane-interior-pick.js";

/** Presentation uses the same hit as clicking; Entities rows retain their saved target. */
export class PlaneCutHover {
  private abort = new AbortController();
  private view: MirrorReferenceView;
  private visible = false;
  constructor(
    private editor: SketchEditor,
    private accepts: (event: PointerEvent) => ((frame: PlaneFrame) => boolean) | undefined,
    private faces?: () => CutFacePicker | undefined,
  ) {
    this.view = new MirrorReferenceView(editor, true);
    const options = { capture: true, signal: this.abort.signal };
    const document = editor.world.canvas.ownerDocument;
    document.addEventListener("pointermove", this.move, options);
    document.addEventListener("pointerdown", this.clear, options);
    document.addEventListener("pointerleave", this.clear, options);
    editor.world.changed.add(this.clear);
  }
  private move = (event: PointerEvent): void => {
    const accepts = this.accepts(event);
    if (!accepts || this.editor.blocked || event.buttons || event.metaKey || event.ctrlKey) {
      this.clear();
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    // Ordinary model hover would repaint/refresh and clear this tool's reference.
    if (target === this.editor.world.canvas) event.stopImmediatePropagation();
    const label = target?.closest<HTMLElement>("[data-plane]");
    const frame = this.editor.store.data.constructionPlanes?.find(
      (plane) => plane.id === label?.getAttribute("data-plane"),
    )?.frame;
    const screen = { x: event.clientX, y: event.clientY };
    const faces = this.faces?.();
    const hit =
      frame && accepts(frame) && !(label instanceof HTMLButtonElement && label.disabled)
        ? { frame, vertices: planePatchVertices(frame, this.editor.world.planeBounds(frame)) }
        : target === this.editor.world.canvas
          ? pickCutReference(this.editor, screen, accepts, faces)
          : null;
    if (!hit) {
      this.clear();
      return;
    }
    const vertices =
      faces && "source" in hit && hit.source.kind === "world-plane" && hit.point
        ? this.worldPlanePatch(hit.frame, hit.point)
        : hit.vertices;
    const cutFace =
      !!faces && ("surface" in hit || ("source" in hit && hit.source.kind === "face"));
    this.view.showSurface(vertices, cutFace);
    this.visible = true;
    this.editor.world.present();
  };
  private worldPlanePatch(frame: PlaneFrame, center: Point): number[] {
    // Split and Imprint keep the full grid clickable. Only hover follows the pointer.
    const world = this.editor.world;
    const radius = (world.height * 28) / Math.max(1, world.canvas.clientHeight);
    return planePatchVertices(frame, {
      minX: center.x - radius,
      maxX: center.x + radius,
      minY: center.y - radius,
      maxY: center.y + radius,
    });
  }
  clear = (): void => {
    if (!this.visible) return;
    this.visible = false;
    this.view.show(null);
    this.editor.world.present();
  };
  dispose(): void {
    this.abort.abort();
    this.editor.world.changed.delete(this.clear);
    this.view.dispose();
  }
}
