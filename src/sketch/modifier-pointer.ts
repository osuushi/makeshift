/** Only Space events owned by the sketch should refresh a stationary pointer. */
export const gridOverrideChanges = new WeakSet<KeyboardEvent>();

/** Re-evaluate a geometry pointer when its modifier changes at rest. */
export function replayPointerModifiers(
  signal: AbortSignal,
  active: (pointer: PointerEvent) => boolean,
  move: (event: PointerEvent) => void,
  includeGridOverride = false,
): void {
  let last: PointerEvent | null = null;
  const options = { signal, capture: true };
  const remember = (event: PointerEvent) => {
    last = event;
  };
  window.addEventListener("pointerdown", remember, options);
  window.addEventListener("pointermove", remember, options);
  const update = (event: KeyboardEvent) => {
    if (!last || !active(last)) return;
    if (
      !(includeGridOverride && gridOverrideChanges.has(event)) &&
      !["Shift", "Alt"].includes(event.key)
    )
      return;
    move(
      new PointerEvent("pointermove", {
        pointerId: last.pointerId,
        clientX: last.clientX,
        clientY: last.clientY,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
      }),
    );
  };
  window.addEventListener("keydown", update, { signal });
  window.addEventListener("keyup", update, { signal });
}
