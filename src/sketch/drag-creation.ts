import { appendCircle } from "./circle-edit.js";
import { attachmentSnap } from "./creation-links.js";
import type { Drag } from "./drag-state.js";
import type { SketchEditor } from "./editor.js";
import { rectangle } from "./geometry.js";
import { appendLine } from "./line-edit.js";
import { add } from "./point-math.js";
import { snapped } from "./snapping.js";

export function createDragGeometry(editor: SketchEditor, drag: Drag): void {
  const start = snapped(editor, drag.start, new Set(), drag.startModifiers);
  drag.startSnapped = attachmentSnap(editor.snap?.label);
  drag.start = start;
  if (editor.tool === "rectangle") {
    const created = rectangle(drag.sketch, start, add(start, { x: 1, y: 1 }));
    drag.sketch = created.sketch;
    drag.group = created.group;
    drag.mode = "createRectangle";
    drag.handle = { kind: "corner", index: 2 };
    editor.selectGroup(created.group.id);
  } else if (editor.tool === "circle") {
    const created = appendCircle(drag.sketch, start, 1);
    drag.sketch = created.sketch;
    drag.circle = created.curve.id;
    drag.mode = "createCircle";
    editor.select([created.curve.id]);
  } else {
    const created = appendLine(drag.sketch, start, add(start, { x: 1, y: 0 }));
    drag.sketch = created.sketch;
    drag.line = created.curve.id;
    drag.createBezier = editor.tool === "bezier";
    drag.mode = drag.createBezier ? "createBezier" : "createLine";
    editor.select([created.curve.id]);
  }
}
