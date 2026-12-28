import { Vector3 } from "three";
import type { ExportMesh } from "../model/export-mesh.js";

export interface OverhangOptions {
  up: number[];
  angle: number;
  ids?: string[];
}

export function overhangOptions(input: unknown): OverhangOptions {
  const { up, angle = 45, ids } = (input ?? {}) as Partial<OverhangOptions>;
  if (!Array.isArray(up) || up.length !== 3 || !up.every(Number.isFinite))
    throw new Error("Supply three finite numbers for the up vector.");
  const scale = Math.max(...up.map(Math.abs));
  if (!scale) throw new Error("The up vector must be nonzero.");
  const direction = new Vector3().fromArray(up.map((n) => n / scale)).normalize();
  if (!Number.isFinite(angle) || angle <= 0 || angle >= 90)
    throw new Error("Supply an angle strictly between 0 and 90 degrees from the buildplate.");
  if (
    ids !== undefined &&
    (!Array.isArray(ids) || !ids.length || ids.some((id) => typeof id !== "string" || !id.trim()))
  )
    throw new Error("Supply one or more body or smart object IDs.");
  return { up: direction.toArray(), angle, ids };
}

interface Region {
  id: string;
  areaMm2: number;
  min: number[];
  max: number[];
}

export interface OverhangReport {
  up: number[];
  angle: number;
  plateOffsetMm: number;
  solids: number;
  areaMm2: number;
  regionCount: number;
  largestRegions: Region[];
  note: string;
}

export const overhangNote =
  "Orange marks shallow downward surfaces above the lowest point. This slope test can flag self-supporting threads, bridges and contacts between bodies. It does not simulate slicing or predict print success.";

export function findOverhangs(meshes: ExportMesh[], ids: string[], options: OverhangOptions) {
  if (!meshes.length || meshes.length !== ids.length)
    throw new Error("Expected a solid mesh for each analyzed body.");
  const up = new Vector3().fromArray(options.up);
  const limit = Math.tan((options.angle * Math.PI) / 180);
  let plateOffsetMm = Infinity;
  const point = new Vector3();
  for (const mesh of meshes) {
    for (const vertex of mesh.vertices)
      plateOffsetMm = Math.min(plateOffsetMm, point.fromArray(vertex).dot(up));
  }
  const regions: Region[] = [];
  const surfaces = meshes.map((mesh, i) => {
    const flags = new Uint8Array(mesh.triangles.length);
    const areas = new Float64Array(mesh.triangles.length);
    const a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    mesh.triangles.forEach(([ia, ib, ic], index) => {
      a.fromArray(mesh.vertices[ia]);
      b.fromArray(mesh.vertices[ib]);
      c.fromArray(mesh.vertices[ic]);
      if (Math.max(a.dot(up), b.dot(up), c.dot(up)) <= plateOffsetMm + 1e-6) return;
      const cross = b.sub(a).cross(c.sub(a));
      const length = cross.length();
      const down = -cross.dot(up);
      // Compare tangents so even a very small positive cutoff catches flat undersides.
      if (down <= 0 || cross.cross(up).length() >= down * limit * (1 - 1e-12)) return;
      flags[index] = 1;
      areas[index] = length / 2;
    });
    collectRegions(mesh, ids[i], areas, regions);
    return { mesh, flags };
  });
  regions.sort((a, b) => b.areaMm2 - a.areaMm2);
  const report: OverhangReport = {
    up: options.up,
    angle: options.angle,
    plateOffsetMm,
    solids: meshes.length,
    areaMm2: regions.reduce((sum, region) => sum + region.areaMm2, 0),
    regionCount: regions.length,
    largestRegions: regions.slice(0, 12),
    note: overhangNote,
  };
  return { report, surfaces };
}

// Join only shared edges. Tips touching at a single vertex remain distinct.
function collectRegions(mesh: ExportMesh, id: string, areas: Float64Array, regions: Region[]) {
  const parents = new Int32Array(areas.length);
  function root(i: number) {
    while (parents[i] !== i) {
      parents[i] = parents[parents[i]];
      i = parents[i];
    }
    return i;
  }
  const edges = new Map<number, number>();
  mesh.triangles.forEach((triangle, i) => {
    if (!areas[i]) return;
    parents[i] = i;
    for (let j = 0; j < 3; j++) {
      const a = triangle[j],
        b = triangle[(j + 1) % 3];
      const key = Math.min(a, b) * mesh.vertices.length + Math.max(a, b);
      const neighbor = edges.get(key);
      if (neighbor === undefined) edges.set(key, i);
      else {
        parents[root(i)] = root(neighbor);
        edges.delete(key);
      }
    }
  });
  const groups = new Map<number, Region>();
  mesh.triangles.forEach((triangle, i) => {
    if (!areas[i]) return;
    const key = root(i);
    let group = groups.get(key);
    if (!group) {
      const point = mesh.vertices[triangle[0]];
      group = { id, areaMm2: 0, min: [...point], max: [...point] };
      groups.set(key, group);
      regions.push(group);
    }
    group.areaMm2 += areas[i];
    for (const index of triangle) {
      const point = mesh.vertices[index];
      for (let axis = 0; axis < 3; axis++) {
        group.min[axis] = Math.min(group.min[axis], point[axis]);
        group.max[axis] = Math.max(group.max[axis], point[axis]);
      }
    }
  });
}
