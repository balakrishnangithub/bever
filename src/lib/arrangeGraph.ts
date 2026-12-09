import { createLayout, type LayoutAnswer, type LayoutRequest } from './graphLayout';

/**
 * Arranges a graph and says where its notes are as they move, until they
 * rest. The work is done away from the page where that can be had; where
 * it cannot, it is done here in short turns, between which the page is
 * drawn and answers. Returns what stops it.
 */
export function arrangeGraph(
  request: LayoutRequest,
  onPositions: (answer: LayoutAnswer) => void,
): () => void {
  let stopped = false;
  let worker: Worker | null = null;
  const here = () => {
    const layout = createLayout(request.count, request.edges, request.start);
    const turn = () => {
      if (stopped) return;
      const done = layout.step(8);
      onPositions({ positions: layout.positions.slice(), done, progress: layout.progress() });
      if (!done) window.setTimeout(turn, 0);
    };
    window.setTimeout(turn, 0);
  };
  try {
    worker = new Worker(new URL('./graphLayout.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent<LayoutAnswer>) => {
      if (!stopped) onPositions(event.data);
    };
    // A worker that cannot be started says so later, not when it is made.
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      if (!stopped) here();
    };
    worker.postMessage(request);
  } catch {
    worker = null;
    here();
  }
  return () => {
    stopped = true;
    worker?.terminate();
  };
}
