import type { Placement } from "../panes/layout.js";
import type { WorkspacePanes } from "../panes/workspace.js";
import type { PreviewLayout } from "./preview-protocol.js";

interface PreviewEvent {
  id: string;
  title: string | null;
  saved?: unknown;
}
declare global {
  interface Window {
    makeshiftPreview?: {
      layout(id: string, value: PreviewLayout | null): Promise<string | undefined>;
      save(id: string, state: Placement): Promise<void>;
      subscribe(callback: (event: PreviewEvent) => void): () => void;
    };
  }
}

const notices =
  ".calculation-progress, .decorator-preview-status, .tool-selection-step, .bug-report-panel";

/** Watch banners appearing and disappearing even when no pane changes size. */
function observeNotices(app: HTMLElement, resize: ResizeObserver, schedule: () => void) {
  for (const el of document.querySelectorAll(notices)) resize.observe(el);
  const observer = new MutationObserver((changes) => {
    for (const change of changes) {
      for (const el of change.removedNodes) {
        if (el instanceof Element && el.matches(notices)) {
          resize.unobserve(el);
          schedule();
        }
      }
      for (const el of change.addedNodes)
        if (el instanceof Element && el.matches(notices)) resize.observe(el);
    }
  });
  // Only watch the containers that mount notices, never the changing scene subtree.
  for (const parent of [document.body, app, app.querySelector("#world")])
    if (parent) observer.observe(parent, { childList: true });
  return observer;
}

/** Native views composite above HTML. Use their captured image under overlapping UI. */
function covered(pane: HTMLElement, rect: PreviewLayout, overlays: NodeListOf<HTMLElement>) {
  for (const other of overlays) {
    if (other === pane) continue;
    const bounds = other.getBoundingClientRect();
    const left = Math.max(rect.x, bounds.left),
      right = Math.min(rect.x + rect.width, bounds.right);
    const top = Math.max(rect.y, bounds.top),
      bottom = Math.min(rect.y + rect.height, bounds.bottom);
    if (left >= right || top >= bottom) continue;
    // Notices and drop indicators are above every pane, including pointer-transparent ones.
    if (!other.classList.contains("workspace-pane")) return true;
    const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
    if (hit && !pane.contains(hit)) return true;
  }
  return false;
}

function previewLayout(
  pane: ReturnType<WorkspacePanes["register"]>,
  overlays: NodeListOf<HTMLElement>,
): PreviewLayout {
  const rect = pane.body.getBoundingClientRect();
  const stack = pane.element.closest(".pane-stack")?.getBoundingClientRect();
  const y = Math.max(rect.y, stack?.top ?? rect.y);
  const height = Math.max(0, Math.min(rect.bottom, stack?.bottom ?? rect.bottom) - y);
  const collapsed = rect.width < 1 || height < 1 || pane.element.matches(".floating.docking");
  const layout = { x: rect.x, y, width: rect.width, height, collapsed };
  // While moving, render the image with the title so the native view cannot lag a frame behind.
  return {
    ...layout,
    covered:
      !collapsed &&
      (pane.element.classList.contains("moving") || covered(pane.element, layout, overlays)),
  };
}

/** Native child views need screen bounds even when a sibling moves without resizing them. */
export function installPreviewPane(panes: WorkspacePanes): () => void {
  const host = window.makeshiftPreview;
  if (!host) return () => {};
  const active = new Map<
    string,
    { pane: ReturnType<WorkspacePanes["register"]>; previous: string; covered: boolean }
  >();
  let frame = 0;
  const sync = () => {
    frame = 0;
    const overlays = document.querySelectorAll<HTMLElement>(
      `.workspace-pane.floating:not([hidden], .docking), .pane-drag-label, .pane-drop-marker, ${notices}`,
    );
    for (const [id, item] of active) {
      const layout = previewLayout(item.pane, overlays);
      const signature = JSON.stringify(layout);
      if (signature !== item.previous) {
        item.previous = signature;
        item.covered = !!layout.covered;
        if (!layout.covered) item.pane.body.style.backgroundImage = "";
        void host
          .layout(id, layout)
          .then((image) => {
            if (image && item.covered) item.pane.body.style.backgroundImage = `url("${image}")`;
          })
          .catch(console.error);
      }
    }
  };
  const schedule = () => {
    if (active.size && !frame) frame = requestAnimationFrame(sync);
  };
  const observer = new ResizeObserver(schedule);
  observer.observe(panes.app);
  const banners = observeNotices(panes.app, observer, schedule);
  const abort = new AbortController();
  panes.app.addEventListener("pane-layout", schedule, { signal: abort.signal });
  window.addEventListener("scroll", schedule, { capture: true, signal: abort.signal });
  const unsubscribe = host.subscribe(({ id, title, saved }) => {
    const old = active.get(id);
    if (old) {
      observer.unobserve(old.pane.body);
      old.pane.remove();
    }
    active.delete(id);
    if (title === null) return;
    const close = () => void host.layout(id, null).catch(console.error);
    const pane = panes.register({
      id: `preview/${id}`,
      title,
      place: "floating",
      height: 518,
      width: 642,
      saved: saved ?? { x: 24 + 24 * (active.size % 8), y: 64 + 24 * (active.size % 8) },
      persist: (state) => void host.save(id, state).catch(console.error),
      close,
    });
    pane.element.classList.add("preview-pane");
    pane.header.classList.add("preview-header");
    active.set(id, { pane, previous: "", covered: false });
    observer.observe(pane.body);
    schedule();
  });
  return () => {
    unsubscribe();
    banners.disconnect();
    observer.disconnect();
    abort.abort();
    cancelAnimationFrame(frame);
    for (const item of active.values()) item.pane.remove();
    active.clear();
  };
}
