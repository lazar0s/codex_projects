import http from 'node:http';
import { handleLyricsProxyRequest } from './lyricsProxyCore.mjs';

const port = Number(process.env.PORT || 3001);

const server = http.createServer(async (req, res) => {
  try {
    const handled = await handleLyricsProxyRequest(req, res);
    if (!handled) {
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.end(
        JSON.stringify({
          service: 'Setlist Studio Local Greek Lyrics Proxy',
          endpoints: [
            '/api/lyrics/health',
            '/api/lyrics/search?q=<query>&source=all|stixoi.info|greeklyrics.gr',
            '/api/lyrics/song?url=<encodedSongUrl>',
          ],
        }),
      );
    }
  } catch (err) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.end(
      JSON.stringify({
        error: err instanceof Error ? err.message : 'Internal proxy error',
      }),
    );
  }
});

server.listen(port, () => {
  console.log(
    `[Setlist Studio] Local Greek Lyrics Proxy listening at http://localhost:${port}/api/lyrics`,
  );
});
