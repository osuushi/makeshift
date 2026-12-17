import type { InteractionLease } from "./active-interaction.js";
import type { SketchEditor } from "./editor.js";

interface Press {
  pointer: number;
  button: HTMLButtonElement;
  rows: HTMLElement[];
  from: number;
  to: number;
  start: number;
  scroll: number;
  lease?: InteractionLease;
}

/** Preview with translations so layout, focus and capture stay stable until release. */
export class BenchDrag {
  private press?: Press;
  private frame = 0;
  private suppressClick = false;

  constructor(
    private editor: SketchEditor,
    private panel: HTMLElement,
    private move: (from: number, to: number) => void,
  ) {
    panel.onpointerdown = (event) => {
      if (this.press || event.button !== 0 || !event.isPrimary) return;
      this.suppressClick = false;
      const target = event.target as Element;
      if (event.pointerType === "touch" && !target.closest(".bench-grip")) return;
      const button = target.closest<HTMLButtonElement>(".bench-open");
      if (!button || panel.children.length < 2 || editor.blocked) return;
      const rows = Array.from(panel.querySelectorAll<HTMLElement>(".bench-row"));
      const from = rows.findIndex((row) => row.contains(button));
      this.press = {
        button,
        rows,
        from,
        to: from,
        pointer: event.pointerId,
        start: event.clientY,
        scroll: panel.scrollTop,
      };
      button.setPointerCapture(event.pointerId);
    };
    panel.onpointermove = this.preview;
    panel.onpointerup = (event) => {
      const press = this.press;
      if (!press || press.pointer !== event.pointerId) return;
      if (press.lease) this.preview(event);
      this.cancel();
      if (press.lease && press.to !== press.from) this.move(press.from, press.to);
    };
    panel.onlostpointercapture = panel.onpointercancel = (event) => {
      if (this.press?.pointer === event.pointerId) this.cancel();
    };
    panel.addEventListener(
      "click",
      (event) => {
        if (!this.suppressClick || !event.detail) return;
        this.suppressClick = false;
        event.stopPropagation();
        event.preventDefault();
      },
      true,
    );
  }

  private preview = (event: PointerEvent): void => {
    const press = this.press;
    if (!press || press.pointer !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (!press.lease) {
      if (Math.abs(y - press.start) < 5) return;
      this.suppressClick = true;
      const lease = this.editor.interactions.acquire("bench-reorder", this.cancel);
      if (!lease) {
        this.cancel();
        return;
      }
      press.lease = lease;
      lease.capture(press.button, event.pointerId);
      press.button.focus({ preventScroll: true });
      press.rows[press.from].classList.add("dragging");
    }
    cancelAnimationFrame(this.frame);
    const box = this.panel.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) {
      press.to = press.from;
      this.translate(press, 0);
      return;
    }
    const step = y < box.top + 24 ? -6 : y > box.bottom - 24 ? 6 : 0;
    const previous = this.panel.scrollTop;
    this.panel.scrollTop += step;
    if (previous !== this.panel.scrollTop)
      this.frame = requestAnimationFrame(() => this.preview(event));
    const { rows } = press;
    const index = rows.findIndex(
      (row) => y < box.top + row.offsetTop - this.panel.scrollTop + row.offsetHeight,
    );
    press.to = index === -1 ? rows.length - 1 : index;
    this.translate(press, y - press.start + this.panel.scrollTop - press.scroll);
  };

  private translate({ rows, from, to }: Press, delta: number): void {
    const height = rows[from].offsetHeight;
    const last = rows[rows.length - 1];
    const top = rows[from].offsetTop;
    const bottom = last.offsetTop + last.offsetHeight;
    const offset = Math.max(rows[0].offsetTop - top, Math.min(delta, bottom - height - top));
    rows.forEach((row, i) => {
      const shift = i > from && i <= to ? -height : i < from && i >= to ? height : 0;
      row.style.transform = `translateY(${i === from ? offset : shift}px)`;
    });
  }

  cancel = (): void => {
    const press = this.press;
    if (!press) return;
    this.press = undefined;
    cancelAnimationFrame(this.frame);
    for (const row of press.rows) {
      row.classList.remove("dragging");
      row.style.removeProperty("transform");
    }
    press.lease?.release();
  };
}
