export interface DropPointTarget {
  top: number;
  label: string;
  index: number;
}

export interface DropScrollDecision {
  targetTop: number;
  label: string;
  isDropPoint: boolean;
}

const POSITION_EPSILON_PX = 16;

/**
 * Deduplicates and sorts raw drop-point scroll positions in ascending order.
 */
export function normalizeDropTargets(
  rawTargets: Array<{ top: number; label: string }>,
  maxScroll: number,
): DropPointTarget[] {
  const clamped = rawTargets
    .map((t) => ({
      top: Math.max(0, Math.min(maxScroll, Math.round(t.top))),
      label: t.label.trim(),
    }))
    .sort((a, b) => a.top - b.top);

  const unique: DropPointTarget[] = [];
  for (const item of clamped) {
    const prev = unique[unique.length - 1];
    if (prev && Math.abs(item.top - prev.top) < 12) {
      continue;
    }
    unique.push({
      top: item.top,
      label: item.label || `Drop ${unique.length + 1}`,
      index: unique.length,
    });
  }

  return unique;
}

/**
 * Finds the next forward scroll stop given custom `{drop}` points.
 * - Jumps to the next drop point below currentScrollTop.
 * - After the last drop point, scrolls to `maxScroll` (end of song) if not yet there.
 * - Returns `null` when already at the end of the song.
 */
export function findNextDropTarget(
  targets: DropPointTarget[],
  currentScrollTop: number,
  maxScroll: number,
): DropScrollDecision | null {
  if (maxScroll <= POSITION_EPSILON_PX || currentScrollTop >= maxScroll - POSITION_EPSILON_PX) {
    return null;
  }

  const next = targets.find((t) => t.top > currentScrollTop + POSITION_EPSILON_PX);
  if (next) {
    return {
      targetTop: Math.min(maxScroll, next.top),
      label: next.label,
      isDropPoint: true,
    };
  }

  return {
    targetTop: maxScroll,
    label: 'End of Song',
    isDropPoint: false,
  };
}

/**
 * Finds the previous backward scroll stop given custom `{drop}` points.
 * - Jumps to the closest drop point strictly above currentScrollTop.
 * - Above the first drop point, returns to top (`0`).
 * - Returns `null` when already at the top of the song.
 */
export function findPrevDropTarget(
  targets: DropPointTarget[],
  currentScrollTop: number,
): DropScrollDecision | null {
  if (currentScrollTop <= POSITION_EPSILON_PX) {
    return null;
  }

  for (let i = targets.length - 1; i >= 0; i--) {
    if (targets[i].top < currentScrollTop - POSITION_EPSILON_PX) {
      return {
        targetTop: Math.max(0, targets[i].top),
        label: targets[i].label,
        isDropPoint: true,
      };
    }
  }

  return {
    targetTop: 0,
    label: 'Top of Song',
    isDropPoint: false,
  };
}
