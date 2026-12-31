import { Matrix4 } from "three";
import type { SketchDocument } from "../sketch/document.js";
import type { Vector } from "../sketch/planes.js";
import { type Affine, affinePoint } from "./affine.js";
import { type ExportMesh, validateMesh } from "./export-mesh.js";

/** Only the export query carries these refined sources alongside the placed exact solids. */
export interface LinkedExport {
  bench: string;
  document: SketchDocument;
  copies: { source: string; target: string; transform: Affine }[];
}
export interface ExportSnapshot extends SketchDocument {
  linkedExports?: LinkedExport[];
}

export function decoratedBodyIds(snapshot: ExportSnapshot) {
  const ids = new Set(snapshot.decorators?.flatMap((d) => d.faces.map((f) => f.body)));
  for (const link of snapshot.linkedExports ?? [])
    for (const copy of link.copies) ids.add(copy.target);
  return ids;
}

function placeMesh(mesh: ExportMesh, transform: Affine): ExportMesh {
  const mirrored = new Matrix4().set(...transform, 0, 0, 0, 1).determinant() < 0;
  const result = {
    ...mesh,
    vertices: mesh.vertices.map((p) => affinePoint(transform, p as Vector)),
    triangles: mirrored ? mesh.triangles.map(([a, b, c]) => [a, c, b]) : mesh.triangles,
  };
  validateMesh(result);
  return result;
}

/** Decorate once in source coordinates, then place the finished mesh, including any shear. */
export async function exportSnapshotMeshes(
  snapshot: ExportSnapshot,
  generate: (doc: SketchDocument, bench?: string) => Promise<ExportMesh[]>,
): Promise<ExportMesh[]> {
  if (!snapshot.linkedExports?.length) return generate(snapshot);
  const placed = new Map<string, ExportMesh>();
  for (const { document, bench, copies } of snapshot.linkedExports) {
    const meshes = await generate(document, bench);
    const byBody = new Map(document.bodies?.map((body, i) => [body.id, meshes[i]]));
    for (const { source, target, transform } of copies) {
      const mesh = byBody.get(source);
      if (!mesh) throw new Error("Missing decorated smart object mesh");
      placed.set(target, placeMesh(mesh, transform));
    }
  }
  const bodies = snapshot.bodies ?? [];
  const remaining = bodies.filter(({ id }) => !placed.has(id));
  const local = remaining.length ? await generate({ ...snapshot, bodies: remaining }) : [];
  let index = 0;
  return bodies.map(({ id }) => placed.get(id) ?? local[index++]);
}
