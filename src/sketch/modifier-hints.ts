import type { Drag } from "./drag-state.js";
import type { SketchEditor } from "./editor.js";
import { onModelKeydown } from "./model-keys.js";
import { fineGridChanges } from "./modifier-pointer.js";
import { sketchSnapStep } from "./snapping.js";

type Mode = Drag["mode"] | undefined;
type Held = Pick<KeyboardEvent, "altKey" | "shiftKey" | "ctrlKey" | "metaKey">;
const released: Held = { altKey: false, shiftKey: false, ctrlKey: false, metaKey: false };

function optionHint(editor: SketchEditor, mode: Mode): string {
  const kind = editor.interactions.current?.kind;
  if (kind === "scale") return "About anchor";
  if (kind === "extrude") return "Symmetric";
  if (kind === "bezier") return "Break tangency";
  if (kind === "body-move" || mode === "move" || mode === "rotate") return "Copy";
  if (editor.tool === "trim") return "Brush";
  if (editor.tool === "pen") return "Corner";
  if (
    mode === "resize" ||
    (!mode && ["rectangle", "line"].includes(editor.tool)) ||
    mode === "createRectangle" ||
    mode === "createLine"
  )
    return "Centered";
  return "";
}

function shiftHint(editor: SketchEditor, mode: Mode): string {
  const kind = editor.interactions.current?.kind;
  if (kind === "scale") return "Uniform";
  if (kind === "bezier" || editor.tool === "pen") return "45°";
  if (mode === "rotate") return "Fine angle";
  if (mode === "box") return "Add";
  if (editor.world.active && editor.tool !== "trim" && (mode || editor.tool !== "select"))
    return "Ignore geometry";
  return "";
}

function hints(editor: SketchEditor, mode: Mode, held: Held, mac: boolean) {
  const items: [string, string][] = [];
  const orbit = editor.world.orbit.active || (held.metaKey && editor.world.canNavigate());
  if (held.metaKey) items.push([mac ? "Cmd" : "Meta", orbit && !held.altKey ? "Orbit" : ""]);
  if (held.ctrlKey)
    items.push(["Ctrl", !mode && editor.tool === "select" && !orbit ? "Toggle selection" : ""]);
  if (held.altKey) items.push([mac ? "Option" : "Alt", orbit ? "Roll" : optionHint(editor, mode)]);
  if (held.shiftKey) items.push(["Shift", orbit ? "" : shiftHint(editor, mode)]);
  if (editor.fineGrid) {
    const active = !orbit && mode !== "rotate" && mode !== "box";
    const step = sketchSnapStep(editor);
    const hint = step ? `Fine grid · ${Number(step.toPrecision(12))} mm` : "Free";
    items.push(["Space", active ? hint : ""]);
  }
  return items;
}

/** Viewport feedback follows the active gesture, without touching the document or camera. */
export function installModifierHints(
  editor: SketchEditor,
  dragMode: () => Mode,
  signal: AbortSignal,
): void {
  const root = document.createElement("div");
  root.className = "modifier-hints";
  editor.world.overlay.append(root);
  const mac = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
  let held = released;
  let previous = "";
  const render = () => {
    if (held === released && !editor.fineGrid && !previous) return;
    const items = hints(editor, dragMode(), held, mac);
    const signature = items.join("|");
    if (previous === signature) return;
    previous = signature;
    root.replaceChildren(
      ...items.map(([key, action]) => {
        const item = document.createElement("span");
        const cap = document.createElement("kbd");
        cap.textContent = key;
        item.append(cap);
        if (action) item.append(action);
        return item;
      }),
    );
  };
  trackKeys(editor, signal, (keys) => {
    held = keys;
    render();
  });
  editor.world.changed.add(render);
  signal.addEventListener("abort", () => {
    editor.world.changed.delete(render);
    root.remove();
  });
}

function trackKeys(editor: SketchEditor, signal: AbortSignal, show: (held: Held) => void): void {
  const options = { capture: true, signal };
  let tracking = false;
  const space = (event: KeyboardEvent) => event.code === "Space" || event.key === " ";
  const update = ({ altKey, shiftKey, metaKey, ctrlKey }: KeyboardEvent) => {
    tracking = altKey || shiftKey || metaKey || ctrlKey || editor.fineGrid;
    show(tracking ? { altKey, shiftKey, metaKey, ctrlKey } : released);
  };
  onModelKeydown((event) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (event.repeat) {
      if (editor.fineGrid && space(event)) event.preventDefault();
      return;
    }
    if (
      event.target instanceof Element &&
      event.target.closest("input, textarea, select, [contenteditable], [role=textbox]")
    )
      return;
    if (space(event)) {
      if (!editor.world.active || editor.tool === "trim" || event.metaKey || event.ctrlKey) return;
      if (event.target instanceof Element && event.target.closest("button, [role=button]")) return;
      const kind = editor.interactions.current?.kind;
      if (kind && !["pointer", "bezier", "pen"].includes(kind)) return;
      event.preventDefault();
      editor.fineGrid = true;
      fineGridChanges.add(event);
    } else if (!["Shift", "Alt", "Meta", "Control"].includes(event.key)) return;
    update(event);
  }, options);
  window.addEventListener(
    "keyup",
    (event) => {
      if (!tracking) return;
      if (space(event) && editor.fineGrid) {
        editor.fineGrid = false;
        fineGridChanges.add(event);
      } else if (!["Shift", "Alt", "Meta", "Control"].includes(event.key)) return;
      update(event);
    },
    options,
  );
  window.addEventListener(
    "blur",
    () => {
      tracking = false;
      editor.fineGrid = false;
      if (editor.snap?.label === "Fine grid") {
        editor.snap = null;
        editor.world.requestDraw();
      }
      show(released);
    },
    { signal },
  );
}
