import { describe, expect, it } from 'vitest';

import type { LinkGraph } from '../types';
import { createLayout } from './graphLayout';
import {
  fitted,
  linksOf,
  namedNotes,
  noteAt,
  notesNamed,
  radiusOf,
  shapeOf,
  shortTitle,
  stepOf,
  zoomed,
  MAX_ZOOM,
  MIN_ZOOM,
  STEP_NAMES,
  STEPS,
} from './linkGraph';

const note = (id: string, title = id) => ({ id, title, notebookId: 'inbox' });

/** Hub leads to a, b and c; a leads back to the hub and on to b. */
const graph: LinkGraph = {
  notes: [note('hub', 'The hub'), note('a', 'Alpha'), note('b', 'Beta'), note('c', 'Gamma')],
  links: [0, 1, 0, 2, 0, 3, 1, 0, 1, 2],
};

describe('the shape of a graph of links', () => {
  it('draws a pair that leads both ways as one line', () => {
    const shape = shapeOf(graph);
    expect(shape.count).toBe(4);
    expect([...shape.edges]).toEqual([0, 1, 0, 2, 0, 3, 1, 2]);
    expect([...shape.degree]).toEqual([3, 2, 2, 1]);
    // The note joined to most others comes first.
    expect(shape.order[0]).toBe(0);
    expect(shape.order[3]).toBe(3);
    const of = (at: number) =>
      [...shape.neighbours.subarray(shape.offsets[at], shape.offsets[at + 1])].sort();
    expect(of(0)).toEqual([1, 2, 3]);
    expect(of(2)).toEqual([0, 1]);
    expect(of(3)).toEqual([0]);
  });

  it('leaves out a link of a note to itself and one that leads past the notes', () => {
    const shape = shapeOf({ notes: [note('a'), note('b')], links: [0, 0, 0, 1, 1, 7] });
    expect([...shape.edges]).toEqual([0, 1]);
  });

  it('is told apart by which notes are joined, and not by what they are called', () => {
    const renamed = { ...graph, notes: graph.notes.map((item) => ({ ...item, title: `${item.title}!` })) };
    expect(shapeOf(renamed).signature).toBe(shapeOf(graph).signature);
    expect(shapeOf({ ...graph, links: [0, 1, 0, 2, 0, 3] }).signature).not.toBe(shapeOf(graph).signature);
    const other = { ...graph, notes: [...graph.notes.slice(0, 3), note('d')] };
    expect(shapeOf(other).signature).not.toBe(shapeOf(graph).signature);
  });

  it('says what a note leads to and what leads to it', () => {
    expect(linksOf(graph, 0)).toEqual({ to: [1, 2, 3], from: [1] });
    expect(linksOf(graph, 2)).toEqual({ to: [], from: [0, 1] });
  });

  it('draws a note with more links larger, up to a size', () => {
    expect(radiusOf(9)).toBeGreaterThan(radiusOf(1));
    expect(radiusOf(100_000)).toBe(radiusOf(1_000_000));
  });
});

describe('looking at the graph', () => {
  const shape = shapeOf(graph);
  // The hub in the middle, the others around it.
  const positions = Float32Array.from([0, 0, 100, 0, 0, 100, -100, -100]);

  it('shows all of it in the room there is', () => {
    const view = fitted(positions, 400, 300, 20);
    for (let at = 0; at < 4; at += 1) {
      const x = positions[at * 2]! * view.k + view.x;
      const y = positions[at * 2 + 1]! * view.k + view.y;
      expect(x).toBeGreaterThanOrEqual(19.9);
      expect(x).toBeLessThanOrEqual(380.1);
      expect(y).toBeGreaterThanOrEqual(19.9);
      expect(y).toBeLessThanOrEqual(280.1);
    }
    // One note alone, or none, is in the middle and not made huge.
    expect(fitted(Float32Array.from([5, 5]), 400, 300).k).toBeLessThanOrEqual(3);
    expect(fitted(new Float32Array(0), 400, 300)).toEqual({ k: 1, x: 200, y: 150 });
  });

  it('is made larger about a point, which stays where it is, within limits', () => {
    const view = { k: 1, x: 10, y: 20 };
    const at = { x: 110, y: 70 };
    const larger = zoomed(view, 2, at);
    expect(larger.k).toBe(2);
    // The point of the graph that was under `at` is still under it.
    expect((at.x - larger.x) / larger.k).toBeCloseTo((at.x - view.x) / view.k);
    expect((at.y - larger.y) / larger.k).toBeCloseTo((at.y - view.y) / view.k);
    expect(zoomed(view, 1e9, at).k).toBe(MAX_ZOOM);
    expect(zoomed(view, 1e-9, at).k).toBe(MIN_ZOOM);
  });

  it('finds the note under a point, with the slack a finger needs', () => {
    const view = { k: 1, x: 200, y: 200 };
    expect(noteAt(shape, positions, view, { x: 200, y: 200 }, 0)).toBe(0);
    expect(noteAt(shape, positions, view, { x: 300, y: 201 }, 0)).toBe(1);
    expect(noteAt(shape, positions, view, { x: 250, y: 250 }, 4)).toBe(-1);
    // Just off the dot: missed by a mouse, meant by a finger.
    const off = radiusOf(shape.degree[1]!) + 6;
    expect(noteAt(shape, positions, view, { x: 300 + off, y: 200 }, 4)).toBe(-1);
    expect(noteAt(shape, positions, view, { x: 300 + off, y: 200 }, 14)).toBe(1);
  });

  /** Room of 800 by 800, every note worth a name, each name 80 wide. */
  const naming = { width: 800, height: 800, limit: 10, top: 10, worthOf: () => true, wideOf: () => 80 };

  it('names the notes with most links first, and no two over each other', () => {
    // Far apart, all four are named, the hub first, and Beta, which two notes lead to, before Alpha.
    expect(namedNotes(shape, positions, { k: 2, x: 400, y: 400 }, naming)).toEqual([0, 2, 1, 3]);
    // On top of each other there is room for one name: the hub's.
    const afar = { k: 0.01, x: 400, y: 400 };
    expect(namedNotes(shape, positions, afar, naming)).toEqual([0]);
    // A note that is asked for is named whatever else, and what is joined to it comes sooner.
    expect(namedNotes(shape, positions, afar, { ...naming, first: [3] })).toEqual([3]);
    const two = { ...naming, limit: 2, first: [3], sooner: [2] };
    expect(namedNotes(shape, positions, { k: 2, x: 400, y: 400 }, two)).toEqual([3, 2]);
    // Room is kept where a name is written, which is under its note: two
    // notes side by side whose names are written far apart are both named.
    const beside = Float32Array.from([0, 0, 10, 0, 500, 500, 600, 600]);
    const sideBySide = { k: 1, x: 100, y: 100 };
    const small = { ...naming, width: 400, height: 400 };
    expect(namedNotes(shape, beside, sideBySide, small)).toEqual([0]);
    const lowerOf = (at: number) => (at === 1 ? 60 : 0);
    expect(namedNotes(shape, beside, sideBySide, { ...small, lowerOf })).toEqual([0, 1]);
    // A name of two lines, as the one with its notebook under it, keeps
    // the room of both: the name of a note just under it is not written there.
    const under = Float32Array.from([0, 0, 0, 20, 500, 500, 600, 600]);
    expect(namedNotes(shape, under, sideBySide, small)).toEqual([0, 1]);
    const highOf = (at: number) => (at === 0 ? 27 : 14);
    expect(namedNotes(shape, under, sideBySide, { ...small, first: [0], highOf })).toEqual([0]);
    // What is out of sight is not named.
    expect(namedNotes(shape, positions, { k: 2, x: 4000, y: 4000 }, naming)).toEqual([]);
  });

  it('names from afar only the notes joined to most, and more of them the closer it is looked at', () => {
    const view = { k: 2, x: 400, y: 400 };
    // No note is large enough: the first two in sight are named, by how much they are joined to.
    const few = { ...naming, top: 2, worthOf: () => false };
    expect(namedNotes(shape, positions, view, few)).toEqual([0, 2]);
    // The notes joined to two or more are large enough: Gamma, joined to one, is not named.
    const larger = { ...naming, top: 1, worthOf: (at: number) => shape.degree[at]! >= 2 };
    expect(namedNotes(shape, positions, view, larger)).toEqual([0, 2, 1]);
    // The first few are counted among the notes in sight: with the hub out of it, the next is named.
    const withoutHub = { k: 2, x: 400 - 2000, y: 400 };
    const moved = Float32Array.from([-900, 0, 1000, 0, 1000, 100, 1100, -100]);
    expect(namedNotes(shape, moved, withoutHub, { ...naming, top: 1, worthOf: () => false })).toEqual([2]);
    // A note asked for, and what it is joined to, are named however small.
    expect(namedNotes(shape, positions, view, { ...few, top: 0, first: [3], sooner: [0] })).toEqual([3, 0]);
  });

  it('puts first the note joined to most, and among equals the one more notes lead to', () => {
    // Alpha and Beta are each joined to two notes; two lead to Beta and one to Alpha.
    expect([...shape.into]).toEqual([1, 1, 2, 1]);
    expect([...shape.order]).toEqual([0, 2, 1, 3]);
    // Among notes alike in both, by title.
    const alike = shapeOf({
      notes: [note('1', 'Zebra'), note('2', 'Apple'), note('3', 'Mango')],
      links: [0, 1, 1, 2, 2, 0],
    });
    expect([...alike.order]).toEqual([1, 2, 0]);
  });

  it('sorts the notes into steps of how many they are joined to, each twice the one before', () => {
    expect([1, 2, 3, 4, 7, 8, 15, 16, 1000].map(stepOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
    expect(STEP_NAMES).toHaveLength(STEPS);
    expect(shape.steps.map((notes) => [...notes])).toEqual([[3], [0, 1, 2], [], [], []]);
  });

  it('finds notes by the words of their titles, the most joined first', () => {
    const notes = [note('1', 'Reading list'), note('2', 'A list of readings'), note('3', 'Travel')];
    const found = shapeOf({ notes, links: [1, 2, 1, 0] });
    expect(notesNamed(notes, found, 'LIST read', 10)).toEqual([1, 0]);
    expect(notesNamed(notes, found, 'list', 1)).toEqual([1]);
    expect(notesNamed(notes, found, '  ', 10)).toEqual([]);
    expect(notesNamed(notes, found, 'nothing', 10)).toEqual([]);
  });

  it('writes a title in one line, cut where it is too long', () => {
    expect(shortTitle('  Two\n lines ')).toBe('Two lines');
    expect(shortTitle('')).toBe('Untitled');
    expect(shortTitle('abcdefghij', 6)).toBe('abcde…');
    expect(shortTitle('abcdef', 6)).toBe('abcdef');
  });
});

describe('arranging the graph', () => {
  const shape = shapeOf(graph);
  const rest = (start?: Float32Array) => {
    const layout = createLayout(shape.count, shape.edges, start);
    let turns = 0;
    while (!layout.step(50)) turns += 1;
    expect(turns).toBeLessThan(1000);
    expect(layout.progress()).toBe(1);
    return layout.positions;
  };
  const apart = (positions: Float32Array, a: number, b: number) =>
    Math.hypot(positions[a * 2]! - positions[b * 2]!, positions[a * 2 + 1]! - positions[b * 2 + 1]!);

  it('comes to rest with every note in a place of its own, joined notes near each other', () => {
    const positions = rest();
    expect([...positions].every(Number.isFinite)).toBe(true);
    for (let a = 0; a < 4; a += 1)
      for (let b = a + 1; b < 4; b += 1) expect(apart(positions, a, b)).toBeGreaterThan(5);
    // Gamma is joined to the hub only: it is nearer to it than to Alpha or Beta.
    expect(apart(positions, 3, 0)).toBeLessThan(apart(positions, 3, 1));
    expect(apart(positions, 3, 0)).toBeLessThan(apart(positions, 3, 2));
  });

  it('is the same picture every time, and stays as it was when begun from it', () => {
    const first = rest();
    expect([...rest()]).toEqual([...first]);
    const again = rest(first.slice());
    for (let at = 0; at < 4; at += 1) {
      expect(
        Math.hypot(again[at * 2]! - first[at * 2]!, again[at * 2 + 1]! - first[at * 2 + 1]!),
      ).toBeLessThan(15);
    }
  });

  it('arranges nothing, and a note that was not there before', () => {
    // In as many goes as it takes: a busy computer does little in one.
    const nothing = createLayout(0, new Uint32Array(0));
    let turns = 0;
    while (!nothing.step(10) && turns < 1000) turns += 1;
    expect(nothing.progress()).toBe(1);
    const start = Float32Array.from([0, 0, 30, 0, 0, 30, Number.NaN, Number.NaN]);
    expect([...rest(start)].every(Number.isFinite)).toBe(true);
  });
});
