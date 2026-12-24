import { describe, expect, it } from 'vitest';
import { parseChordPro } from '../chordpro/parser';
import {
  findNextDropTarget,
  findPrevDropTarget,
  normalizeDropTargets,
} from '../dropPoints';

describe('Manual Drop-To-Here ({drop}) points', () => {
  it('parses unlabeled and labeled {drop} directives inside and between sections', () => {
    const src = `{start_of_verse: Verse 1}
[G]Line 1
{drop: Bridge Cue}
[C]Line 2
{end_of_verse}

{drop}

{start_of_chorus: Chorus}
[D]Chorus line
{end_of_chorus}`;

    const parsed = parseChordPro(src);
    const allLines = parsed.sections.flatMap((s) => s.lines);
    const dropLines = allLines.filter((l) => l.kind === 'drop');

    expect(dropLines).toHaveLength(2);
    expect(dropLines[0].text).toBe('Bridge Cue');
    expect(dropLines[1].text).toBe('');
  });

  it('steps forward and backward cleanly across custom drop targets, song end, and song top', () => {
    const targets = normalizeDropTargets(
      [
        { top: 420, label: 'Chorus 1' },
        { top: 425, label: 'Duplicate near Chorus 1' }, // deduplicated (<12px)
        { top: 960, label: 'Solo' },
      ],
      1400,
    );

    expect(targets).toHaveLength(2);
    expect(targets[0]).toMatchObject({ top: 420, label: 'Chorus 1' });
    expect(targets[1]).toMatchObject({ top: 960, label: 'Solo' });

    // Forward from top -> Chorus 1 -> Solo -> End of Song (1400) -> null
    expect(findNextDropTarget(targets, 0, 1400)).toEqual({
      targetTop: 420,
      label: 'Chorus 1',
      isDropPoint: true,
    });
    expect(findNextDropTarget(targets, 420, 1400)).toEqual({
      targetTop: 960,
      label: 'Solo',
      isDropPoint: true,
    });
    expect(findNextDropTarget(targets, 960, 1400)).toEqual({
      targetTop: 1400,
      label: 'End of Song',
      isDropPoint: false,
    });
    expect(findNextDropTarget(targets, 1400, 1400)).toBeNull();

    // Backward from End (1400) -> Solo -> Chorus 1 -> Top (0) -> null
    expect(findPrevDropTarget(targets, 1400)).toEqual({
      targetTop: 960,
      label: 'Solo',
      isDropPoint: true,
    });
    expect(findPrevDropTarget(targets, 960)).toEqual({
      targetTop: 420,
      label: 'Chorus 1',
      isDropPoint: true,
    });
    expect(findPrevDropTarget(targets, 420)).toEqual({
      targetTop: 0,
      label: 'Top of Song',
      isDropPoint: false,
    });
    expect(findPrevDropTarget(targets, 0)).toBeNull();
  });
});
