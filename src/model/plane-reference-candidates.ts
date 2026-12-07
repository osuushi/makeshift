import type { SketchEditor } from "../sketch/editor.js";
import { type PlaneFrame, planes } from "../sketch/planes.js";

export const planeKey = (frame: PlaneFrame): string => JSON.stringify(frame);

export function planeCandidates(editor: SketchEditor) {
  const frames: PlaneFrame[] = Object.values(planes);
  let hasCurvedFaces = false;
  for (const { id, frame } of editor.store.data.constructionPlanes ?? [])
    if (editor.visibility.visible(id)) frames.push(frame);
  if (editor.bodiesVisible)
    for (const body of editor.store.data.bodies ?? []) {
      if (!editor.visibility.visible(body.id)) continue;
      for (const face of body.faces) {
        if (face.plane) frames.push(face.plane);
        else hasCurvedFaces = true;
      }
    }
  return { frames, hasCurvedFaces };
}
