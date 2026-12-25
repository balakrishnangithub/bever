import { listen } from '@tauri-apps/api/event';
import { create } from 'zustand';

import { api } from '../lib/api';
import { editorSession } from '../lib/editorSession';
import type { ExportProgress, ExportScope } from '../types';
import { plural, useLibraryStore } from './useLibraryStore';

interface ExportState {
  /** An export was asked for and has not ended: also while its file is being chosen. */
  running: boolean;
  /** How far it has come; null until the file is chosen. */
  progress: ExportProgress | null;
  cancelling: boolean;
  start: (scope: ExportScope, suggestedName: string) => Promise<void>;
  cancel: () => Promise<void>;
}

/**
 * An export, from choosing its file to its end. It is one of the things that
 * go on while the library is used: what is shown of it is beside the notes,
 * and nothing waits for it.
 */
export const useExportStore = create<ExportState>((set, get) => ({
  running: false,
  progress: null,
  cancelling: false,

  start: async (scope, suggestedName) => {
    if (get().running) return;
    set({ running: true, progress: null, cancelling: false });
    const library = useLibraryStore.getState();
    const exportId = crypto.randomUUID();
    // One that cannot be followed is still made; its end is told as any.
    const unlisten = await listen<ExportProgress & { exportId: string }>(
      'bever:export-progress',
      ({ payload }) => {
        if (payload.exportId === exportId) set({ progress: payload });
      },
    ).catch(() => () => undefined);
    try {
      // What is typed in the open note belongs in it.
      await editorSession.settle();
      const written = await api.exportNotes(exportId, scope, suggestedName);
      if (written !== null) library.showNotice(`${plural(written, 'note')} exported.`);
      else if (get().cancelling) library.showNotice('Export cancelled. No file was left behind.');
    } catch (error) {
      library.showError(error);
    } finally {
      unlisten();
      set({ running: false, progress: null, cancelling: false });
    }
  },

  cancel: async () => {
    if (!get().running || get().cancelling) return;
    set({ cancelling: true });
    // If it cannot be told, it runs to its end, which is shown as any end is.
    await api.cancelExport().catch(() => undefined);
  },
}));

/** Share of an export that is done, from 0 to 100: by its size, or by its notes when they have no attachments. */
export function exportPercent({ notesDone, notesTotal, bytesWritten, bytesTotal }: ExportProgress): number {
  const byNotes = notesTotal > 0 ? notesDone / notesTotal : 0;
  const bySize = bytesTotal > 0 ? bytesWritten / bytesTotal : byNotes;
  // The texts count for something as well: neither alone says it is done.
  const share = Math.min(1, bySize) * 0.95 + byNotes * 0.05;
  return Math.min(100, Math.floor(share * 100));
}
