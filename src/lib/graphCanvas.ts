import {
  fitted,
  namedNotes,
  noteAt,
  radiusOf,
  shortTitle,
  stepOf,
  zoomed,
  type GraphShape,
  type GraphView,
} from './linkGraph';
import { wheelZoom } from './wheelZoom';

/**
 * The graph of links, drawn and moved about.
 *
 * It is drawn on one surface, not as an element for each note: a library
 * may have thousands of notes that are joined, and the picture is drawn
 * again with every move of it. Only what is in sight is drawn, a note far
 * away is a dot without a name, and names are written for as many notes as
 * there is room for, the ones with most links first.
 *
 * A finger or the mouse moves the picture; two fingers, or the wheel, make
 * it larger and smaller about where they are; a touch or a click on a note
 * chooses it. Nothing here knows of the library: what was chosen is told
 * to whoever asked for the picture.
 */
export interface GraphCanvas {
  /** The graph to draw, with what each note is called and where it is kept. */
  show: (shape: GraphShape, titles: string[], places: string[]) => void;
  /** Where the notes are now. Until the picture was moved by hand, all of it is kept in sight. */
  move: (positions: Float32Array) => void;
  /** The note that is chosen, or -1 for none. */
  select: (note: number) => void;
  /** Whether notes are named in the picture. The note looked at is named either way. */
  setNames: (shown: boolean) => void;
  /**
   * Brings a note to the middle, looked at closely enough to read; or to
   * this part of the width and of the height, where something lies over
   * the rest.
   */
  centre: (note: number, at?: { x: number; y: number }) => void;
  /** Shows all of it. */
  fit: () => void;
  /** Makes it this many times larger about the middle. */
  zoom: (factor: number) => void;
  view: () => GraphView;
  setView: (view: GraphView) => void;
  positions: () => Float32Array;
  destroy: () => void;
}

export interface GraphCanvasEvents {
  /** A note was chosen, or -1: what was chosen is let go. */
  select: (note: number) => void;
  /** A note is to be opened. */
  open: (note: number) => void;
}

/** How far a finger may move, and a mouse, and still have touched and not dragged. */
const TOUCH_SLACK = 8;
const MOUSE_SLACK = 4;
/** How far from a dot a finger may come down, and a mouse, and still mean it. */
const TOUCH_REACH = 14;
const MOUSE_REACH = 4;
const FULL_TURN = Math.PI * 2;
/** How closely the picture is looked at when every name has its notebook under it. */
const PLACES_FROM = 1.5;
/** How many letters of its title a note is named by in the picture. */
const NAME_LETTERS = 28;
/** A note is named once it is drawn this large, in points of the screen from its middle to its edge. */
const NAMED_FROM = 5;
/** The colours of the steps of how many notes a note is joined to, where the stylesheet gives none. */
const STEP_COLOURS = ['#9f867a', '#a57358', '#a75a2f', '#914006', '#632a03'];

export function graphCanvas(canvas: HTMLCanvasElement, on: GraphCanvasEvents): GraphCanvas {
  let shape: GraphShape | null = null;
  let titles: string[] = [];
  let places: string[] = [];
  let positions: Float32Array = new Float32Array(0);
  let view: GraphView = { k: 1, x: 0, y: 0 };
  let width = 0;
  let height = 0;
  let selected = -1;
  let hover = -1;
  let names = true;
  /** The picture was moved by hand, and is left where it was put. */
  let byHand = false;
  let frame = 0;
  /** Where each note is on the screen, reckoned once for a drawing. */
  let onScreen = new Float32Array(0);

  const ready = () => shape !== null && positions.length >= shape.count * 2;

  const schedule = () => {
    if (!frame) frame = window.requestAnimationFrame(draw);
  };

  const measure = () => {
    const box = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    width = box.width;
    height = box.height;
    const wide = Math.max(1, Math.round(width * ratio));
    const high = Math.max(1, Math.round(height * ratio));
    if (canvas.width !== wide) canvas.width = wide;
    if (canvas.height !== high) canvas.height = high;
    if (!byHand && ready()) view = fitted(positions, width, height);
    schedule();
  };

  function draw() {
    frame = 0;
    const context = canvas.getContext('2d');
    if (!context || !shape) return;
    const began = performance.now();
    const ratio = window.devicePixelRatio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    if (!ready()) return;

    const style = getComputedStyle(canvas);
    const colour = (name: string, otherwise: string) => style.getPropertyValue(name).trim() || otherwise;
    const ink = colour('--ink', '#222');
    const muted = colour('--muted', '#666');
    const stepColours = STEP_COLOURS.map((otherwise, step) => colour(`--graph-${step + 1}`, otherwise));
    const faint = colour('--faint', '#777');
    const accent = colour('--accent', '#a3501e');
    const ground = colour('--panel', '#fff');

    const { k, x, y } = view;
    const { count, edges, degree, offsets, neighbours, steps } = shape;
    if (onScreen.length !== count * 2) onScreen = new Float32Array(count * 2);
    for (let note = 0; note < count; note += 1) {
      onScreen[note * 2] = positions[note * 2]! * k + x;
      onScreen[note * 2 + 1] = positions[note * 2 + 1]! * k + y;
    }
    const sizeOf = (note: number) => Math.max(radiusOf(degree[note]!) * k, 1);
    // The note looked at: the one under the mouse, or else the one chosen.
    const focus = hover >= 0 ? hover : selected;

    // The lines, in one stroke, each as wide as one point of the screen:
    // tens of thousands of such lines are drawn in the time a few thousand
    // wider ones take. Where the points are small the lines are thin, and
    // are drawn a little darker for it. One whose two ends are off the same
    // side is not in sight.
    context.lineWidth = 1 / ratio;
    context.strokeStyle = faint;
    context.globalAlpha = (focus >= 0 ? 0.16 : 0.42) * (ratio > 1.4 ? 1.4 : 1);
    context.beginPath();
    for (let at = 0; at < edges.length; at += 2) {
      const a = edges[at]! * 2;
      const b = edges[at + 1]! * 2;
      const ax = onScreen[a]!;
      const ay = onScreen[a + 1]!;
      const bx = onScreen[b]!;
      const by = onScreen[b + 1]!;
      if (
        (ax < 0 && bx < 0) ||
        (ax > width && bx > width) ||
        (ay < 0 && by < 0) ||
        (ay > height && by > height)
      )
        continue;
      // From afar, a line between two notes that are one point is no line.
      if (Math.abs(ax - bx) < 1.5 && Math.abs(ay - by) < 1.5) continue;
      context.moveTo(ax, ay);
      context.lineTo(bx, by);
    }
    context.stroke();

    // The notes, one fill for each step of how many they are joined to:
    // the more, the deeper the colour, the few with most drawn last and on
    // top. From afar a note is a point, which is drawn as a square.
    context.globalAlpha = focus >= 0 ? 0.32 : 1;
    for (let step = 0; step < steps.length; step += 1) {
      context.fillStyle = stepColours[step]!;
      context.beginPath();
      for (const note of steps[step]!) {
        const sx = onScreen[note * 2]!;
        const sy = onScreen[note * 2 + 1]!;
        const size = sizeOf(note);
        if (sx + size < 0 || sx - size > width || sy + size < 0 || sy - size > height) continue;
        if (size < 2.2) context.rect(sx - size, sy - size, size * 2, size * 2);
        else {
          context.moveTo(sx + size, sy);
          context.arc(sx, sy, size, 0, FULL_TURN);
        }
      }
      context.fill();
    }
    context.globalAlpha = 1;

    const ring = (note: number) => {
      context.lineWidth = 2;
      context.strokeStyle = ink;
      context.beginPath();
      context.arc(onScreen[note * 2]!, onScreen[note * 2 + 1]!, sizeOf(note) + 3, 0, FULL_TURN);
      context.stroke();
    };
    const near = focus >= 0 ? neighbours.subarray(offsets[focus], offsets[focus + 1]) : null;
    if (focus >= 0 && near) {
      // What the note is joined to, and the lines to it, stand out.
      const fx = onScreen[focus * 2]!;
      const fy = onScreen[focus * 2 + 1]!;
      context.lineWidth = 1.5;
      context.strokeStyle = accent;
      context.globalAlpha = 0.75;
      context.beginPath();
      for (const note of near) {
        context.moveTo(fx, fy);
        context.lineTo(onScreen[note * 2]!, onScreen[note * 2 + 1]!);
      }
      context.stroke();
      context.globalAlpha = 1;
      // Each in its own colour, and not dimmed as the rest are.
      const whole = (note: number, least: number) => {
        const size = Math.max(sizeOf(note), least);
        context.fillStyle = stepColours[stepOf(degree[note]!)]!;
        context.beginPath();
        context.arc(onScreen[note * 2]!, onScreen[note * 2 + 1]!, size, 0, FULL_TURN);
        context.fill();
      };
      for (const note of near) whole(note, 2.5);
      whole(focus, 3.5);
    }
    if (selected >= 0) ring(selected);

    // The names: of the note looked at whatever else, of what it is joined
    // to before the rest, and then of as many as have room.
    const family = style.fontFamily || 'sans-serif';
    const always = [focus, selected].filter((note) => note >= 0);
    // With the names switched off, only the note looked at has one.
    const named = names
      ? namedNotes(shape, positions, view, {
          width,
          height,
          limit: width < 700 ? 45 : 110,
          top: width < 700 ? 8 : 16,
          worthOf: (note) => sizeOf(note) >= NAMED_FROM,
          // A name is about as wide as its letters are many; that is near
          // enough to keep two names apart, and costs nothing to know.
          wideOf: (note) => Math.min((titles[note] ?? '').trim().length || 8, NAME_LETTERS) * 6.4 + 10,
          lowerOf: (note) => sizeOf(note) + 4,
          // With its notebook under it, a name is two lines: the name of the
          // note looked at always, and every name once looked at closely.
          highOf: (note) => (k >= PLACES_FROM || note === focus || note === selected ? 27 : 15),
          first: always,
          sooner: near ?? [],
        })
      : [...new Set(always)];
    const beside = near ? new Set<number>(near) : null;
    context.textAlign = 'center';
    context.textBaseline = 'top';
    context.lineJoin = 'round';
    context.lineWidth = 3;
    context.strokeStyle = ground;
    for (const note of named) {
      const sx = onScreen[note * 2]!;
      const top = onScreen[note * 2 + 1]! + sizeOf(note) + 4;
      const looked = note === focus || note === selected;
      const joined = looked || (beside?.has(note) ?? false);
      context.globalAlpha = focus >= 0 && !joined ? 0.45 : 1;
      context.font = `${looked ? '600 ' : ''}12px ${family}`;
      context.fillStyle = joined ? ink : muted;
      const title = shortTitle(titles[note] ?? '', looked ? 44 : NAME_LETTERS);
      context.strokeText(title, sx, top);
      context.fillText(title, sx, top);
      // Where the note is kept, under its name: for the note looked at, and
      // for all once they are looked at closely.
      const place = places[note];
      if (place && (looked || k >= PLACES_FROM)) {
        context.font = `10px ${family}`;
        context.fillStyle = faint;
        const kept = shortTitle(place, 30);
        context.strokeText(kept, sx, top + 14);
        context.fillText(kept, sx, top + 14);
      }
    }
    context.globalAlpha = 1;
    // How long the drawing took, how large the picture is and how many
    // notes are named in it, for whoever measures it.
    canvas.dataset.drawn = (performance.now() - began).toFixed(1);
    canvas.dataset.zoom = k.toFixed(4);
    canvas.dataset.named = String(named.length);
    // The first of them, which is the one joined to most of those in sight.
    canvas.dataset.first = named.length ? (titles[named[0]!] ?? '') : '';
  }

  const pointOf = (event: { clientX: number; clientY: number }) => {
    const box = canvas.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const found = (point: { x: number; y: number }, reach: number) =>
    shape && ready() ? noteAt(shape, positions, view, point, reach) : -1;

  /** The fingers, or the mouse, that are down, and where each is. */
  const down = new Map<number, { x: number; y: number }>();
  /** What began as one touch: where, and whether it has since become a drag. */
  let press: { x: number; y: number; dragged: boolean; touch: boolean } | null = null;

  const onDown = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const point = pointOf(event);
    down.set(event.pointerId, point);
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // It is followed for as long as it stays over the picture, then.
    }
    press = down.size === 1 ? { ...point, dragged: false, touch: event.pointerType !== 'mouse' } : null;
    if (event.pointerType === 'mouse') canvas.style.cursor = 'grabbing';
  };

  const onMove = (event: PointerEvent) => {
    const point = pointOf(event);
    const before = down.get(event.pointerId);
    if (!before) {
      // A mouse that is over a note, with nothing pressed.
      if (event.pointerType !== 'mouse') return;
      const over = found(point, MOUSE_REACH);
      canvas.style.cursor = over >= 0 ? 'pointer' : 'grab';
      if (over !== hover) {
        hover = over;
        schedule();
      }
      return;
    }
    down.set(event.pointerId, point);
    if (down.size === 1) {
      if (press && !press.dragged) {
        const slack = press.touch ? TOUCH_SLACK : MOUSE_SLACK;
        if (Math.hypot(point.x - press.x, point.y - press.y) <= slack) return;
        press.dragged = true;
      }
      view = { ...view, x: view.x + point.x - before.x, y: view.y + point.y - before.y };
      byHand = true;
      schedule();
      return;
    }
    // Two fingers: larger or smaller by how far apart they are, about the
    // middle between them, which also carries the picture with it.
    const other = [...down.entries()].find(([id]) => id !== event.pointerId)?.[1];
    if (!other) return;
    const apartBefore = Math.hypot(before.x - other.x, before.y - other.y);
    const apart = Math.hypot(point.x - other.x, point.y - other.y);
    const middleBefore = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 };
    const middle = { x: (point.x + other.x) / 2, y: (point.y + other.y) / 2 };
    view = zoomed(
      { ...view, x: view.x + middle.x - middleBefore.x, y: view.y + middle.y - middleBefore.y },
      apartBefore > 0 ? apart / apartBefore : 1,
      middle,
    );
    byHand = true;
    schedule();
  };

  const onUp = (event: PointerEvent) => {
    if (!down.delete(event.pointerId)) return;
    if (event.pointerType === 'mouse') canvas.style.cursor = 'grab';
    const touched = press && !press.dragged && down.size === 0 && event.type === 'pointerup';
    if (touched && press) {
      const note = found(pointOf(event), press.touch ? TOUCH_REACH : MOUSE_REACH);
      selected = note;
      on.select(note);
      schedule();
    }
    if (down.size === 0) press = null;
  };

  const onLeave = () => {
    if (hover < 0) return;
    hover = -1;
    schedule();
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    // A wheel that counts in lines moves more with each of them. Two
    // fingers on a touchpad come with Ctrl, in steps of their own.
    const by = event.deltaMode === 1 ? 0.05 : 0.0016;
    view = zoomed(view, event.ctrlKey ? wheelZoom(event) : Math.exp(-event.deltaY * by), pointOf(event));
    byHand = true;
    schedule();
  };

  const onDouble = (event: MouseEvent) => {
    const note = found(pointOf(event), MOUSE_REACH);
    if (note >= 0) on.open(note);
  };

  const zoom = (factor: number) => {
    view = zoomed(view, factor, { x: width / 2, y: height / 2 });
    byHand = true;
    schedule();
  };
  const fit = () => {
    byHand = false;
    if (ready()) view = fitted(positions, width, height);
    schedule();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = 60;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const by = moves[event.key];
    if (by) {
      view = { ...view, x: view.x + by[0], y: view.y + by[1] };
      byHand = true;
      schedule();
    } else if (event.key === '+' || event.key === '=') zoom(1.3);
    else if (event.key === '-') zoom(1 / 1.3);
    else if (event.key === '0') fit();
    else if (event.key === 'Enter' && selected >= 0) on.open(selected);
    else return;
    event.preventDefault();
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', onDouble);
  canvas.addEventListener('keydown', onKey);
  canvas.style.cursor = 'grab';

  // Drawn again when its place changes size, and when light becomes dark.
  const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
  resized?.observe(canvas);
  const themed = new MutationObserver(schedule);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const dark = window.matchMedia?.('(prefers-color-scheme: dark)');
  dark?.addEventListener('change', schedule);
  measure();

  return {
    show: (nextShape, nextTitles, nextPlaces) => {
      shape = nextShape;
      titles = nextTitles;
      places = nextPlaces;
      hover = -1;
      schedule();
    },
    move: (next) => {
      positions = next;
      if (!byHand && ready()) view = fitted(positions, width, height);
      schedule();
    },
    select: (note) => {
      if (note === selected) return;
      selected = note;
      schedule();
    },
    setNames: (shown) => {
      if (shown === names) return;
      names = shown;
      schedule();
    },
    centre: (note, at = { x: 0.5, y: 0.5 }) => {
      if (!ready() || note < 0) return;
      const k = Math.max(view.k, 1.2);
      view = {
        k,
        x: width * at.x - positions[note * 2]! * k,
        y: height * at.y - positions[note * 2 + 1]! * k,
      };
      byHand = true;
      schedule();
    },
    fit,
    zoom,
    view: () => view,
    setView: (next) => {
      view = next;
      byHand = true;
      schedule();
    },
    positions: () => positions,
    destroy: () => {
      if (frame) window.cancelAnimationFrame(frame);
      resized?.disconnect();
      themed.disconnect();
      dark?.removeEventListener('change', schedule);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDouble);
      canvas.removeEventListener('keydown', onKey);
    },
  };
}
