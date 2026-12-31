import type { BenchEdit } from "../model/benches.js";
import { validName } from "../security/text.js";
import { toolCatalog } from "../tools/catalog.js";
import { benchEditReason, runBenchEdit } from "./bench-actions.js";
import { BenchMenu, benchDeleteButton } from "./bench-menu.js";
import { BenchTabDrag } from "./bench-tab-drag.js";
import type { SketchEditor } from "./editor.js";
import { sketchIcon } from "./sketch-icons.js";
import "./bench-tabs.css";

interface TabControls {
  group: HTMLDivElement;
  button: HTMLButtonElement;
  remove: HTMLButtonElement;
}

export class BenchTabs {
  private strip = document.createElement("div");
  private tabs = document.createElement("div");
  private add = document.createElement("button");
  private menu: BenchMenu;
  private controls = new Map<string, TabControls>();
  private drag: BenchTabDrag;
  private tools: (() => void)[];

  constructor(
    private editor: SketchEditor,
    toolbar: HTMLElement,
  ) {
    this.strip.className = "bench-strip";
    this.tabs.className = "bench-tabs";
    this.tabs.setAttribute("role", "tablist");
    this.tabs.setAttribute("aria-label", "Benches");
    this.tabs.onkeydown = this.keydown;
    this.drag = new BenchTabDrag(editor, this.tabs, (id, beforeId) =>
      this.apply({ action: "reorder", id, beforeId }),
    );
    this.tabs.onwheel = (event) => {
      if (event.deltaX || event.shiftKey || event.ctrlKey || !event.deltaY) return;
      const previous = this.tabs.scrollLeft;
      this.tabs.scrollLeft +=
        event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1);
      if (this.tabs.scrollLeft !== previous) event.preventDefault();
    };
    this.add.type = "button";
    this.add.className = "bench-add";
    this.add.setAttribute("aria-label", "New bench");
    this.add.append(sketchIcon("add"));
    this.add.onclick = () => this.apply({ action: "create" });
    this.menu = new BenchMenu(editor, (edit) => this.apply(edit));
    this.strip.append(this.tabs, this.add, this.menu.button, this.menu.panel);
    toolbar.insertBefore(this.strip, toolbar.querySelector(".toolbar-preferences"));

    const catalog = toolCatalog(editor);
    this.tools = [
      catalog.register({
        id: "new-bench",
        label: "New bench",
        category: "Document & Edit",
        finishEdit: false,
        reason: this.unavailable,
        run: () => this.request({ action: "create" }),
      }),
      catalog.register({
        id: "rename-bench",
        label: "Rename bench",
        category: "Document & Edit",
        finishEdit: false,
        reason: this.unavailable,
        run: () => this.rename(editor.store.activeBench),
      }),
    ];
    editor.world.changed.add(this.update);
    this.update();
  }

  dispose(): void {
    for (const dispose of this.tools) dispose();
    this.editor.world.changed.delete(this.update);
    this.drag.cancel();
    this.menu.panel.hidePopover();
    this.strip.remove();
  }

  private unavailable = () => benchEditReason(this.editor);

  private focus(id = this.editor.store.activeBench): void {
    const tab = this.controls.get(id);
    tab?.button.focus({ preventScroll: true });
    tab?.group.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  private apply(edit: BenchEdit): void {
    if (this.unavailable()) return;
    if (
      edit.action === "switch" &&
      edit.id === this.editor.store.activeBench &&
      !this.editor.store.benchFocus.inline.length
    ) {
      this.focus();
      return;
    }
    void runBenchEdit(this.editor, edit).then((changed) => {
      if (!changed) return;
      if (edit.action === "reorder" && this.menu.panel.matches(":popover-open")) {
        this.controls
          .get(this.editor.store.activeBench)
          ?.group.scrollIntoView({ block: "nearest", inline: "nearest" });
      } else {
        this.focus(edit.action === "rename" || edit.action === "reorder" ? edit.id : undefined);
      }
    });
  }

  private async request(edit: BenchEdit): Promise<boolean> {
    if (this.unavailable()) return false;
    const changed = await this.editor.store.request({ kind: "bench", edit });
    if (changed) this.focus(edit.action === "rename" ? edit.id : undefined);
    return changed;
  }

  private rename(id: string): void {
    if (this.unavailable() || this.tabs.querySelector("input")) return;
    const button = this.controls.get(id)?.button;
    if (!button) return;
    const input = document.createElement("input");
    input.className = "bench-name";
    input.setAttribute("aria-label", "Bench name");
    input.maxLength = 192;
    input.value = button.textContent ?? "";
    button.hidden = true;
    button.after(input);
    const finish = (save: boolean) => {
      if (!input.isConnected) return;
      const name = input.value.trim();
      if (save && !validName(name)) {
        input.setCustomValidity("Use up to 96 printable characters.");
        input.reportValidity();
        return;
      }
      input.onblur = null;
      input.remove();
      button.hidden = false;
      if (save && name !== button.textContent) this.apply({ action: "rename", id, name });
      else this.focus(id);
    };
    input.onblur = () => {
      input.remove();
      button.hidden = false;
    };
    input.oninput = () => input.setCustomValidity("");
    input.onkeydown = (event) => {
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      finish(event.key === "Enter");
    };
    input.focus();
    input.select();
  }

  private makeTab(id: string): TabControls {
    const group = document.createElement("div");
    group.className = "bench-tab";
    group.dataset.bench = id;
    group.setAttribute("role", "presentation");
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", "world");
    button.onclick = () => this.apply({ action: "switch", id });
    button.ondblclick = () => this.rename(id);
    const remove = benchDeleteButton(() => this.apply({ action: "delete", id }));
    group.append(button, remove);
    const tab = { group, button, remove };
    this.controls.set(id, tab);
    return tab;
  }

  private update = (): void => {
    const current = this.editor.store.activeBench;
    const visible = this.editor.store.benchTabs;
    const reason = toolCatalog(this.editor).switching ? "Switching tools…" : this.unavailable();
    const ids = new Set(visible.map(({ id }) => id));
    let refocus = false;
    for (const [id, { group }] of this.controls) {
      if (ids.has(id)) continue;
      if (group.contains(document.activeElement)) refocus = true;
      group.remove();
      this.controls.delete(id);
    }
    for (const [index, { id, name }] of visible.entries()) {
      const { group, button, remove } = this.controls.get(id) ?? this.makeTab(id);
      const position = this.tabs.children.item(index);
      if (position !== group) this.tabs.insertBefore(group, position);
      if (button.textContent !== name) button.textContent = name;
      button.title = reason ?? `${name} · Drag to reorder · Double-click or press F2 to rename`;
      if (id === current && button.getAttribute("aria-selected") !== "true") {
        if (this.tabs.contains(document.activeElement)) refocus = true;
        group.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
      button.setAttribute("aria-selected", String(id === current));
      button.tabIndex = id === current ? 0 : -1;
      button.setAttribute("aria-disabled", String(reason !== null));
      remove.hidden = visible.length === 1;
      remove.setAttribute("aria-label", `Delete bench “${name}”`);
      remove.title = reason ?? `Delete bench “${name}”`;
      remove.setAttribute("aria-disabled", String(reason !== null));
    }
    if (refocus) this.focus();
    this.add.setAttribute("aria-disabled", String(reason !== null));
    this.add.title = reason ?? "New bench";
    this.menu.update(reason);
  };

  private keydown = (event: KeyboardEvent): void => {
    const visible = this.editor.store.benchTabs;
    const current = visible.findIndex(({ id }) => this.controls.get(id)?.button === event.target);
    if (current < 0) return;
    let index: number;
    switch (event.key) {
      case "Home":
        index = 0;
        break;
      case "End":
        index = visible.length - 1;
        break;
      case "ArrowLeft":
        index = (current + visible.length - 1) % visible.length;
        break;
      case "ArrowRight":
        index = (current + 1) % visible.length;
        break;
      case "F2":
        event.preventDefault();
        event.stopPropagation();
        this.rename(visible[current].id);
        return;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.apply({ action: "switch", id: visible[index].id });
  };
}
