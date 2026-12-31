import { withGearColors } from "../decorators/gear-colors.js";
import type { EnabledDefinition } from "../decorators/javascript-hooks.js";
import type { DisplayDocument } from "../model/display-document.js";
import type { SketchEditor } from "../sketch/editor.js";
import { linkedId, type SceneItem, sceneItems } from "./scene-items.js";

export type PreviewPlacements = ReadonlyMap<string, readonly SceneItem[]>;

/** One local-space preview per source. Only the scene copies it to the visible placements. */
export function decoratorPreviewInput(editor: SketchEditor) {
  const { store, display } = editor;
  const placements = new Map<string, SceneItem[]>();
  const local = { document: display, sources: store.decoratorSources, placements };
  if (!store.linkedBenches?.length) return local;
  const benches = new Map(store.linkedBenches.map((b) => [b.id, b]));
  benches.set(store.editingBench, {
    id: store.editingBench,
    display: store.data,
    decoratorSources: store.decoratorSources,
  });
  const items = sceneItems(editor, (id) => benches.get(id)?.display);
  const sources: EnabledDefinition[] = [...store.decoratorSources];
  const bodies = [...(display.bodies ?? [])];
  const decorators = [...(display.decorators ?? [])];
  const definitions = [...(display.decoratorDefinitions ?? [])];
  const seen = new Map<string, SceneItem[]>();
  for (const item of items) {
    const bench = benches.get(item.source);
    if (!bench?.display.decorators?.length) continue;
    const copies = seen.get(item.source);
    if (copies) {
      copies.push(item);
      continue;
    }
    const group = [item];
    seen.set(item.source, group);
    const id = (value: string) => linkedId(item.source, value);
    const decorated = new Set(bench.display.decorators.flatMap((d) => d.faces.map((f) => f.body)));
    for (const body of bench.display.bodies ?? []) {
      if (!decorated.has(body.id)) continue;
      bodies.push({ ...body, id: id(body.id) });
      placements.set(id(body.id), group);
    }
    for (const definition of bench.display.decoratorDefinitions ?? [])
      definitions.push({ ...definition, id: id(definition.id) });
    for (const source of bench.decoratorSources ?? [])
      sources.push({ ...source, id: id(source.id) });
    for (const d of withGearColors(bench.display.decorators)) {
      decorators.push({
        ...d,
        id: id(d.id),
        gearGroup: d.gearGroup && id(d.gearGroup),
        definition: d.definition.startsWith("freac.") ? d.definition : id(d.definition),
        faces: d.faces.map((f) => ({ ...f, body: id(f.body) })),
      });
    }
  }
  if (!seen.size) return local;
  const document: DisplayDocument = {
    ...display,
    bodies,
    decorators,
    decoratorDefinitions: definitions,
  };
  return { document, sources, placements };
}
