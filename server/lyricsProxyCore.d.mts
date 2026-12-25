export interface ProxySearchItem {
  id: string;
  source: "stixoi.info" | "greeklyrics.gr";
  title: string;
  artist: string;
  subtitle: string;
  detailUrl: string;
}

export interface ProxySongDetail {
  id: string;
  source: "stixoi.info" | "greeklyrics.gr";
  title: string;
  artist: string;
  plainLyrics: string;
  creditsNote: string;
  detailUrl: string;
}

export function decodeHtmlEntities(input: string): string;
export function stripHtmlTags(input: string): string;
export function stripGreekCapitalAccents(input: string): string;
export function isAllowedGreekLyricsUrl(rawUrl: string): URL | null;
export function resolveAllowedCorsOrigin(originHeader?: string): string | null;
export function clearLyricsProxyCache(): void;
export function detectAntiBotChallenge(status: number, html: string): boolean;
export function parseStixoiSearchHtml(html: string): ProxySearchItem[];
export function parseStixoiSongHtml(
  html: string,
  url?: string,
): ProxySongDetail;
export function parseGreekLyricsSearchHtml(html: string): ProxySearchItem[];
export function parseGreekLyricsSongHtml(
  html: string,
  url?: string,
): ProxySongDetail;

export function handleLyricsProxyRequest(
  req: { method?: string; url?: string; headers?: { origin?: string } },
  res: {
    statusCode: number;
    setHeader(name: string, value: string): void;
    end(body?: string): void;
  },
): Promise<boolean>;
