import type { BenchEdit, BenchTab } from "../model/benches.js";
import { BenchDrag } from "./bench-drag.js";
import type { SketchEditor } from "./editor.js";
import { sketchIcon } from "./sketch-icons.js";
import "./control-menu.css";
import "./bench-menu.css";

export function benchDeleteButton(remove: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "bench-delete";
  button.append(sketchIcon("circle-x"));
  button.onclick = remove;
  return button;
}

export class BenchMenu {
  readonly button = document.createElement("button");
  readonly panel = document.createElement("div");
  private tabs: readonly BenchTab[] = [];
  private current = "";
  private drag: BenchDrag;

  constructor(
    private editor: SketchEditor,
    private apply: (edit: BenchEdit) => void,
  ) {
    const { button, panel } = this;
    button.type = "button";
    button.className = "bench-menu-trigger";
    button.setAttribute("aria-label", "All benches");
    button.setAttribute("aria-expanded", "false");
    button.append(sketchIcon("menu"));
    panel.id = "bench-menu";
    panel.className = "control-menu bench-menu";
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", "All benches");
    panel.popover = "auto";
    button.popoverTargetElement = panel;
    button.setAttribute("aria-controls", panel.id);
    button.onclick = (event) => {
      if (button.getAttribute("aria-disabled") === "true") event.preventDefault();
    };
    this.drag = new BenchDrag(editor, panel, this.move);
    panel.onbeforetoggle = (event) => {
      const open = event.newState === "open";
      button.setAttribute("aria-expanded", String(open));
      if (!open) {
        this.drag.cancel();
        return;
      }
      this.render();
      const anchor = button.getBoundingClientRect();
      panel.style.setProperty("--bench-anchor", `${anchor.bottom}px`);
      panel.style.setProperty("--bench-edge", `${anchor.right}px`);
    };
    panel.ontoggle = () => {
      // The queued toggle can arrive after the user has started dragging a row.
      if (panel.matches(":popover-open") && !panel.contains(document.activeElement))
        this.focus(this.current);
    };
    panel.onkeydown = this.keydown;
  }

  update(reason: string | null): void {
    this.button.title = reason ?? "All benches";
    this.button.setAttribute("aria-disabled", String(!!reason));
    if (!this.panel.matches(":popover-open")) return;
    const { activeBench, benchTabs } = this.editor.store;
    if (
      this.current !== activeBench ||
      this.tabs.length !== benchTabs.length ||
      benchTabs.some(({ id, name }, i) => id !== this.tabs[i].id || name !== this.tabs[i].name)
    ) {
      const focused = document.activeElement?.closest<HTMLElement>(".bench-row")?.dataset.id;
      this.render();
      this.focus(focused ?? activeBench);
    }
  }

  private focus(id: string): void {
    const index = this.tabs.findIndex((tab) => tab.id === id);
    const row = this.panel.children.item(index);
    row?.querySelector("button")?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }

  private render(): void {
    this.drag.cancel();
    this.tabs = this.editor.store.benchTabs;
    this.current = this.editor.store.activeBench;
    this.panel.replaceChildren(...this.tabs.map(({ id, name }) => this.row(id, name)));
  }

  private row(id: string, name: string): HTMLElement {
    const row = document.createElement("div");
    row.className = "bench-row";
    row.dataset.id = id;
    const open = document.createElement("button");
    open.type = "button";
    open.className = "bench-open";
    open.setAttribute("aria-current", String(id === this.current));
    if (this.tabs.length > 1) {
      const grip = sketchIcon("grip");
      grip.classList.add("bench-grip");
      open.append(grip);
      open.title = "Drag to reorder or use Alt + Up / Down";
      open.setAttribute("aria-keyshortcuts", "Alt+ArrowUp Alt+ArrowDown");
    }
    open.append(name);
    open.onclick = () => {
      this.panel.hidePopover();
      this.apply({ action: "switch", id });
    };
    row.append(open);
    if (this.tabs.length > 1) {
      const remove = benchDeleteButton(() => {
        this.panel.hidePopover();
        this.apply({ action: "delete", id });
      });
      remove.title = `Delete bench “${name}”`;
      remove.setAttribute("aria-label", remove.title);
      row.append(remove);
    }
    return row;
  }

  private move = (from: number, to: number): void => {
    if (from === to || !this.tabs[to]) return;
    const beforeId = this.tabs[to > from ? to + 1 : to]?.id ?? null;
    this.apply({ action: "reorder", id: this.tabs[from].id, beforeId });
  };

  private keydown = (event: KeyboardEvent): void => {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const row = (event.target as Element).closest(".bench-row");
    if (!row) return;
    event.preventDefault();
    const from = [...this.panel.children].indexOf(row);
    const last = this.tabs.length - 1;
    const to =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : from + (event.key === "ArrowUp" ? -1 : 1);
    if (event.altKey) this.move(from, to);
    else this.focus(this.tabs[Math.max(0, Math.min(last, to))].id);
  };
}
