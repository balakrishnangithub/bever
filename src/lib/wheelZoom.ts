/**
 * How much larger a turn of the wheel with Ctrl makes what is under the
 * pointer. Two fingers on a touchpad are sent as the same thing, in many
 * small steps: a hundred times the logarithm of how far the fingers were
 * spread, so that what is under them stays under them. A wheel turns in
 * steps of a hundred or more, of which each is a quarter; several that were
 * turned quickly may come as one.
 */
export function wheelZoom(event: Pick<WheelEvent, 'deltaY' | 'deltaMode'>): number {
  // A wheel that counts in lines or pages turns by one of its steps.
  const turned = event.deltaMode === 0 ? event.deltaY : Math.sign(event.deltaY) * 100;
  const size = Math.abs(turned);
  const by = size <= 25 ? size * 0.01 : Math.max(0.25, size * 0.0025);
  return Math.exp(-Math.sign(turned) * by);
}

/**
 * The browser's own enlarging of the whole page is not Bever's: only what
 * answers to it is made larger, a note, a document, a drawing. The window
 * lets the gesture through to the page (`zoomHotkeysEnabled`), since it
 * would not come at all otherwise, and here is where it ends. Returns how
 * this is taken back.
 */
export function keepPageSize(): () => void {
  const wheel = (event: WheelEvent) => {
    if (event.ctrlKey) event.preventDefault();
  };
  const key = (event: KeyboardEvent) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && ['+', '-', '=', '_', '0'].includes(event.key)) {
      event.preventDefault();
    }
  };
  window.addEventListener('wheel', wheel, { passive: false });
  window.addEventListener('keydown', key);
  return () => {
    window.removeEventListener('wheel', wheel);
    window.removeEventListener('keydown', key);
  };
}
