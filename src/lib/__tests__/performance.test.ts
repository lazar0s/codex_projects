import { it, expect } from 'vitest';
import { createSeedData } from '../../db/seed';
import { playableQueue, gigKey, resolveSession } from '../performance';
import { scrollRate } from '../../hooks/useAutoScroll';
import { parseHash, routeToHash } from '../../hooks/useHashRoute';
import {
  exportSongToChordPro,
  parseImportedChordProFile,
  headerConflicts,
} from '../chordpro/converter';
import { searchableLyrics } from '../chordpro/parser';
import { normalizeForSearch } from '../greekText';

it('selects by row despite a missing earlier song and breaks', () => {
  const { songs, setlists } = createSeedData();
  const list = setlists[0];
  const before = playableQueue(list, songs).queue;
  const b = before[1];
  b.item!.transposeOverride = 2;
  b.item!.capoOverride = 4;
  const { queue, missing } = playableQueue(
    list,
    songs.filter((s) => s.id !== before[0].song.id),
  );
  expect(missing).toBe(1);
  expect(queue[1].song.id).not.toBe(b.song.id);
  expect(queue.find((e) => e.item?.id === b.item!.id)?.song.id).toBe(b.song.id);
  expect(gigKey(b, 'auto')).toMatchObject({ capo: 4 });
  expect(gigKey(b, 'auto').soundingKey).not.toBe(b.song.key);
  const session = {
    songId: b.song.id,
    title: b.song.title,
    updatedAt: b.song.updatedAt,
    setlistId: list.id,
    itemId: b.item!.id,
    progress: 0.5,
    speed: 1.2,
    capo: 3,
    transpose: 2,
  };
  list.items.reverse();
  expect(resolveSession(session, songs, setlists)).toBe('ready');
  expect(resolveSession({ ...session, updatedAt: 'older' }, songs, setlists)).toBe('changed');
  expect(resolveSession(session, [], setlists)).toBe('missing');
});
it('resolves both legacy and stable links', () => {
  const route = { view: 'stage-setlist' as const, setlistId: 'α / b', itemId: 'id & 2' };
  expect(parseHash(routeToHash(route)).route).toEqual(route);
  expect(parseHash('#/stage/setlist/x?index=2').route).toMatchObject({ index: 2 });
});
it('keeps short and tall charts aligned at 1×', () => {
  for (const distance of [600, 2400])
    expect(distance / scrollRate(distance, 240)).toBeCloseTo(204);
});
it('finds words interrupted by inline chord symbols', () => {
  expect(normalizeForSearch(searchableLyrics('A[G]mazing Αθή[Am]να'))).toBe('amazing αθηνα');
});
it('uses edited metadata on export and preserves unknown directives', () => {
  const song = {
    ...createSeedData().songs[0],
    key: 'D',
    tempo: 123,
    capo: 4,
    durationSec: 243,
    timeSignature: '6/8',
    content: '{key: C}\n{custom: δοκιμή}\n{drop: Next}\n[C]Test',
  };
  expect(headerConflicts(song)).toContain('key');
  const result = parseImportedChordProFile('δοκιμή.cho', exportSongToChordPro(song));
  expect(result).toMatchObject({
    key: 'D',
    tempo: 123,
    capo: 4,
    durationSec: 243,
    timeSignature: '6/8',
  });
  expect(result.content).toContain('{custom: δοκιμή}');
  expect(result.content).toContain('{drop: Next}');
  expect(result.content).toContain('[C]Test');
});
