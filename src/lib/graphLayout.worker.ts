import { createLayout, type LayoutAnswer, type LayoutRequest } from './graphLayout';

/**
 * Arranges the graph of links away from the page, which stays free to be
 * moved and written in meanwhile. Asked once, with the graph; answers with
 * where the notes are, again and again, until they have come to rest.
 */
interface Scope {
  onmessage: ((event: MessageEvent<LayoutRequest>) => void) | null;
  postMessage: (message: LayoutAnswer, transfer: Transferable[]) => void;
}

/** How long the notes are moved between two answers, in milliseconds. */
const BETWEEN_ANSWERS = 50;

const scope = self as unknown as Scope;
scope.onmessage = ({ data }) => {
  const layout = createLayout(data.count, data.edges, data.start);
  const run = () => {
    const done = layout.step(BETWEEN_ANSWERS);
    const positions = layout.positions.slice();
    scope.postMessage({ positions, done, progress: layout.progress() }, [positions.buffer]);
    if (!done) setTimeout(run, 0);
  };
  run();
};
