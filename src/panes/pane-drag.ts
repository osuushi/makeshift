import type { DockColumn } from "./column.js";
import { gesture } from "./gesture.js";
import type { Place, Side } from "./layout.js";
import { floatingWidth, type Pane, paintPane } from "./pane.js";

interface DockTarget {
  column: DockColumn;
  bounds: DOMRect;
  closed: boolean;
}

function target(docks: DockColumn[], event: PointerEvent): DockTarget | null {
  for (const column of docks) {
    const closed = column.root.classList.contains("closed");
    const area = closed ? column.root.querySelector(".pane-tab") : column.root;
    if (!area) continue;
    const bounds = area.getBoundingClientRect();
    if (
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom
    )
      return { column, bounds, closed };
  }
  return null;
}

function slot(column: DockColumn, panes: Pane[], moving: Pane, event: PointerEvent) {
  const available = panes.filter((pane) => pane !== moving && !pane.root.hidden);
  const next = available.find(({ root }) => {
    const rect = root.getBoundingClientRect();
    return event.clientY < rect.top + rect.height / 2;
  });
  const stack = column.stack.getBoundingClientRect();
  const y =
    next?.root.getBoundingClientRect().top ??
    available.at(-1)?.root.getBoundingClientRect().bottom ??
    stack.top;
  return { before: next?.root, y: Math.min(stack.bottom - 2, Math.max(stack.top + 2, y)) };
}

function dockFeedback(pane: Pane, items: (side: Side) => Pane[]) {
  const label = document.createElement("div");
  label.className = "pane-drag-label";
  label.textContent = pane.options.title;
  const marker = document.createElement("div");
  marker.className = "pane-drop-marker";
  return {
    show({ column, bounds, closed }: DockTarget, event: PointerEvent) {
      if (!label.isConnected) document.body.append(label, marker);
      label.style.left = `${event.clientX + 10}px`;
      label.style.top = `${event.clientY + 10}px`;
      const top = closed ? bounds.top + 1 : slot(column, items(column.side), pane, event).y - 2;
      marker.classList.toggle("tab", closed);
      marker.style.left = `${bounds.left + (closed ? 1 : 3)}px`;
      marker.style.width = `${bounds.width - (closed ? 2 : 6)}px`;
      marker.style.top = `${top}px`;
      marker.style.height = `${closed ? bounds.height - 2 : 4}px`;
    },
    hide() {
      label.remove();
      marker.remove();
    },
  };
}

function grabPosition(pane: Pane, app: HTMLElement, down: PointerEvent) {
  const rect = pane.root.getBoundingClientRect();
  // A wide dock can put the original grab point beyond the floating title.
  const inset = rect.right - pane.title.getBoundingClientRect().right;
  const x = Math.min(down.clientX - rect.left, floatingWidth(pane, app) - inset - 2);
  const y = down.clientY - rect.top;
  return (event: PointerEvent) => {
    const area = app.getBoundingClientRect();
    return { x: event.clientX - area.left - x, y: event.clientY - area.top - y };
  };
}

export function bindPaneDrag(
  app: HTMLElement,
  pane: Pane,
  columns: Record<Side, DockColumn>,
  items: (side: Side) => Pane[],
  fold: () => void,
  dock: (place: Place, before?: Element) => void,
) {
  const docks = Object.values(columns);
  const { root, title, state } = pane;
  gesture(title, (down) => {
    const origin = root.parentElement ?? app;
    const next = root.nextElementSibling;
    const scroll = origin.scrollTop;
    const position = grabPosition(pane, app, down);
    const feedback = dockFeedback(pane, items);
    const restore = () => {
      if (!pane.dragPosition) return;
      delete pane.dragPosition;
      if (!root.isConnected) return;
      if (root.parentElement !== origin)
        origin.insertBefore(root, next?.parentElement === origin ? next : null);
      paintPane(pane, app);
      if (origin !== app) origin.scrollTop = scroll;
    };
    const clear = () => {
      feedback.hide();
      root.classList.remove("moving", "docking");
      for (const column of docks) column.root.classList.remove("pane-drop-available");
    };
    return {
      capture: origin,
      move: (_dx, _dy, event) => {
        for (const column of docks) column.root.classList.toggle("pane-drop-available", true);
        const hit = target(docks, event);
        root.classList.toggle("docking", !!hit);
        root.classList.toggle("moving", !hit);
        if (hit) {
          restore();
          feedback.show(hit, event);
          app.dispatchEvent(new Event("pane-layout"));
        } else {
          feedback.hide();
          if (root.parentElement !== app) app.append(root);
          pane.dragPosition = position(event);
          paintPane(pane, app);
        }
      },
      cancel: () => {
        clear();
        restore();
        app.dispatchEvent(new Event("pane-layout"));
      },
      end: (dragged, event) => {
        if (!dragged) return fold();
        const hit = target(docks, event);
        clear();
        if (hit) {
          restore();
          const { column, closed } = hit;
          const before = closed ? undefined : slot(column, items(column.side), pane, event).before;
          column.open();
          dock(column.side, before);
        } else {
          delete pane.dragPosition;
          Object.assign(state, position(event));
          dock("floating");
        }
      },
    };
  });
}
