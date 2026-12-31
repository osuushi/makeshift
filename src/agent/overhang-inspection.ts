import { calculationTimeoutMs } from "../model/calculation-limits.js";
import { resolvePlacements } from "../model/smart-object.js";
import type { SketchEditor } from "../sketch/editor.js";
import { toolCatalog } from "../tools/catalog.js";
import { inspectionView } from "./inspection-view.js";
import { type OverhangOptions, type OverhangReport, overhangOptions } from "./overhangs.js";

interface WorkerResult {
  report: OverhangReport;
  bytes: ArrayBuffer;
  width: number;
  height: number;
}

function targets(editor: SketchEditor, { ids }: OverhangOptions) {
  const { store } = editor;
  const data = store.acceptedData;
  const selected = ids && new Set(ids);
  const include = ({ id }: { id: string }) =>
    selected ? selected.has(id) : editor.bodiesVisible && editor.visibility.visible(id);
  const bodies = (data.bodies ?? []).filter(include).map((b) => b.id);
  const roots = (data.smartObjects ?? []).filter(include);
  if (selected && selected.size !== bodies.length + roots.length)
    throw new Error("Unknown body or smart object ID on the current bench.");

  // Linked copies get temporary IDs during export. Report the original placement instead.
  const displays = new Map(store.linkedBenches?.map(({ id, display }) => [id, display]));
  const labels = [...bodies];
  for (const placement of resolvePlacements(roots, (id) => displays.get(id)))
    for (const _body of displays.get(placement.source)?.bodies ?? []) labels.push(placement.root);
  if (!labels.length) throw new Error("Show a solid or provide a body or smart object ID.");
  return { bodies, roots: roots.map((root) => root.id), labels };
}

export async function inspectOverhangs(editor: SketchEditor, input: unknown, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const options = overhangOptions(input);
  if (
    editor.store.profileEdit ||
    toolCatalog(editor).switching ||
    document.querySelector("dialog[open]")
  )
    throw new Error("Finish or cancel the current operation before finding overhangs.");
  const view = inspectionView(editor, false);
  const { store } = editor;
  const accepted = store.acceptedData;
  const { bodies, roots, labels } = targets(editor, options);
  const sources = store.decoratorSources;
  const linkedSources = store.linkedDecoratorSources;
  const snapshot = await store.exportGeometry(bodies, roots);
  signal?.throwIfAborted();
  const worker = new Worker(new URL("../model/export-worker.ts", import.meta.url), {
    type: "module",
  });
  let cancel: (() => void) | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const { report, bytes, width, height } = await new Promise<WorkerResult>((resolve, reject) => {
      cancel = () => reject(new Error("Overhang inspection cancelled."));
      signal?.addEventListener("abort", cancel, { once: true });
      worker.onmessage = ({ data }) => (data.error ? reject(new Error(data.error)) : resolve(data));
      worker.onerror = () => reject(new Error("Unable to inspect overhangs."));
      timeout = setTimeout(
        () => reject(new Error("Overhang inspection timed out.")),
        calculationTimeoutMs,
      );
      worker.postMessage({
        document: snapshot,
        sources,
        linkedSources,
        format: "overhangs",
        options,
        labels,
      });
    });
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read the overhang image."));
      reader.readAsDataURL(new Blob([bytes], { type: "image/png" }));
    });
    signal?.throwIfAborted();
    if (accepted !== store.acceptedData || editor.candidate)
      throw new Error("The drawing changed during inspection. Run the command again.");
    return { ...view, overhangs: report, image: { data, width, height } };
  } finally {
    clearTimeout(timeout);
    if (cancel) signal?.removeEventListener("abort", cancel);
    worker.terminate();
  }
}
