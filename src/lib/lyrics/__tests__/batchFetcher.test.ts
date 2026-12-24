import { describe, expect, it } from 'vitest';
import {
  parseBatchSongLines,
  rankLyricsCandidates,
} from '../batchFetcher';
import type { LyricsCandidate } from '../types';

describe('batchFetcher', () => {
  it('parses multi-line Greek & English song lists, track numbers, artists, and durations', () => {
    const raw = `
Set 1:
01. Συννεφιασμένη Κυριακή - Βασίλης Τσιτσάνης 3:45
2) Φραγκοσυριανή — Μάρκος Βαμβακάρης (03:20)
- Το δίχτυ
• Losing My Religion (R.E.M.)
Amazing Grace (Acoustic)
---
Μέρος Β'
https://www.stixoi.info/songs/1165
`;

    const parsed = parseBatchSongLines(raw);
    expect(parsed).toHaveLength(6);

    expect(parsed[0]).toMatchObject({
      titleHint: 'Συννεφιασμένη Κυριακή',
      artistHint: 'Βασίλης Τσιτσάνης',
    });
    expect(parsed[1]).toMatchObject({
      titleHint: 'Φραγκοσυριανή',
      artistHint: 'Μάρκος Βαμβακάρης',
    });
    expect(parsed[2]).toMatchObject({
      titleHint: 'Το δίχτυ',
      artistHint: '',
    });
    expect(parsed[3]).toMatchObject({
      titleHint: 'Losing My Religion',
      artistHint: 'R.E.M.',
    });
    // "(Acoustic)" is kept as part of the title rather than misidentified as an artist
    expect(parsed[4]).toMatchObject({
      titleHint: 'Amazing Grace (Acoustic)',
      artistHint: '',
    });
    expect(parsed[5].query).toBe('https://www.stixoi.info/songs/1165');
  });

  it('ranks exact tonos-insensitive title and artist matches highest (including Artist - Title lines)', () => {
    const candidates: LyricsCandidate[] = [
      {
        id: '1',
        source: 'stixoi.info',
        title: 'Συννεφιασμένη αγάπη',
        artist: 'Βαρδής Αντώνης',
      },
      {
        id: '2',
        source: 'stixoi.info',
        title: 'Συννεφιασμένη Κυριακή',
        artist: 'Νικολόπουλος Χρήστος',
      },
      {
        id: '3',
        source: 'stixoi.info',
        title: 'Συννεφιασμένη Κυριακή',
        artist: 'Τσιτσάνης Βασίλης',
      },
    ];

    const parsed = parseBatchSongLines('συννεφιασμενη κυριακη - τσιτσανης')[0];
    const ranked = rankLyricsCandidates(candidates, parsed);
    expect(ranked[0].id).toBe('3');

    // Reversed "Artist - Title" input still matches the right song
    const reversed = parseBatchSongLines('Τσιτσάνης Βασίλης - Συννεφιασμένη Κυριακή')[0];
    const rankedReversed = rankLyricsCandidates(candidates, reversed);
    expect(rankedReversed[0].id).toBe('3');
  });
});
