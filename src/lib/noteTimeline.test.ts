import { describe, expect, it } from 'vitest';

import { emptyFilter } from '../types';
import { barsOf, daysOf, filterOf, firstWeekday, ticksFor } from './noteTimeline';

const days = daysOf([
  { day: '2023-03-06', notes: 2 }, // a Monday
  { day: '2024-03-04', notes: 5 }, // a Monday
  { day: '2024-03-05', notes: 1 },
  { day: '2026-01-01', notes: 4 }, // a Thursday
]);
const counts = (bars: { notes: number }[]) => bars.map((bar) => bar.notes);

describe('notes by time', () => {
  it('counts by month of the year, whatever the year', () => {
    const bars = barsOf(days, 'monthOfYear', 'newest');
    expect(counts(bars)).toEqual([4, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(bars[2]?.only).toEqual({ month: 2 });
    expect(counts(barsOf(days, 'monthOfYear', 'most')).slice(0, 2)).toEqual([8, 4]);
  });

  it('counts by day of the week, beginning with the day a week begins with', () => {
    expect(counts(barsOf(days, 'weekday', 'newest', null, 1))).toEqual([7, 1, 0, 4, 0, 0, 0]);
    expect(counts(barsOf(days, 'weekday', 'newest', null, 0))).toEqual([0, 7, 1, 0, 4, 0, 0]);
    expect(firstWeekday('en-US')).toBe(0);
    expect(firstWeekday('de-DE')).toBe(1);
    expect(firstWeekday('not a language')).toBe(1);
  });

  it('shows a year without notes as one, and orders years both ways', () => {
    const bars = barsOf(days, 'year', 'newest');
    expect(bars.map((bar) => bar.label)).toEqual(['2026', '2025', '2024', '2023']);
    expect(counts(bars)).toEqual([4, 0, 6, 2]);
    expect(counts(barsOf(days, 'year', 'oldest'))).toEqual([2, 6, 0, 4]);
  });

  it('shows every month from the first to the last, and leaves out days without notes', () => {
    expect(barsOf(days, 'month', 'oldest')).toHaveLength(2 * 12 + 11);
    expect(counts(barsOf(days, 'day', 'newest'))).toEqual([4, 1, 5, 2]);
  });

  it('narrows to one month or one weekday', () => {
    expect(counts(barsOf(days, 'month', 'newest', { month: 2 }))).toEqual([6, 2]);
    expect(counts(barsOf(days, 'day', 'oldest', { weekday: 1 }))).toEqual([2, 5]);
    expect(barsOf(days, 'day', 'oldest', { weekday: 6 })).toEqual([]);
  });

  it('has nothing to show of no notes', () => {
    expect(barsOf([], 'monthOfYear', 'newest')).toEqual([]);
  });

  it('knows years before 100 and the day of 29 February', () => {
    const old = daysOf([
      { day: '0099-05-01', notes: 1 },
      { day: '2024-02-29', notes: 1 },
    ]);
    const [leap, early] = barsOf(old, 'day', 'newest');
    expect(early?.span?.from.getFullYear()).toBe(99);
    expect(leap?.span?.from.getMonth()).toBe(1);
  });

  it('lists what a bar stands for, within the dates already chosen', () => {
    const [march] = barsOf(days, 'month', 'newest', { month: 2 });
    if (!march?.span) throw new Error('no bar');
    const from = new Date(2024, 2, 1).getTime();
    const to = new Date(2024, 3, 1).getTime() - 1;
    expect(filterOf(march.span, 'created', emptyFilter)).toEqual({ createdFrom: from, createdTo: to });
    const chosen = new Date(2024, 2, 5).getTime();
    expect(filterOf(march.span, 'updated', { ...emptyFilter, updatedFrom: chosen })).toEqual({
      updatedFrom: chosen,
      updatedTo: to,
    });
  });

  it('measures with round numbers that reach the longest bar', () => {
    expect(ticksFor(499)).toEqual([0, 200, 400, 600]);
    expect(ticksFor(3)).toEqual([0, 1, 2, 3]);
    expect(ticksFor(0)).toEqual([0, 1]);
    for (const most of [1, 7, 16, 151, 4848, 99999]) {
      const ticks = ticksFor(most);
      expect(ticks.at(-1)).toBeGreaterThanOrEqual(most);
      expect(ticks.length).toBeLessThanOrEqual(6);
    }
  });
});
