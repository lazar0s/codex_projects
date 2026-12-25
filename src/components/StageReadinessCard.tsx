import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bluetooth,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Footprints,
  HardDrive,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  WifiOff,
  Zap,
} from "lucide-react";
import { db } from "../db/database";
import { updateSettings } from "../db/repository";
import { useDisplayState } from "../hooks/useDisplayState";
import { usePwaUpdate } from "../hooks/usePwaUpdate";
import { formatKeyBadge } from "../hooks/useStageControls";
import { formatShortDate } from "../lib/chordpro/format";
import {
  detectThomannHardwareMode,
  normalizePedalKey,
  resolvePedalKeyInput,
} from "../lib/footswitch";
import { downloadJsonFile, exportDeviceBackup } from "../sync/bundleSync";
import type { AppSettings, Setlist, Song } from "../types/models";

export interface StageReadinessCardProps {
  songs: Song[];
  setlists: Setlist[];
  settings: AppSettings;
  notify: (text: string, tone?: "success" | "info" | "error") => void;
  onJumpToPedalTest?: () => void;
  onTriggerImportFile?: () => void;
}

interface OfflineAuditState {
  checking: boolean;
  swControlled: boolean;
  swRegistered: boolean;
  cachedAssetCount: number;
  dbAccessible: boolean;
  storagePersisted: boolean | null;
  storageUsageMb: number | null;
  storageQuotaMb: number | null;
  rehearsalSummary: string | null;
}

const APP_BUILD_VERSION = "1.0.0";
const BACKUP_STALE_DAYS = 14;
const PEDAL_STALE_DAYS = 7;

function daysSinceIso(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.floor((Date.now() - parsed) / 86_400_000));
}

function formatAgeLabel(iso: string | null | undefined): string {
  const days = daysSinceIso(iso);
  if (days === null) return "Never";
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days} days ago`;
}

export function StageReadinessCard({
  songs,
  setlists,
  settings,
  notify,
  onJumpToPedalTest,
  onTriggerImportFile,
}: StageReadinessCardProps) {
  const displayState = useDisplayState();
  const pwaUpdate = usePwaUpdate();

  const [audit, setAudit] = useState<OfflineAuditState>({
    checking: true,
    swControlled: false,
    swRegistered: false,
    cachedAssetCount: 0,
    dbAccessible: true,
    storagePersisted: null,
    storageUsageMb: null,
    storageQuotaMb: null,
    rehearsalSummary: null,
  });
  const [testingPedal, setTestingPedal] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [showIpadGuide, setShowIpadGuide] = useState(
    () => displayState.platform === "ipad-ios" && !displayState.isStandalone,
  );
  const [showThomannMatrix, setShowThomannMatrix] = useState(false);

  const measureEnvironment = useCallback(
    async (requestPersist = false): Promise<OfflineAuditState> => {
      let swControlled = false;
      let swRegistered = false;
      let cachedAssetCount = 0;
      let dbAccessible = false;
      let storagePersisted: boolean | null = null;
      let storageUsageMb: number | null = null;
      let storageQuotaMb: number | null = null;

      try {
        await db.settings.get("singleton");
        dbAccessible = true;
      } catch {
        dbAccessible = false;
      }

      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        try {
          swControlled = Boolean(navigator.serviceWorker.controller);
          const reg = await navigator.serviceWorker.getRegistration();
          swRegistered = Boolean(
            reg?.active || reg?.installing || reg?.waiting,
          );
        } catch {
          // Ignore serviceWorker lookup errors on restricted origins
        }
      }

      if (typeof window !== "undefined" && "caches" in window) {
        try {
          const cacheNames = await window.caches.keys();
          let totalEntries = 0;
          for (const name of cacheNames) {
            const cache = await window.caches.open(name);
            const requests = await cache.keys();
            totalEntries += requests.length;
          }
          cachedAssetCount = totalEntries;
        } catch {
          cachedAssetCount = 0;
        }
      }

      if (typeof navigator !== "undefined" && navigator.storage) {
        try {
          if (
            requestPersist &&
            typeof navigator.storage.persist === "function"
          ) {
            storagePersisted = await navigator.storage.persist();
          } else if (typeof navigator.storage.persisted === "function") {
            storagePersisted = await navigator.storage.persisted();
          }
        } catch {
          storagePersisted = null;
        }

        try {
          if (typeof navigator.storage.estimate === "function") {
            const est = await navigator.storage.estimate();
            if (typeof est.usage === "number") {
              storageUsageMb =
                Math.round((est.usage / (1024 * 1024)) * 10) / 10;
            }
            if (typeof est.quota === "number" && est.quota > 0) {
              storageQuotaMb = Math.round(est.quota / (1024 * 1024));
            }
          }
        } catch {
          // Ignore storage estimate errors
        }
      }

      return {
        checking: false,
        swControlled,
        swRegistered,
        cachedAssetCount,
        dbAccessible,
        storagePersisted,
        storageUsageMb,
        storageQuotaMb,
        rehearsalSummary: null,
      };
    },
    [],
  );

  useEffect(() => {
    let active = true;
    void measureEnvironment(false).then((next) => {
      if (active) setAudit(next);
    });
    return () => {
      active = false;
    };
  }, [measureEnvironment]);

  // Inline 15-second live pedal verification listener
  useEffect(() => {
    if (!testingPedal) return;

    const timer = window.setTimeout(() => {
      setTestingPedal(false);
    }, 15_000);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (e.key === "Escape") {
        setTestingPedal(false);
        return;
      }

      const resolved = resolvePedalKeyInput(e.key, e.code, settings);
      if (!resolved) return;

      e.preventDefault();
      const norm = normalizePedalKey(e.key, e.code);
      const detected = detectThomannHardwareMode(norm);
      const verifiedAt = new Date().toISOString();
      setTestingPedal(false);
      void updateSettings({
        lastPedalVerifiedAt: verifiedAt,
        lastPedalVerifiedProfile: `${detected.modeLabel} (${formatKeyBadge(norm)})`,
      })
        .then(() => {
          notify(
            `Pedal verified: ${formatKeyBadge(norm)} (${detected.modeLabel}).`,
            "success",
          );
        })
        .catch(() => {
          notify(
            "Detected pedal input, but could not save timestamp.",
            "error",
          );
        });
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [testingPedal, settings, notify]);

  const missingSetlistIntegrity = useMemo(() => {
    const activeSongIds = new Set(songs.map((s) => s.id));
    let missingCount = 0;
    const affectedNames: string[] = [];

    for (const list of setlists) {
      let listMissing = 0;
      for (const item of list.items) {
        if (item.type === "song" && !activeSongIds.has(item.songId)) {
          missingCount += 1;
          listMissing += 1;
        }
      }
      if (listMissing > 0) {
        affectedNames.push(list.name);
      }
    }

    return { missingCount, affectedNames };
  }, [songs, setlists]);

  const handleRunOfflineCheck = async () => {
    setAudit((prev) => ({ ...prev, checking: true, rehearsalSummary: null }));
    const measured = await measureEnvironment(true);
    const readyOffline =
      displayState.isSecureContext &&
      (measured.swControlled || measured.swRegistered) &&
      measured.cachedAssetCount > 0 &&
      measured.dbAccessible;

    const rehearsalSummary = readyOffline
      ? `Offline check passed: ${measured.cachedAssetCount} app assets cached and ${songs.length} local charts readable. Rehearse once with Airplane Mode ON (Bluetooth ON) before leaving for the venue.`
      : "Offline cache is incomplete on this origin. Open the production HTTPS deployment (or local preview) while online so the Service Worker finishes caching assets.";

    setAudit({
      ...measured,
      rehearsalSummary,
    });
    notify(
      readyOffline
        ? "Offline readiness verified."
        : "Offline cache not active yet — see Stage Readiness details.",
      readyOffline ? "success" : "info",
    );
  };

  const handleBackupNow = async () => {
    setBackingUp(true);
    try {
      const bundle = await exportDeviceBackup(true);
      const nowIso = new Date().toISOString();
      downloadJsonFile(
        `setlist-studio-backup-${nowIso.slice(0, 10)}.setlist.json`,
        bundle,
      );
      await updateSettings({ lastPersonalBackupAt: nowIso });
      notify("Downloaded personal backup (.setlist.json).", "success");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Failed to export backup.",
        "error",
      );
    } finally {
      setBackingUp(false);
    }
  };

  const handleInstallPrompt = async () => {
    const outcome = await displayState.promptInstall();
    if (outcome === "accepted") {
      notify("Setlist Studio installation accepted.", "success");
    } else if (outcome === "unavailable") {
      setShowIpadGuide(true);
    }
  };

  const wakeLockSupported =
    typeof navigator !== "undefined" && "wakeLock" in navigator;
  const wakeLockReady = wakeLockSupported && settings.keepAwake;

  const offlineCacheReady =
    (audit.swControlled || audit.swRegistered) && audit.cachedAssetCount > 0;

  const backupDays = daysSinceIso(settings.lastPersonalBackupAt);
  const backupFresh = backupDays !== null && backupDays <= BACKUP_STALE_DAYS;

  const pedalDays = daysSinceIso(settings.lastPedalVerifiedAt);
  const pedalFresh = pedalDays !== null && pedalDays <= PEDAL_STALE_DAYS;

  const platformLabel =
    displayState.platform === "ipad-ios"
      ? "iPad / iOS"
      : displayState.platform === "android"
        ? "Android"
        : "Desktop";

  const storageDetail =
    audit.storageUsageMb !== null
      ? ` · ${audit.storageUsageMb} MB used${
          audit.storageQuotaMb ? ` of ${audit.storageQuotaMb} MB` : ""
        }${
          audit.storagePersisted === true
            ? " · Persistent"
            : audit.storagePersisted === false
              ? " · Best-effort storage"
              : ""
        }`
      : "";

  const rows: Array<{
    id: string;
    ok: boolean;
    label: string;
    detail: string;
  }> = [
    {
      id: "secure",
      ok: displayState.isSecureContext,
      label: displayState.isSecureContext
        ? "Secure connection"
        : "Unencrypted HTTP connection",
      detail: displayState.isSecureContext
        ? "HTTPS / local secure context verified"
        : "Host on HTTPS (e.g. Cloudflare Pages) for offline PWA & wake lock",
    },
    {
      id: "standalone",
      ok: displayState.isStandalone,
      label: displayState.isStandalone
        ? `Running as installed app (${platformLabel})`
        : `Running in browser tab (${platformLabel})`,
      detail: displayState.isStandalone
        ? "Standalone launch without browser URL bar"
        : displayState.platform === "ipad-ios"
          ? "Export backup first, then use Safari Share → Add to Home Screen"
          : "Install to Home Screen for maximum chart height & offline launch",
    },
    {
      id: "offline",
      ok: offlineCacheReady,
      label: offlineCacheReady
        ? "Offline application cached"
        : audit.checking
          ? "Checking offline application cache..."
          : "Offline cache not active yet",
      detail: offlineCacheReady
        ? `${audit.cachedAssetCount} precached assets${storageDetail}`
        : "Run production build over HTTPS so the Service Worker caches the app",
    },
    {
      id: "database",
      ok: audit.dbAccessible && missingSetlistIntegrity.missingCount === 0,
      label: audit.dbAccessible
        ? `${songs.length} songs · ${setlists.length} setlists available`
        : "Local IndexedDB unavailable",
      detail: !audit.dbAccessible
        ? "Check browser storage permissions or exit Private Browsing"
        : missingSetlistIntegrity.missingCount > 0
          ? `${missingSetlistIntegrity.missingCount} missing chart ref(s) in: ${missingSetlistIntegrity.affectedNames.join(", ")}`
          : `All setlist chart references verified${storageDetail}`,
    },
    {
      id: "wakelock",
      ok: wakeLockReady,
      label: wakeLockReady
        ? "Screen wake lock enabled"
        : !settings.keepAwake
          ? "Keep Screen Awake is turned off"
          : "Screen Wake Lock API unavailable",
      detail: wakeLockReady
        ? displayState.platform === "ipad-ios"
          ? "Active in Stage Mode · Also set iPad Auto-Lock to Never (or Guided Access) for long sets"
          : "Automatically prevents screen dimming while Stage Mode is open"
        : "Enable Keep Screen Awake in Settings or use a modern HTTPS browser",
    },
    {
      id: "pedal",
      ok: pedalFresh,
      label: pedalFresh
        ? "Pedal input tested"
        : "Pedal input not verified recently",
      detail: settings.lastPedalVerifiedAt
        ? `Last tested ${formatAgeLabel(settings.lastPedalVerifiedAt)}${
            settings.lastPedalVerifiedProfile
              ? ` · ${settings.lastPedalVerifiedProfile}`
              : ""
          }`
        : "Pair your Bluetooth pedal and click Test Pedal below before the gig",
    },
    {
      id: "backup",
      ok: backupFresh,
      label: backupFresh
        ? `Last backup ${formatAgeLabel(settings.lastPersonalBackupAt).toLowerCase()}`
        : settings.lastPersonalBackupAt
          ? `Last backup ${formatAgeLabel(settings.lastPersonalBackupAt).toLowerCase()}`
          : "No backup exported on this device yet",
      detail: settings.lastPersonalBackupAt
        ? `Recorded ${formatShortDate(settings.lastPersonalBackupAt)}`
        : "Export a .setlist.json copy before installing to Home Screen or gigging",
    },
    {
      id: "version",
      ok: !pwaUpdate.updateAvailable,
      label: pwaUpdate.updateAvailable
        ? `Update waiting (currently v${APP_BUILD_VERSION})`
        : `Build v${APP_BUILD_VERSION} up to date`,
      detail: pwaUpdate.updateAvailable
        ? "Install waiting update between sets — active Stage Mode is never interrupted"
        : "No pending Service Worker update queued",
    },
  ];

  const passedCount = rows.filter((r) => r.ok).length;

  return (
    <section
      aria-label="Stage Readiness"
      className="rounded-2xl border border-white/10 bg-[#121722] p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30">
            <ShieldCheck className="h-5 w-5 text-amber-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">
              Stage Readiness Check
            </h2>
            <p className="text-xs text-slate-400">
              Measured pre-gig diagnostics for offline reliability, tablet
              installation, and Bluetooth pedals
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            passedCount === rows.length
              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
              : "bg-amber-500/15 text-amber-300 border border-amber-400/30"
          }`}
        >
          {passedCount}/{rows.length} Ready
        </span>
      </div>

      {/* Measured Indicator Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-[#161d2b] px-3.5 py-2.5"
          >
            {row.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white">
                {row.label}
              </div>
              <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                {row.detail}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Action Bar */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        {displayState.canPromptInstall && !displayState.isStandalone && (
          <button
            type="button"
            onClick={() => void handleInstallPrompt()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 cursor-pointer"
          >
            <Smartphone className="h-3.5 w-3.5" />
            Install App
          </button>
        )}

        <button
          type="button"
          onClick={() => setTestingPedal((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer ${
            testingPedal
              ? "border-amber-400 bg-amber-500 text-slate-950 animate-pulse"
              : "border-white/12 bg-[#181f2e] hover:bg-[#20293d] text-slate-100"
          }`}
        >
          <Footprints className="h-3.5 w-3.5" />
          {testingPedal ? "Step on Pedal Now..." : "Test Pedal"}
        </button>

        {onJumpToPedalTest && (
          <button
            type="button"
            onClick={onJumpToPedalTest}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#181f2e] hover:bg-[#20293d] px-3 py-2 text-xs font-medium text-slate-300 cursor-pointer"
          >
            <Bluetooth className="h-3.5 w-3.5 text-amber-400" />
            Pedal Setup
          </button>
        )}

        <button
          type="button"
          disabled={backingUp}
          onClick={() => void handleBackupNow()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-amber-300 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          {backingUp ? "Exporting..." : "Backup Now"}
        </button>

        {onTriggerImportFile && (
          <button
            type="button"
            onClick={onTriggerImportFile}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#181f2e] hover:bg-[#20293d] px-3 py-2 text-xs font-medium text-slate-200 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            Restore File
          </button>
        )}

        <button
          type="button"
          disabled={audit.checking}
          onClick={() => void handleRunOfflineCheck()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#181f2e] hover:bg-[#20293d] disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${audit.checking ? "animate-spin" : ""}`}
          />
          Run Offline Readiness Check
        </button>

        {pwaUpdate.updateAvailable && (
          <button
            type="button"
            disabled={pwaUpdate.updating}
            onClick={pwaUpdate.applyUpdate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" />
            Apply Waiting Update
          </button>
        )}
      </div>

      {audit.rehearsalSummary && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-3 text-xs text-emerald-200"
        >
          <WifiOff className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <span>{audit.rehearsalSummary}</span>
        </div>
      )}

      {/* Guided iPad Storage Isolation & Android Installation Accordion */}
      <div className="space-y-2 pt-1 border-t border-white/8">
        <button
          type="button"
          onClick={() => setShowIpadGuide((v) => !v)}
          className="w-full flex items-center justify-between rounded-xl border border-amber-400/25 bg-amber-500/8 px-3.5 py-2.5 text-left text-xs font-semibold text-amber-200 hover:bg-amber-500/12 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <HardDrive className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            iPad &amp; Android Home Screen Installation &amp; Library Migration
          </span>
          {showIpadGuide ? (
            <ChevronUp className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" />
          )}
        </button>

        {showIpadGuide && (
          <div className="rounded-xl border border-white/10 bg-[#161d2b] p-3.5 text-xs text-slate-300 space-y-2.5">
            <div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-200 leading-relaxed">
              <strong>Important iPadOS Storage Rule:</strong> When you tap{" "}
              <em>Add to Home Screen</em> in Safari, iPadOS creates a brand-new,
              isolated local storage container. Songs created in regular Safari
              do <strong>not</strong> transfer automatically. Always export a
              backup before installing!
            </div>
            <ol className="list-decimal pl-4 space-y-1 text-[11px] text-slate-300 leading-relaxed">
              <li>
                Tap <strong>Backup Now</strong> above in Safari to save your{" "}
                <code>.setlist.json</code> file to Files/Downloads.
              </li>
              <li>
                In Safari, tap <strong>Share (↑)</strong> →{" "}
                <strong>Add to Home Screen</strong> (on Android Chrome, tap{" "}
                <strong>Install App</strong> or <strong>⋮ → Install app</strong>
                ).
              </li>
              <li>
                Open <strong>Setlist Studio</strong> from your Home Screen icon
                (iPad keeps a clean black top bar with battery &amp; clock
                visible; Android enters immersive fullscreen on Stage Mode).
              </li>
              <li>
                Go to <strong>Band &amp; Sync → Import Bundle</strong> and
                restore your <code>.setlist.json</code> file.
              </li>
              <li>
                Confirm your <strong>Songs</strong> and{" "}
                <strong>Setlists</strong> counts match in this panel.
              </li>
              <li>
                Enable <strong>Airplane Mode</strong> (keep Bluetooth ON), close
                and reopen the installed app, and test one song turn.
              </li>
            </ol>
          </div>
        )}

        {/* Thomann Pageturn 602473 Platform Compatibility Table */}
        <button
          type="button"
          onClick={() => setShowThomannMatrix((v) => !v)}
          className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#161d2b] px-3.5 py-2.5 text-left text-xs font-semibold text-slate-200 hover:bg-white/6 cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Bluetooth className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            Thomann Pageturn (602473) Mode Priority &amp; OS Compatibility
          </span>
          {showThomannMatrix ? (
            <ChevronUp className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" />
          )}
        </button>

        {showThomannMatrix && (
          <div className="rounded-xl border border-white/10 bg-[#161d2b] p-3.5 text-[11px] text-slate-300 space-y-2">
            <p className="text-slate-400">
              Bluetooth HID key delivery depends on your tablet OS and active
              hardware LED mode. Test in this priority order:
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="py-1.5 pr-3 font-semibold">LED Mode</th>
                    <th className="py-1.5 pr-3 font-semibold">Signals</th>
                    <th className="py-1.5 font-semibold">
                      Stage Recommendation
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold text-emerald-300">
                      Mode 1
                    </td>
                    <td className="py-1.5 pr-3 font-mono">PgUp / PgDn</td>
                    <td className="py-1.5">
                      <strong>Primary stage profile</strong> on both iPad and
                      Android
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold text-emerald-300">
                      Mode 3
                    </td>
                    <td className="py-1.5 pr-3 font-mono">↑ / ↓ Arrows</td>
                    <td className="py-1.5">
                      <strong>Preferred alternative</strong> if Mode 1 is
                      remapped
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold text-sky-300">
                      Mode 2
                    </td>
                    <td className="py-1.5 pr-3 font-mono">← / → or Q / E</td>
                    <td className="py-1.5">
                      Verify your firmware key variant in Test Pedal before
                      gigging
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold text-sky-300">
                      Mode 5
                    </td>
                    <td className="py-1.5 pr-3 font-mono">Space / Enter</td>
                    <td className="py-1.5">
                      Stage Mode keeps focus off buttons; test once after
                      tapping HUD controls
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 pr-3 font-semibold text-amber-300">
                      Mode 4
                    </td>
                    <td className="py-1.5 pr-3 font-mono">Media Prev / Next</td>
                    <td className="py-1.5 text-amber-200">
                      <strong>Highest risk of OS interception</strong> — iPadOS
                      or Android may consume media commands before the browser
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
