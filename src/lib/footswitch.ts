import type {
  AppSettings,
  ExtendedPedalAction,
  PedalProfileId,
} from '../types/models';

export interface PedalProfileDefinition {
  id: PedalProfileId;
  name: string;
  shortLabel: string;
  description: string;
  leftKeys: string[];
  rightKeys: string[];
}

/**
 * Hardware profiles tailored for Bluetooth HID footswitches — specifically
 * the Thomann Pageturn (Item No. 602473) across all 5 of its built-in LED modes,
 * plus compatible pedals (Fun Generation PageTurn, AirTurn, PageFlip, Donner, iRig BlueTurn).
 */
export const PEDAL_PROFILES: PedalProfileDefinition[] = [
  {
    id: 'thomann-auto',
    name: 'Thomann Pageturn — Universal Auto (Modes 1–4)',
    shortLabel: 'Thomann Auto',
    description:
      'Works immediately in LED Modes 1, 2, 3, and 4 without cycling the [Mode] button (PgUp/PgDn, ←/→, ↑/↓, Media Prev/Next). Space toggles Auto-Scroll.',
    leftKeys: [
      'PageUp',
      'ArrowLeft',
      'ArrowUp',
      'MediaTrackPrevious',
      'AudioVolumeDown',
    ],
    rightKeys: [
      'PageDown',
      'ArrowRight',
      'ArrowDown',
      'MediaTrackNext',
      'AudioVolumeUp',
      'Enter',
    ],
  },
  {
    id: 'thomann-mode1',
    name: 'Thomann Pageturn — Mode 1 (Page Up / Page Down)',
    shortLabel: 'Mode 1 (PgUp/PgDn)',
    description: 'Standard sheet-music LED Mode 1: Left = Page Up, Right = Page Down.',
    leftKeys: ['PageUp'],
    rightKeys: ['PageDown'],
  },
  {
    id: 'thomann-mode2',
    name: 'Thomann Pageturn — Mode 2 (Left / Right Arrows)',
    shortLabel: 'Mode 2 (← / →)',
    description: 'Horizontal turner LED Mode 2: Left = Arrow Left (or Q), Right = Arrow Right (or E).',
    leftKeys: ['ArrowLeft', 'q', 'Q'],
    rightKeys: ['ArrowRight', 'e', 'E'],
  },
  {
    id: 'thomann-mode3',
    name: 'Thomann Pageturn — Mode 3 (Up / Down Arrows)',
    shortLabel: 'Mode 3 (↑ / ↓)',
    description: 'Vertical scroll LED Mode 3: Left = Arrow Up, Right = Arrow Down.',
    leftKeys: ['ArrowUp'],
    rightKeys: ['ArrowDown'],
  },
  {
    id: 'thomann-mode4',
    name: 'Thomann Pageturn — Mode 4 (Multimedia Keys)',
    shortLabel: 'Mode 4 (Media)',
    description:
      'Multimedia track control LED Mode 4: Left = Previous Track, Right = Next Track.',
    leftKeys: ['MediaTrackPrevious', 'AudioVolumeDown'],
    rightKeys: ['MediaTrackNext', 'AudioVolumeUp', 'MediaPlayPause'],
  },
  {
    id: 'thomann-mode5',
    name: 'Thomann Pageturn — Mode 5 (Space / Enter)',
    shortLabel: 'Mode 5 (Space/Enter)',
    description:
      'Presentation trigger LED Mode 5: Left = Spacebar, Right = Enter.',
    leftKeys: [' '],
    rightKeys: ['Enter'],
  },
  {
    id: 'custom',
    name: 'Custom Footswitch / Multi-Pedal Mapping',
    shortLabel: 'Custom Keys',
    description:
      'Bind your own Left/Right pedal keys or 5-action multi-switch bindings below.',
    leftKeys: [],
    rightKeys: [],
  },
];

export const EXTENDED_PEDAL_ACTION_LABELS: Record<ExtendedPedalAction, string> = {
  smartNext: 'Smart Forward (Scroll Down → Next Song at Bottom)',
  smartPrev: 'Smart Back (Scroll Up → Prev Song at Top)',
  scrollDown: 'Scroll Down Only',
  scrollUp: 'Scroll Up Only',
  nextSong: 'Next Song Immediately',
  prevSong: 'Previous Song Immediately',
  toggleAutoScroll: 'Play / Pause Auto-Scroll',
  scrollToTop: 'Jump to Top of Song',
  speedUpScroll: 'Increase Auto-Scroll Speed (+0.15x)',
  slowDownScroll: 'Decrease Auto-Scroll Speed (-0.15x)',
  toggleChords: 'Show / Hide Chords',
  toggleHud: 'Show / Hide Stage Controls Bar',
  none: 'Disabled (No Action)',
};

export function normalizePedalKey(key: string, code?: string): string {
  if (key === 'Spacebar' || code === 'Space') return ' ';
  if (key === ' Up' || key === 'Up') return 'ArrowUp';
  if (key === 'Down') return 'ArrowDown';
  if (key === 'Left') return 'ArrowLeft';
  if (key === 'Right') return 'ArrowRight';
  return key;
}

function keyMatchesList(list: string[], key: string): boolean {
  const norm = normalizePedalKey(key).toLowerCase();
  return list.some((item) => normalizePedalKey(item).toLowerCase() === norm);
}

export type ResolvedPedalInput =
  | { kind: 'pedal'; side: 'left' | 'right' }
  | { kind: 'direct'; action: ExtendedPedalAction }
  | null;

/**
 * Resolves an incoming KeyboardEvent key/code against the active footswitch profile.
 */
export function resolvePedalKeyInput(
  rawKey: string,
  rawCode: string | undefined,
  settings: Pick<
    AppSettings,
    | 'pedalProfile'
    | 'customLeftPedalKeys'
    | 'customRightPedalKeys'
    | 'pedalMapping'
  >,
): ResolvedPedalInput {
  const key = normalizePedalKey(rawKey, rawCode);

  if (settings.pedalProfile === 'custom') {
    if (keyMatchesList(settings.customLeftPedalKeys, key)) {
      return { kind: 'pedal', side: 'left' };
    }
    if (keyMatchesList(settings.customRightPedalKeys, key)) {
      return { kind: 'pedal', side: 'right' };
    }
    if (keyMatchesList(settings.pedalMapping.toggleAutoScroll, key)) {
      return { kind: 'direct', action: 'toggleAutoScroll' };
    }
    if (keyMatchesList(settings.pedalMapping.scrollDown, key)) {
      return { kind: 'direct', action: 'scrollDown' };
    }
    if (keyMatchesList(settings.pedalMapping.scrollUp, key)) {
      return { kind: 'direct', action: 'scrollUp' };
    }
    if (keyMatchesList(settings.pedalMapping.nextSong, key)) {
      return { kind: 'direct', action: 'nextSong' };
    }
    if (keyMatchesList(settings.pedalMapping.prevSong, key)) {
      return { kind: 'direct', action: 'prevSong' };
    }
    return null;
  }

  const profile =
    PEDAL_PROFILES.find((p) => p.id === settings.pedalProfile) ?? PEDAL_PROFILES[0];

  if (keyMatchesList(profile.leftKeys, key)) {
    return { kind: 'pedal', side: 'left' };
  }
  if (keyMatchesList(profile.rightKeys, key)) {
    return { kind: 'pedal', side: 'right' };
  }

  // In modes 1–4 and Auto, keep Spacebar available for toggling auto-scroll
  if (settings.pedalProfile !== 'thomann-mode5' && key === ' ') {
    return { kind: 'direct', action: 'toggleAutoScroll' };
  }

  return null;
}

/**
 * Identifies which hardware LED mode a Thomann Pageturn (or compatible HID pedal)
 * is currently operating in based on the keystroke or mouse click it emits.
 */
export function detectThomannHardwareMode(
  rawKey: string,
  rawCode?: string,
): { modeLabel: string; side: 'left' | 'right' | 'center' } {
  const key = normalizePedalKey(rawKey, rawCode);

  if (key === 'PageUp') {
    return { modeLabel: 'Thomann Mode 1 (Page Up / Page Down)', side: 'left' };
  }
  if (key === 'PageDown') {
    return { modeLabel: 'Thomann Mode 1 (Page Up / Page Down)', side: 'right' };
  }
  if (key === 'ArrowLeft' || key === 'q' || key === 'Q') {
    return { modeLabel: 'Thomann Mode 2 (Left / Right Arrows)', side: 'left' };
  }
  if (key === 'ArrowRight' || key === 'e' || key === 'E') {
    return { modeLabel: 'Thomann Mode 2 (Left / Right Arrows)', side: 'right' };
  }
  if (key === 'ArrowUp') {
    return { modeLabel: 'Thomann Mode 3 (Up / Down Arrows)', side: 'left' };
  }
  if (key === 'ArrowDown') {
    return { modeLabel: 'Thomann Mode 3 (Up / Down Arrows)', side: 'right' };
  }
  if (key === 'MediaTrackPrevious' || key === 'AudioVolumeDown') {
    return { modeLabel: 'Thomann Mode 4 (Multimedia Track)', side: 'left' };
  }
  if (
    key === 'MediaTrackNext' ||
    key === 'AudioVolumeUp' ||
    key === 'MediaPlayPause'
  ) {
    return { modeLabel: 'Thomann Mode 4 (Multimedia Track)', side: 'right' };
  }
  if (key === ' ') {
    return { modeLabel: 'Thomann Mode 5 (Space / Enter)', side: 'left' };
  }
  if (key === 'Enter') {
    return { modeLabel: 'Thomann Mode 5 (Space / Enter)', side: 'right' };
  }
  if (key === 'MouseLeft') {
    return { modeLabel: 'Mouse Click Mode (Left / Right Click)', side: 'left' };
  }
  if (key === 'MouseRight') {
    return { modeLabel: 'Mouse Click Mode (Left / Right Click)', side: 'right' };
  }

  return { modeLabel: `HID Key (${key})`, side: 'center' };
}
