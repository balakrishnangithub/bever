import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '../lib/api';
import { exportPercent, useExportStore } from './useExportStore';
import { useLibraryStore } from './useLibraryStore';

const heard = vi.hoisted((): { tell: (event: { payload: unknown }) => void } => ({ tell: () => undefined }));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (_name: string, handler: (event: { payload: unknown }) => void) => {
    heard.tell = handler;
    return Promise.resolve(() => undefined);
  },
}));
vi.mock('../lib/api', () => ({
  api: { exportNotes: vi.fn(), cancelExport: vi.fn(() => Promise.resolve()) },
  isNative: true,
}));

const progress = { notesDone: 1, notesTotal: 4, bytesWritten: 50, bytesTotal: 100 };

describe('useExportStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useExportStore.setState({ running: false, progress: null, cancelling: false });
    useLibraryStore.setState({ notice: null, error: null });
  });

  /** An export that ends when it is told to. */
  const begin = async () => {
    let end: (written: number | null) => void = () => {};
    let fail: (error: Error) => void = () => {};
    vi.mocked(api.exportNotes).mockReturnValue(
      new Promise((resolve, reject) => {
        end = resolve;
        fail = reject;
      }),
    );
    const done = useExportStore.getState().start({ kind: 'notes', noteIds: ['a'] }, 'Notes');
    await vi.waitFor(() => expect(api.exportNotes).toHaveBeenCalled());
    const [exportId] = vi.mocked(api.exportNotes).mock.calls[0]!;
    return { done, end: (n: number | null) => end(n), fail: (e: Error) => fail(e), exportId };
  };

  it('shows how far it has come once the file is chosen, and says its end', async () => {
    const { done, end, exportId } = await begin();
    expect(useExportStore.getState()).toMatchObject({ running: true, progress: null });
    heard.tell({ payload: { exportId: 'another', ...progress } });
    expect(useExportStore.getState().progress).toBeNull();
    heard.tell({ payload: { exportId, ...progress } });
    expect(useExportStore.getState().progress).toMatchObject(progress);
    end(4321);
    await done;
    expect(useExportStore.getState()).toMatchObject({ running: false, progress: null });
    expect(useLibraryStore.getState().notice).toBe(`${(4321).toLocaleString()} notes exported.`);
  });

  it('is cancelled, and says so; a dialog that was closed says nothing', async () => {
    const first = await begin();
    await useExportStore.getState().cancel();
    expect(api.cancelExport).toHaveBeenCalledTimes(1);
    expect(useExportStore.getState().cancelling).toBe(true);
    first.end(null);
    await first.done;
    expect(useLibraryStore.getState().notice).toContain('cancelled');

    vi.clearAllMocks();
    useLibraryStore.setState({ notice: null });
    const second = await begin();
    second.end(null);
    await second.done;
    expect(useLibraryStore.getState().notice).toBeNull();
  });

  it('says why it failed, and can be started again', async () => {
    const { done, fail } = await begin();
    // One at a time.
    await useExportStore.getState().start({ kind: 'all' }, 'All');
    expect(api.exportNotes).toHaveBeenCalledTimes(1);
    fail(new Error('the disk is full'));
    await done;
    expect(useLibraryStore.getState().error).toBe('The disk is full');
    expect(useExportStore.getState().running).toBe(false);
  });
});

describe('exportPercent', () => {
  it('goes by size, and by notes where there are no attachments', () => {
    expect(exportPercent({ notesDone: 0, notesTotal: 10, bytesWritten: 0, bytesTotal: 100 })).toBe(0);
    expect(exportPercent({ notesDone: 1, notesTotal: 10, bytesWritten: 50, bytesTotal: 100 })).toBe(48);
    expect(exportPercent({ notesDone: 5, notesTotal: 10, bytesWritten: 900, bytesTotal: 0 })).toBe(50);
    expect(exportPercent({ notesDone: 9, notesTotal: 10, bytesWritten: 200, bytesTotal: 100 })).toBe(99);
    expect(exportPercent({ notesDone: 10, notesTotal: 10, bytesWritten: 200, bytesTotal: 100 })).toBe(100);
  });
});
