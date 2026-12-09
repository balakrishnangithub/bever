import {
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from 'd3-force';

/**
 * Where the notes of the graph of links are put.
 *
 * Notes push each other away and a link pulls its two notes together, so
 * that notes joined to each other end up near each other and a note with
 * many links in the middle of them; all are drawn a little towards the
 * centre, which keeps groups that nothing joins from drifting apart. The
 * pushing is reckoned for groups of far notes at once, not for each pair,
 * so that twice the notes cost little more than twice the time.
 */
export interface GraphLayout {
  /** Across and down for each note, one after the other. */
  positions: Float32Array;
  /** Moves the notes on for about this long. Says whether they have come to rest. */
  step: (milliseconds: number) => boolean;
  /** How far the arranging has come, from 0 to 1. */
  progress: () => number;
}

/** What arranging is asked with. */
export interface LayoutRequest {
  count: number;
  /** Two notes for each line. */
  edges: Uint32Array;
  /** Where the notes were before, or nothing. */
  start: Float32Array | null;
}

/** What it answers with, again and again until `done`. */
export interface LayoutAnswer {
  positions: Float32Array;
  done: boolean;
  progress: number;
}

/** How many times the notes are moved before they are left where they are. */
const stepsFor = (count: number) => (count > 20_000 ? 120 : count > 5_000 ? 180 : 300);

/**
 * `edges` is two notes for each line. `start` is where notes were before,
 * with NaN for a note that was not there: a graph that changed a little is
 * arranged from how it was, and stays as one knows it.
 */
export function createLayout(
  count: number,
  edges: ArrayLike<number>,
  start?: Float32Array | null,
): GraphLayout {
  const nodes: SimulationNodeDatum[] = [];
  let placed = 0;
  for (let note = 0; note < count; note += 1) {
    const x = start?.[note * 2];
    const y = start?.[note * 2 + 1];
    if (x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y)) {
      nodes.push({ x, y });
      placed += 1;
    } else nodes.push({});
  }
  const links: { source: number; target: number }[] = [];
  for (let at = 0; at + 1 < edges.length; at += 2) links.push({ source: edges[at]!, target: edges[at + 1]! });

  const steps = stepsFor(count);
  const simulation = forceSimulation(nodes)
    .alphaDecay(1 - Math.pow(0.001, 1 / steps))
    .force('link', forceLink(links).distance(36))
    .force('charge', forceManyBody().strength(-60).theta(0.9).distanceMax(700))
    .force('x', forceX(0).strength(0.05))
    .force('y', forceY(0).strength(0.05))
    .stop();
  // Most notes are where they were: there is less to settle.
  if (count > 0 && placed / count > 0.8) simulation.alpha(0.25);
  const begun = simulation.alpha();

  const positions = new Float32Array(count * 2);
  const read = () => {
    for (let note = 0; note < count; note += 1) {
      const node = nodes[note]!;
      positions[note * 2] = node.x ?? 0;
      positions[note * 2 + 1] = node.y ?? 0;
    }
  };
  read();

  const resting = () => simulation.alpha() < simulation.alphaMin();
  return {
    positions,
    step: (milliseconds) => {
      const until = performance.now() + milliseconds;
      do simulation.tick();
      while (!resting() && performance.now() < until);
      read();
      return resting();
    },
    progress: () => {
      const span = Math.log(begun / simulation.alphaMin());
      return span > 0 ? Math.min(1, Math.max(0, Math.log(begun / simulation.alpha()) / span)) : 1;
    },
  };
}
