import { memo, useMemo } from "react";
import { ArrowDownToLine } from "lucide-react";
import {
  computeCapoState,
  resolvePreferFlats,
  toNashvilleNumber,
  transposeChord,
} from "../lib/chordpro/musicTheory";
import { parseChordPro } from "../lib/chordpro/parser";
import { stripGreekCapitalAccents, toGreekUppercase } from "../lib/greekText";
import type {
  AccidentalPreference,
  DropMarkerStyle,
  StageTheme,
} from "../types/models";

export interface ChordSheetProps {
  content: string;
  originalKey?: string;
  transposeSteps?: number;
  capo?: number;
  showChords?: boolean;
  showSectionLabels?: boolean;
  showChorusHighlight?: boolean;
  showSongComments?: boolean;
  showTabs?: boolean;
  showHelperText?: boolean;
  dropMarkerStyle?: DropMarkerStyle;
  nashvilleMode?: boolean;
  accidentalPreference?: AccidentalPreference;
  fontSize?: number;
  chordColor?: string;
  chorusBorderColor?: string;
  twoColumn?: boolean;
  theme?: StageTheme | "studio";
  className?: string;
}

const THEME_CLASSES: Record<
  StageTheme | "studio",
  {
    text: string;
    muted: string;
    chorusBg: string;
    tabBg: string;
    badge: string;
  }
> = {
  oled: {
    text: "text-white",
    muted: "text-neutral-400",
    chorusBg: "bg-amber-500/8",
    tabBg: "bg-neutral-950 border-neutral-800 text-neutral-200",
    badge: "text-amber-300 bg-amber-500/15",
  },
  dark: {
    text: "text-slate-100",
    muted: "text-slate-400",
    chorusBg: "bg-amber-500/8",
    tabBg: "bg-slate-950/70 border-slate-800 text-slate-200",
    badge: "text-amber-300 bg-amber-500/15",
  },
  studio: {
    text: "text-[color:var(--studio-text)]",
    muted: "text-[color:var(--studio-muted)]",
    chorusBg: "bg-amber-500/7",
    tabBg: "bg-[#151c29] border-white/10 text-[color:var(--studio-text)]",
    badge: "text-amber-300 bg-amber-500/14",
  },
  "match-app": {
    text: "text-[color:var(--studio-text)]",
    muted: "text-[color:var(--studio-muted)]",
    chorusBg: "bg-amber-500/8",
    tabBg: "bg-[#151c29] border-white/10 text-[color:var(--studio-text)]",
    badge: "text-amber-300 bg-amber-500/15",
  },
  daylight: {
    text: "text-slate-900",
    muted: "text-slate-500",
    chorusBg: "bg-amber-500/10",
    tabBg: "bg-slate-100 border-slate-300 text-slate-800",
    badge: "text-amber-800 bg-amber-200/70",
  },
};

export const ChordSheet = memo(function ChordSheet({
  content,
  originalKey = "",
  transposeSteps = 0,
  capo = 0,
  showChords = true,
  showSectionLabels = true,
  showChorusHighlight = true,
  showSongComments = true,
  showTabs = true,
  showHelperText = true,
  dropMarkerStyle = "visible",
  nashvilleMode = false,
  accidentalPreference = "auto",
  fontSize = 16,
  chordColor = "#fbbf24",
  chorusBorderColor = "#fbbf24",
  twoColumn = false,
  theme = "studio",
  className = "",
}: ChordSheetProps) {
  const parsed = useMemo(() => parseChordPro(content), [content]);
  const effectiveKey = originalKey || parsed.metadata.key || "";

  const capoState = useMemo(
    () =>
      computeCapoState(
        effectiveKey,
        transposeSteps,
        capo,
        accidentalPreference,
      ),
    [effectiveKey, transposeSteps, capo, accidentalPreference],
  );

  const preferFlats = useMemo(
    () =>
      resolvePreferFlats(
        capoState.playedKey || effectiveKey,
        accidentalPreference,
      ),
    [capoState.playedKey, effectiveKey, accidentalPreference],
  );

  const formatChord = (rawChord: string): string => {
    if (nashvilleMode && effectiveKey) {
      return toNashvilleNumber(rawChord, effectiveKey);
    }
    if (capoState.chordShiftSteps === 0) return rawChord;
    return transposeChord(rawChord, capoState.chordShiftSteps, {
      preferFlats,
      targetKey: capoState.playedKey,
    });
  };

  const styles = THEME_CLASSES[theme] ?? THEME_CLASSES.studio;
  const effectiveChordColor =
    theme === "daylight" && chordColor === "#fbbf24" ? "#b45309" : chordColor;

  if (parsed.sections.length === 0) {
    if (!showHelperText) return null;
    return (
      <div className={`text-sm italic ${styles.muted} ${className}`}>
        Start typing ChordPro lyrics and chords (e.g.{" "}
        <code>[G]Amazing grace</code>) to see a live preview.
      </div>
    );
  }

  let dropCounter = 0;

  return (
    <div
      className={`print-sheet ${styles.text} ${twoColumn ? "stage-two-col" : ""} ${className}`}
      style={{ fontSize: `${fontSize}px` }}
    >
      {parsed.sections.map((section) => {
        const isChorus = section.type === "chorus";
        const isBridge = section.type === "bridge";
        const isTab = section.type === "tab";

        if (isTab && !showTabs) {
          return null;
        }

        const visibleLines = showSongComments
          ? section.lines
          : section.lines.filter((l) => l.kind !== "comment");

        if (!isTab && visibleLines.every((l) => l.kind === "empty")) {
          return null;
        }

        // If a default section contains ONLY drop markers, avoid adding vertical margin when hidden
        const isDropOnlySection =
          !isTab &&
          !section.label &&
          visibleLines.every((l) => l.kind === "drop" || l.kind === "empty");

        const highlightChorus = isChorus && showChorusHighlight;

        return (
          <div
            key={section.id}
            className={`${
              isDropOnlySection && dropMarkerStyle === "hidden"
                ? ""
                : isDropOnlySection
                  ? "my-2"
                  : "chord-section-block"
            } ${
              highlightChorus
                ? `border-l-4 ${styles.chorusBg} pl-4 pr-3 py-3 rounded-r-xl`
                : isBridge && showChorusHighlight
                  ? "border-l-2 border-sky-400/70 pl-4 py-1"
                  : ""
            }`}
            style={
              highlightChorus
                ? { borderLeftColor: chorusBorderColor }
                : undefined
            }
          >
            {showSectionLabels && section.label && (
              <div className="mb-2 flex items-center gap-2">
                <span
                  className={`inline-block rounded-md px-2 py-0.5 text-[0.65em] font-semibold uppercase tracking-wider ${
                    isChorus
                      ? styles.badge
                      : isBridge
                        ? theme === "daylight"
                          ? "text-sky-800 bg-sky-100"
                          : "text-sky-300 bg-sky-500/15"
                        : theme === "daylight"
                          ? "text-slate-600 bg-slate-200/70"
                          : "text-slate-300 bg-white/8"
                  }`}
                >
                  {toGreekUppercase(section.label)}
                </span>
              </div>
            )}

            {isTab ? (
              <pre
                className={`overflow-x-auto rounded-lg border p-3 font-mono text-[0.75em] leading-snug ${styles.tabBg}`}
              >
                {section.lines.map((l) => l.text ?? "").join("\n")}
              </pre>
            ) : (
              <div>
                {visibleLines.map((line, idx) => {
                  if (line.kind === "empty") {
                    return (
                      <div
                        key={idx}
                        className="h-[0.75em]"
                        aria-hidden="true"
                      />
                    );
                  }

                  if (line.kind === "drop") {
                    dropCounter += 1;
                    const markerLabel =
                      line.text?.trim() || `Drop ${dropCounter}`;

                    if (dropMarkerStyle === "hidden") {
                      // Zero-height invisible DOM anchor so Bluetooth pedals still snap right here!
                      return (
                        <div
                          key={idx}
                          data-drop-point="true"
                          data-drop-label={markerLabel}
                          aria-hidden="true"
                          className="h-0 overflow-hidden m-0 p-0 pointer-events-none select-none"
                        />
                      );
                    }

                    const isTransparent = dropMarkerStyle === "transparent";

                    return (
                      <div
                        key={idx}
                        data-drop-point="true"
                        data-drop-label={markerLabel}
                        className={`no-print my-2 flex items-center gap-2 select-none transition-opacity ${
                          isTransparent
                            ? "opacity-20 hover:opacity-65"
                            : "opacity-85"
                        }`}
                      >
                        <div
                          className={`flex-1 border-t border-dashed ${
                            theme === "daylight"
                              ? "border-sky-600/60"
                              : "border-sky-400/50"
                          }`}
                        />
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                            theme === "daylight"
                              ? "bg-sky-100 text-sky-800 border border-sky-300"
                              : "bg-sky-500/15 text-sky-300 border border-sky-400/30"
                          }`}
                        >
                          <ArrowDownToLine className="h-2.5 w-2.5" />
                          {toGreekUppercase(markerLabel)}
                        </span>
                        <div
                          className={`flex-1 border-t border-dashed ${
                            theme === "daylight"
                              ? "border-sky-600/60"
                              : "border-sky-400/50"
                          }`}
                        />
                      </div>
                    );
                  }

                  if (line.kind === "comment") {
                    const renderedComment = stripGreekCapitalAccents(
                      (line.text ?? "").replace(
                        /\[([^\]]+)\]/g,
                        (_m, c: string) =>
                          showChords ? `[${formatChord(c)}]` : "",
                      ),
                    );
                    return (
                      <div
                        key={idx}
                        className={`my-2 rounded-lg px-2.5 py-1 text-[0.72em] italic ${styles.muted} ${
                          theme === "daylight"
                            ? "bg-slate-200/60"
                            : "bg-white/5"
                        }`}
                      >
                        {renderedComment}
                      </div>
                    );
                  }

                  const hasAnyChord = line.segments.some((s) =>
                    Boolean(s.chord),
                  );

                  return (
                    <div key={idx} className="chord-line">
                      {line.segments.map((seg, segIdx) => {
                        const displayChord =
                          showChords && seg.chord
                            ? formatChord(seg.chord)
                            : null;
                        const lyricText =
                          seg.lyric === "" && displayChord
                            ? "\u00A0"
                            : stripGreekCapitalAccents(seg.lyric);

                        return (
                          <span key={segIdx} className="chord-segment">
                            {showChords && hasAnyChord && (
                              <span
                                className={`chord-symbol ${!displayChord ? "chord-symbol--empty" : ""}`}
                                style={
                                  displayChord
                                    ? { color: effectiveChordColor }
                                    : undefined
                                }
                              >
                                {displayChord || "\u00A0"}
                              </span>
                            )}
                            <span className="chord-lyric">{lyricText}</span>
                          </span>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
});
