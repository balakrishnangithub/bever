import { afterEach, describe, expect, it } from 'vitest';

import { keepPageSize, wheelZoom } from './wheelZoom';

const turned = (deltaY: number, deltaMode = 0) => wheelZoom({ deltaY, deltaMode });

describe('wheelZoom', () => {
  it('follows two fingers on a touchpad', () => {
    // The fingers were spread to twice their distance, in forty steps.
    const steps = Array.from({ length: 40 }, () => (-100 * Math.log(2)) / 40);
    expect(steps.reduce((size, step) => size * turned(step), 1)).toBeCloseTo(2, 5);
    expect(steps.reduce((size, step) => size * turned(-step), 1)).toBeCloseTo(0.5, 5);
  });

  it('makes a step of a wheel a quarter, however the wheel counts', () => {
    for (const larger of [turned(-100), turned(-3, 1), turned(-1, 2)]) {
      expect(larger).toBeCloseTo(1.284, 3);
    }
    expect(turned(100) * turned(-100)).toBeCloseTo(1, 10);
    // Two that were turned so quickly that they came as one.
    expect(turned(-200)).toBeCloseTo(turned(-100) ** 2, 10);
  });
});

describe('keepPageSize', () => {
  let undo = () => {};
  afterEach(() => undo());

  it('keeps the browser from making the whole page larger, and leaves the rest alone', () => {
    undo = keepPageSize();
    const sent = (event: Event) => {
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const wheel = (ctrlKey: boolean) => new WheelEvent('wheel', { ctrlKey, bubbles: true, cancelable: true });
    const key = (name: string, ctrlKey: boolean) =>
      new KeyboardEvent('keydown', { key: name, ctrlKey, bubbles: true, cancelable: true });
    expect(sent(wheel(true))).toBe(true);
    expect(sent(wheel(false))).toBe(false);
    for (const name of ['+', '=', '-', '0']) {
      expect(sent(key(name, true))).toBe(true);
      expect(sent(key(name, false))).toBe(false);
    }
    expect(sent(key('b', true))).toBe(false);
  });
});
