import type { Drawing } from "../model/benches.js";
import type { ExportSnapshot, LinkedExport } from "../model/export-snapshot.js";
import { resolvePlacements } from "../model/smart-object.js";
import { newId, type SketchDocument } from "../sketch/document.js";
import { selected } from "./convert-smart-selection.js";
import { exportGeometry } from "./export-geometry.js";
import { placeBodies } from "./materialize-smart-objects.js";
import type { SolidCalculator } from "./solid-calculator.js";

export async function exportSmartObjects(
  document: SketchDocument,
  ids: readonly string[],
  drawing: Drawing,
  kernel: SolidCalculator,
  exact = false,
): Promise<ExportSnapshot> {
  const roots = selected(document.smartObjects ?? [], ids);
  const sources = new Map(drawing.benches.map(({ id, document }) => [id, document]));
  const bodies = [...(document.bodies ?? [])];
  const bodyAppearances = [...(document.bodyAppearances ?? [])];
  const links = new Map<string, LinkedExport>();
  for (const placement of resolvePlacements(roots, (id) => sources.get(id))) {
    const bench = placement.source;
    const source = sources.get(bench);
    if (!source) throw new Error("The smart object's source bench is missing");
    let link = links.get(bench);
    if (!exact && !link && source.decorators?.length) {
      const decorated = source.decorators.flatMap((d) => d.faces.map((f) => f.body));
      link = { bench, document: await exportGeometry(source, kernel, decorated), copies: [] };
      links.set(bench, link);
    }
    for (const body of await placeBodies(source, placement.transform, kernel)) {
      const id = newId();
      bodies.push({ ...body, id });
      if (link?.document.bodies?.some((b) => b.id === body.id))
        link.copies.push({ source: body.id, target: id, transform: placement.transform });
      const style = source.bodyAppearances?.find((appearance) => appearance.body === body.id);
      if (style) bodyAppearances.push({ ...style, body: id });
    }
  }
  return { ...document, bodies, bodyAppearances, linkedExports: [...links.values()] };
}
