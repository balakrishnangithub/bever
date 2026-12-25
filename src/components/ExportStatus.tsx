import { Download } from 'lucide-react';

import { exportPercent, useExportStore } from '../store/useExportStore';

/** How far an export has come, and the way to end it. The library can be used meanwhile. */
export function ExportStatus() {
  const progress = useExportStore((state) => state.progress);
  const cancelling = useExportStore((state) => state.cancelling);
  const cancel = useExportStore((state) => state.cancel);
  if (!progress) return null;
  const percent = exportPercent(progress);
  return (
    <div className="toast export-status" role="group" aria-label="Export">
      <Download aria-hidden="true" />
      <div>
        <span>
          {cancelling
            ? 'Cancelling the export…'
            : `Exporting ${progress.notesDone.toLocaleString()} of ${progress.notesTotal.toLocaleString()} notes · ${percent}%`}
        </span>
        <progress aria-label="Export progress" max={100} value={percent} />
      </div>
      <button className="text-action" disabled={cancelling} onClick={() => void cancel()}>
        Cancel
      </button>
    </div>
  );
}
