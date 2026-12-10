/**
 * The keys that take a step back and forward again, as the editors of
 * pictures take them: Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y (Cmd on a Mac).
 * Says whether the key was one of them, and then it is spent.
 */
export function historyKey(event: KeyboardEvent, undo: () => void, redo: () => void): boolean {
  if (!(event.ctrlKey || event.metaKey)) return false;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return false;
  event.preventDefault();
  if (key === 'y' || event.shiftKey) redo();
  else undo();
  return true;
}
