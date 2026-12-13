/** A handle that changes parents during a drag needs a stable capture target. */
export function gesture(
  handle: HTMLElement,
  start: (event: PointerEvent) => {
    capture?: HTMLElement;
    move?(dx: number, dy: number, event: PointerEvent): void;
    end?(dragged: boolean, event: PointerEvent): void;
    cancel?(): void;
  },
) {
  // A touch release can move the handle away before the browser synthesizes its click.
  // These handles already activate on pointerup, so that click must not hit the canvas below.
  handle.addEventListener(
    "touchend",
    (event) => {
      if (event.cancelable) event.preventDefault();
    },
    { passive: false },
  );
  handle.onpointerdown = (down) => {
    if (down.button || !down.isPrimary) return;
    down.preventDefault();
    const action = start(down);
    const target = action.capture ?? handle;
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let dragged = false;
    target.setPointerCapture(down.pointerId);
    const cancel = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId || event.target !== target) return;
      listeners.abort();
      action.cancel?.();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      // A preview can close while its parent still holds capture.
      if (!handle.isConnected) return cancel(event);
      const dx = event.clientX - down.clientX,
        dy = event.clientY - down.clientY;
      dragged ||= Math.hypot(dx, dy) >= 4;
      if (dragged) action.move?.(dx, dy, event);
    };
    const end = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return;
      if (!handle.isConnected) return cancel(event);
      listeners.abort();
      action.end?.(dragged, event);
    };
    target.addEventListener("pointermove", move, options);
    target.addEventListener("pointerup", end, options);
    target.addEventListener("pointercancel", cancel, options);
    target.addEventListener("lostpointercapture", cancel, options);
  };
}
