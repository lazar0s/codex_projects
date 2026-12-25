import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Bluetooth, Footprints, Info, RotateCcw, Zap } from "lucide-react";
import { updateSettings } from "../db/repository";
import {
  formatKeyBadge,
  type PedalDiagnosticEvent,
} from "../hooks/useStageControls";
import {
  detectThomannHardwareMode,
  EXTENDED_PEDAL_ACTION_LABELS,
  normalizePedalKey,
  PEDAL_PROFILES,
  resolvePedalKeyInput,
} from "../lib/footswitch";
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type ExtendedPedalAction,
  type PedalEdgeBehavior,
  type PedalProfileId,
} from "../types/models";

interface FootswitchSettingsPanelProps {
  settings: AppSettings;
  compact?: boolean;
  externalDiagnostic?: PedalDiagnosticEvent | null;
  onRecordingChange?: (isRecording: boolean) => void;
  notify?: (text: string, tone?: "success" | "info" | "error") => void;
}

const ACTION_OPTIONS = Object.entries(EXTENDED_PEDAL_ACTION_LABELS) as Array<
  [ExtendedPedalAction, string]
>;

export function FootswitchSettingsPanel({
  settings,
  compact = false,
  externalDiagnostic = null,
  onRecordingChange,
  notify,
}: FootswitchSettingsPanelProps) {
  const [bindingSide, setBindingSide] = useState<"left" | "right" | null>(null);
  const [localDiag, setLocalDiag] = useState<PedalDiagnosticEvent | null>(null);
  const [flashSide, setFlashSide] = useState<
    "left" | "right" | "center" | null
  >(null);
  const lastPedalSavedMsRef = useRef(0);

  const activeDiag = externalDiagnostic ?? localDiag;

  useLayoutEffect(() => {
    onRecordingChange?.(bindingSide !== null);
    return () => onRecordingChange?.(false);
  }, [bindingSide, onRecordingChange]);

  // Flash visual pedal pads when an external stage diagnostic arrives
  useEffect(() => {
    if (!externalDiagnostic) return;
    setFlashSide(externalDiagnostic.side);
    const t = window.setTimeout(() => setFlashSide(null), 320);
    return () => window.clearTimeout(t);
  }, [externalDiagnostic]);

  // Standalone pedal tester listener when rendered outside StageView (e.g. inside SettingsView)
  useEffect(() => {
    if (externalDiagnostic !== null || bindingSide !== null) return;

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
      const resolved = resolvePedalKeyInput(e.key, e.code, settings);
      if (!resolved) return;

      e.preventDefault();
      const norm = normalizePedalKey(e.key, e.code);
      const detected = detectThomannHardwareMode(norm);
      const side = resolved.kind === "pedal" ? resolved.side : "center";
      const action =
        resolved.kind === "direct"
          ? resolved.action
          : side === "left"
            ? settings.pedalLeftAction
            : settings.pedalRightAction;

      setLocalDiag({
        side,
        rawKey: formatKeyBadge(norm),
        modeLabel: detected.modeLabel,
        triggerType: "tap",
        action,
        timestamp: Date.now(),
      });
      setFlashSide(side);
      window.setTimeout(() => setFlashSide(null), 320);

      const nowMs = Date.now();
      if (nowMs - lastPedalSavedMsRef.current >= 60_000) {
        lastPedalSavedMsRef.current = nowMs;
        void updateSettings({
          lastPedalVerifiedAt: new Date(nowMs).toISOString(),
          lastPedalVerifiedProfile: `${detected.modeLabel} (${formatKeyBadge(norm)})`,
        }).catch(() => {});
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [externalDiagnostic, bindingSide, settings]);

  // Custom Left/Right key capture
  useLayoutEffect(() => {
    if (!bindingSide) return;

    const onCapture = async (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setBindingSide(null);
        return;
      }
      const norm = normalizePedalKey(e.key, e.code);
      try {
        if (bindingSide === "left") {
          const next = [
            norm,
            ...settings.customLeftPedalKeys.filter((k) => k !== norm),
          ].slice(0, 4);
          await updateSettings({
            pedalProfile: "custom",
            customLeftPedalKeys: next,
          });
        } else {
          const next = [
            norm,
            ...settings.customRightPedalKeys.filter((k) => k !== norm),
          ].slice(0, 4);
          await updateSettings({
            pedalProfile: "custom",
            customRightPedalKeys: next,
          });
        }
        notify?.(
          `Bound "${formatKeyBadge(norm)}" to ${bindingSide === "left" ? "Left" : "Right"} Pedal.`,
          "success",
        );
      } catch {
        notify?.("Unable to save the pedal binding.", "error");
      }
      setBindingSide(null);
    };

    window.addEventListener("keydown", onCapture, { capture: true });
    return () =>
      window.removeEventListener("keydown", onCapture, { capture: true });
  }, [
    bindingSide,
    settings.customLeftPedalKeys,
    settings.customRightPedalKeys,
    notify,
  ]);

  const patch = (next: Partial<Omit<AppSettings, "id">>) => {
    void updateSettings(next).catch(() =>
      notify?.("Unable to save the pedal configuration.", "error"),
    );
  };

  const activeProfile =
    PEDAL_PROFILES.find((p) => p.id === settings.pedalProfile) ??
    PEDAL_PROFILES[0];

  const handleResetPedalDefaults = () => {
    patch({
      pedalProfile: DEFAULT_SETTINGS.pedalProfile,
      pedalLeftAction: DEFAULT_SETTINGS.pedalLeftAction,
      pedalRightAction: DEFAULT_SETTINGS.pedalRightAction,
      pedalLeftHoldAction: DEFAULT_SETTINGS.pedalLeftHoldAction,
      pedalRightHoldAction: DEFAULT_SETTINGS.pedalRightHoldAction,
      pedalScrollStepPct: DEFAULT_SETTINGS.pedalScrollStepPct,
      pedalAtEdgeBehavior: DEFAULT_SETTINGS.pedalAtEdgeBehavior,
      pedalDebounceMs: DEFAULT_SETTINGS.pedalDebounceMs,
      pedalHoldDurationMs: DEFAULT_SETTINGS.pedalHoldDurationMs,
      pedalMouseClickMode: DEFAULT_SETTINGS.pedalMouseClickMode,
      pedalMediaSessionEnabled: DEFAULT_SETTINGS.pedalMediaSessionEnabled,
      showPedalHudFeedback: DEFAULT_SETTINGS.showPedalHudFeedback,
      customLeftPedalKeys: DEFAULT_SETTINGS.customLeftPedalKeys,
      customRightPedalKeys: DEFAULT_SETTINGS.customRightPedalKeys,
    });
    notify?.("Reset footswitch settings to Thomann Pageturn defaults.", "info");
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bluetooth className="h-4 w-4 text-amber-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">
            Bluetooth Footswitch &amp; Thomann Pageturn
          </h3>
        </div>
        <button
          type="button"
          onClick={handleResetPedalDefaults}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
          title="Reset pedal settings to Thomann Pageturn defaults"
        >
          <RotateCcw className="h-3 w-3" />
          Reset
        </button>
      </div>

      {/* Live Virtual Pedal Tester & Hardware Mode Detector */}
      <div className="rounded-xl border border-white/10 bg-[#151c29] p-3.5">
        <div className="flex items-center justify-between mb-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Footprints className="h-3.5 w-3.5 text-amber-400" />
            Live Pedal Tester
          </span>
          {activeDiag ? (
            <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
              {activeDiag.modeLabel}
            </span>
          ) : (
            <span className="text-[11px] text-slate-500">
              Step on Left or Right pedal to test
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div
            className={`rounded-xl border p-3 text-center transition-all ${
              flashSide === "left"
                ? "border-amber-400 bg-amber-500/25 scale-[0.98]"
                : "border-white/10 bg-[#121722]"
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Left Switch
            </div>
            <div className="text-xs font-semibold text-white mt-1 truncate">
              {
                EXTENDED_PEDAL_ACTION_LABELS[settings.pedalLeftAction].split(
                  " (",
                )[0]
              }
            </div>
            {settings.pedalLeftHoldAction !== "none" && (
              <div className="text-[10px] text-amber-300/90 mt-0.5 truncate">
                Hold:{" "}
                {
                  EXTENDED_PEDAL_ACTION_LABELS[
                    settings.pedalLeftHoldAction
                  ].split(" (")[0]
                }
              </div>
            )}
          </div>

          <div
            className={`rounded-xl border p-3 text-center transition-all ${
              flashSide === "right"
                ? "border-amber-400 bg-amber-500/25 scale-[0.98]"
                : "border-white/10 bg-[#121722]"
            }`}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Right Switch
            </div>
            <div className="text-xs font-semibold text-white mt-1 truncate">
              {
                EXTENDED_PEDAL_ACTION_LABELS[settings.pedalRightAction].split(
                  " (",
                )[0]
              }
            </div>
            {settings.pedalRightHoldAction !== "none" && (
              <div className="text-[10px] text-amber-300/90 mt-0.5 truncate">
                Hold:{" "}
                {
                  EXTENDED_PEDAL_ACTION_LABELS[
                    settings.pedalRightHoldAction
                  ].split(" (")[0]
                }
              </div>
            )}
          </div>
        </div>

        {activeDiag && (
          <div className="mt-2.5 pt-2 border-t border-white/8 flex items-center justify-between text-[11px] text-slate-300">
            <span>
              Signal:{" "}
              <strong className="font-mono text-amber-300">
                {activeDiag.rawKey}
              </strong>{" "}
              <span className="text-slate-500">({activeDiag.triggerType})</span>
            </span>
            <span className="truncate max-w-[55%] text-right text-slate-400">
              {activeDiag.action === "none"
                ? "Standby wake / No-op"
                : EXTENDED_PEDAL_ACTION_LABELS[activeDiag.action].split(
                    " (",
                  )[0]}
            </span>
          </div>
        )}
      </div>

      {/* Hardware Profile Selector */}
      <div>
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          Hardware Pedal Profile
        </label>
        <select
          aria-label="Hardware pedal profile"
          value={settings.pedalProfile}
          onChange={(e) =>
            patch({ pedalProfile: e.target.value as PedalProfileId })
          }
          className="w-full rounded-xl border border-white/12 bg-[#151c29] px-3 py-2 text-xs text-white focus:outline-none"
        >
          {PEDAL_PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {settings.showHelperText && (
          <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
            {activeProfile.description}
          </p>
        )}
      </div>

      {/* Custom Left / Right Key Binding when Custom Profile is selected */}
      {settings.pedalProfile === "custom" && (
        <div className="rounded-xl border border-amber-400/25 bg-[#151c29] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-xs font-medium text-white">
                Left Pedal Keys
              </div>
              <div className="flex flex-wrap gap-1 mt-1">
                {settings.customLeftPedalKeys.map((k) => (
                  <span
                    key={k}
                    className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300"
                  >
                    {formatKeyBadge(k)}
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setBindingSide((prev) => (prev === "left" ? null : "left"))
              }
              className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer ${
                bindingSide === "left"
                  ? "bg-amber-400 text-slate-950 animate-pulse"
                  : "border border-white/15 text-slate-200 hover:bg-white/10"
              }`}
            >
              {bindingSide === "left" ? "Step Left..." : "Bind Left"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/8">
            <div>
              <div className="text-xs font-medium text-white">
                Right Pedal Keys
              </div>
              <div className="flex flex-wrap gap-1 mt-1">
                {settings.customRightPedalKeys.map((k) => (
                  <span
                    key={k}
                    className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300"
                  >
                    {formatKeyBadge(k)}
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setBindingSide((prev) => (prev === "right" ? null : "right"))
              }
              className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer ${
                bindingSide === "right"
                  ? "bg-amber-400 text-slate-950 animate-pulse"
                  : "border border-white/15 text-slate-200 hover:bg-white/10"
              }`}
            >
              {bindingSide === "right" ? "Step Right..." : "Bind Right"}
            </button>
          </div>
        </div>
      )}

      {/* Left & Right Switch Tap + Hold Actions */}
      <div
        className={`grid grid-cols-1 ${compact ? "" : "sm:grid-cols-2"} gap-3`}
      >
        <div className="rounded-xl border border-white/10 bg-[#151c29] p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Left Pedal Actions
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              Single Tap
            </label>
            <select
              value={settings.pedalLeftAction}
              onChange={(e) =>
                patch({
                  pedalLeftAction: e.target.value as ExtendedPedalAction,
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#121722] px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              {ACTION_OPTIONS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              Long-Press (Hold)
            </label>
            <select
              value={settings.pedalLeftHoldAction}
              onChange={(e) =>
                patch({
                  pedalLeftHoldAction: e.target.value as ExtendedPedalAction,
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#121722] px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              {ACTION_OPTIONS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#151c29] p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Right Pedal Actions
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              Single Tap
            </label>
            <select
              value={settings.pedalRightAction}
              onChange={(e) =>
                patch({
                  pedalRightAction: e.target.value as ExtendedPedalAction,
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#121722] px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              {ACTION_OPTIONS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">
              Long-Press (Hold)
            </label>
            <select
              value={settings.pedalRightHoldAction}
              onChange={(e) =>
                patch({
                  pedalRightHoldAction: e.target.value as ExtendedPedalAction,
                })
              }
              className="w-full rounded-lg border border-white/10 bg-[#121722] px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              {ACTION_OPTIONS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Smart Edge Song-Turn Behavior */}
      <div className="rounded-xl border border-white/10 bg-[#151c29] p-3">
        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
          At Bottom / Top of Song (Smart Turn)
        </label>
        <select
          aria-label="Song edge behavior"
          value={settings.pedalAtEdgeBehavior}
          onChange={(e) =>
            patch({ pedalAtEdgeBehavior: e.target.value as PedalEdgeBehavior })
          }
          className="w-full rounded-lg border border-white/10 bg-[#121722] px-2.5 py-1.5 text-xs text-white focus:outline-none"
        >
          <option value="two-tap-advance">
            Two-Tap Guard (1st tap arms song end, 2nd tap advances song)
          </option>
          <option value="instant-advance">
            Instant Advance (Advance song immediately when at bottom)
          </option>
          <option value="stop-at-edge">
            Stop at Song End (Never change song on scroll tap)
          </option>
        </select>
      </div>

      {/* Sliders: Scroll Step %, Debounce ms, Hold ms */}
      <div
        className={`grid grid-cols-1 ${compact ? "" : "sm:grid-cols-3"} gap-2.5`}
      >
        <div className="rounded-xl border border-white/10 bg-[#151c29] p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-300">Scroll Step</span>
            <span className="font-mono text-amber-300">
              {settings.pedalScrollStepPct}%
            </span>
          </div>
          <input
            type="range"
            min={25}
            max={90}
            step={5}
            value={settings.pedalScrollStepPct}
            onChange={(e) =>
              patch({ pedalScrollStepPct: parseInt(e.target.value, 10) })
            }
            className="w-full accent-amber-500"
          />
        </div>

        <div className="rounded-xl border border-white/10 bg-[#151c29] p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-300">Debounce</span>
            <span className="font-mono text-amber-300">
              {settings.pedalDebounceMs}ms
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={600}
            step={20}
            value={settings.pedalDebounceMs}
            onChange={(e) =>
              patch({ pedalDebounceMs: parseInt(e.target.value, 10) })
            }
            className="w-full accent-amber-500"
          />
        </div>

        <div className="rounded-xl border border-white/10 bg-[#151c29] p-3">
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-300">Hold Time</span>
            <span className="font-mono text-amber-300">
              {settings.pedalHoldDurationMs}ms
            </span>
          </div>
          <input
            type="range"
            min={300}
            max={1200}
            step={50}
            value={settings.pedalHoldDurationMs}
            onChange={(e) =>
              patch({ pedalHoldDurationMs: parseInt(e.target.value, 10) })
            }
            className="w-full accent-amber-500"
          />
        </div>
      </div>

      {/* Mode 4 Multimedia, Mouse Click Mode & Feedback Toggles */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={() =>
            patch({
              pedalMediaSessionEnabled: !settings.pedalMediaSessionEnabled,
            })
          }
          className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#151c29] px-3.5 py-2.5 text-xs cursor-pointer"
        >
          <span className="text-white font-medium">
            Multimedia Track Keys (Thomann Mode 4)
          </span>
          <span className="text-amber-300 font-semibold">
            {settings.pedalMediaSessionEnabled ? "On" : "Off"}
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            patch({ pedalMouseClickMode: !settings.pedalMouseClickMode })
          }
          className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#151c29] px-3.5 py-2.5 text-xs cursor-pointer"
        >
          <span className="text-white font-medium">
            Mouse-Click Pedal Mode (L-Click / R-Click)
          </span>
          <span className="text-amber-300 font-semibold">
            {settings.pedalMouseClickMode ? "On" : "Off"}
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            patch({ showPedalHudFeedback: !settings.showPedalHudFeedback })
          }
          className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-[#151c29] px-3.5 py-2.5 text-xs cursor-pointer"
        >
          <span className="text-white font-medium">
            On-Stage Pedal Cue Indicator
          </span>
          <span className="text-amber-300 font-semibold">
            {settings.showPedalHudFeedback ? "On" : "Off"}
          </span>
        </button>
      </div>

      {/* Thomann Pageturn Quick Hardware Guide */}
      {settings.showHelperText && (
        <div className="rounded-xl border border-amber-400/20 bg-amber-500/8 p-3 text-[11px] text-slate-300 space-y-1">
          <div className="font-semibold text-amber-300 flex items-center gap-1.5">
            <Info className="h-3.5 w-3.5" />
            Thomann Pageturn (Item 602473) Tips
          </div>
          <div>
            • <strong>Pair:</strong> Hold <code>[Mode]</code> 3s, pair to{" "}
            <strong>“Thomann Pageturn”</strong> in Bluetooth settings.
          </div>
          <div>
            • <strong>Recommended Modes:</strong> Use <strong>Mode 1</strong> (
            <code>PgUp</code>/<code>PgDn</code>, primary) or{" "}
            <strong>Mode 3</strong> (<code>↑</code>/<code>↓</code>, preferred
            alternative). Press <code>[Mode]</code> once for next LED mode.{" "}
            <strong>Mode 4</strong> (Multimedia) may be intercepted by
            iPadOS/Android media controls.
          </div>
          <div className="flex items-center gap-1">
            <Zap className="h-3 w-3 text-amber-400 shrink-0" />
            <span>
              <strong>20-min Standby Wake:</strong> Pressing Left + Right
              together wakes the pedal without accidentally jumping songs.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
