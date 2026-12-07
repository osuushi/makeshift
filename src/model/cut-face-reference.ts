import type { SketchEditor } from "../sketch/editor.js";
import type { PlaneFrame, Point } from "../sketch/planes.js";
import type { BodyGeometry } from "./body.js";
import { pickFace } from "./body-picking.js";
import type { PlaneCut } from "./plane-cut.js";
import { pickPlaneInterior } from "./plane-interior-pick.js";

export interface CutFacePicker {
  accepts: (surface: NonNullable<PlaneCut["surface"]>) => boolean;
  choose: (surface: NonNullable<PlaneCut["surface"]>) => void;
}

const acceptedFaceIds = new WeakMap<BodyGeometry, ReadonlySet<string>>();
export function hasCutFace(body: BodyGeometry | undefined, id: string): boolean {
  if (!body) return false;
  let ids = acceptedFaceIds.get(body);
  if (!ids) {
    ids = new Set(body.faces.map((face) => face.id));
    acceptedFaceIds.set(body, ids);
  }
  return ids.has(id);
}

/** Use the picker's reference filters on the same faces the viewport draws. */
export function cutReferenceEdges(
  body: BodyGeometry,
  accepted: BodyGeometry | undefined,
  acceptsPlane: (frame: PlaneFrame) => boolean,
): ReadonlySet<string> {
  const edges = new Set<string>();
  for (const face of body.faces)
    if (face.plane ? acceptsPlane(face.plane) : hasCutFace(accepted, face.id))
      for (const edge of face.edges) edges.add(edge);
  return edges;
}

/** Curved reference faces compete with plane patches at their actual visible depth. */
export function pickCutReference(
  editor: SketchEditor,
  screen: Point,
  accepts: (frame: PlaneFrame) => boolean,
  faces?: CutFacePicker,
) {
  if (!faces) return pickPlaneInterior(editor, screen, accepts);
  const hit = pickFace(editor, screen);
  const plane = pickPlaneInterior(editor, screen, accepts, hit ?? null);
  const face =
    hit &&
    editor.display.bodies
      ?.find((body) => body.id === hit.body)
      ?.faces.find((face) => face.id === hit.face);
  if (!hit || !face || face.plane || !faces.accepts(hit)) return plane;
  return !plane || plane.source.kind === "world-plane" || hit.depth <= plane.depth + 1e-5
    ? { surface: { body: hit.body, face: hit.face }, vertices: face.vertices, depth: hit.depth }
    : plane;
}
