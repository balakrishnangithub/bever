import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { useModalFocus } from './useModalFocus';

function Dialog({ name, children }: { name: string; children?: React.ReactNode }) {
  const modalFocus = useModalFocus<HTMLDivElement>();
  return (
    <div role="dialog" aria-label={name} ref={modalFocus}>
      <button>{name} first</button>
      <input aria-label={`${name} field`} />
      <button disabled>{name} disabled</button>
      <button>{name} last</button>
      {children}
    </div>
  );
}

function Page() {
  const [open, setOpen] = useState(false);
  const [inner, setInner] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <button>Behind</button>
      {open && (
        <Dialog name="Outer">
          <button onClick={() => setInner(true)}>Ask</button>
          <button onClick={() => setOpen(false)}>Close</button>
        </Dialog>
      )}
      {inner && (
        <Dialog name="Inner">
          <button onClick={() => setInner(false)}>Done</button>
        </Dialog>
      )}
    </>
  );
}

describe('a dialog over the screen and the keyboard', () => {
  let host: HTMLElement;
  let root: Root;
  const button = (name: string) => {
    const found = [...host.querySelectorAll('button')].find((candidate) => candidate.textContent === name);
    if (!found) throw new Error(`no button ${name}`);
    return found;
  };
  const press = (name: string) => {
    button(name).focus();
    act(() => button(name).click());
  };
  /** Tab as the browser sends it; says whether the dialog kept it for itself. */
  const tab = (shiftKey = false) => {
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event.defaultPrevented;
  };
  const focused = () =>
    document.activeElement?.textContent ?? document.activeElement?.getAttribute('aria-label');

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<Page />));
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it('takes focus when it opens and gives it back to what opened it', () => {
    press('Open');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Outer');
    press('Close');
    expect(focused()).toBe('Open');
  });

  it('keeps Tab among its own controls', () => {
    press('Open');
    // From the dialog itself, Tab goes to its first control and back from
    // it to its last.
    expect(tab()).toBe(true);
    expect(focused()).toBe('Outer first');
    expect(tab(true)).toBe(true);
    expect(focused()).toBe('Close');
    expect(tab()).toBe(true);
    expect(focused()).toBe('Outer first');
    // Between two of its controls the browser moves focus, not the dialog.
    expect(tab()).toBe(false);
    // From behind the dialog, Tab comes into it.
    button('Behind').focus();
    expect(tab()).toBe(true);
    expect(focused()).toBe('Outer first');
  });

  it('leaves the keyboard to a dialog opened over it, and has it back after', () => {
    press('Open');
    press('Ask');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Inner');
    button('Done').focus();
    expect(tab()).toBe(true);
    expect(focused()).toBe('Inner first');
    press('Done');
    expect(focused()).toBe('Ask');
    // The dialog underneath keeps Tab again.
    button('Close').focus();
    expect(tab()).toBe(true);
    expect(focused()).toBe('Outer first');
    press('Close');
    expect(focused()).toBe('Open');
    // With no dialog open, Tab is the browser's.
    expect(tab()).toBe(false);
  });
});
