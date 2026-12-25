import type { ReactNode } from "react";
import {
  Cloud,
  Download,
  ListMusic,
  Music2,
  Play,
  RefreshCw,
  SlidersHorizontal,
  WifiOff,
  X,
} from "lucide-react";
import { usePwaUpdate } from "../hooks/usePwaUpdate";
import type { Route } from "../hooks/useHashRoute";
import type { AppSettings, Band } from "../types/models";

interface LayoutProps {
  route: Route;
  navigate: (route: Route) => void;
  bands: Band[];
  settings: AppSettings;
  onChangeBandFilter: (filter: string) => void;
  pendingSyncCount: number;
  isOnline: boolean;
  quickStageSetlistId: string | null;
  children: ReactNode;
}

export function Layout({
  route,
  navigate,
  bands,
  settings,
  onChangeBandFilter,
  pendingSyncCount,
  isOnline,
  quickStageSetlistId,
  children,
}: LayoutProps) {
  const isSetlistsActive =
    route.view === "setlists" || route.view === "setlist-detail";
  const isSongsActive =
    route.view === "songs" ||
    route.view === "song-edit" ||
    route.view === "song-new";
  const isSyncActive = route.view === "sync";
  const isSettingsActive = route.view === "settings";
  const pwaUpdate = usePwaUpdate();

  const navItems: Array<{
    id: string;
    label: string;
    icon: typeof ListMusic;
    active: boolean;
    onClick: () => void;
    badge?: number;
  }> = [
    {
      id: "setlists",
      label: "Setlists",
      icon: ListMusic,
      active: isSetlistsActive,
      onClick: () => navigate({ view: "setlists" }),
    },
    {
      id: "songs",
      label: "Songs",
      icon: Music2,
      active: isSongsActive,
      onClick: () => navigate({ view: "songs" }),
    },
    {
      id: "sync",
      label: "Band & Sync",
      icon: Cloud,
      active: isSyncActive,
      onClick: () => navigate({ view: "sync" }),
      badge:
        settings.showSyncBadges && pendingSyncCount > 0
          ? pendingSyncCount
          : undefined,
    },
    {
      id: "settings",
      label: "Settings",
      icon: SlidersHorizontal,
      active: isSettingsActive,
      onClick: () => navigate({ view: "settings" }),
    },
  ];

  return (
    <div className="flex h-full min-h-dvh bg-[#0b0e14] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex md:w-64 md:flex-col border-r border-white/8 bg-[#0e131d]">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-white/8">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30">
            <Music2 className="h-5 w-5 text-amber-400" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">
              Setlist Studio
            </div>
            {settings.showHelperText && (
              <div className="text-[11px] text-slate-400">
                Local-First Stage App
              </div>
            )}
          </div>
        </div>

        {/* Band / Workspace Switcher */}
        {settings.showWorkspaceSwitcher && (
          <div className="px-4 pt-4 pb-2">
            {settings.showHelperText && (
              <label className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-1.5 px-1">
                Workspace Filter
              </label>
            )}
            <select
              value={settings.activeBandFilter}
              onChange={(e) => onChangeBandFilter(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#151c29] px-3 py-2 text-xs text-slate-200 focus:border-amber-400/60 focus:outline-none"
            >
              <option value="all">All Songs &amp; Setlists</option>
              <option value="personal">Personal Only</option>
              {bands.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Nav Links */}
        <nav className="flex-1 px-3 py-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={item.onClick}
                className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                  item.active
                    ? "bg-amber-500/14 text-amber-300 border border-amber-400/25"
                    : "text-slate-300 hover:bg-white/5 hover:text-white border border-transparent"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Quick Stage Launch + Status */}
        {(quickStageSetlistId || settings.showSyncBadges) && (
          <div className="p-4 border-t border-white/8 space-y-3">
            {quickStageSetlistId && (
              <button
                onClick={() =>
                  navigate({
                    view: "stage-setlist",
                    setlistId: quickStageSetlistId,
                  })
                }
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm py-2.5 transition-colors cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                Enter Stage Mode
              </button>
            )}
            {settings.showSyncBadges && (
              <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                <span className="flex items-center gap-1.5">
                  {isOnline ? (
                    <>
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      Offline Ready
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3.5 w-3.5 text-amber-400" />
                      Offline Mode
                    </>
                  )}
                </span>
                <button
                  onClick={() => navigate({ view: "sync" })}
                  className="flex items-center gap-1 text-slate-400 hover:text-amber-300 cursor-pointer"
                  title="Open Band & Sync Hub"
                >
                  <RefreshCw className="h-3 w-3" />
                  {pendingSyncCount} queued
                </button>
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        {/* Mobile Top Bar */}
        <header className="no-print md:hidden flex items-center justify-between gap-3 px-safe pt-safe pb-3 border-b border-white/8 bg-[#0e131d]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-400/30">
              <Music2 className="h-4 w-4 text-amber-400" />
            </div>
            <span className="text-sm font-bold truncate">Setlist Studio</span>
          </div>
          <div className="flex items-center gap-2">
            {!isOnline && settings.showSyncBadges && (
              <WifiOff className="h-4 w-4 text-amber-400" />
            )}
            {quickStageSetlistId && (
              <button
                onClick={() =>
                  navigate({
                    view: "stage-setlist",
                    setlistId: quickStageSetlistId,
                  })
                }
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Stage
              </button>
            )}
          </div>
        </header>

        {pwaUpdate.updateAvailable && (
          <div
            role="status"
            className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/25 bg-amber-500/12 px-4 py-2 text-xs text-amber-200"
          >
            <span className="flex items-center gap-2 font-medium">
              <Download className="h-3.5 w-3.5 text-amber-400 shrink-0" />A new
              version of Setlist Studio is ready to install between sets.
            </span>
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={pwaUpdate.updating}
                onClick={pwaUpdate.applyUpdate}
                className="rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 px-3 py-1 text-xs font-bold text-slate-950 cursor-pointer"
              >
                {pwaUpdate.updating ? "Updating..." : "Reload to Update"}
              </button>
              <button
                type="button"
                onClick={pwaUpdate.dismissUpdate}
                aria-label="Dismiss update banner"
                className="rounded-lg p-1 text-amber-200/80 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto pb-20 md:pb-0">{children}</main>

        {/* Mobile Bottom Navigation */}
        <nav className="no-print md:hidden fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-white/10 bg-[#0e131d]/95 backdrop-blur px-safe pb-safe pt-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={item.onClick}
                className={`relative flex flex-col items-center gap-1 px-3 py-1 text-[11px] font-medium ${
                  item.active ? "text-amber-400" : "text-slate-400"
                }`}
              >
                <Icon className="h-5 w-5" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="absolute top-0 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-slate-950">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
