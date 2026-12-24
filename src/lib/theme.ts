import type {
  AppSettings,
  CornerStyle,
  SectionSpacing,
  SheetFontId,
  ThemePresetId,
  UiFontId,
} from '../types/models';

export interface ThemePresetDefinition {
  id: Exclude<ThemePresetId, 'custom'>;
  name: string;
  appBgColor: string;
  appSurfaceColor: string;
  appTextColor: string;
  accentColor: string;
  chordColor: string;
  chorusBorderColor: string;
}

export const THEME_PRESETS: ThemePresetDefinition[] = [
  {
    id: 'midnight',
    name: 'Midnight Obsidian',
    appBgColor: '#0b0e14',
    appSurfaceColor: '#121722',
    appTextColor: '#f1f5f9',
    accentColor: '#f59e0b',
    chordColor: '#fbbf24',
    chorusBorderColor: '#fbbf24',
  },
  {
    id: 'oled',
    name: 'Pure OLED Black',
    appBgColor: '#000000',
    appSurfaceColor: '#0a0d12',
    appTextColor: '#ffffff',
    accentColor: '#fbbf24',
    chordColor: '#fde047',
    chorusBorderColor: '#fbbf24',
  },
  {
    id: 'charcoal',
    name: 'Warm Studio',
    appBgColor: '#141312',
    appSurfaceColor: '#1f1d1b',
    appTextColor: '#f5f5f4',
    accentColor: '#f97316',
    chordColor: '#fb923c',
    chorusBorderColor: '#f97316',
  },
  {
    id: 'nord',
    name: 'Arctic Slate',
    appBgColor: '#0f172a',
    appSurfaceColor: '#1e293b',
    appTextColor: '#f1f5f9',
    accentColor: '#38bdf8',
    chordColor: '#7dd3fc',
    chorusBorderColor: '#38bdf8',
  },
  {
    id: 'forest',
    name: 'Deep Pine',
    appBgColor: '#07130f',
    appSurfaceColor: '#0f221b',
    appTextColor: '#ecfdf5',
    accentColor: '#10b981',
    chordColor: '#34d399',
    chorusBorderColor: '#10b981',
  },
  {
    id: 'paper',
    name: 'Daylight Paper',
    appBgColor: '#f6f5f0',
    appSurfaceColor: '#ffffff',
    appTextColor: '#0f172a',
    accentColor: '#d97706',
    chordColor: '#b45309',
    chorusBorderColor: '#d97706',
  },
  {
    id: 'sepia',
    name: 'Warm Parchment',
    appBgColor: '#efe7d6',
    appSurfaceColor: '#f9f4e8',
    appTextColor: '#292018',
    accentColor: '#b45309',
    chordColor: '#9a3412',
    chorusBorderColor: '#b45309',
  },
];

export const UI_FONT_STACKS: Record<UiFontId, string> = {
  system:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  humanist:
    '"Trebuchet MS", "Segoe UI", Candara, Calibri, Roboto, sans-serif',
  serif:
    'Georgia, Cambria, "Palatino Linotype", "Times New Roman", Times, serif',
  mono:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
};

export const SHEET_FONT_STACKS: Record<SheetFontId, string> = {
  sans:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  serif:
    'Georgia, Cambria, "Palatino Linotype", "Times New Roman", Times, serif',
  mono:
    'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
};

const CORNER_RADII: Record<
  CornerStyle,
  { md: string; lg: string; xl: string; xxl: string }
> = {
  sharp: { md: '2px', lg: '3px', xl: '4px', xxl: '6px' },
  rounded: { md: '0.375rem', lg: '0.5rem', xl: '0.75rem', xxl: '1rem' },
  soft: { md: '0.625rem', lg: '0.875rem', xl: '1.15rem', xxl: '1.5rem' },
};

const SECTION_GAPS: Record<SectionSpacing, string> = {
  compact: '0.85rem',
  normal: '1.5rem',
  relaxed: '2.35rem',
};

export function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

export function isLightColor(hex: string): boolean {
  const rgb = parseHexRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.42;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  weightB: number,
): string {
  const wA = 1 - weightB;
  const r = Math.round(a[0] * wA + b[0] * weightB);
  const g = Math.round(a[1] * wA + b[1] * weightB);
  const bl = Math.round(a[2] * wA + b[2] * weightB);
  return `#${[r, g, bl].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')}`;
}

export function applyThemeToDocument(settings: AppSettings): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  const lightApp = isLightColor(settings.appBgColor);
  const lightAccent = isLightColor(settings.accentColor);

  const bgRgb = parseHexRgb(settings.appBgColor) ?? [11, 14, 20];
  const surfRgb = parseHexRgb(settings.appSurfaceColor) ?? [18, 23, 34];
  const textRgb = parseHexRgb(settings.appTextColor) ?? [241, 245, 249];
  const accentRgb = parseHexRgb(settings.accentColor) ?? [245, 158, 11];

  const sidebarHex = mixRgb(bgRgb, surfRgb, 0.55);
  const surface2Hex = lightApp
    ? mixRgb(surfRgb, [0, 0, 0], 0.045)
    : mixRgb(surfRgb, [255, 255, 255], 0.05);
  const mutedTextHex = mixRgb(textRgb, bgRgb, 0.42);
  const subtleTextHex = mixRgb(textRgb, bgRgb, 0.56);

  const accentHover = lightAccent
    ? mixRgb(accentRgb, [255, 255, 255], 0.16)
    : mixRgb(accentRgb, [255, 255, 255], 0.14);
  const accentLightText = lightApp
    ? mixRgb(accentRgb, [0, 0, 0], 0.22)
    : mixRgb(accentRgb, [255, 255, 255], 0.28);

  root.dataset.themeMode = lightApp ? 'light' : 'dark';
  root.classList.toggle('dark', !lightApp);

  root.style.fontSize = `${Math.max(12, Math.min(19, settings.uiBaseFontSize || 15))}px`;

  // Core semantic app palette
  root.style.setProperty('--studio-bg', settings.appBgColor);
  root.style.setProperty('--studio-sidebar', sidebarHex);
  root.style.setProperty('--studio-surface', settings.appSurfaceColor);
  root.style.setProperty('--studio-surface-2', surface2Hex);
  root.style.setProperty('--studio-text', settings.appTextColor);
  root.style.setProperty('--studio-muted', mutedTextHex);
  root.style.setProperty('--studio-subtle', subtleTextHex);
  root.style.setProperty(
    '--studio-border',
    lightApp ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.10)',
  );
  root.style.setProperty('--studio-accent', settings.accentColor);
  root.style.setProperty('--studio-accent-fg', lightAccent ? '#090d16' : '#ffffff');

  // Override Tailwind v4 accent variables (--color-amber-*) so all accent buttons/badges/rings follow accentColor
  root.style.setProperty('--color-amber-500', settings.accentColor);
  root.style.setProperty('--color-amber-400', accentHover);
  root.style.setProperty('--color-amber-300', accentLightText);
  root.style.setProperty('--color-amber-200', mixRgb(accentRgb, textRgb, 0.45));

  // Typography & ChordSheet variables
  const uiStack = UI_FONT_STACKS[settings.uiFontFamily] ?? UI_FONT_STACKS.system;
  const lyricsStack =
    SHEET_FONT_STACKS[settings.lyricsFontFamily] ?? SHEET_FONT_STACKS.sans;
  const chordStack =
    SHEET_FONT_STACKS[settings.chordFontFamily] ?? SHEET_FONT_STACKS.mono;

  root.style.setProperty('--font-sans', uiStack);
  root.style.setProperty('--font-ui', uiStack);
  root.style.setProperty('--font-lyrics', lyricsStack);
  root.style.setProperty('--font-chords', chordStack);
  root.style.setProperty('--chord-scale', `${settings.chordFontScale || 0.8}em`);
  root.style.setProperty('--chord-weight', String(settings.chordFontWeight || 700));
  root.style.setProperty('--lyrics-weight', String(settings.lyricsFontWeight || 400));
  root.style.setProperty(
    '--lyrics-line-height',
    String(settings.lyricsLineHeight || 1.35),
  );
  root.style.setProperty(
    '--section-gap',
    SECTION_GAPS[settings.sectionSpacing] ?? SECTION_GAPS.normal,
  );
  root.style.setProperty('--chorus-border-color', settings.chorusBorderColor);

  // Dynamic corner roundness
  const radii = CORNER_RADII[settings.cornerStyle] ?? CORNER_RADII.rounded;
  root.style.setProperty('--radius-md', radii.md);
  root.style.setProperty('--radius-lg', radii.lg);
  root.style.setProperty('--radius-xl', radii.xl);
  root.style.setProperty('--radius-2xl', radii.xxl);
}
