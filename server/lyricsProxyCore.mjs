/**
 * Local companion proxy core for Greek lyrics sites (stixoi.info & greeklyrics.gr).
 * Used both as a Vite dev/preview middleware (/api/lyrics/*) and via standalone
 * server/index.mjs (`npm run proxy` on port 3001).
 */

const ALLOWED_HOSTS = new Set([
  "stixoi.info",
  "www.stixoi.info",
  "greeklyrics.gr",
  "www.greeklyrics.gr",
]);

const NAMED_ENTITIES = {
  amp: "&",
  quot: '"',
  apos: "'",
  "#39": "'",
  lt: "<",
  gt: ">",
  nbsp: " ",
  laquo: "«",
  raquo: "»",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  middot: "·",
  bull: "•",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

export function decodeHtmlEntities(input) {
  if (!input) return "";
  return input.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z0-9]+);/g,
    (full, entity) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const code = parseInt(entity.slice(2), 16);
        return Number.isNaN(code) ? full : String.fromCodePoint(code);
      }
      if (entity.startsWith("#")) {
        const code = parseInt(entity.slice(1), 10);
        return Number.isNaN(code) ? full : String.fromCodePoint(code);
      }
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, entity)
        ? NAMED_ENTITIES[entity]
        : full;
    },
  );
}

export function stripHtmlTags(input) {
  if (!input) return "";
  return stripGreekCapitalAccents(
    decodeHtmlEntities(input.replace(/<[^>]+>/g, " "))
      .replace(/[ \t\u00a0]+/g, " ")
      .trim(),
  );
}

export function stripGreekCapitalAccents(input) {
  if (!input || !/[\u0370-\u03ff\u1f00-\u1fff]/.test(input)) return input;
  return input
    .normalize("NFD")
    .replace(/([\u0391-\u03A9])([\u0300-\u0345]+)/g, (_match, base, marks) => {
      const keepDialytika = marks.includes("\u0308") ? "\u0308" : "";
      return base + keepDialytika;
    })
    .normalize("NFC");
}

export function isAllowedGreekLyricsUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
      return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_HOSTS.has(host)) return null;
    parsed.protocol = "https:";
    return parsed;
  } catch {
    return null;
  }
}

export function detectAntiBotChallenge(status, html) {
  if (status === 403 || status === 429 || status === 503) {
    return true;
  }
  if (!html) return false;
  return (
    html.includes("cf-chl-bypass") ||
    html.includes("/cdn-cgi/challenge-platform/") ||
    /<title>\s*Just a moment\.\.\.\s*<\/title>/i.test(html)
  );
}

function toNameList(field) {
  if (!field) return [];
  const items = Array.isArray(field) ? field : [field];
  return items
    .map((item) => (typeof item === "string" ? item : item?.name || ""))
    .map((s) => String(s).trim())
    .filter(Boolean);
}

export function extractMusicCompositionJsonLd(html) {
  const result = {
    name: "",
    year: "",
    composers: [],
    lyricists: [],
    performers: [],
  };
  if (!html) return result;

  const scriptRe =
    /<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scriptRe.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      for (const node of candidates) {
        if (node && node["@type"] === "MusicComposition") {
          if (typeof node.name === "string")
            result.name = stripGreekCapitalAccents(node.name.trim());
          if (typeof node.datePublished === "string") {
            const ym = node.datePublished.match(/\d{4}/);
            if (ym) result.year = ym[0];
          }
          result.composers = toNameList(node.composer).map(
            stripGreekCapitalAccents,
          );
          result.lyricists = toNameList(node.lyricist).map(
            stripGreekCapitalAccents,
          );
          if (node.recordedAs) {
            const recs = Array.isArray(node.recordedAs)
              ? node.recordedAs
              : [node.recordedAs];
            const perf = [];
            for (const r of recs) {
              perf.push(
                ...toNameList(r?.byArtist).map(stripGreekCapitalAccents),
              );
            }
            result.performers = [...new Set(perf)];
          }
          return result;
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  return result;
}

function formatCreditsNote({ performers, composers, lyricists, year }) {
  const parts = [];
  if (performers && performers.length > 0) {
    parts.push(`Ερμηνεία: ${performers.join(", ")}`);
  }
  if (composers && composers.length > 0) {
    parts.push(`Μουσική: ${composers.join(", ")}`);
  }
  if (lyricists && lyricists.length > 0) {
    parts.push(`Στίχοι: ${lyricists.join(", ")}`);
  }
  if (year) {
    parts.push(`Ετος: ${year}`);
  }
  return stripGreekCapitalAccents(parts.join(" • "));
}

// ---------- stixoi.info Parsers ----------

export function parseStixoiSearchHtml(html) {
  if (!html) return [];
  const results = [];
  const seen = new Set();
  const anchorRe = /<a[^>]+href="(\/songs\/\d+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = anchorRe.exec(html)) !== null) {
    const path = match[1];
    if (seen.has(path)) continue;
    const text = stripHtmlTags(match[2]);
    if (!text) continue;
    seen.add(path);

    const parts = text
      .split("·")
      .map((p) => p.trim())
      .filter(Boolean);
    const title = parts[0] || text;
    const artist = parts[1] || "";
    const subtitle = parts.slice(1).join(" · ");

    results.push({
      id: `stixoi:${path.split("/").pop()}`,
      source: "stixoi.info",
      title,
      artist,
      subtitle,
      detailUrl: `https://www.stixoi.info${path}`,
    });

    if (results.length >= 20) break;
  }

  return results;
}

export function parseStixoiSongHtml(html, url = "") {
  const ld = extractMusicCompositionJsonLd(html);

  let fallbackTitle = "";
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    fallbackTitle = stripHtmlTags(titleMatch[1])
      .replace(/\s*·\s*stixoi\.info.*$/i, "")
      .trim();
  }

  const sectionMatch = html.match(
    /<section[^>]*id="lyrics"[^>]*>([\s\S]*?)<\/section>/i,
  );
  const lyricsScope = sectionMatch ? sectionMatch[1] : html;

  const lines = [];
  const lineRe = /<div[^>]*data-line-index="\d+"[^>]*>([\s\S]*?)<\/div>/gi;
  let match;
  while ((match = lineRe.exec(lyricsScope)) !== null) {
    const inner = match[1];
    if (/opacity-0/.test(inner)) {
      lines.push("");
      continue;
    }
    const text = stripGreekCapitalAccents(
      decodeHtmlEntities(inner.replace(/<[^>]+>/g, ""))
        .replace(/[ \t\u00a0]+/g, " ")
        .trim(),
    );
    lines.push(text);
  }

  // Collapse consecutive blank lines into clean stanza breaks
  const cleanedLines = [];
  for (const line of lines) {
    if (line === "") {
      if (
        cleanedLines.length > 0 &&
        cleanedLines[cleanedLines.length - 1] !== ""
      ) {
        cleanedLines.push("");
      }
    } else {
      cleanedLines.push(line);
    }
  }
  while (
    cleanedLines.length > 0 &&
    cleanedLines[cleanedLines.length - 1] === ""
  ) {
    cleanedLines.pop();
  }

  const plainLyrics = cleanedLines.join("\n");
  const title = stripGreekCapitalAccents(
    ld.name || fallbackTitle || "Αγνωστος Τίτλος",
  );
  const artist = stripGreekCapitalAccents(
    ld.performers[0] || ld.composers[0] || "",
  );
  const creditsNote = formatCreditsNote(ld);

  return {
    id: `stixoi:${url.split("/").pop() || Date.now()}`,
    source: "stixoi.info",
    title,
    artist,
    plainLyrics,
    creditsNote,
    detailUrl: url,
  };
}

// ---------- greeklyrics.gr Parsers ----------

export function parseGreekLyricsSearchHtml(html) {
  if (!html) return [];
  const results = [];
  const seen = new Set();

  // Primary: table rows with Title | Performer(s) | Year
  const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch;
  while ((rowMatch = rowRe.exec(html)) !== null) {
    const rowHtml = rowMatch[1];
    const linkMatch = rowHtml.match(
      /<a[^>]+href="(\/songs\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/i,
    );
    if (!linkMatch) continue;
    const path = linkMatch[1];
    if (seen.has(path)) continue;

    const title = stripHtmlTags(linkMatch[2]);
    if (!title) continue;

    const cells = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(
      (m) => stripHtmlTags(m[1]),
    );
    const artist = cells[1] || "";
    const extra = cells[2] || "";
    seen.add(path);

    results.push({
      id: `greeklyrics:${path.split("/").pop()}`,
      source: "greeklyrics.gr",
      title,
      artist,
      subtitle: [artist, extra].filter(Boolean).join(" · "),
      detailUrl: `https://www.greeklyrics.gr${path}`,
    });

    if (results.length >= 20) break;
  }

  // Fallback: standalone /songs/<slug> anchors
  if (results.length < 20) {
    const anchorRe = /<a[^>]+href="(\/songs\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let aMatch;
    while ((aMatch = anchorRe.exec(html)) !== null) {
      const path = aMatch[1];
      if (seen.has(path)) continue;
      const title = stripHtmlTags(aMatch[2]);
      if (!title) continue;
      seen.add(path);
      results.push({
        id: `greeklyrics:${path.split("/").pop()}`,
        source: "greeklyrics.gr",
        title,
        artist: "",
        subtitle: "",
        detailUrl: `https://www.greeklyrics.gr${path}`,
      });
      if (results.length >= 20) break;
    }
  }

  return results;
}

export function parseGreekLyricsSongHtml(html, url = "") {
  const ld = extractMusicCompositionJsonLd(html);

  let fallbackTitle = "";
  let fallbackArtist = "";
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    const rawTitle = stripHtmlTags(titleMatch[1]).split("|")[0]?.trim() || "";
    const dashParts = rawTitle.split(/\s+-\s+/);
    fallbackTitle = dashParts[0]?.trim() || "";
    fallbackArtist = dashParts[1]?.trim() || "";
  }

  // Exclude English Translation block so only original Greek lyrics are extracted
  const translationSplit =
    html.split(/<h2[^>]*>\s*English Translation\s*<\/h2>/i)[0] || html;

  const stanzas = [];
  const blockRe =
    /<div[^>]*class="[^"]*\blyrics-content\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let blockMatch;
  while ((blockMatch = blockRe.exec(translationSplit)) !== null) {
    const blockHtml = blockMatch[1];
    const pMatches = [...blockHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)];
    const chunks =
      pMatches.length > 0 ? pMatches.map((m) => m[1]) : [blockHtml];

    for (const chunk of chunks) {
      const stanzaLines = stripGreekCapitalAccents(
        decodeHtmlEntities(
          chunk.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""),
        ),
      )
        .split("\n")
        .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
        .filter(Boolean);

      if (stanzaLines.length > 0) {
        stanzas.push(stanzaLines.join("\n"));
      }
    }
  }

  const title = stripGreekCapitalAccents(
    ld.name || fallbackTitle || "Αγνωστος Τίτλος",
  );
  const artist = stripGreekCapitalAccents(
    (ld.performers.length > 0 ? ld.performers.join(", ") : "") ||
      fallbackArtist ||
      ld.composers[0] ||
      "",
  );
  const creditsNote = formatCreditsNote(ld);

  return {
    id: `greeklyrics:${url.split("/").pop() || Date.now()}`,
    source: "greeklyrics.gr",
    title,
    artist,
    plainLyrics: stanzas.join("\n\n"),
    creditsNote,
    detailUrl: url,
  };
}

// ---------- Network Fetch Helpers & HTTP Handler ----------

async function fetchExternalHtml(targetUrl) {
  const res = await fetch(targetUrl, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "el-GR,el;q=0.9,en;q=0.7",
      "User-Agent": "Mozilla/5.0 (compatible; SetlistStudioLocalCompanion/1.0)",
    },
    signal: AbortSignal.timeout(10_000),
  });

  const html = await res.text();
  if (detectAntiBotChallenge(res.status, html)) {
    const err = new Error(
      `Site returned an anti-bot challenge or HTTP ${res.status}. Open in browser and use Smart Paste instead.`,
    );
    err.blocked = true;
    throw err;
  }
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status}`);
  }
  return html;
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  res.end(JSON.stringify(payload));
}

export async function handleLyricsProxyRequest(req, res) {
  const rawUrl = req.url || "";
  if (!rawUrl.startsWith("/api/lyrics")) {
    return false;
  }

  if (req.method === "OPTIONS") {
    sendJson(res, 200, { ok: true });
    return true;
  }

  const parsedUrl = new URL(rawUrl, "http://localhost");
  const pathname = parsedUrl.pathname;

  if (pathname === "/api/lyrics/health") {
    sendJson(res, 200, {
      ok: true,
      sources: ["stixoi.info", "greeklyrics.gr"],
    });
    return true;
  }

  if (pathname === "/api/lyrics/search") {
    const q = (parsedUrl.searchParams.get("q") || "").trim();
    const source = (parsedUrl.searchParams.get("source") || "all").trim();

    if (!q) {
      sendJson(res, 400, { error: "Missing query parameter q" });
      return true;
    }

    const tasks = [];
    if (source === "all" || source === "stixoi.info") {
      tasks.push(
        fetchExternalHtml(
          `https://www.stixoi.info/search?q=${encodeURIComponent(q)}`,
        ).then((html) => ({
          source: "stixoi.info",
          items: parseStixoiSearchHtml(html),
        })),
      );
    }
    if (source === "all" || source === "greeklyrics.gr") {
      tasks.push(
        fetchExternalHtml(
          `https://www.greeklyrics.gr/search?q=${encodeURIComponent(q)}`,
        ).then((html) => ({
          source: "greeklyrics.gr",
          items: parseGreekLyricsSearchHtml(html),
        })),
      );
    }

    const settled = await Promise.allSettled(tasks);
    const results = [];
    const warnings = [];

    for (const outcome of settled) {
      if (outcome.status === "fulfilled") {
        results.push(...outcome.value.items);
      } else {
        warnings.push(
          outcome.reason instanceof Error
            ? outcome.reason.message
            : "Source request failed.",
        );
      }
    }

    // Interleave results nicely when querying both sources
    sendJson(res, 200, { results, warnings });
    return true;
  }

  if (pathname === "/api/lyrics/song") {
    const targetParam = parsedUrl.searchParams.get("url") || "";
    const allowedUrl = isAllowedGreekLyricsUrl(targetParam);

    if (!allowedUrl) {
      sendJson(res, 400, {
        error: "Only stixoi.info and greeklyrics.gr song URLs are allowed.",
      });
      return true;
    }

    try {
      const html = await fetchExternalHtml(allowedUrl.toString());
      const host = allowedUrl.hostname.toLowerCase();
      const song = host.includes("stixoi.info")
        ? parseStixoiSongHtml(html, allowedUrl.toString())
        : parseGreekLyricsSongHtml(html, allowedUrl.toString());

      if (!song.plainLyrics) {
        sendJson(res, 404, {
          error:
            "Could not find lyrics text on that page. Try opening in browser and using Smart Paste.",
        });
        return true;
      }

      sendJson(res, 200, { song });
    } catch (err) {
      const status = err && err.blocked ? 403 : 502;
      sendJson(res, status, {
        error:
          err instanceof Error
            ? err.message
            : "Failed to fetch Greek song lyrics.",
        blocked: Boolean(err && err.blocked),
      });
    }
    return true;
  }

  sendJson(res, 404, { error: "Unknown /api/lyrics endpoint." });
  return true;
}
