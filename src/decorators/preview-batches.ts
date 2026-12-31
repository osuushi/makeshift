import * as THREE from "three";
import type { PreviewSurface } from "./preview-compositor.js";

interface ProjectedPreview {
  surface: PreviewSurface;
  bounds: THREE.Box2;
  depthChanges: THREE.Box2;
  supports: THREE.Object3D[];
  neighbors: THREE.Object3D[];
}
export interface PreviewBatch {
  previews: ProjectedPreview[];
  distantBodies: THREE.Object3D[];
}

/** A batch can share depth buffers when every surface sees the same depth
 * changes inside its own footprint as it would in a pass of its own. */
export function previewBatches(
  surfaces: readonly PreviewSurface[],
  scene: THREE.Scene,
  camera: THREE.Camera,
  size: THREE.Vector2,
) {
  const supportByFace = new Map<string, THREE.Object3D[]>();
  const offsets = new Set<THREE.Material>();
  const depthFaces = new Map<THREE.Mesh, THREE.MeshStandardMaterial>();
  const projection = new PreviewProjection(camera, size);
  const bodies: { object: THREE.Object3D; bounds: THREE.Box2 }[] = [];
  scene.traverseVisible((object) => {
    const bounds = object.userData.bodyDepthBounds;
    if (bounds instanceof THREE.Box3)
      bodies.push({ object, bounds: projection.project(bounds, object.matrixWorld) });
    const key = object.userData.decoratorFace;
    if (typeof key !== "string" || !object.layers.test(camera.layers)) return;
    const matches = supportByFace.get(key) ?? [];
    matches.push(object);
    supportByFace.set(key, matches);
    if (object instanceof THREE.Mesh) {
      if (
        object.parent?.userData.bodyDepthBounds &&
        object.material instanceof THREE.MeshStandardMaterial &&
        object.material.depthWrite
      ) {
        depthFaces.set(object, object.material);
        return;
      }
      for (const material of Array.isArray(object.material) ? object.material : [object.material])
        if (material.polygonOffset) offsets.add(material);
    }
  });
  const faces = (keys?: ReadonlySet<string>) =>
    keys ? [...keys].flatMap((key) => supportByFace.get(key) ?? []) : [];
  const batches: ProjectedPreview[][] = [];
  for (const surface of surfaces) {
    const bounds = projection.bounds(surface.mesh);
    if (bounds.isEmpty()) continue;
    const supports = faces(surface.faces);
    const neighbors = faces(surface.adjacent);
    const depthChanges = new THREE.Box2();
    for (const object of [...supports, ...neighbors]) depthChanges.union(projection.bounds(object));
    if (surface.occluder?.layers.test(camera.layers))
      depthChanges.union(projection.bounds(surface.occluder));
    const entry = { surface, bounds, depthChanges, supports, neighbors };
    // Preserve the original draw order for overlapping surfaces, including a
    // depth tie. Independent surfaces may join any earlier compatible batch.
    let index = batches.length;
    while (index > 0 && !batches[index - 1].some((other) => bounds.intersectsBox(other.bounds)))
      index--;
    while (index < batches.length && batches[index].some((other) => conflicts(entry, other)))
      index++;
    batches[index] ??= [];
    batches[index].push(entry);
  }
  return {
    batches: batches.map(
      (previews): PreviewBatch => ({
        previews,
        distantBodies: bodies
          .filter(({ bounds }) => !previews.some((preview) => preview.bounds.intersectsBox(bounds)))
          .map(({ object }) => object),
      }),
    ),
    offsets,
    depthFaces,
  };
}

function conflicts(a: ProjectedPreview, b: ProjectedPreview): boolean {
  // Copies share one material. Different end planes or context opacity need separate draws.
  if (
    a.surface.mesh.material === b.surface.mesh.material &&
    (a.surface.clipPlanes?.length || a.surface.opacity !== b.surface.opacity)
  )
    return true;
  return (
    a.bounds.intersectsBox(b.bounds) ||
    a.bounds.intersectsBox(b.depthChanges) ||
    b.bounds.intersectsBox(a.depthChanges)
  );
}

class PreviewProjection {
  private readonly view = new THREE.Matrix4();
  private readonly transform = new THREE.Matrix4();
  private readonly corner = new THREE.Vector3();
  private readonly point = new THREE.Vector2();
  private readonly viewport = new THREE.Box2(new THREE.Vector2(-1, -1), new THREE.Vector2(1, 1));
  private readonly padding: THREE.Vector2;
  private readonly cached = new Map<THREE.Object3D, THREE.Box2>();

  constructor(
    private readonly camera: THREE.Camera,
    size: THREE.Vector2,
  ) {
    // The main scene pass has already updated these world transforms.
    this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    // Include edge samples when a preview and another surface meet within a pixel.
    this.padding = new THREE.Vector2(2 / size.x, 2 / size.y);
  }

  bounds(object: THREE.Object3D): THREE.Box2 {
    const cached = this.cached.get(object);
    if (cached) return cached;
    const bounds = this.meshBounds(object);
    this.cached.set(object, bounds);
    return bounds;
  }

  private meshBounds(object: THREE.Object3D): THREE.Box2 {
    if (!(object instanceof THREE.Mesh)) return this.viewport;
    const geometry: THREE.BufferGeometry = object.geometry;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    return geometry.boundingBox
      ? this.project(geometry.boundingBox, object.matrixWorld)
      : this.viewport;
  }

  project(box: THREE.Box3, world: THREE.Matrix4): THREE.Box2 {
    if (!(this.camera instanceof THREE.OrthographicCamera)) return this.viewport;
    if (box.isEmpty()) return new THREE.Box2();
    this.transform.multiplyMatrices(this.view, world);
    const projected = new THREE.Box2();
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const corner = this.corner.set(x, y, z).applyMatrix4(this.transform);
          projected.expandByPoint(this.point.set(corner.x, corner.y));
        }
    if (!Number.isFinite(projected.min.x + projected.min.y + projected.max.x + projected.max.y))
      return this.viewport;
    projected.min.sub(this.padding);
    projected.max.add(this.padding);
    return projected.intersect(this.viewport);
  }
}
