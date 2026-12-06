import type { SketchEditor } from "../sketch/editor.js";
import type { ModelingTarget } from "../sketch/model-selection-state.js";

/** Apply the same display change for Entities panel and agent commands. */
export function setEntityVisibility(
  editor: SketchEditor,
  ids: ReadonlySet<string>,
  visible: boolean,
): void {
  for (const id of ids) {
    if (visible) editor.visibility.show(id);
    else editor.visibility.hide(id);
  }
  if (visible && editor.store.data.bodies?.some((body) => ids.has(body.id)))
    editor.bodiesVisible = true;
  const activeSketch = editor.world.workspace?.sketchId;
  if (!visible && activeSketch && ids.has(activeSketch)) editor.world.exit();

  const keep = (target: ModelingTarget) =>
    !ids.has(
      target.kind === "smart-object"
        ? target.instance
        : target.kind === "sketch" || target.kind === "profile"
          ? target.sketch
          : target.body,
    );
  editor.modeling.targets = editor.modeling.targets.filter(keep);
  editor.modeling.alternatives = editor.modeling.alternatives.filter(keep);
  editor.modeling.hover = null;
  editor.refresh();
}
