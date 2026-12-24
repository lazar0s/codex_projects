import { describe, expect, it } from 'vitest';
import { parseHash, routeToHash } from '../../hooks/useHashRoute';
import { isLightColor, parseHexRgb, THEME_PRESETS } from '../theme';

describe('theme helpers & new hash routes', () => {
  it('parses and serializes new-song, newly-created song, and settings routes', () => {
    expect(parseHash('#/songs/new').route).toEqual({ view: 'song-new' });
    expect(routeToHash({ view: 'song-new' })).toBe('#/songs/new');

    expect(parseHash('#/songs/song-123?new=1').route).toEqual({
      view: 'song-edit',
      songId: 'song-123',
      isNew: true,
    });
    expect(routeToHash({ view: 'song-edit', songId: 'song-123', isNew: true })).toBe(
      '#/songs/song-123?new=1',
    );
    expect(routeToHash({ view: 'song-edit', songId: 'song-123' })).toBe(
      '#/songs/song-123',
    );

    expect(parseHash('#/settings').route).toEqual({ view: 'settings' });
    expect(routeToHash({ view: 'settings' })).toBe('#/settings');
  });

  it('parses hex colors and distinguishes dark vs light theme presets', () => {
    expect(parseHexRgb('#0b0e14')).toEqual([11, 14, 20]);
    expect(parseHexRgb('#fff')).toEqual([255, 255, 255]);
    expect(parseHexRgb('invalid')).toBeNull();

    expect(isLightColor('#0b0e14')).toBe(false);
    expect(isLightColor('#000000')).toBe(false);
    expect(isLightColor('#f6f5f0')).toBe(true);
    expect(isLightColor('#fbbf24')).toBe(true);

    const paper = THEME_PRESETS.find((p) => p.id === 'paper');
    const midnight = THEME_PRESETS.find((p) => p.id === 'midnight');
    expect(paper && isLightColor(paper.appBgColor)).toBe(true);
    expect(midnight && isLightColor(midnight.appBgColor)).toBe(false);
  });
});
