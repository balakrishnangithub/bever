import { describe, expect, it, vi } from 'vitest';

import { historyKey } from './historyKey';

describe('the keys that step back and forward', () => {
  const press = (init: KeyboardEventInit) => {
    const undo = vi.fn();
    const redo = vi.fn();
    const event = new KeyboardEvent('keydown', { cancelable: true, ...init });
    const taken = historyKey(event, undo, redo);
    return {
      taken,
      spent: event.defaultPrevented,
      undo: undo.mock.calls.length,
      redo: redo.mock.calls.length,
    };
  };

  it('take a step back with Ctrl+Z, and forward with Ctrl+Shift+Z or Ctrl+Y', () => {
    expect(press({ key: 'z', ctrlKey: true })).toEqual({ taken: true, spent: true, undo: 1, redo: 0 });
    expect(press({ key: 'Z', ctrlKey: true, shiftKey: true })).toEqual({
      taken: true,
      spent: true,
      undo: 0,
      redo: 1,
    });
    expect(press({ key: 'y', ctrlKey: true })).toEqual({ taken: true, spent: true, undo: 0, redo: 1 });
    // On a Mac, with its own key.
    expect(press({ key: 'z', metaKey: true })).toMatchObject({ taken: true, undo: 1 });
  });

  it('leave every other key alone', () => {
    expect(press({ key: 'z' })).toEqual({ taken: false, spent: false, undo: 0, redo: 0 });
    expect(press({ key: 'x', ctrlKey: true })).toEqual({ taken: false, spent: false, undo: 0, redo: 0 });
  });
});
