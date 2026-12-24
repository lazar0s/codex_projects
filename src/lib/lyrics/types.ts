export type LyricsSourceId = 'stixoi.info' | 'greeklyrics.gr' | 'lrclib' | 'paste';

export type LyricsSearchFilter = 'all' | 'stixoi.info' | 'greeklyrics.gr' | 'lrclib';

export interface LyricsCandidate {
  id: string;
  source: LyricsSourceId;
  title: string;
  artist: string;
  album?: string;
  subtitle?: string;
  durationSec?: number;
  plainLyrics?: string;
  syncedLyrics?: string;
  creditsNote?: string;
  detailUrl?: string;
}

export interface FormattedLyricsResult {
  chordPro: string;
  detectedTitle?: string;
  detectedArtist?: string;
  detectedCreditsNote?: string;
}
