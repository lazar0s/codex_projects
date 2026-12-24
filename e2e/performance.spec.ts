import { expect, test } from '@playwright/test';

// These isolated Chromium contexts exercise the production PWA. Hardware still needs rehearsal.
const list = '/#/setlists/setlist-friday-showcase';
const stage = '/#/stage/setlist/setlist-friday-showcase?itemId=item-1';
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (err) => {
    throw err;
  });
  await page.goto('/');
  await expect(page.getByText('Setlists', { exact: true }).first()).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
});

test('missing earlier chart, legacy link and direct row launch', async ({ page }) => {
  await page.goto('/#/songs');
  page.on('dialog', (d) => d.accept());
  await page.locator('[title="Delete song"]').first().click();
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeVisible();
  await page.goto(list);
  await expect(page.getByText('Missing Song')).toBeVisible();
  await page.getByTitle('Start Stage Mode from this song').nth(1).click();
  await expect(page.locator('header')).toContainText('Scarborough Fair');
  await expect(page).toHaveURL(/itemId=item-2/);
  await page.goto('/#/stage/setlist/setlist-friday-showcase?index=1');
  await expect(page.getByText('Select a song from this setlist to continue.')).toBeVisible();
  await page.getByRole('button', { name: 'Scarborough Fair' }).click();
  await expect(page.locator('header')).toContainText('Scarborough Fair');
});

test('offline restart preserves position, temporary controls and pedal timing', async ({
  page,
  context,
}) => {
  await page.goto(stage);
  await expect(page.locator('header')).toContainText('Amazing Grace');
  await page.getByTitle('Stage Settings & Thomann Pageturn Footswitch Setup').first().click();
  await page.getByLabel('Raise live key').click();
  await page.getByLabel('Raise live key').click();
  await page.getByLabel('Live capo').selectOption('3');
  await page.getByLabel('Close stage settings').click();
  await page.getByLabel('Scroll speed').first().fill('1.2');
  const chart = page.getByRole('region', { name: 'Performance chart' });
  await chart.evaluate((el) => {
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  });
  const position = () =>
    chart.evaluate((el) => el.scrollTop / (el.scrollHeight - el.clientHeight));
  await expect.poll(position).toBeCloseTo(0.5, 1);
  await context.setOffline(true);
  await page.goto('/');
  await page.getByRole('button', { name: 'Resume Performance' }).click();
  await expect.poll(position).toBeCloseTo(0.5, 1);
  await expect(page.getByLabel('Scroll speed').first()).toHaveValue('1.2');
  await expect(page.locator('header')).toContainText('C3');
  await expect(page.getByText('Scroll', { exact: true }).first()).toBeVisible();
  await page.keyboard.down('PageDown');
  await expect(page.getByText('Pause', { exact: true }).first()).toBeVisible();
  await page.keyboard.up('PageDown');
  await page.keyboard.down('PageDown');
  await expect(page.getByText('Scroll', { exact: true }).first()).toBeVisible();
  await page.keyboard.up('PageDown');
  await page
    .locator('header')
    .getByTitle(/Exit Stage Mode/)
    .click();
  await expect(page).toHaveURL(/#\/setlists\//);
  await page.reload();
  await expect(page.getByTitle('Start Stage Mode from this song').first()).toBeVisible();
  await page.goto('/');
  await expect(page.getByText('Setlists', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Resume Performance')).toHaveCount(0);
});

test('an offline set uses the correct sequence across breaks and rotation', async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await page.goto(stage);
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(page.locator('header')).toContainText('Amazing Grace');
  for (let n = 2; n <= 6; n++) {
    await page.locator('header [title^="Next Song"]').click();
    await expect(page).toHaveURL(new RegExp('itemId=item-' + n + '$'));
  }
  await expect(page.locator('header [title="End of Setlist"]')).toBeDisabled();
});

test('backup download, preview and restore work offline with device settings', async ({
  page,
  context,
}) => {
  await context.setOffline(true);
  await page.goto('/#/sync');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /Personal Backup/ }).click();
  const file = await download;
  await page.locator('input[type=file]').setInputFiles(await file.path());
  await expect(page.getByText('Restore Personal Backup')).toBeVisible();
  await expect(page.getByText('0 new · 9 replaced · 0 skipped')).toBeVisible();
  await page.getByLabel('Restore display, stage and pedal preferences').check();
  page.once('dialog', async (dialog) => {
    await dialog.accept();
  });
  await page.getByRole('dialog').getByRole('button', { name: 'Restore Backup' }).click();
  await expect(page.getByText('Restore Personal Backup')).toHaveCount(0);
  await page.goto(list);
  await expect(page.getByTitle('Start Stage Mode from this song')).toHaveCount(6);
});

test('undo reattaches a deleted song', async ({ page }) => {
  await page.goto('/#/songs');
  page.on('dialog', (d) => d.accept());
  const remove = page.locator('[title="Delete song"]');
  await remove.first().click();
  await expect(remove).toHaveCount(5);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(remove).toHaveCount(6);
  await page.goto(list);
  await expect(page.getByTitle('Start Stage Mode from this song').first()).toBeEnabled();
});

test('a raw metadata edit reaches the form and form edits survive saving', async ({
  page,
}) => {
  await page.goto('/#/songs/song-amazing-grace');
  const raw = page.locator('textarea').last();
  await raw.fill(
    '{title: Integration test}\n{key: G}\n{duration: 4:03}\n{custom: test}\nA[G]mazing',
  );
  await expect(page.getByPlaceholder('Song title')).toHaveValue('Integration test');
  await page
    .locator('select')
    .filter({ has: page.locator('option[value="G"]') })
    .first()
    .selectOption('D');
  await expect(raw).toHaveValue(/\{key: D\}/);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Saved "Integration test".')).toBeVisible();
  await page.reload();
  await expect(raw).toHaveValue(/\{key: D\}/);
  await expect(raw).toHaveValue(/\{custom: test\}/);
});

for (const behavior of ['two-tap-advance', 'instant-advance', 'stop-at-edge']) {
  test('pedal at the end of a chart: ' + behavior, async ({ page }) => {
    await page.goto(stage);
    await page
      .locator('header')
      .getByTitle('Stage Settings & Thomann Pageturn Footswitch Setup')
      .click();
    const edge = page.getByLabel('Song edge behavior');
    await edge.selectOption(behavior);
    await expect(edge).toHaveValue(behavior);
    await page.getByLabel('Close stage settings').click();
    await page.getByLabel('Performance chart').evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(page.locator('footer')).toBeVisible();
    await page.keyboard.press('PageDown');
    if (behavior === 'two-tap-advance') {
      await expect(page.getByText(/tap Right Pedal again/)).toBeVisible();
      await page.waitForTimeout(220); // above default 180 ms switch debounce
      await page.keyboard.press('PageDown');
    }
    if (behavior === 'stop-at-edge') {
      await expect(page.getByText('Bottom of Song', { exact: true })).toBeVisible();
      await expect(page).toHaveURL(/itemId=item-1/);
    } else await expect(page).toHaveURL(/itemId=item-2/);
  });
}

test('closing the panel during custom key capture re-enables pedals', async ({ page }) => {
  await page.goto(stage);
  await page
    .locator('header')
    .getByTitle('Stage Settings & Thomann Pageturn Footswitch Setup')
    .click();
  await page.getByLabel('Hardware pedal profile').selectOption('custom');
  await page.getByRole('button', { name: 'Bind Left' }).click();
  await page.getByLabel('Close stage settings').click();
  await page.keyboard.press('PageDown');
  await expect
    .poll(() => page.getByLabel('Performance chart').evaluate((el) => el.scrollTop))
    .toBeGreaterThan(0);
});

test('a provider retry keeps reviewed matches in order and commits one setlist', async ({
  page,
}) => {
  // Stub before the provider can reach a service worker or the network.
  await page.addInitScript(() => {
    const calls: string[] = [];
    window.fetch = async (input) => {
      const url = new URL(
        input instanceof Request ? input.url : String(input),
        location.origin,
      );
      if (url.pathname.endsWith('/health')) return Response.json({ ok: true });
      if (url.hostname !== 'lrclib.net') throw new Error('Unexpected request in fixture');
      const title = url.searchParams.get('q')!;
      calls.push(title);
      sessionStorage.setItem('test-queries', JSON.stringify(calls));
      if (title === 'Second' && calls.filter((t) => t === 'Second').length === 1)
        return new Response(null, { status: 503 });
      return Response.json([
        {
          id: title === 'First' ? 1 : 2,
          trackName: title,
          plainLyrics: 'Test fixture',
          artistName: 'Example',
        },
      ]);
    };
  });
  await page.goto('/?fixture=retry#/songs');
  await page.getByTitle('Fetch lyrics for multiple song titles at once').click();
  await page.getByLabel('Lyrics source strategy').selectOption('lrclib');
  await page.locator('textarea').first().fill('First\nSecond');
  await page.getByRole('button', { name: 'Fetch 2 Song Lyrics' }).click();
  await expect(page.getByText('Matches (1/2)')).toBeVisible();
  await page.getByText('Retry unresolved rows').click();
  await expect(page.getByText('Matches (2/2)')).toBeVisible();
  const calls: string[] = await page.evaluate(() =>
    JSON.parse(sessionStorage.getItem('test-queries')!),
  );
  expect(calls.filter((t) => t === 'First')).toHaveLength(1);
  await page.getByLabel('Also create a Setlist from these songs').check();
  await page.getByRole('button', { name: 'Save 2 Songs' }).click();
  await expect(page.getByTitle('Start Stage Mode from this song')).toHaveCount(2);
  await page.getByTitle('Start Stage Mode from this song').first().click();
  await expect(page.locator('header')).toContainText('First');
  await expect(page.getByTitle('Next Song: Second').first()).toBeVisible();
});

test('Zen mode keeps import errors and undo available', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByText('Zen Minimal Preset').click();
  await page.goto('/#/sync');
  await page.locator('input[type=file]').setInputFiles({
    name: 'broken.setlist.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await expect(page.getByRole('alert')).toContainText('Invalid backup');
  await page.goto('/#/songs');
  await page.getByTitle('Delete song').first().click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByTitle('Delete song')).toHaveCount(6);
});
