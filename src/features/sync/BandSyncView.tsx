import { useDeleteItem } from "../../components/DeleteProvider";
import { StageReadinessCard } from "../../components/StageReadinessCard";
import { useEffect, useRef, useState } from "react";
import {
  Cloud,
  Copy,
  Download,
  HardDrive,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { generateId, saveBand, updateSettings } from "../../db/repository";
import { formatShortDate, slugifyFilename } from "../../lib/chordpro/format";
import {
  downloadJsonFile,
  exportFullBundle,
  exportDeviceBackup,
  validateAndParseBundle,
} from "../../sync/bundleSync";
import { syncEngine } from "../../sync/syncEngine";
import type { BandShareBundle } from "../../sync/types";
import type {
  AppSettings,
  Band,
  Setlist,
  Song,
  SyncOutboxEntry,
} from "../../types/models";

interface BandSyncViewProps {
  bands: Band[];
  songs: Song[];
  setlists: Setlist[];
  outbox: SyncOutboxEntry[];
  settings: AppSettings;
  onRequestImportBundle: (bundle: BandShareBundle) => void;
  notify: (text: string, tone?: "success" | "info" | "error") => void;
}

export function BandSyncView({
  bands,
  songs,
  setlists,
  outbox,
  settings,
  onRequestImportBundle,
  notify,
}: BandSyncViewProps) {
  const deleteItem = useDeleteItem();
  const [includeSettings, setIncludeSettings] = useState(true);
  const [newBandName, setNewBandName] = useState("");
  const [newBandDesc, setNewBandDesc] = useState("");
  const [memberDrafts, setMemberDrafts] = useState<
    Record<
      string,
      {
        name: string;
        instrument: string;
        email: string;
        role?: Band["members"][number]["role"];
      }
    >
  >({});
  const [syncEndpoint, setSyncEndpoint] = useState(settings.syncEndpoint);
  const [lyricsProxyUrl, setLyricsProxyUrl] = useState(
    settings.lyricsProxyUrl ?? "",
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSyncEndpoint(settings.syncEndpoint);
  }, [settings.syncEndpoint]);

  useEffect(() => {
    setLyricsProxyUrl(settings.lyricsProxyUrl ?? "");
  }, [settings.lyricsProxyUrl]);

  const handleCreateBand = async () => {
    if (!newBandName.trim()) return;
    const code = `${
      newBandName
        .trim()
        .slice(0, 6)
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "") || "BAND"
    }-${Math.floor(100 + Math.random() * 900)}`;
    await saveBand({
      bandId: null,
      name: newBandName.trim(),
      description: newBandDesc.trim(),
      inviteCode: code,
      members: [],
    });
    setNewBandName("");
    setNewBandDesc("");
    notify("Created band workspace.", "success");
  };

  const handleAddMember = async (band: Band) => {
    const draft = memberDrafts[band.id];
    if (!draft?.name.trim()) return;
    await saveBand({
      ...band,
      members: [
        ...band.members,
        {
          id: generateId("mem"),
          name: draft.name.trim(),
          email: draft.email.trim(),
          instrument: draft.instrument.trim() || "Musician",
          role: draft.role ?? "member",
        },
      ],
    });
    setMemberDrafts((prev) => ({
      ...prev,
      [band.id]: { name: "", instrument: "", email: "" },
    }));
    notify(`Added ${draft.name.trim()} to ${band.name}.`, "success");
  };

  const handleRemoveMember = async (band: Band, memberId: string) => {
    await saveBand({
      ...band,
      members: band.members.filter((m) => m.id !== memberId),
    });
  };

  const handleExportFull = async () => {
    const bundle = await exportDeviceBackup(includeSettings);
    const nowIso = new Date().toISOString();
    downloadJsonFile(
      `setlist-studio-backup-${nowIso.slice(0, 10)}.setlist.json`,
      bundle,
    );
    await updateSettings({ lastPersonalBackupAt: nowIso }).catch(() => {});
    notify("Downloaded personal backup (.setlist.json).", "success");
  };

  const handleExportBand = async (band: Band) => {
    if (
      !window.confirm(
        "Export songs, setlists and the band roster including emails and invite code? Device settings stay private.",
      )
    )
      return;
    const bundle = await exportFullBundle(band.id);
    downloadJsonFile(`${slugifyFilename(band.name)}-band.setlist.json`, bundle);
    notify(`Exported "${band.name}" band bundle.`, "success");
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const bundle = validateAndParseBundle(text);
      onRequestImportBundle(bundle);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Invalid bundle file.",
        "error",
      );
    }
  };

  const handleCheckSync = async () => {
    const result = await syncEngine.runSync();
    notify(result.message, result.status === "error" ? "error" : "info");
  };

  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">
          Band &amp; Sync Hub
        </h1>
        {settings.showHelperText && (
          <p className="text-sm text-slate-400 mt-0.5">
            Local-first IndexedDB storage today, architected with an outbox
            queue for instant cloud sync later.
          </p>
        )}
      </div>

      {/* Stage Readiness Pre-Gig Diagnostic Panel */}
      <StageReadinessCard
        songs={songs}
        setlists={setlists}
        settings={settings}
        notify={notify}
        onTriggerImportFile={() => fileInputRef.current?.click()}
      />

      {/* Sync Engine & Local Storage Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-white/10 bg-[#121722] p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/25">
                <HardDrive className="h-5 w-5 text-emerald-400" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Local-First Database
                </h2>
                <p className="text-xs text-slate-400">
                  Stored offline in IndexedDB (Dexie)
                </p>
              </div>
            </div>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              Active
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2.5 mb-4">
            <div className="rounded-xl bg-[#181f2e] p-3 text-center">
              <div className="text-lg font-bold text-white">{songs.length}</div>
              <div className="text-[11px] text-slate-400">Songs</div>
            </div>
            <div className="rounded-xl bg-[#181f2e] p-3 text-center">
              <div className="text-lg font-bold text-white">
                {setlists.length}
              </div>
              <div className="text-[11px] text-slate-400">Setlists</div>
            </div>
            <div className="rounded-xl bg-[#181f2e] p-3 text-center">
              <div className="text-lg font-bold text-amber-300">
                {outbox.length}
              </div>
              <div className="text-[11px] text-slate-400">Sync Queue</div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <label className="text-xs text-slate-300">
              <input
                className="accent-amber-400"
                type="checkbox"
                checked={includeSettings}
                onChange={(e) => setIncludeSettings(e.target.checked)}
              />{" "}
              Include display and pedal preferences
            </label>
            <button
              onClick={() =>
                void handleExportFull().catch((e) => notify(e.message, "error"))
              }
              className="flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Personal Backup (.setlist.json)
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.setlist.json"
              className="hidden"
              onChange={(e) => {
                void handleImportFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#181f2e] hover:bg-[#20293d] px-3.5 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              Import Bundle
            </button>
          </div>
        </div>

        {/* Cloud Sync Adapter Readiness */}
        <div className="rounded-2xl border border-white/10 bg-[#121722] p-5">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-400/25">
                <Cloud className="h-5 w-5 text-sky-400" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Cloud Sync Adapter
                </h2>
                <p className="text-xs text-slate-400">
                  {syncEngine.getAdapterName()}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-slate-700/60 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
              Local only
            </span>
          </div>

          {settings.showHelperText && (
            <p className="text-xs text-slate-400 leading-relaxed mb-3">
              Songs, setlists and band edits are queued on this device. No cloud
              service is connected. Use a personal backup for recovery or export
              a pack to share with the band.
            </p>
          )}

          <div className="flex gap-2 mb-3">
            <input
              value={syncEndpoint}
              onChange={(e) => setSyncEndpoint(e.target.value)}
              onBlur={() =>
                void updateSettings({ syncEndpoint: syncEndpoint.trim() })
              }
              placeholder="Future API endpoint URL (optional)"
              className="flex-1 rounded-xl border border-white/10 bg-[#181f2e] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
            <button
              onClick={() => void handleCheckSync()}
              className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#181f2e] hover:bg-[#20293d] px-3 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Check
            </button>
          </div>

          <div className="text-[11px] text-slate-500 mb-4">
            Last cloud sync:{" "}
            {settings.lastSyncedAt
              ? formatShortDate(settings.lastSyncedAt)
              : "Never (local-only mode)"}
          </div>

          <div className="pt-3 border-t border-white/8">
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
              Greek Lyrics Proxy URL (Optional — Built in on Cloudflare Pages)
            </label>
            <input
              value={lyricsProxyUrl}
              onChange={(e) => setLyricsProxyUrl(e.target.value)}
              onBlur={() =>
                void updateSettings({ lyricsProxyUrl: lyricsProxyUrl.trim() })
              }
              placeholder="Auto (/api/lyrics on Cloudflare Pages or http://localhost:3001/api/lyrics)"
              className="w-full rounded-xl border border-white/10 bg-[#181f2e] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Band Workspaces */}
      <div className="rounded-2xl border border-white/10 bg-[#121722] p-5">
        <div className="flex items-center gap-2.5 mb-4">
          <Users className="h-5 w-5 text-amber-400" />
          <h2 className="text-base font-bold text-white">
            Bands &amp; Bandmates
          </h2>
        </div>

        {/* Create Band */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-6">
          <input
            value={newBandName}
            onChange={(e) => setNewBandName(e.target.value)}
            placeholder="New band name"
            className="rounded-xl border border-white/10 bg-[#181f2e] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
          />
          <input
            value={newBandDesc}
            onChange={(e) => setNewBandDesc(e.target.value)}
            placeholder="Short description (optional)"
            className="rounded-xl border border-white/10 bg-[#181f2e] px-3.5 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
          />
          <button
            onClick={() =>
              void handleCreateBand().catch(() =>
                notify("Could not save this band.", "error"),
              )
            }
            disabled={!newBandName.trim()}
            className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 px-4 py-2 text-sm font-semibold text-slate-950 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create Band
          </button>
        </div>

        <div className="space-y-4">
          {bands.map((band) => {
            const draft = memberDrafts[band.id] ?? {
              name: "",
              instrument: "",
              email: "",
            };
            const bandSongCount = songs.filter(
              (s) => s.bandId === band.id,
            ).length;
            const bandSetlistCount = setlists.filter(
              (sl) => sl.bandId === band.id,
            ).length;

            return (
              <div
                key={band.id}
                className="rounded-xl border border-white/10 bg-[#161d2b] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div>
                    <h3 className="text-base font-bold text-white">
                      {band.name}
                    </h3>
                    {band.description && (
                      <p className="text-xs text-slate-400 mt-0.5">
                        {band.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-400">
                      <span>{bandSongCount} songs</span>
                      <span>• {bandSetlistCount} setlists</span>
                      <button
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              band.inviteCode,
                            );
                            notify(
                              `Copied invite code ${band.inviteCode}`,
                              "success",
                            );
                          } catch {
                            window.prompt("Invite code:", band.inviteCode);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded bg-white/8 px-2 py-0.5 font-mono text-[11px] text-amber-300 hover:bg-white/15 cursor-pointer"
                        title="Copy invite code"
                      >
                        <Copy className="h-3 w-3" />
                        {band.inviteCode}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        void handleExportBand(band).catch(() =>
                          notify("Could not export this band.", "error"),
                        )
                      }
                      className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#121722] hover:bg-white/8 px-3 py-1.5 text-xs font-medium text-slate-200 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Export Band Pack
                    </button>
                    <button
                      onClick={async () => {
                        await deleteItem("band", band, band.name);
                      }}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Members */}
                <div className="space-y-1.5 mb-3">
                  {band.members.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-lg bg-[#111622] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-white">
                          {m.name}
                        </span>
                        <span className="text-slate-400 ml-2">
                          {m.instrument}
                        </span>
                        {m.email && (
                          <span className="text-slate-500 ml-2 hidden sm:inline">
                            {m.email}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={"Local role for " + m.name}
                          className="rounded border border-white/10 bg-[#181f2e] px-2 py-1 text-xs text-slate-200 focus:outline-none"
                          value={m.role}
                          onChange={(e) =>
                            void saveBand({
                              ...band,
                              members: band.members.map((member) =>
                                member.id === m.id
                                  ? {
                                      ...member,
                                      role: e.target.value as typeof m.role,
                                    }
                                  : member,
                              ),
                            }).catch(() =>
                              notify("Could not save this role.", "error"),
                            )
                          }
                        >
                          <option value="leader">Leader</option>
                          <option value="member">Member</option>
                          <option value="viewer">Viewer</option>
                        </select>
                        <button
                          onClick={() =>
                            void handleRemoveMember(band, m.id).catch(() =>
                              notify("Could not remove this member.", "error"),
                            )
                          }
                          className="text-slate-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <p className="my-2 text-xs text-slate-400">
                  Roster roles are labels only. They do not control access.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <input
                    value={draft.name}
                    onChange={(e) =>
                      setMemberDrafts((prev) => ({
                        ...prev,
                        [band.id]: { ...draft, name: e.target.value },
                      }))
                    }
                    placeholder="Member name"
                    className="rounded-lg border border-white/10 bg-[#111622] px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    value={draft.instrument}
                    onChange={(e) =>
                      setMemberDrafts((prev) => ({
                        ...prev,
                        [band.id]: { ...draft, instrument: e.target.value },
                      }))
                    }
                    placeholder="Instrument (e.g. Bass)"
                    className="rounded-lg border border-white/10 bg-[#111622] px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    value={draft.email}
                    onChange={(e) =>
                      setMemberDrafts((prev) => ({
                        ...prev,
                        [band.id]: { ...draft, email: e.target.value },
                      }))
                    }
                    placeholder="Email (optional)"
                    className="rounded-lg border border-white/10 bg-[#111622] px-2.5 py-1.5 text-xs text-white"
                  />
                  <select
                    aria-label="New member role"
                    className="rounded-lg border border-white/10 bg-[#181f2e] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                    value={draft.role ?? "member"}
                    onChange={(e) =>
                      setMemberDrafts((prev) => ({
                        ...prev,
                        [band.id]: {
                          ...draft,
                          role: e.target.value as typeof draft.role,
                        },
                      }))
                    }
                  >
                    <option value="leader">Leader</option>
                    <option value="member">Member</option>
                    <option value="viewer">Viewer</option>
                  </select>
                  <button
                    onClick={() =>
                      void handleAddMember(band).catch(() =>
                        notify("Could not add this member.", "error"),
                      )
                    }
                    disabled={!draft.name.trim()}
                    className="flex items-center justify-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add Member
                  </button>
                </div>
              </div>
            );
          })}
          {bands.length === 0 && (
            <p className="text-sm text-slate-400 text-center py-6">
              No bands yet. Create one above to organize shared setlists and
              bandmates.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
