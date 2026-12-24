import { describe, expect, it } from 'vitest';

import { headingAt, rowAt } from './scrollPlace';

describe('where in a list or a note one is', () => {
  it('says the first row at the top of a list and the last at its end', () => {
    expect(rowAt(0, 4845)).toBe(1);
    expect(rowAt(1, 4845)).toBe(4845);
    expect(rowAt(0.5, 4845)).toBe(2423);
    // A list pulled past its ends.
    expect(rowAt(-0.1, 10)).toBe(1);
    expect(rowAt(1.2, 10)).toBe(10);
  });

  it('is at the last heading that has come up to the top of the window', () => {
    expect(headingAt([300, 900, 1500], 800, 5000)).toBe(-1);
    expect(headingAt([100, 700, 1300], 800, 5000)).toBe(0);
    expect(headingAt([-500, 100, 700], 800, 5000)).toBe(1);
  });

  it('gives each heading of the last windowful its turn, and the last one the end', () => {
    // Three headings in the last window, which is scrolled its last 800 pixels.
    const place = (left: number) =>
      headingAt(
        [100, 400, 780].map((top) => top + left),
        800,
        left,
      );
    const turns = Array.from({ length: 81 }, (_, step) => place(800 - step * 10));
    expect([...new Set(turns)]).toEqual([-1, 0, 1, 2]);
    expect(place(0)).toBe(2);
  });
});
