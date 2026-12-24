import { useState } from 'react';
import { Download, ListMusic, Music2, Users, X } from 'lucide-react';
import type { BandShareBundle } from '../sync/types';

interface ShareImportModalProps {
  bundle: BandShareBundle;
  onImport: (mode: 'merge' | 'copy') => Promise<void>;
  onCancel: () => void;
}

export function ShareImportModal({
  bundle,
  onImport,
  onCancel,
}: ShareImportModalProps) {
  const [mode, setMode] = useState<'merge' | 'copy'>('merge');
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onImport(mode);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-white/12 bg-[#121722] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30">
              <Download className="h-5 w-5 text-amber-400" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Import Shared Bundle</h2>
              <p className="text-xs text-slate-400">
                {bundle.label || 'Setlist Studio Shared Pack'}
              </p>
            </div>
          </div>
          <button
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

        <div className="space-y-2 mb-6">
          <label className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#181f2e] p-3 cursor-pointer">
            <input
              type="radio"
              checked={mode === 'merge'}
              onChange={() => setMode('merge')}
              className="mt-1 accent-amber-500"
            />
            <div>
              <div className="text-sm font-medium text-white">Smart Merge (Recommended)</div>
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
        </div>

        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/5 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={busy}
            className="rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-5 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
          >
            {busy ? 'Importing...' : 'Import Bundle'}
          </button>
        </div>
      </div>
    </div>
  );
}
