import { describe, expect, it } from "vitest";
import {
  detectAntiBotChallenge,
  isAllowedGreekLyricsUrl,
  parseGreekLyricsSearchHtml,
  parseGreekLyricsSongHtml,
  parseStixoiSearchHtml,
  parseStixoiSongHtml,
} from "../../../../server/lyricsProxyCore.mjs";

describe("Greek lyrics proxy parsers & SSRF safety", () => {
  it("enforces strict host allowlist for song detail URLs", () => {
    expect(
      isAllowedGreekLyricsUrl("https://www.stixoi.info/songs/1165")?.hostname,
    ).toBe("www.stixoi.info");
    expect(
      isAllowedGreekLyricsUrl(
        "https://www.greeklyrics.gr/songs/sinnefiasmeni-kiriaki",
      )?.hostname,
    ).toBe("www.greeklyrics.gr");
    expect(isAllowedGreekLyricsUrl("http://localhost:3000/secret")).toBeNull();
    expect(isAllowedGreekLyricsUrl("https://example.com/songs/1")).toBeNull();
    expect(isAllowedGreekLyricsUrl("file:///etc/passwd")).toBeNull();
  });

  it("detects anti-bot challenges without attempting to bypass", () => {
    expect(detectAntiBotChallenge(403, "<html>Forbidden</html>")).toBe(true);
    expect(
      detectAntiBotChallenge(
        200,
        "<html><title>Just a moment...</title></html>",
      ),
    ).toBe(true);
    expect(
      detectAntiBotChallenge(200, "<html><body>Normal lyrics</body></html>"),
    ).toBe(false);
  });

  it("parses stixoi.info search results and song detail HTML + JSON-LD", () => {
    const searchHtml = `
      <div>
        <a href="/songs/1165">Συννεφιασμένη Κυριακή · Τσιτσάνης Βασίλης · Τσιτσάνης Βασίλης, Γκούβερης Αλέκος 1965</a>
        <a href="/songs/39833"></a>
      </div>
    `;
    const hits = parseStixoiSearchHtml(searchHtml);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      id: "stixoi:1165",
      source: "stixoi.info",
      title: "Συννεφιασμένη Κυριακή",
      artist: "Τσιτσάνης Βασίλης",
      detailUrl: "https://www.stixoi.info/songs/1165",
    });

    const songHtml = `
      <html>
        <head>
          <title>Συννεφιασμένη Κυριακή · stixoi.info</title>
          <script type="application/ld+json">
            {"@context":"https://schema.org","@type":"MusicComposition","name":"Συννεφιασμένη Κυριακή","datePublished":"1965","composer":[{"@type":"Person","name":"Τσιτσάνης Βασίλης"}],"lyricist":[{"@type":"Person","name":"Γκούβερης Αλέκος"}]}
          </script>
        </head>
        <body>
          <section id="lyrics">
            <div class="group" data-line-index="0"><span>Συννεφιασμένη Κυριακή,</span></div>
            <div class="group" data-line-index="1"><span>μοιάζεις με την καρδιά μου</span></div>
            <div class="group" data-line-index="2"><span class="opacity-0"> </span></div>
            <div class="group" data-line-index="3"><span>Όταν σε βλέπω βροχερή,</span></div>
          </section>
        </body>
      </html>
    `;
    const song = parseStixoiSongHtml(
      songHtml,
      "https://www.stixoi.info/songs/1165",
    );
    expect(song.title).toBe("Συννεφιασμένη Κυριακή");
    expect(song.artist).toBe("Τσιτσάνης Βασίλης");
    expect(song.creditsNote).toContain("Μουσική: Τσιτσάνης Βασίλης");
    expect(song.creditsNote).toContain("Στίχοι: Γκούβερης Αλέκος");
    expect(song.creditsNote).toContain("Ετος: 1965");
    expect(song.plainLyrics).toBe(
      "Συννεφιασμένη Κυριακή,\nμοιάζεις με την καρδιά μου\n\nΟταν σε βλέπω βροχερή,",
    );
  });

  it("parses greeklyrics.gr search rows and song lyrics while excluding English translation", () => {
    const searchHtml = `
      <table>
        <tr>
          <td><a href="/songs/bellou-sotiria-sinnefiasmeni-kiriaki">Συννεφιασμένη Κυριακή</a></td>
          <td>Μπέλλου Σωτηρία, Τσαουσάκης Πρόδρομος</td>
          <td>1948</td>
        </tr>
      </table>
    `;
    const hits = parseGreekLyricsSearchHtml(searchHtml);
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      source: "greeklyrics.gr",
      title: "Συννεφιασμένη Κυριακή",
      artist: "Μπέλλου Σωτηρία, Τσαουσάκης Πρόδρομος",
    });

    const songHtml = `
      <html>
        <head>
          <script type="application/ld+json">
            [{"@type":"MusicComposition","name":"Συννεφιασμένη Κυριακή","composer":[{"name":"Τσιτσάνης Βασίλης"}],"recordedAs":{"@type":"MusicRecording","byArtist":[{"name":"Μπέλλου Σωτηρία"}]}}]
          </script>
        </head>
        <body>
          <div class="lyrics-content leading-tight">
            <p>Σαν συννεφιασμένη μέρα<br/>Μοιάζει η δόλια μου η καρδιά</p>
            <p>Κλαίω και πονώ<br/>Η ζωή κι αν μας χωρίζει</p>
          </div>
          <h2>English Translation</h2>
          <div class="lyrics-content leading-tight">
            <p>My poor heart is like<br/>A cloudy day</p>
          </div>
        </body>
      </html>
    `;
    const song = parseGreekLyricsSongHtml(
      songHtml,
      "https://www.greeklyrics.gr/songs/bellou-sotiria-sinnefiasmeni-kiriaki",
    );
    expect(song.title).toBe("Συννεφιασμένη Κυριακή");
    expect(song.artist).toBe("Μπέλλου Σωτηρία");
    expect(song.plainLyrics).toContain(
      "Σαν συννεφιασμένη μέρα\nΜοιάζει η δόλια μου η καρδιά",
    );
    expect(song.plainLyrics).not.toContain("My poor heart");
  });
});
