import type { LinkGraph, LinkedNote } from '../types';

/**
 * The graph of links as it is drawn: numbers in rows, so that a graph of
 * many thousands of notes is gone through without making an object for
 * each note.
 */
export interface GraphShape {
  /** How many notes there are. */
  count: number;
  /** The lines to draw, two notes for each: a pair that leads both ways is one line. */
  edges: Uint32Array;
  /** How many other notes each note is joined to, whichever way. */
  degree: Uint32Array;
  /** Where each note's neighbours begin in `neighbours`; one more than there are notes. */
  offsets: Uint32Array;
  neighbours: Uint32Array;
  /** How many notes lead to each note. */
  into: Uint32Array;
  /**
   * The notes, the one joined to most others first, and among equals the
   * one more notes lead to: what is named first where there is no room for
   * all.
   */
  order: Uint32Array;
  /** The notes of each step of how many they are joined to; see `stepOf`. */
  steps: Uint32Array[];
  /** Says which notes are joined to which: the same for the same graph. */
  signature: string;
}

/** Where the graph is on the screen: a point of it is at `point * k + (x, y)`. */
export interface GraphView {
  k: number;
  x: number;
  y: number;
}

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 6;

export function shapeOf(graph: LinkGraph): GraphShape {
  const count = graph.notes.length;
  const seen = new Set<number>();
  const pairs: number[] = [];
  for (let at = 0; at + 1 < graph.links.length; at += 2) {
    const from = graph.links[at]!;
    const to = graph.links[at + 1]!;
    if (from === to || from >= count || to >= count) continue;
    const key = Math.min(from, to) * count + Math.max(from, to);
    if (seen.has(key)) continue;
    seen.add(key);
    pairs.push(from, to);
  }
  const edges = Uint32Array.from(pairs);
  const degree = new Uint32Array(count);
  for (const note of edges) degree[note]! += 1;
  const offsets = new Uint32Array(count + 1);
  for (let note = 0; note < count; note += 1) offsets[note + 1] = offsets[note]! + degree[note]!;
  const neighbours = new Uint32Array(edges.length);
  const filled = offsets.slice(0, count);
  for (let at = 0; at < edges.length; at += 2) {
    const a = edges[at]!;
    const b = edges[at + 1]!;
    neighbours[filled[a]!++] = b;
    neighbours[filled[b]!++] = a;
  }
  // How many notes lead to each, a pair counted once whichever way it was found first.
  const into = new Uint32Array(count);
  const led = new Set<number>();
  for (let at = 0; at + 1 < graph.links.length; at += 2) {
    const from = graph.links[at]!;
    const to = graph.links[at + 1]!;
    if (from === to || from >= count || to >= count || led.has(from * count + to)) continue;
    led.add(from * count + to);
    into[to]! += 1;
  }
  const titled = (note: number) => graph.notes[note]!.title;
  const order = Uint32Array.from({ length: count }, (_, note) => note).sort(
    (a, b) => degree[b]! - degree[a]! || into[b]! - into[a]! || titled(a).localeCompare(titled(b)) || a - b,
  );
  const stepped: number[][] = Array.from({ length: STEPS }, () => []);
  for (let note = 0; note < count; note += 1) stepped[stepOf(degree[note]!)]!.push(note);
  const steps = stepped.map((notes) => Uint32Array.from(notes));
  // A sum over the notes and the links, in their order.
  let sum = 2166136261;
  const add = (value: number) => {
    sum = Math.imul(sum ^ value, 16777619) >>> 0;
  };
  for (const note of graph.notes) {
    for (let at = 0; at < note.id.length; at += 1) add(note.id.charCodeAt(at));
    add(0x1f);
  }
  for (const note of edges) add(note);
  return {
    count,
    edges,
    degree,
    offsets,
    neighbours,
    into,
    order,
    steps,
    signature: `${count}:${edges.length}:${sum}`,
  };
}

/**
 * How many notes a note is joined to, in steps, each twice the one before:
 * to one, to two or three, to four to seven, to eight to fifteen, to more.
 * A note is coloured by its step, so that one with many links is seen to be
 * one before it is counted.
 */
export const STEPS = 5;
export const STEP_NAMES = ['1', '2–3', '4–7', '8–15', '16+'];
export const stepOf = (degree: number) => Math.min(STEPS - 1, Math.floor(Math.log2(Math.max(degree, 1))));

/** How large a note is drawn, in the graph's own measure: more links, larger. */
export const radiusOf = (degree: number) => Math.min(3 + Math.sqrt(degree) * 1.7, 18);

/** The notes a note leads to, and those that lead to it, each once. */
export function linksOf(graph: LinkGraph, note: number): { to: number[]; from: number[] } {
  const to = new Set<number>();
  const from = new Set<number>();
  for (let at = 0; at + 1 < graph.links.length; at += 2) {
    const a = graph.links[at]!;
    const b = graph.links[at + 1]!;
    if (a === b) continue;
    if (a === note) to.add(b);
    if (b === note) from.add(a);
  }
  return { to: [...to], from: [...from] };
}

/** The view that shows all of the graph in a place of this size. */
export function fitted(positions: Float32Array, width: number, height: number, margin = 40): GraphView {
  let left = Infinity;
  let right = -Infinity;
  let top = Infinity;
  let bottom = -Infinity;
  for (let at = 0; at + 1 < positions.length; at += 2) {
    const x = positions[at]!;
    const y = positions[at + 1]!;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  if (!Number.isFinite(left)) return { k: 1, x: width / 2, y: height / 2 };
  const across = Math.max(right - left, 1);
  const down = Math.max(bottom - top, 1);
  const room = (size: number) => Math.max(size - margin * 2, 20);
  // A few notes are not made to fill the room: they would be huge.
  const k = Math.max(MIN_ZOOM, Math.min(room(width) / across, room(height) / down, 3));
  return { k, x: width / 2 - ((left + right) / 2) * k, y: height / 2 - ((top + bottom) / 2) * k };
}

/** The view after it is made `factor` times larger about a point of the screen, which stays where it is. */
export function zoomed(view: GraphView, factor: number, at: { x: number; y: number }): GraphView {
  const k = Math.max(MIN_ZOOM, Math.min(view.k * factor, MAX_ZOOM));
  const by = k / view.k;
  return { k, x: at.x - (at.x - view.x) * by, y: at.y - (at.y - view.y) * by };
}

/**
 * The note at a point of the screen, or -1: the nearest one whose dot the
 * point is on, or within `slack` of, which is what a finger needs.
 */
export function noteAt(
  shape: GraphShape,
  positions: Float32Array,
  view: GraphView,
  point: { x: number; y: number },
  slack: number,
): number {
  const x = (point.x - view.x) / view.k;
  const y = (point.y - view.y) / view.k;
  let found = -1;
  let nearest = Infinity;
  for (let note = 0; note < shape.count; note += 1) {
    const dx = positions[note * 2]! - x;
    const dy = positions[note * 2 + 1]! - y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const reach = Math.max(radiusOf(shape.degree[note]!), 1.5 / view.k) + slack / view.k;
    if (distance <= reach && distance < nearest) {
      nearest = distance;
      found = note;
    }
  }
  return found;
}

/** What the naming of notes goes by. */
export interface Naming {
  /** The room there is. */
  width: number;
  height: number;
  /** No more names than this. */
  limit: number;
  /**
   * So many of the notes in sight are named however small they are drawn:
   * the ones joined to most. From afar these are the names there are.
   */
  top: number;
  /** Whether a note is drawn large enough to be named beyond those; a note with more links is sooner. */
  worthOf: (note: number) => boolean;
  /** How wide a note's name is on the screen. */
  wideOf: (note: number) => number;
  /** How far under the note its name is written. */
  lowerOf?: (note: number) => number;
  /** How high its name is. */
  highOf?: (note: number) => number;
  /** Named whatever else: the note looked at. */
  first?: number[];
  /** Named before the rest, where there is room: what the note looked at is joined to. */
  sooner?: ArrayLike<number>;
}

/**
 * The notes that are named, of those in sight. The notes joined to most
 * others come first, and a note is named only if it is among the first few
 * or drawn large enough: from afar the notes that everything leads to are
 * named and no others, and looking closer brings the names of the rest, the
 * larger notes before the smaller. No two names are written over each other.
 */
export function namedNotes(
  shape: GraphShape,
  positions: Float32Array,
  view: GraphView,
  naming: Naming,
): number[] {
  const { width, height, limit, top, worthOf, wideOf } = naming;
  const lowerOf = naming.lowerOf ?? (() => 0);
  const highOf = naming.highOf ?? (() => 14);
  // Where names are written already: left, right, top and bottom of each.
  // They are few, so each new one is held against all of them.
  const written: number[] = [];
  const named: number[] = [];
  const chosen = new Set<number>();
  // How many notes in sight were asked: where they stand close, most have no
  // room, and the asking ends before every one of thousands was asked.
  let asked = 0;
  /** Names a note if it is in sight and has room. Says whether it is in sight. */
  const consider = (note: number, always: boolean): boolean => {
    if (chosen.has(note)) return true;
    const x = positions[note * 2]! * view.k + view.x;
    const top = positions[note * 2 + 1]! * view.k + view.y + lowerOf(note);
    const half = wideOf(note) / 2;
    const bottom = top + highOf(note);
    if (x + half < 0 || x - half > width || bottom < 0 || top > height) return false;
    asked += 1;
    if (!always) {
      for (let at = 0; at < written.length; at += 4) {
        if (
          x - half < written[at + 1]! &&
          x + half > written[at]! &&
          top < written[at + 3]! &&
          bottom > written[at + 2]!
        )
          return true;
      }
    }
    written.push(x - half, x + half, top, bottom);
    chosen.add(note);
    named.push(note);
    return true;
  };
  for (const note of naming.first ?? []) if (note >= 0 && note < shape.count) consider(note, true);
  const sooner = naming.sooner ?? [];
  for (let at = 0; at < sooner.length && named.length < limit; at += 1) consider(sooner[at]!, false);
  // In the order of how much they are joined to. Once a note is neither
  // among the first few in sight nor large enough, none after it is.
  let inSight = 0;
  for (const note of shape.order) {
    if (named.length >= limit || asked >= limit * 40) break;
    if (inSight >= top && !worthOf(note)) break;
    if (consider(note, false)) inSight += 1;
  }
  return named;
}

/** The notes whose title has what is looked for, the ones joined to most others first. */
export function notesNamed(notes: LinkedNote[], shape: GraphShape, wanted: string, limit: number): number[] {
  const words = wanted.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const found: number[] = [];
  for (const note of shape.order) {
    const title = notes[note]!.title.toLowerCase();
    if (words.every((word) => title.includes(word))) {
      found.push(note);
      if (found.length >= limit) break;
    }
  }
  return found;
}

/** A title as it is written beside a dot: of one line, cut where it is too long. */
export function shortTitle(title: string, longest = 30): string {
  const plain = title.trim().replace(/\s+/g, ' ') || 'Untitled';
  const letters = [...plain];
  return letters.length > longest
    ? `${letters
        .slice(0, longest - 1)
        .join('')
        .trimEnd()}…`
    : plain;
}
