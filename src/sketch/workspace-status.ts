import { activeTransformTool } from "../model/transform-layers.js";
import type { SketchEditor } from "./editor.js";
import { sketchGridStep } from "./snapping.js";

/** Sketch and modeling hints share the same document and interaction status. */
export function installWorkspaceStatus(
  editor: SketchEditor,
  app: HTMLElement,
  body: HTMLElement,
): void {
  const status = document.createElement("div");
  status.className = "status";
  status.setAttribute("role", "status");
  const text = document.createElement("span");
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.className = "dismiss-feedback";
  dismiss.innerHTML =
    '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="m4 4 8 8m0-8-8 8"/></svg>';
  dismiss.setAttribute("aria-label", "Dismiss error");
  status.append(text, dismiss);
  body.append(status);
  const clear = (): void => {
    if (!editor.message) return;
    editor.message = "";
    editor.refresh();
  };
  dismiss.addEventListener("click", clear);
  // Capture clears the previous failure before the new action can report its own.
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (!status.contains(event.target as Node)) clear();
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (
        !["Shift", "Control", "Alt", "Meta", "Tab", " "].includes(event.key) &&
        !status.contains(event.target as Node)
      )
        clear();
    },
    true,
  );
  window.addEventListener("input", clear, true);
  editor.world.changed.add(() => {
    const error = Boolean(editor.message);
    status.classList.toggle("error-feedback", error);
    if (error) text.setAttribute("role", "alert");
    else text.removeAttribute("role");
    dismiss.hidden = !error;
    const mode = app.querySelector(".mode-label");
    if (mode)
      mode.textContent = editor.store.profileEdit
        ? "Edit Profile"
        : editor.world.active
          ? "Sketching"
          : "Modeling";
    text.textContent =
      editor.message ||
      (editor.store.slow
        ? editor.world.active
          ? "Solving sketch…"
          : "Calculating geometry…"
        : "") ||
      (editor.world.active && editor.tool === "pen"
        ? `Pen · ${sketchGridStep(editor)} mm grid ${editor.gridSnap ? "on" : "off"} · click corners / drag smooth · Shift 45° / bypass snaps · Option / Alt corner · Enter finish`
        : "") ||
      editor.notice ||
      (editor.world.active
        ? sketchStatus(editor)
        : editor.modeling.targets.length
          ? `${editor.modeling.targets.length} ${editor.modeling.targets.every((t) => t.kind === "body") ? "body" : editor.modeling.targets.every((t) => t.kind === "edge") ? "edge" : editor.modeling.targets.every((t) => t.kind === "face") ? "face" : editor.modeling.targets.every((t) => t.kind === "sketch") ? "sketch" : editor.modeling.targets.every((t) => t.kind === "profile") ? "region" : "item"} selected${editor.modeling.targets.every((t) => t.kind === "body" || t.kind === "sketch") ? " · M to move · ⌘T to transform" : ""}`
          : editor.world.selectedPlane
            ? `${editor.world.selectedPlane} plane selected · Enter to sketch`
            : editor.tool === "rectangle"
              ? "Rectangle · Choose a plane to sketch"
              : editor.tool === "trim"
                ? "Trim · Choose a plane to sketch"
                : "Choose a plane to sketch");
  });
}

function sketchStatus(editor: SketchEditor): string {
  const workspace = editor.store.profileEdit ? "Profile" : `${editor.world.active} sketch`;
  const grid = editor.gridSnap ? `${sketchGridStep(editor)} mm grid` : "Grid snap off";
  const prefix = `${workspace} · ${grid}`;
  if (editor.tool === "trim") return `${prefix} · Trim · click a span · Option-drag to brush`;
  if (editor.gridOnly) return `${prefix} · ${editor.gridSnap ? "Minor grid only" : "Free"}`;
  if (editor.snap)
    return `${prefix} · ${editor.snap.label === "Grid" ? "Visible lines" : editor.snap.label}`;
  if (editor.moveMode) return `${prefix} · ${transformHint(editor)}`;
  const space = editor.gridSnap ? "Space for minor grid only" : "Space for free placement";
  return `${prefix} · ${space} · Shift bypasses geometry snaps · Option / Alt draws/resizes about center`;
}

function transformHint(editor: SketchEditor): string {
  const mode = activeTransformTool(editor);
  if (mode === "move") return "Move · Shift ignores geometry · Option copies";
  if (mode === "rotate") return "Rotate · Shift: finer angle · Option: copy";
  if (mode === "scale") return "Scale · Shift: uniform · Option: about anchor";
  return "Transform · Shift ignores geometry, refines rotation or scales uniformly · Option copies or anchors";
}
