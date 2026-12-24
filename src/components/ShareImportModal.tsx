import { useLiveQuery } from 'dexie-react-hooks';
import { previewImport } from '../sync/bundleSync';
import type { ImportMode } from '../sync/types';
import { useState } from 'react';
import { Download, ListMusic, Music2, Users, X } from 'lucide-react';
import type { BandShareBundle } from '../sync/types';

interface ShareImportModalProps {
  bundle: BandShareBundle;
  onImport: (mode: ImportMode, preferences: boolean, revision: string) => Promise<void>;
  onCancel: () => void;
}

export function ShareImportModal({ bundle, onImport, onCancel }: ShareImportModalProps) {
  const [mode, setMode] = useState<ImportMode>(
    bundle.kind === 'personal' ? 'restore' : 'merge',
  );
  const [preferences, setPreferences] = useState(false);
  const preview = useLiveQuery(
    async () => ({ ...(await previewImport(bundle, mode)), mode }),
    [bundle, mode],
  );
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    if (!preview || preview.mode !== mode || busy) return;
    if (
      preview.replaced &&
      !window.confirm(
        'Replace ' + preview.replaced + ' local record(s) with the incoming versions?',
      )
    )
      return;
    setBusy(true);
    try {
      await onImport(mode, preferences, preview.revision);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Review import"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-2xl border border-white/12 bg-[#121722] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30">
              <Download className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {bundle.kind === 'personal'
                  ? 'Restore Personal Backup'
                  : 'Import Shared Bundle'}
              </h2>
              <p className="text-xs text-slate-400">
                {bundle.label || 'Setlist Studio Shared Pack'}
              </p>
            </div>
          </div>
          <button
            disabled={busy}
            onClick={onCancel}
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5 mb-5">
          <div className="rounded-xl border border-white/8 bg-[#181f2e] p-3 text-center">
            <ListMusic className="h-4 w-4 text-amber-400 mx-auto mb-1" />
            <div className="text-lg font-bold text-white">{bundle.setlists.length}</div>
            <div className="text-[11px] text-slate-400">Setlists</div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#181f2e] p-3 text-center">
            <Music2 className="h-4 w-4 text-amber-400 mx-auto mb-1" />
            <div className="text-lg font-bold text-white">{bundle.songs.length}</div>
            <div className="text-[11px] text-slate-400">Songs</div>
          </div>
          <div className="rounded-xl border border-white/8 bg-[#181f2e] p-3 text-center">
            <Users className="h-4 w-4 text-amber-400 mx-auto mb-1" />
            <div className="text-lg font-bold text-white">{bundle.bands.length}</div>
            <div className="text-[11px] text-slate-400">Bands</div>
          </div>
        </div>

        {preview && preview.mode === mode && (
          <div className="mb-4 text-sm text-slate-200" aria-live="polite">
            <p>
              {preview.added} new · {preview.replaced} replaced · {preview.skipped} skipped
            </p>
            {!!preview.conflicts.length && (
              <details className="mt-2">
                <summary className="cursor-pointer">Review matching records</summary>
                {preview.conflicts.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </details>
            )}
            {!!preview.missing.length && (
              <details open className="mt-2 text-amber-300">
                <summary>Missing charts ({preview.missing.length})</summary>
                {preview.missing.map((line, i) => (
                  <div key={i}>{line}</div>
                ))}
              </details>
            )}
          </div>
        )}
        <fieldset disabled={busy} className="space-y-2 mb-6">
          <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#181f2e] p-3 cursor-pointer">
            <input
              type="radio"
              className="mt-1 accent-amber-500"
              checked={mode === 'restore'}
              onChange={() => setMode('restore')}
            />
            <span className="text-sm text-white">
              Restore from backup
              <span className="block text-xs text-slate-400">
                Replace matching items even when this device has newer copies. Keep unrelated
                items.
              </span>
            </span>
          </label>
          {mode === 'restore' && bundle.preferences && (
            <label className="block text-sm text-amber-300">
              <input
                type="checkbox"
                checked={preferences}
                onChange={(e) => setPreferences(e.target.checked)}
              />{' '}
              Restore display, stage and pedal preferences
            </label>
          )}
          <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#181f2e] p-3 cursor-pointer">
            <input
              type="radio"
              checked={mode === 'merge'}
              onChange={() => setMode('merge')}
              className="mt-1 accent-amber-500"
            />
            <div>
              <div className="text-sm font-medium text-white">Smart Merge</div>
              <div className="text-xs text-slate-400">
                Adds new items and updates existing ones only if the incoming copy is newer.
              </div>
            </div>
          </label>
          <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#181f2e] p-3 cursor-pointer">
            <input
              type="radio"
              checked={mode === 'copy'}
              onChange={() => setMode('copy')}
              className="mt-1 accent-amber-500"
            />
            <div>
              <div className="text-sm font-medium text-white">Import as Copies</div>
              <div className="text-xs text-slate-400">
                Creates fresh duplicates so your existing songs and setlists are untouched.
              </div>
            </div>
          </label>
        </fieldset>

        <div className="flex justify-end gap-2">
          <button
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={busy || !preview || preview.mode !== mode}
            className="rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-5 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
          >
            {busy ? 'Importing...' : mode === 'restore' ? 'Restore Backup' : 'Confirm Import'}
          </button>
        </div>
      </div>
    </div>
  );
}
