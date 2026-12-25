import {
  handleLyricsProxyRequest,
  resolveAllowedCorsOrigin,
} from "../../../server/lyricsProxyCore.mjs";

/**
 * Cloudflare Pages Function adapter for /api/lyrics/* (`health`, `search`, `song`).
 * Allows 1-click Greek lyrics fetching (stixoi.info & greeklyrics.gr) directly on
 * iPads and Android tablets over HTTPS without running a separate desktop proxy.
 */
export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const originHeader = request.headers.get("origin");

  // Block cross-origin browser requests from unrelated third-party sites at the edge
  if (
    originHeader &&
    originHeader !== url.origin &&
    !resolveAllowedCorsOrigin(originHeader)
  ) {
    return new Response(
      JSON.stringify({ error: "Cross-origin proxy access denied." }),
      {
        status: 403,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }

  const resHeaders = new Headers();
  let statusCode = 200;
  let responseBody = "";

  const reqAdapter = {
    method: request.method,
    url: `${url.pathname}${url.search}`,
    headers: {
      origin: originHeader || undefined,
    },
  };

  const resAdapter = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(code) {
      statusCode = code;
    },
    setHeader(name, value) {
      resHeaders.set(name, value);
    },
    end(body = "") {
      responseBody = body;
    },
  };

  const handled = await handleLyricsProxyRequest(reqAdapter, resAdapter);
  if (!handled) {
    return new Response(
      JSON.stringify({
        service: "Setlist Studio Greek Lyrics Pages Function",
        endpoints: [
          "/api/lyrics/health",
          "/api/lyrics/search?q=<query>&source=all|stixoi.info|greeklyrics.gr",
          "/api/lyrics/song?url=<encodedSongUrl>",
        ],
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      },
    );
  }

  return new Response(responseBody, {
    status: statusCode,
    headers: resHeaders,
  });
}
