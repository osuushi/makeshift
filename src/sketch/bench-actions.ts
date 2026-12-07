import type { AgentBenchEdit } from "../agent/inspection-protocol.js";
import type { BenchEdit } from "../model/benches.js";
import { toolCatalog } from "../tools/catalog.js";
import type { SketchEditor } from "./editor.js";

export function benchEditReason(editor: SketchEditor): string | null {
  return (
    editor.workspaceEntry.reason() ??
    (editor.world.navigation.dragging
      ? "Finish the current drag first"
      : editor.world.cameraTransitioning
        ? "Wait for the view to settle"
        : null)
  );
}

export function runBenchEdit(editor: SketchEditor, edit: BenchEdit): Promise<boolean> {
  return toolCatalog(editor).activate({
    finishEdit: false,
    reason: () => benchEditReason(editor),
    run: () => editor.store.request({ kind: "bench", edit }),
  });
}

export async function editAgentBench(editor: SketchEditor, edit: AgentBenchEdit): Promise<void> {
  if (edit.action === "switch" && !editor.store.benchTabs.some((bench) => bench.id === edit.id))
    throw new Error("Unknown bench ID. List the drawing's benches for current IDs.");
  const unavailable = benchEditReason(editor);
  if (unavailable) throw new Error(unavailable);
  if (document.querySelector("dialog[open]")) throw new Error("Close the current dialog first.");
  if (!(await runBenchEdit(editor, edit)))
    throw new Error(editor.message || "Could not change the bench.");
}
