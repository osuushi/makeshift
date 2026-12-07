import type { Drawing } from "../model/benches.js";
import { findInspectionTarget, inspectionOverview, targetGeometry } from "./inspection-geometry.js";

export function benchInventory(drawing: Drawing, editingBench = drawing.activeBench) {
  return {
    activeBench: drawing.activeBench,
    editingBench,
    benches: drawing.benches.map(({ id, name }) => ({ id, name })),
  };
}

export function inspectBench(drawing: Drawing, benchId: string, geometryId?: string) {
  const entry = drawing.benches.find((bench) => bench.id === benchId);
  if (!entry) throw new Error("Unknown bench ID. List the drawing's benches for current IDs.");
  const { id, name, document } = entry;
  const bench = { id, name };
  if (geometryId === undefined) return { bench, ...inspectionOverview(document) };
  const target = findInspectionTarget(document, geometryId);
  return { bench, target, geometry: targetGeometry(document, target) };
}
