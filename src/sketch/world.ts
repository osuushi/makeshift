import * as THREE from "three";
import type { DecoratorCameraPreview } from "../decorators/preview-camera.js";
import { type CameraState, defaultCameraPosition, restoreCamera } from "../model/camera-state.js";
import { canonicalPlanes } from "../preferences/canonical-planes.js";
import { onThemeChange } from "../preferences/theme.js";
import { viewportPalette } from "../preferences/viewport-theme.js";
import { alignCameraToPlane, type CameraFraming, planeCameraPose } from "./camera-motion.js";
import {
  levelOrientation,
  type OrbitPointer,
  type OrbitReleaseFrame,
  orbitReleaseOrientation,
  SmoothedTurntable,
} from "./camera-orbit.js";
import { CameraRoll } from "./camera-roll.js";
import { CameraTransition } from "./camera-transition.js";
import { CanonicalPlaneVisibility } from "./canonical-plane-visibility.js";
import type { Sketch } from "./document.js";
import { NavigationHistory } from "./navigation-history.js";
import { minimumPlaneBounds, type PlaneBounds } from "./plane-bounds.js";
import {
  type PlaneFrame,
  type PlaneId,
  type Point,
  planes,
  type Vector,
  worldPoint,
} from "./planes.js";
import { updateViewClipping } from "./view-clipping.js";
import { fitWorldCameraDepth } from "./world-camera-depth.js";
import type { ForegroundOverlay } from "./world-foreground.js";
import { WorldFrame } from "./world-frame.js";
import { createGrids } from "./world-grid.js";
import { installNavigation } from "./world-navigation.js";

export class World {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10000);
  // Keep the last frame intact between event-driven redraws and canvas captures.
  readonly renderer = new THREE.WebGLRenderer({
    antialias: true,
    stencil: true,
    preserveDrawingBuffer: true,
  });
  readonly canvas = this.renderer.domElement;
  readonly target = new THREE.Vector3();
  depthBounds = (): THREE.Box3 => new THREE.Box3();
  readonly changed = new Set<() => void>();
  readonly renderOverlays = new Set<(occludeSections?: () => void) => void>();
  decoratorCameraPreview: DecoratorCameraPreview | null = null;
  readonly renderForegroundOverlays = new Set<ForegroundOverlay>();
  readonly renderInteractionOverlays = new Set<() => void>();
  readonly canonicalVisibility = new CanonicalPlaneVisibility();
  readonly grids = createGrids(this.scene);
  workspace: { key: string; frame: PlaneFrame; sketchId?: string } | null = null;
  get active(): string | null {
    return this.workspace?.key ?? null;
  }
  get activeFrame(): PlaneFrame | null {
    return this.workspace?.frame ?? null;
  }
  crossSection: PlaneFrame | null = null;
  fullSketchSection = () => false;
  selectionSection: () => PlaneFrame | null = () => null;
  partialSection: PlaneFrame | null = null;
  xraySource: () => {
    sketches: readonly Sketch[];
    visibility: string;
    visible: (id: string) => boolean;
  } = () => ({ sketches: [], visibility: "", visible: () => false });
  height = 80;
  spacing = 1;
  visibleMajorSpacing = 10;
  sketchGrid: () => import("./grid-settings.js").SketchGrid | undefined = () => undefined;
  canNavigate = () => true;
  usesCommandForDrawing = () => false;
  canExitWorkspace = () => true;
  transformBoxContains: ((x: number, y: number) => boolean) | null = null;
  canEnterSketch = () => true;
  planePicker: ((id: PlaneId) => void) | null = null;
  planePickerAccept: ((frame: PlaneFrame) => boolean) | null = null;
  planeBounds: (frame: PlaneFrame) => PlaneBounds = minimumPlaneBounds;
  longPress: ((event: PointerEvent) => void) | null = null;
  planePickerLabel = "Project onto";
  sketchEntry: ((id: PlaneId) => void) | null = null;
  selectWorkspaceSketch: () => void = () => {};
  planeSelection: ((id: PlaneId, entering?: () => boolean) => void | Promise<void>) | null = null;
  selectedPlane: PlaneId | null = null;
  private readonly observer: ResizeObserver;
  private readonly removeNavigation: () => void;
  private readonly motion = new CameraTransition(this);
  readonly navigation = new NavigationHistory(this);
  private readonly disposeTheme = onThemeChange(() => {
    (this.scene.background as THREE.Color).set(viewportPalette().background);
    this.requestDraw();
  });
  private pendingDraw: number | null = null;
  private readonly frame = new WorldFrame(
    this,
    () => this.present(true),
    () => this.pendingDraw === null,
  );
  private readonly sketchClip = new THREE.Plane();
  readonly rollAnimation = new CameraRoll(this);
  readonly orbit = new SmoothedTurntable();
  orbitPivot: (press: Point) => THREE.Vector3 = () => this.target.clone();
  rollPivot: () => THREE.Vector3 | null = () => null;
  private rotationPivot = new THREE.Vector3();
  get currentOrbitPivot(): THREE.Vector3 {
    return this.rotationPivot.clone();
  }
  beginOrbit(pointer: OrbitPointer, press: Point, roll = false, record = true): void {
    if (record || this.active) this.navigation.begin();
    else this.navigation.unrecorded();
    this.cancelCameraMotion();
    this.rotationPivot.copy(this.orbitPivot(press));
    const rollPivot = this.rollPivot();
    if (this.active) this.exit({ selectSketch: true });
    this.orbit.begin(this, pointer, this.rotationPivot, roll, rollPivot);
  }
  get cameraTransitioning(): boolean {
    return this.motion.active || this.rollAnimation.active;
  }
  get cameraMoving(): boolean {
    return this.cameraTransitioning || this.pendingDraw !== null || this.frame.pending;
  }

  constructor(
    readonly host: HTMLElement,
    readonly overlay: HTMLElement,
  ) {
    this.scene.background = new THREE.Color(viewportPalette().background);
    this.camera.position.set(...defaultCameraPosition);
    this.camera.up.set(0, 0, 1);
    this.canvas.setAttribute("aria-label", "Modeling viewport");
    this.canvas.tabIndex = 0;
    host.append(this.canvas);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(host);
    this.removeNavigation = installNavigation(this);
    this.draw();
  }
  draw(): void {
    if (this.pendingDraw !== null) cancelAnimationFrame(this.pendingDraw);
    this.pendingDraw = null;
    const width = this.host.clientWidth;
    const height = Math.max(1, this.host.clientHeight);
    this.frame.resize(width, height);
    const half = this.height / 2;
    this.camera.left = (-half * width) / height;
    this.camera.right = (half * width) / height;
    this.camera.top = half;
    this.camera.bottom = -half;
    fitWorldCameraDepth(this);
    this.camera.lookAt(this.target);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    const fading = this.canonicalVisibility.update(
      this.camera,
      canonicalPlanes(),
      performance.now(),
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    const { snap, major } = this.grids.update(
      this.camera,
      this.target,
      this.height,
      this.activeFrame,
      height,
      this.canonicalVisibility.states,
      this.sketchGrid(),
    );
    this.spacing = snap;
    this.visibleMajorSpacing = major;
    updateViewClipping(this, this.sketchClip);
    for (const listener of this.changed) listener();
    this.present();
    if (fading) this.requestDraw();
    this.navigation.settled();
  }

  /** Present current state without rerunning interaction refresh/hover invalidation. */
  present(forceFrame = false): void {
    // Picking must keep current transforms even when tests defer GPU presentation.
    this.scene.updateMatrixWorld();
    this.frame.render(this.sketchClip, forceFrame);
  }

  visiblePoint(point: THREE.Vector3): boolean {
    return this.clippingAt(this.project(point.toArray() as Vector)).every(
      (plane) => plane.distanceToPoint(point) >= 0,
    );
  }
  sectionEnabled(screen: Point): boolean {
    return this.frame.sectionEnabled(screen);
  }
  clippingAt(screen: Point): THREE.Plane[] {
    return this.sectionEnabled(screen) ? this.renderer.clippingPlanes : [];
  }
  requestDraw(): void {
    // Subsequent input events need the latest basis and picking depth before the next paint.
    fitWorldCameraDepth(this);
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
    if (this.pendingDraw !== null) return;
    this.pendingDraw = requestAnimationFrame(() => this.draw());
  }
  enter(id: PlaneId): void {
    this.enterWorkspace({ key: id, frame: planes[id] });
  }
  enterWorkspace(
    workspace: { key: string; frame: PlaneFrame; sketchId?: string },
    framing: CameraFraming = {},
  ): void {
    this.navigation.beginWorkspace();
    this.workspace = workspace;
    this.animateTo(workspace.frame, framing);
  }
  syncWorkspaceFrame(frame: PlaneFrame): void {
    if (!this.workspace || JSON.stringify(this.workspace.frame) === JSON.stringify(frame)) return;
    this.workspace = { ...this.workspace, frame };
    this.cancelCameraMotion();
    alignCameraToPlane(this, frame);
  }
  private animateTo(frame: PlaneFrame, framing: CameraFraming): void {
    this.motion.start(planeCameraPose(this, frame, framing));
  }
  animateOrientation(quaternion: THREE.Quaternion, record = true, frame?: OrbitReleaseFrame): void {
    if (record) this.navigation.begin();
    this.motion.start(
      {
        target: this.target.clone(),
        quaternion,
        distance: this.camera.position.distanceTo(this.target),
        height: this.height,
      },
      undefined,
      frame,
    );
  }
  animateCamera(state: CameraState): void {
    const camera = new THREE.OrthographicCamera();
    camera.position.fromArray(state.position);
    camera.up.fromArray(state.up);
    const target = new THREE.Vector3(...state.target);
    camera.lookAt(target);
    this.motion.start(
      {
        target,
        quaternion: camera.quaternion,
        distance: camera.position.distanceTo(target),
        height: state.height,
      },
      () => restoreCamera(this, state),
    );
  }
  levelHorizon(frame?: OrbitReleaseFrame | null): void {
    if (this.rollAnimation.active) return;
    const orientation = frame ? orbitReleaseOrientation(this, frame.axis) : levelOrientation(this);
    this.animateOrientation(orientation, this.navigation.active, frame ?? undefined);
  }
  cancelCameraMotion(preserveRoll = false): void {
    if (!preserveRoll) this.rollAnimation.cancel();
    this.motion.cancel();
  }

  axisName(axis: "x" | "y"): string {
    const key = this.active;
    return key && key in planes ? key[axis === "x" ? 0 : 1] : axis.toUpperCase();
  }
  exit({ selectSketch = false } = {}): void {
    if (!this.canExitWorkspace()) return;
    if (this.workspace) this.navigation.beginWorkspace();
    this.cancelCameraMotion();
    if (this.workspace && selectSketch) this.selectWorkspaceSketch();
    this.workspace = null;
    this.draw();
  }
  project(point: Vector): Point {
    const projected = new THREE.Vector3(...point).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: rect.left + ((projected.x + 1) * rect.width) / 2,
      y: rect.top + ((1 - projected.y) * rect.height) / 2,
    };
  }
  projectLocal(frame: PlaneFrame, point: Point): Point {
    return this.project(worldPoint(frame, point));
  }
  pointAt(frame: PlaneFrame, x: number, y: number): Point | null {
    const rect = this.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(
      new THREE.Vector2(
        ((x - rect.left) / rect.width) * 2 - 1,
        1 - ((y - rect.top) / rect.height) * 2,
      ),
      this.camera,
    );
    const u = new THREE.Vector3(...frame.u),
      v = new THREE.Vector3(...frame.v);
    const origin = new THREE.Vector3(...frame.origin);
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(u.clone().cross(v), origin);
    const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
    if (!hit) return null;
    hit.sub(origin);
    return { x: hit.dot(u), y: hit.dot(v) };
  }
  dispose(): void {
    this.disposeTheme();
    this.navigation.clear();
    this.cancelCameraMotion();
    if (this.pendingDraw !== null) cancelAnimationFrame(this.pendingDraw);
    this.observer.disconnect();
    this.removeNavigation();
    this.grids.dispose();
    this.frame.dispose();
    this.renderer.dispose();
    this.canvas.remove();
    this.changed.clear();
  }
}
