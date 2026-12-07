import { setEntityVisibility } from "../model/entity-visibility-action.js";
import type { SketchEditor } from "../sketch/editor.js";
import { toolCatalog } from "../tools/catalog.js";
import type { VisibilityCommand, VisibilityResult } from "./inspection-protocol.js";

export function changeAgentVisibility(editor: SketchEditor, input: unknown): VisibilityResult {
  if (
    editor.blocked ||
    editor.store.profileEdit ||
    editor.candidate ||
    editor.isDragging ||
    editor.interactions.current ||
    editor.world.cameraTransitioning ||
    toolCatalog(editor).switching ||
    document.querySelector("dialog[open]")
  )
    throw new Error("Finish or cancel the current operation before changing visibility.");

  const command = input as Partial<VisibilityCommand> | null | undefined;
  if (
    (command?.action !== "hide" && command?.action !== "show") ||
    !Array.isArray(command.ids) ||
    command.ids.length === 0 ||
    command.ids.some((id) => typeof id !== "string" || !id.trim())
  )
    throw new Error("Supply hide or show and at least one sketch or body ID.");

  const data = editor.store.acceptedData;
  const entities = new Set([...data.sketches, ...(data.bodies ?? [])].map(({ id }) => id));
  const ids = new Set(command.ids);
  for (const id of ids) {
    if (!entities.has(id)) throw new Error(`Unknown sketch or body ID: ${id}`);
  }

  const visible = command.action === "show";
  setEntityVisibility(editor, ids, visible);
  return { entities: [...ids].map((id) => ({ id, visible })) };
}
