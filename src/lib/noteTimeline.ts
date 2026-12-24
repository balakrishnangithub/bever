import type { DayCount, NoteFilter } from '../types';

/** What the notes are counted by. */
export type Grouping = 'monthOfYear' | 'weekday' | 'year' | 'month' | 'day';
export type BarOrder = 'newest' | 'oldest' | 'most';

/** Only the days of one month, whatever the year, or of one day of the week. */
export type Only = { month: number } | { weekday: number };

export interface Bar {
  key: string;
  label: string;
  notes: number;
  /** The days it stands for, first and last, where they follow one another. */
  span: { from: Date; to: Date } | null;
  /** What it is of, where it is of days that do not. */
  only: Only | null;
}

interface Day {
  year: number;
  /** 0 for January. */
  month: number;
  date: number;
  weekday: number;
  notes: number;
}

/** A day of the calendar: also of a year before 100, which `new Date` takes for one of the last century. */
function dayOf(year: number, month: number, date: number): Date {
  const day = new Date(2000, month, date);
  day.setFullYear(year, month, date);
  return day;
}

export function daysOf(counts: DayCount[]): Day[] {
  return counts.map(({ day, notes }) => {
    const [year = 0, month = 1, date = 1] = day.split('-').map(Number);
    return { year, month: month - 1, date, weekday: dayOf(year, month - 1, date).getDay(), notes };
  });
}

/** The day a week begins with where this device is: 0 for Sunday, 1 for Monday. */
export function firstWeekday(language = navigator.language): number {
  try {
    const locale = new Intl.Locale(language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    return ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
  } catch {
    return 1;
  }
}

const matches = (day: Day, only: Only | null) =>
  !only || ('month' in only ? day.month === only.month : day.weekday === only.weekday);

export const monthName = (month: number) =>
  new Date(2001, month, 1).toLocaleDateString([], { month: 'long' });
// The first of January 2001 was a Monday.
export const weekdayName = (weekday: number) =>
  new Date(2001, 0, weekday === 0 ? 7 : weekday).toLocaleDateString([], { weekday: 'long' });

/**
 * The bars of a chart of notes: how many there are in each month of the
 * year, on each day of the week, in each year, in each month, or on each day.
 *
 * Years and months without a note have a bar of no length, so that a gap is
 * seen as one. Days without a note are left out: there may be thousands of
 * them between two that have one.
 */
export function barsOf(
  days: Day[],
  grouping: Grouping,
  order: BarOrder,
  only: Only | null = null,
  weekStart = 1,
): Bar[] {
  const counted = days.filter((day) => matches(day, only));
  let bars: Bar[] = [];
  const sum = (key: (day: Day) => number) => {
    const sums = new Map<number, number>();
    for (const day of counted) sums.set(key(day), (sums.get(key(day)) ?? 0) + day.notes);
    return sums;
  };
  const first = counted[0];
  const last = counted.at(-1);
  if (!first || !last) return [];
  if (grouping === 'monthOfYear') {
    const sums = sum((day) => day.month);
    bars = Array.from({ length: 12 }, (_, month) => ({
      key: String(month),
      label: monthName(month),
      notes: sums.get(month) ?? 0,
      span: null,
      only: { month },
    }));
  } else if (grouping === 'weekday') {
    const sums = sum((day) => day.weekday);
    bars = Array.from({ length: 7 }, (_, index) => {
      const weekday = (weekStart + index) % 7;
      return {
        key: String(weekday),
        label: weekdayName(weekday),
        notes: sums.get(weekday) ?? 0,
        span: null,
        only: { weekday },
      };
    });
  } else if (grouping === 'year') {
    const sums = sum((day) => day.year);
    for (let year = first.year; year <= last.year; year += 1) {
      bars.push({
        key: String(year),
        label: String(year),
        notes: sums.get(year) ?? 0,
        span: { from: dayOf(year, 0, 1), to: dayOf(year, 11, 31) },
        only: null,
      });
    }
  } else if (grouping === 'month') {
    const sums = sum((day) => day.year * 12 + day.month);
    for (let at = first.year * 12 + first.month; at <= last.year * 12 + last.month; at += 1) {
      const [year, month] = [Math.floor(at / 12), at % 12];
      if (only && 'month' in only && only.month !== month) continue;
      const from = dayOf(year, month, 1);
      bars.push({
        key: String(at),
        label: from.toLocaleDateString([], { month: 'short', year: 'numeric' }),
        notes: sums.get(at) ?? 0,
        span: { from, to: dayOf(year, month + 1, 0) },
        only: null,
      });
    }
  } else {
    bars = counted.map((day) => {
      const from = dayOf(day.year, day.month, day.date);
      return {
        key: `${day.year}-${day.month}-${day.date}`,
        label: from.toLocaleDateString([], {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        notes: day.notes,
        span: { from, to: from },
        only: null,
      };
    });
  }
  const cyclic = grouping === 'monthOfYear' || grouping === 'weekday';
  // The sort is stable: among equals the calendar decides.
  if (order === 'newest' && !cyclic) bars.reverse();
  if (order === 'most') bars.sort((a, b) => b.notes - a.notes);
  return bars;
}

/** Round numbers from 0 to at least `most`, few enough to be read. */
export function ticksFor(most: number, wanted = 4): number[] {
  if (most <= 0) return [0, 1];
  const rough = most / wanted;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, ([1, 2, 5, 10].find((factor) => factor * power >= rough) ?? 10) * power);
  const ticks = [0];
  while ((ticks.at(-1) ?? 0) < most) ticks.push((ticks.at(-1) ?? 0) + step);
  return ticks;
}

/** What lists the notes of a bar: the dates it stands for, within those already asked for. */
export function filterOf(span: { from: Date; to: Date }, date: 'created' | 'updated', filter: NoteFilter) {
  const begin = span.from.getTime();
  const next = new Date(span.to);
  next.setDate(next.getDate() + 1);
  const end = next.getTime() - 1;
  return date === 'created'
    ? {
        createdFrom: Math.max(begin, filter.createdFrom ?? begin),
        createdTo: Math.min(end, filter.createdTo ?? end),
      }
    : {
        updatedFrom: Math.max(begin, filter.updatedFrom ?? begin),
        updatedTo: Math.min(end, filter.updatedTo ?? end),
      };
}
