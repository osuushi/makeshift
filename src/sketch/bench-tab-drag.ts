import type { InteractionLease } from "./active-interaction.js";
import { benchEditReason } from "./bench-actions.js";
import type { SketchEditor } from "./editor.js";

interface Press {
  button: HTMLButtonElement;
  group: HTMLElement;
  pointer: number;
  x: number;
  y: number;
  scroll: number;
  panning: boolean;
}

/** Preview with transforms so pointer capture and the accepted DOM order stay intact. */
export class BenchTabDrag {
  private press: Press | null = null;
  private lease: InteractionLease | null = null;
  private suppressClick = false;
  private frame = 0;
  private hold = 0;

  constructor(
    private editor: SketchEditor,
    private tabs: HTMLElement,
    private commit: (id: string, beforeId: string | null) => void,
  ) {
    tabs.onpointerdown = this.down;
    tabs.onpointermove = this.move;
    tabs.onpointerup = this.up;
    tabs.onpointercancel = tabs.onlostpointercapture = (event) => {
      if (event.pointerId === this.press?.pointer) this.cancel();
    };
    const suppress = (event: MouseEvent) => {
      if (this.suppressClick && event.detail) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    tabs.addEventListener("click", suppress, true);
    tabs.addEventListener("dblclick", suppress, true);
  }

  private down = (event: PointerEvent): void => {
    if (this.press || !event.isPrimary) return;
    this.suppressClick = false;
    const button = event.target;
    if (
      event.button !== 0 ||
      !(button instanceof HTMLButtonElement) ||
      button.getAttribute("role") !== "tab" ||
      button.getAttribute("aria-disabled") === "true" ||
      !button.parentElement ||
      this.tabs.childElementCount < 2
    )
      return;
    this.press = {
      button,
      group: button.parentElement,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      scroll: this.tabs.scrollLeft,
      panning: false,
    };
    button.setPointerCapture(event.pointerId);
    // A quick swipe still scrolls crowded strips. Hold a label to lift it.
    if (event.pointerType === "touch" && this.tabs.scrollWidth > this.tabs.clientWidth)
      this.hold = window.setTimeout(this.lift, 300);
  };

  private lift = (): void => {
    const press = this.press;
    if (!press) return;
    this.suppressClick = true;
    if (!benchEditReason(this.editor))
      this.lease = this.editor.interactions.acquire("bench-reorder", this.cancel);
    if (!this.lease) {
      this.cancel();
      return;
    }
    this.lease.capture(press.button, press.pointer);
    this.tabs.classList.add("reordering");
    press.group.classList.add("dragging");
  };

  private move = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || press.pointer !== event.pointerId) return;
    if (!this.lease && !press.panning) {
      if (Math.hypot(event.clientX - press.x, event.clientY - press.y) < 6) return;
      if (this.hold) {
        clearTimeout(this.hold);
        press.panning = true;
        this.suppressClick = true;
      } else this.lift();
    }
    event.preventDefault();
    if (press.panning) this.tabs.scrollLeft = press.scroll + press.x - event.clientX;
    else if (this.lease) this.preview(press, event.clientX, event.clientY);
  };

  private preview(press: Press, x: number, y: number): string | null | undefined {
    cancelAnimationFrame(this.frame);
    const bounds = this.tabs.getBoundingClientRect();
    const inside = y >= bounds.top - 16 && y <= bounds.bottom + 16;
    const edge = Math.min(24, bounds.width / 4);
    const step = x < bounds.left + edge ? -6 : x > bounds.right - edge ? 6 : 0;
    const { group } = press;
    const limit = this.tabs.scrollWidth - this.tabs.clientWidth;
    if (
      inside &&
      ((step < 0 && this.tabs.scrollLeft > 0) || (step > 0 && this.tabs.scrollLeft < limit))
    ) {
      this.frame = requestAnimationFrame(() => {
        this.tabs.scrollLeft += step;
        this.preview(press, x, y);
      });
    }

    const left = group.offsetLeft;
    const width = group.offsetWidth;
    const dx = inside ? x - press.x + this.tabs.scrollLeft - press.scroll : 0;
    const shift = Math.max(-left, Math.min(dx, this.tabs.scrollWidth - left - width));
    group.style.transform = `translateX(${shift}px)`;
    const gap = Number.parseFloat(getComputedStyle(this.tabs).columnGap);
    let before: HTMLElement | null = null;
    for (const tab of this.tabs.querySelectorAll<HTMLElement>(".bench-tab")) {
      if (tab === group) continue;
      // Compare the moving edge with untransformed midpoints, even for unequal labels.
      const center = tab.offsetLeft + tab.offsetWidth / 2;
      const wasBefore = tab.offsetLeft < left;
      const nowBefore = center < left + shift + (wasBefore ? 0 : width);
      if (!nowBefore) before ??= tab;
      const delta = wasBefore === nowBefore ? 0 : wasBefore ? width + gap : -width - gap;
      tab.style.transform = `translateX(${delta}px)`;
    }
    return before === group.nextElementSibling ? undefined : (before?.dataset.bench ?? null);
  }

  private up = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || press.pointer !== event.pointerId) return;
    const before = this.lease ? this.preview(press, event.clientX, event.clientY) : undefined;
    const id = press.group.dataset.bench;
    this.cancel();
    if (id && before !== undefined) this.commit(id, before);
  };

  cancel = (): void => {
    const press = this.press;
    if (!press) return;
    this.press = null;
    clearTimeout(this.hold);
    this.hold = 0;
    cancelAnimationFrame(this.frame);
    if (!this.lease) return;
    this.tabs.classList.remove("reordering");
    press.group.classList.remove("dragging");
    for (const tab of this.tabs.querySelectorAll<HTMLElement>(".bench-tab"))
      tab.style.removeProperty("transform");
    this.lease.release();
    this.lease = null;
  };
}
