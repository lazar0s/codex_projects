import { describe, expect, it } from 'vitest';
import {
  detectThomannHardwareMode,
  resolvePedalKeyInput,
} from '../footswitch';
import { DEFAULT_SETTINGS } from '../../types/models';

describe('Thomann Pageturn & Bluetooth Footswitch Engine', () => {
  it('supports Modes 1–4 simultaneously in Universal Auto mode plus Space for auto-scroll', () => {
    const cfg = { ...DEFAULT_SETTINGS, pedalProfile: 'thomann-auto' as const };

    // Mode 1: PageUp / PageDown
    expect(resolvePedalKeyInput('PageUp', 'PageUp', cfg)).toEqual({
      kind: 'pedal',
      side: 'left',
    });
    expect(resolvePedalKeyInput('PageDown', 'PageDown', cfg)).toEqual({
      kind: 'pedal',
      side: 'right',
    });

    // Mode 2: ArrowLeft / ArrowRight
    expect(resolvePedalKeyInput('ArrowLeft', 'ArrowLeft', cfg)).toEqual({
      kind: 'pedal',
      side: 'left',
    });
    expect(resolvePedalKeyInput('ArrowRight', 'ArrowRight', cfg)).toEqual({
      kind: 'pedal',
      side: 'right',
    });

    // Mode 3: ArrowUp / ArrowDown
    expect(resolvePedalKeyInput('ArrowUp', 'ArrowUp', cfg)).toEqual({
      kind: 'pedal',
      side: 'left',
    });
    expect(resolvePedalKeyInput('ArrowDown', 'ArrowDown', cfg)).toEqual({
      kind: 'pedal',
      side: 'right',
    });

    // Mode 4: Multimedia Track Prev / Next
    expect(
      resolvePedalKeyInput('MediaTrackPrevious', 'MediaTrackPrevious', cfg),
    ).toEqual({
      kind: 'pedal',
      side: 'left',
    });
    expect(resolvePedalKeyInput('MediaTrackNext', 'MediaTrackNext', cfg)).toEqual({
      kind: 'pedal',
      side: 'right',
    });

    // Space toggles auto-scroll in Auto mode
    expect(resolvePedalKeyInput(' ', 'Space', cfg)).toEqual({
      kind: 'direct',
      action: 'toggleAutoScroll',
    });
  });

  it('maps Space to Left Pedal and Enter to Right Pedal in Thomann Mode 5', () => {
    const mode5 = { ...DEFAULT_SETTINGS, pedalProfile: 'thomann-mode5' as const };
    expect(resolvePedalKeyInput(' ', 'Space', mode5)).toEqual({
      kind: 'pedal',
      side: 'left',
    });
    expect(resolvePedalKeyInput('Enter', 'Enter', mode5)).toEqual({
      kind: 'pedal',
      side: 'right',
    });
    // Mode 1 keys ignored when strictly pinned to Mode 5
    expect(resolvePedalKeyInput('PageDown', 'PageDown', mode5)).toBeNull();
  });

  it('supports custom user key bindings', () => {
    const custom = {
      ...DEFAULT_SETTINGS,
      pedalProfile: 'custom' as const,
      customLeftPedalKeys: ['F7'],
      customRightPedalKeys: ['F8'],
    };
    expect(resolvePedalKeyInput('F7', 'F7', custom)).toEqual({
      kind: 'pedal',
      side: 'left',
    });
    expect(resolvePedalKeyInput('F8', 'F8', custom)).toEqual({
      kind: 'pedal',
      side: 'right',
    });
  });

  it('identifies Thomann Pageturn hardware LED modes for live pedal diagnostics', () => {
    expect(detectThomannHardwareMode('PageDown')).toEqual({
      modeLabel: 'Thomann Mode 1 (Page Up / Page Down)',
      side: 'right',
    });
    expect(detectThomannHardwareMode('ArrowLeft')).toEqual({
      modeLabel: 'Thomann Mode 2 (Left / Right Arrows)',
      side: 'left',
    });
    expect(detectThomannHardwareMode('ArrowDown')).toEqual({
      modeLabel: 'Thomann Mode 3 (Up / Down Arrows)',
      side: 'right',
    });
    expect(detectThomannHardwareMode('MediaTrackNext')).toEqual({
      modeLabel: 'Thomann Mode 4 (Multimedia Track)',
      side: 'right',
    });
    expect(detectThomannHardwareMode(' ', 'Space')).toEqual({
      modeLabel: 'Thomann Mode 5 (Space / Enter)',
      side: 'left',
    });
    expect(detectThomannHardwareMode('MouseRight')).toEqual({
      modeLabel: 'Mouse Click Mode (Left / Right Click)',
      side: 'right',
    });
  });
});
