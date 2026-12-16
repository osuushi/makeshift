import * as THREE from "three";
import { decoratorAppearance } from "../preferences/decorator-display.js";
import type { SketchEditor } from "../sketch/editor.js";
import { gearColor } from "./gear-colors.js";
import { gearDefinition } from "./gear-settings.js";
import { previewFaceKey } from "./preview-compositor.js";
import type { DecoratorInstance } from "./types.js";

const frameBudgetMs = 32;
const settleMs = 160;

/** Temporarily use the body's own depth and clipping when navigation is costly. */
export class DecoratorCameraPreview {
  private readonly target = new THREE.Vector3();
  private readonly orientation = new THREE.Quaternion();
  private height = NaN;
  private lastMotion = -Infinity;
  private slow = false;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  private drawingTint = false;

  constructor(
    private readonly editor: SketchEditor,
    private readonly instances = () => editor.display.decorators,
    private readonly visible = (id: string) => editor.visibility.visible(id),
  ) {}

  get tinting(): boolean {
    return this.drawingTint;
  }

  render(draw: () => void, gpuWaitMs: number): void {
    const now = performance.now();
    const moved = this.cameraChanged();
    if (moved) this.lastMotion = now;
    const { editor } = this;
    const decorators = this.instances();
    const decorated =
      editor.bodiesVisible &&
      decorators?.some(
        ({ faces, problem }) => !problem && faces.some(({ body }) => this.visible(body)),
      );
    if (
      decorators &&
      decorated &&
      now - this.lastMotion < settleMs &&
      (this.slow || gpuWaitMs >= frameBudgetMs)
    ) {
      this.slow = true;
      if (moved || this.settleTimer === undefined) this.scheduleSettle(now);
      this.drawTinted(draw, decorators);
      return;
    }
    this.cancelSettle();
    draw();
    this.slow = Boolean(decorated) && performance.now() - now >= frameBudgetMs;
  }

  private cameraChanged(): boolean {
    const { target, camera, height } = this.editor.world;
    const changed =
      Number.isFinite(this.height) &&
      (this.height !== height ||
        !this.target.equals(target) ||
        Math.abs(this.orientation.dot(camera.quaternion)) < 1 - 1e-12);
    this.height = height;
    this.target.copy(target);
    this.orientation.copy(camera.quaternion);
    return changed;
  }

  private scheduleSettle(now: number): void {
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(
      () => {
        this.settleTimer = undefined;
        this.editor.world.present();
      },
      this.lastMotion + settleMs - now,
    );
  }

  private drawTinted(draw: () => void, decorators: readonly DecoratorInstance[]): void {
    const tints = new Map<string, { color: THREE.Color; opacity: number }>();
    for (const instance of decorators) {
      if (instance.problem) continue;
      const appearance = decoratorAppearance(
        instance.definition,
        instance.definition === gearDefinition ? gearColor(instance, decorators) : undefined,
      );
      const tint = { color: new THREE.Color(appearance.color), opacity: appearance.opacity };
      for (const { body, face } of instance.faces) tints.set(previewFaceKey(body, face), tint);
    }
    const original = new Map<THREE.Color, THREE.Color>();
    this.drawingTint = true;
    try {
      this.editor.world.scene.traverseVisible((object) => {
        const key = object.userData.decoratorSourceFace ?? object.userData.decoratorFace;
        if (!key || object.userData.decoratorInvalid || !(object instanceof THREE.Mesh)) return;
        const tint = tints.get(key);
        if (!tint || !(object.material instanceof THREE.MeshStandardMaterial)) return;
        const { color } = object.material;
        if (original.has(color)) return;
        original.set(color, color.clone());
        color.lerp(tint.color, tint.opacity);
      });
      draw();
    } finally {
      for (const [color, saved] of original) color.copy(saved);
      this.drawingTint = false;
    }
  }

  cancelSettle(): void {
    clearTimeout(this.settleTimer);
    this.settleTimer = undefined;
  }
}
