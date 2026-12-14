import { Vector3 } from "three";
import type { BodyGeometry } from "./body.js";
import type { ExportMesh } from "./export-mesh.js";

// Two blind pockets meeting at a corner leave a four-face line. The material
// separates into two wedges at the mouth, but joins again at the pocket floor.
const setback = 0.0005; // mm, export only
type Triangle = number[];
type Fan = Triangle[];

/** Walk the oriented link around one endpoint. Only the shared edge may branch. */
function fans(triangles: Triangle[], center: number, other: number) {
  const starts: Triangle[] = [];
  const next = new Map<number, Triangle>();
  for (const triangle of triangles) {
    const i = triangle.indexOf(center);
    const from = triangle[(i + 1) % 3];
    if (from === other) starts.push(triangle);
    else if (next.has(from)) return;
    else next.set(from, triangle);
  }
  if (starts.length !== 2) return;
  const result: Fan[] = [];
  for (const start of starts) {
    const fan = [start];
    let current = start;
    for (;;) {
      const to = current[(current.indexOf(center) + 2) % 3];
      if (to === other) break;
      const following = next.get(to);
      if (!following) return;
      next.delete(to);
      fan.push(following);
      current = following;
    }
    result.push(fan);
  }
  if (!next.size) return result;
}

function inset(vertices: number[][], fan: Fan, center: number, other: number): Vector3 | undefined {
  const origin = new Vector3(...vertices[center]);
  const relative = (index: number) => new Vector3(...vertices[index]).sub(origin);
  const axis = relative(other).normalize();
  const first = relative(fan[0][(fan[0].indexOf(center) + 2) % 3])
    .projectOnPlane(axis)
    .normalize();
  const end = fan[fan.length - 1];
  const last = relative(end[(end.indexOf(center) + 1) % 3])
    .projectOnPlane(axis)
    .normalize();
  // With outward winding the material sector runs clockwise about the edge.
  // At the floor the link instead traces the two reentrant sectors.
  if (new Vector3().crossVectors(first, last).dot(axis) >= 0) return;
  const shift = first.add(last).setLength(setback);
  for (const triangle of fan) {
    const i = triangle.indexOf(center);
    const u = relative(triangle[(i + 1) % 3]);
    const v = relative(triangle[(i + 2) % 3]);
    const normal = new Vector3().crossVectors(u, v);
    if (normal.dot(u.sub(shift).cross(v.sub(shift))) <= 0) return;
  }
  return shift;
}

function separate(mesh: ExportMesh, center: number, other: number, mouth: Fan[], floor: Fan[]) {
  // Opposite endpoints must pair the four incident triangles differently.
  // Otherwise separating just one end leaves a disconnected vertex link.
  const [first] = mouth;
  if (floor.some((fan) => fan.includes(first[0]) && fan.includes(first[first.length - 1])))
    return false;
  const [a, b] = mouth.map((fan) => inset(mesh.vertices, fan, center, other));
  if (!a || !b || a.distanceTo(b) < setback) return false;
  // Require a separating plane containing the original edge. Every triangle
  // stays on its own side, except for the common vertex at the floor.
  const origin = new Vector3(...mesh.vertices[center]);
  const normal = a.clone().sub(b);
  for (const [i, fan] of mouth.entries()) {
    for (const triangle of fan)
      for (const index of triangle) {
        if (index === center || index === other) continue;
        const offset = new Vector3(...mesh.vertices[index]).sub(origin);
        if (normal.dot(offset) * (i === 0 ? 1 : -1) <= 0) return false;
      }
  }
  const duplicate = mesh.vertices.length;
  mesh.vertices[center] = a.add(origin).toArray();
  mesh.vertices.push(b.add(origin).toArray());
  for (const triangle of mouth[1]) triangle[triangle.indexOf(center)] = duplicate;
  return true;
}

/** Runs on the private welded mesh only after validation fails. Never infer a
 * shared edge from coincident mesh coordinates alone. */
export function separatePinchedEdges(
  mesh: ExportMesh,
  body: BodyGeometry,
  lookup: (point: number[]) => number | undefined,
): ExportMesh {
  const uses = new Map<string, number>();
  for (const face of body.faces)
    for (const id of new Set(face.edges)) uses.set(id, (uses.get(id) ?? 0) + 1);
  const pairs: [number, number][] = [];
  const incident = new Map<number, Triangle[]>();
  for (const { id, curve } of body.edges) {
    if (curve?.kind !== "line" || uses.get(id) !== 4) continue;
    const a = lookup(curve.a);
    const b = lookup(curve.b);
    if (a === undefined || b === undefined || a === b) continue;
    pairs.push([a, b]);
    incident.set(a, []);
    incident.set(b, []);
  }
  if (!pairs.length) return mesh;
  for (const triangle of mesh.triangles)
    for (const vertex of triangle) incident.get(vertex)?.push(triangle);
  let changed = false;
  for (const [a, b] of pairs) {
    const first = fans(incident.get(a) ?? [], a, b);
    const second = fans(incident.get(b) ?? [], b, a);
    if (!first || !second) continue;
    if (separate(mesh, a, b, first, second) || separate(mesh, b, a, second, first)) changed = true;
  }
  // The separation is at least one setback. Keep Float32 rounding from
  // identifying the two vertices again in an unindexed STL.
  return changed ? { ...mesh, precision: setback / 2 } : mesh;
}
