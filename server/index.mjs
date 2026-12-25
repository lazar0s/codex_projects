import http from "node:http";
import {
  handleLyricsProxyRequest,
  resolveAllowedCorsOrigin,
} from "./lyricsProxyCore.mjs";

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || "127.0.0.1";

const server = http.createServer(async (req, res) => {
  const allowedOrigin = resolveAllowedCorsOrigin(req.headers.origin);
  try {
    const handled = await handleLyricsProxyRequest(req, res);
    if (!handled) {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      if (allowedOrigin) {
        res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
        res.setHeader("Vary", "Origin");
      }
      res.end(
        JSON.stringify({
          service: "Setlist Studio Local Greek Lyrics Proxy",
          endpoints: [
            "/api/lyrics/health",
            "/api/lyrics/search?q=<query>&source=all|stixoi.info|greeklyrics.gr",
            "/api/lyrics/song?url=<encodedSongUrl>",
          ],
        }),
      );
    }
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (allowedOrigin) {
      res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
      res.setHeader("Vary", "Origin");
    }
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Internal proxy error",
      }),
    );
  }
});

server.listen(port, host, () => {
  console.log(
    `[Setlist Studio] Local Greek Lyrics Proxy listening at http://${host}:${port}/api/lyrics (set HOST=0.0.0.0 for LAN tablet access)`,
  );
});
