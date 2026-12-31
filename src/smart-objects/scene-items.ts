import { type Affine, composeAffine, identityAffine, inverseAffine } from "../model/affine.js";
import { type LinkedBench, resolvePlacements } from "../model/smart-object.js";
import type { SketchEditor } from "../sketch/editor.js";
export const linkedId = (source: string, id: string) => JSON.stringify([source, id]);
export interface SceneItem {
  root: string | null;
  source: string;
  transform: Affine;
  key: string;
}

export function sceneItems(
  editor: SketchEditor,
  lookup: (id: string) => LinkedBench | undefined,
): SceneItem[] {
  const store = editor.store;
  const objects = editor.display.smartObjects ?? [];
  const items: SceneItem[] = [...resolvePlacements(objects, lookup)].map((placement) => ({
    ...placement,
    key: JSON.stringify(placement.path),
  }));
  let inverse = identityAffine;
  for (const { parent, placement } of [...store.benchFocus.inline].reverse()) {
    inverse = composeAffine(inverse, inverseAffine(placement.transform));
    items.push({
      root: null,
      source: parent,
      transform: inverse,
      key: JSON.stringify([null, parent]),
    });
    const neighbors = (lookup(parent)?.smartObjects ?? []).filter(({ id }) => id !== placement.id);
    for (const item of resolvePlacements(neighbors, lookup, inverse))
      items.push({ ...item, root: null, key: JSON.stringify([null, parent, ...item.path]) });
  }
  return items;
}
