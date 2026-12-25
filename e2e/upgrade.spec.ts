import { test, expect } from "@playwright/test";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const mime: Record<string, string> = {
  js: "text/javascript",
  html: "text/html",
  css: "text/css",
  svg: "image/svg+xml",
  png: "image/png",
  webmanifest: "application/manifest+json",
};

test("a waiting update leaves the show intact and preserves offline edits", async ({
  page,
  context,
}) => {
  // Optionally point PREVIOUS_DIST at an older production build. Otherwise simulate a
  // new worker revision against the current app shell. Keep both versions on one origin.
  let upgrading = false;
  const server = createServer(async (req, res) => {
    const url = req.url?.split("?")[0];
    const file = url === "/" ? "index.html" : (url?.slice(1) ?? "");
    const ext = file.split(".").at(-1)!;
    if (!/^(assets\/)?[\w.-]+$/.test(file) || !Object.hasOwn(mime, ext)) {
      res.writeHead(404).end();
      return;
    }
    const root = upgrading ? "dist" : process.env.PREVIOUS_DIST || "dist";
    try {
      const body = await readFile(join(root, file));
      res.writeHead(200, {
        "Content-Type": mime[ext],
        "Cache-Control": "no-store",
      });
      res.end(
        file === "sw.js" && upgrading
          ? body.toString() + "\n// update rehearsal"
          : body,
      );
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw Error("Missing test origin");
    const origin = "http://127.0.0.1:" + address.port;
    await page.goto(origin + "/#/songs/song-amazing-grace");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await page.getByPlaceholder("Song title").fill("Rehearsal edit");
    // Earlier builds can have conflicting form and header metadata.
    page.on("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText('Saved "Rehearsal edit".')).toBeVisible();
    await page.goto(origin + "/#/stage/song/song-amazing-grace");
    await expect(page.locator("header")).toContainText("Rehearsal edit");
    upgrading = true;
    await page.evaluate(async () => {
      const r = await navigator.serviceWorker.ready;
      await r.update();
    });
    await page.waitForFunction(
      async () => !!(await navigator.serviceWorker.ready).waiting,
      null,
      { timeout: 10000 },
    );
    await expect(page.locator("header")).toContainText("Rehearsal edit");
    await page
      .locator("header")
      .getByTitle(/Exit Stage Mode/)
      .click();
    await expect(page.getByPlaceholder("Song title")).toBeVisible();
    await page.close();
    const next = await context.newPage();
    await next.goto(origin + "/#/sync");
    await expect(next.getByText(/Personal Backup \(/)).toBeVisible();
    await next.waitForFunction(
      async () => !(await navigator.serviceWorker.ready).waiting,
    );
    await context.setOffline(true);
    await next.goto(origin + "/#/songs/song-amazing-grace");
    await next.reload();
    await expect(next.getByPlaceholder("Song title")).toHaveValue(
      "Rehearsal edit",
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
