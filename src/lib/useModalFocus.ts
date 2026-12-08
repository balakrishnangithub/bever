import { useCallback, useRef, type RefCallback } from 'react';

/** What Tab stops at. */
const STOPS = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/** The dialogs that are open, the one in front last. */
const open: HTMLElement[] = [];

/** The elements of a dialog that Tab stops at, in their order, those that are drawn. */
export function tabStops(within: HTMLElement): HTMLElement[] {
  return [...within.querySelectorAll<HTMLElement>(STOPS)].filter(
    (element) => !element.closest('[hidden], [inert]') && getComputedStyle(element).visibility !== 'hidden',
  );
}

/**
 * Keeps Tab within the dialog in front: from its last stop to its first
 * and back, and into it from wherever else focus may be.
 */
function keepWithin(event: KeyboardEvent) {
  if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
  const dialog = open[open.length - 1];
  if (!dialog) return;
  const stops = tabStops(dialog);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) {
    event.preventDefault();
    dialog.focus({ preventScroll: true });
    return;
  }
  const at = document.activeElement;
  const inside = at instanceof Node && dialog.contains(at) && at !== dialog;
  if (event.shiftKey ? !inside || at === first : !inside || at === last) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

/**
 * For the element of a dialog that lies over the rest of the screen: give
 * what this returns as its `ref`.
 *
 * When the dialog appears it takes focus, unless something in it has it,
 * so that the keyboard is in it and not in what is behind. While it is in
 * front, Tab goes round its own controls. When it goes, focus returns to
 * what had it before, which is what the dialog was opened from.
 */
export function useModalFocus<T extends HTMLElement>(): RefCallback<T> {
  const leave = useRef<(() => void) | null>(null);
  return useCallback((dialog: T | null) => {
    leave.current?.();
    leave.current = null;
    if (!dialog) return;
    const before = document.activeElement;
    if (!dialog.contains(before)) {
      if (!dialog.hasAttribute('tabindex')) dialog.tabIndex = -1;
      dialog.focus({ preventScroll: true });
    }
    if (open.length === 0) document.addEventListener('keydown', keepWithin, true);
    open.push(dialog);
    leave.current = () => {
      const at = open.indexOf(dialog);
      if (at >= 0) open.splice(at, 1);
      if (open.length === 0) document.removeEventListener('keydown', keepWithin, true);
      // Only where focus was left in the dialog, or nowhere: what took it
      // meanwhile keeps it.
      const now = document.activeElement;
      const lost = !now || now === document.body || dialog.contains(now) || !now.isConnected;
      if (lost && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
}
