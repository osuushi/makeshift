import type * as THREE from "three";
import { SectionCaps } from "../model/section-caps.js";
import { viewDisplay } from "../preferences/view-display.js";
import { BodyXrayComposite } from "./body-xray-composite.js";
import { FramePacer } from "./frame-pacer.js";
import { GridOcclusion } from "./grid-occlusion.js";
import type { Point } from "./planes.js";
import { renderSketchGrid } from "./sketch-grid-overlay.js";
import type { World } from "./world.js";
import { SketchForeground } from "./world-foreground.js";
import { PrimitiveOverlay } from "./world-primitive-overlay.js";
import { XrayComposite } from "./xray-composite.js";

declare global {
  interface Window {
    makeshiftTestFrameMode?: "on-demand";
  }
}

/** GPU presentation; camera, geometry, picking and DOM updates remain in World. */
export class WorldFrame {
  private readonly gridOcclusion = new GridOcclusion();
  private readonly sections = new SectionCaps();
  private readonly foreground = new SketchForeground();
  private readonly primitives = new PrimitiveOverlay();
  private readonly xray = new XrayComposite();
  private readonly bodyXray = new BodyXrayComposite();
  private readonly pacer: FramePacer;
  private width = -1;
  private height = -1;

  constructor(
    private readonly world: World,
    private readonly capture: () => void,
    ready: () => boolean,
  ) {
    // Three's renderer requires WebGL2; its context return type still includes WebGL1.
    this.pacer = new FramePacer(world.renderer.getContext() as WebGL2RenderingContext, ready);
    window.addEventListener("makeshift-test-frame", this.captureFrame);
    world.canvas.addEventListener("webglcontextrestored", this.restoreXray);
  }

  private readonly restoreXray = (): void => {
    this.pacer.reset();
    this.xray.invalidate();
    this.bodyXray.invalidate();
    this.world.requestDraw();
  };

  private readonly captureFrame = (): void => {
    if (window.makeshiftTestFrameMode === "on-demand") this.capture();
  };

  resize(width: number, height: number): void {
    if (width === this.width && height === this.height) return;
    this.world.renderer.setSize(width, height, false);
    this.width = width;
    this.height = height;
  }

  render(clip: THREE.Plane, force: boolean): void {
    if (window.makeshiftTestFrameMode === "on-demand" && !force) return;
    const render = () => {
      this.gridOcclusion.update(this.world);
      this.bodyXray.render(this.world, () => this.renderSections(clip));
      const { renderer, scene, camera } = this.world;
      renderSketchGrid(renderer, scene, camera);
      this.primitives.render(renderer, scene, camera);
      // Chooser targets must remain legible over section caps and X-ray composites.
      for (const render of this.world.renderInteractionOverlays) render();
    };
    this.pacer.request((gpuWaitMs) => {
      const preview = this.world.decoratorCameraPreview;
      if (preview && !force) preview.render(render, gpuWaitMs);
      else render();
    }, force);
  }

  get pending(): boolean {
    return this.pacer.pending;
  }

  private renderSections(clip: THREE.Plane): void {
    if (this.xray.enabled(this.world))
      this.xray.render(
        this.world,
        () => this.normal(),
        () => this.section(clip),
      );
    else this.section(clip);
  }

  sectionEnabled(point: Point): boolean {
    return this.xray.contains(this.world, point);
  }

  private normal(): void {
    const { renderer, scene, camera, renderOverlays } = this.world;
    renderer.render(scene, camera);
    for (const render of renderOverlays) render();
  }

  private section(clip: THREE.Plane): void {
    const { renderer, scene, camera, renderOverlays, renderForegroundOverlays, partialSection } =
      this.world;
    renderer.render(scene, camera);
    this.sections.render(this.world);
    for (const render of renderOverlays) render(() => this.sections.render(this.world, true));
    if (partialSection && !this.world.fullSketchSection()) {
      this.foreground.render(
        renderer,
        scene,
        camera,
        clip,
        renderForegroundOverlays,
        viewDisplay().sectionFrontOpacity,
      );
    }
  }

  dispose(): void {
    this.pacer.reset();
    window.removeEventListener("makeshift-test-frame", this.captureFrame);
    this.world.canvas.removeEventListener("webglcontextrestored", this.restoreXray);
    this.foreground.dispose();
    this.sections.dispose();
    this.primitives.dispose();
    this.xray.dispose();
    this.bodyXray.dispose();
  }
}
