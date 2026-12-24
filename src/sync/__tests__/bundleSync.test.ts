import { describe, expect, it } from 'vitest';
import {
  buildBundle,
  decodeShareLink,
  encodeShareLink,
  validateAndParseBundle,
} from '../bundleSync';
import type { Setlist, Song } from '../../types/models';

const sampleSong: Song = {
  id: 'song-test-1',
  bandId: 'band-1',
  title: 'Café Ballad — Ångström',
  artist: 'Tester',
  key: 'G',
  capo: 2,
  tempo: 92,
  timeSignature: '4/4',
  durationSec: 200,
  tags: ['folk'],
  notes: 'UTF-8 test note 🎵',
  defaultScrollSpeed: 1,
  content: '{title: Café Ballad}\n[G]Hello [D]world',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  deletedAt: null,
  version: 2,
  syncStatus: 'local',
};

const sampleSetlist: Setlist = {
  id: 'sl-test-1',
  bandId: 'band-1',
  name: 'Friday Gig',
  venue: 'Town Hall',
  gigDate: '2026-05-01',
  notes: '',
  items: [{ id: 'i1', type: 'song', songId: 'song-test-1', transposeOverride: 2 }],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
  deletedAt: null,
  version: 1,
  syncStatus: 'local',
};

describe('bundleSync', () => {
  it('validates and round-trips a JSON bundle', () => {
    const bundle = buildBundle({
      label: 'Test Pack',
      songs: [sampleSong],
      setlists: [sampleSetlist],
    });
    const parsed = validateAndParseBundle(JSON.stringify(bundle));
    expect(parsed.schemaVersion).toBe(1);
    expect(parsed.sourceApp).toBe('setlist-studio');
    expect(parsed.songs).toHaveLength(1);
    expect(parsed.songs[0].title).toBe(sampleSong.title);
    expect(parsed.setlists[0].items[0]).toEqual(sampleSetlist.items[0]);
  });

  it('rejects malformed or unsupported bundles', () => {
    expect(() => validateAndParseBundle('not json')).toThrow();
    expect(() => validateAndParseBundle('{"schemaVersion":2}')).toThrow();
    expect(() =>
      validateAndParseBundle(
        JSON.stringify({
          schemaVersion: 1,
          sourceApp: 'setlist-studio',
          songs: [{ title: 'Missing ID' }],
        }),
      ),
    ).toThrow();
  });

  it('round-trips UTF-8 safe share links', () => {
    const bundle = buildBundle({
      label: 'UTF-8 Share',
      songs: [sampleSong],
      setlists: [sampleSetlist],
    });
    const link = encodeShareLink(bundle);
    expect(link).toContain('#share=');
    const decoded = decodeShareLink(link);
    expect(decoded.songs[0].title).toBe('Café Ballad — Ångström');
    expect(decoded.songs[0].notes).toBe('UTF-8 test note 🎵');
    expect(decoded.setlists[0].name).toBe('Friday Gig');
  });
});
