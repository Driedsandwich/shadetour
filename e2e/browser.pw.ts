import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('opens the computed example under a subfolder and remains functional with zero later requests', async ({
  page, context, baseURL,
}) => {
  const requests: string[] = [];
  const errors: string[] = [];
  const networkURL = /^(https?|wss?):/;
  context.on('request', (request) => {
    if (networkURL.test(request.url())) requests.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./', { waitUntil: 'load' });

  const status = page.locator('#status');
  const shortest = page.getByRole('row', { name: /^Shortest route/ });
  const slider = page.getByRole('slider', { name: 'Time in New York' });
  await expect(page.locator('#shortest-bar .exposure')).toHaveText('1,153 m in direct sun');
  await expect(page.locator('#shadier-bar .exposure')).toHaveText('276 m in direct sun');
  await expect(page.getByLabel('Start corner')).toHaveValue('42430344');
  await expect(page.getByLabel('End corner')).toHaveValue('42458333');
  await page.locator('#route-details > summary').click();
  await expect(shortest).toBeVisible();
  await expect(shortest.getByRole('cell').nth(0)).toHaveText('1336.8');
  await expect(shortest.getByRole('cell').nth(2)).toHaveText('1152.6');
  await expect(page.locator('#utc')).toContainText('2026-07-21T16:00:00.000Z');
  await expect(page.getByRole('img', { name: /Midtown Manhattan/ })).toBeVisible();
  expect(requests).toHaveLength(3);
  expect(requests[0]).toBe(baseURL);
  const assets = requests.slice(1);
  for (const request of assets) {
    expect(new URL(request).origin).toBe(new URL(baseURL!).origin);
    expect(new URL(request).pathname).toMatch(/^\/verification\/walking-shade\/assets\/[^/]+\.(css|js)$/);
  }
  expect(assets.map((request) => request.slice(-3)).sort()).toEqual(['.js', 'css']);

  const later: string[] = [];
  const sockets: string[] = [];
  page.on('websocket', (socket) => sockets.push(socket.url()));
  context.on('request', (request) => {
    if (networkURL.test(request.url())) later.push(request.url());
  });
  await context.route(networkURL, (route) => route.abort());
  await context.setOffline(true);

  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', '12:15 New York time');
  await expect(page.locator('#utc')).toContainText('2026-07-21T16:15:00.000Z');
  await expect(page.locator('#shadow-ms')).toHaveText(/^\d+\.\d{2}$/);
  await page.locator('#route-options > summary').click();
  const overlay = page.getByLabel('Show building shadows');
  await expect(overlay).toBeChecked();
  await overlay.uncheck();
  await expect(page.locator('#shadows')).toHaveAttribute('d', '');
  await overlay.check();
  await expect(page.locator('#shadows')).toHaveAttribute('d', /^M/);
  await page.getByRole('button', { name: 'Load summer noon example' }).click();

  await slider.fill('840');
  await expect(page.getByRole('row', { name: /^Alternative 1/ }).getByRole('cell').nth(2)).toHaveText('326.6');
  await expect(status).toHaveAttribute('data-state', 'result');

  await page.getByLabel('Date in New York').fill('');
  await expect(status).toHaveText('Enter a valid calendar date.');
  await expect(status).toHaveAttribute('data-state', 'unsupported-input');
  await expect(shortest).toBeHidden();

  await page.getByRole('button', { name: 'Load winter evening example' }).press('Enter');
  await expect(status).toContainText('It is night in New York');
  await expect(page.locator('#utc')).toContainText('2026-01-21T23:00:00.000Z');
  await expect(shortest.getByRole('cell').nth(2)).toHaveText('0.0');
  await expect(page.getByRole('row', { name: /^Alternative/ })).toHaveCount(0);
  await expect(page.locator('#shadows')).toHaveAttribute('d', '');

  const start = page.getByLabel('Start corner');
  // Arrow keys change a closed select on Linux but open its native list on macOS.
  const chooseWithKeyboard = async (field: typeof start, value: string, keys: string[]): Promise<void> => {
    if (process.platform === 'darwin') await field.selectOption(value);
    else for (const key of keys) await field.press(key);
  };
  await chooseWithKeyboard(start, '4625652083', ['Home', 'ArrowDown']);
  await expect(start).toHaveValue('4625652083');
  await expect(status).toContainText('snap to the same point');
  const end = page.getByLabel('End corner');
  await chooseWithKeyboard(end, '42437644', ['ArrowDown']);
  await expect(end).toHaveValue('42437644');
  await expect(shortest.getByRole('cell').nth(0)).toHaveText('559.5');

  // Post two work requests synchronously, forcing a worker replacement before a reply can render.
  await slider.evaluate((input: HTMLInputElement) => {
    for (const minute of ['390', '735']) {
      input.value = minute;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await expect(page.locator('#utc')).toContainText('2026-01-21T17:15:00.000Z');

  await page.getByLabel('Set on map').selectOption('end');
  await page.getByRole('img', { name: /Midtown Manhattan/ }).click();
  await expect(end).toHaveValue('@map');
  await expect(status).toHaveAttribute('data-state', /^(result|no-finding|unsupported-input)$/);

  await page.getByRole('link', { name: 'Open Database License 1.0' }).press('Enter');
  await expect(page.locator('#licence-text')).toBeVisible();
  await expect(page.locator('#licence-text')).toContainText('Open Database License');
  expect(later).toEqual([]);
  expect(sockets).toEqual([]);
  expect(errors).toEqual([]);
});

test('updates the visible shadow overlay at all 57 New York time steps', async ({ page }, testInfo) => {
  await page.goto('./');
  await expect(page.locator('#shortest-bar')).toBeVisible();
  await expect(page.locator('#shadows')).toHaveAttribute('d', /^M/);

  const steps = await page.evaluate(async () => {
    const slider = document.querySelector<HTMLInputElement>('#time')!;
    const clock = document.querySelector<HTMLOutputElement>('#local-time')!;
    const utc = document.querySelector('#utc')!;
    const timing = document.querySelector('#timing')!;
    const shadowMs = document.querySelector<HTMLOutputElement>('#shadow-ms')!;
    const workerMs = document.querySelector<HTMLOutputElement>('#worker-ms')!;
    const shadows = document.querySelector('#shadows')!;
    const results = [];
    for (let minute = Number(slider.min); minute <= Number(slider.max); minute += Number(slider.step)) {
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const expectedUtc = new Date(Date.UTC(2026, 6, 21, 4, minute)).toISOString();
      const start = performance.now();
      await new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          if (!utc.textContent?.includes(expectedUtc)) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(timing, { subtree: true, childList: true, characterData: true });
        slider.value = String(minute);
        slider.dispatchEvent(new Event('input', { bubbles: true }));
      });
      results.push({ local: clock.value, utc: expectedUtc, shadow: Number(shadowMs.value),
        worker: Number(workerMs.value), update: performance.now() - start, drawn: !!shadows.getAttribute('d') });
    }
    return results;
  });
  expect(steps).toHaveLength(57);
  expect(steps.every(({ shadow, worker, update, drawn }) => shadow >= 0 && worker >= shadow && update > 0 && drawn)).toBe(true);
  const path = testInfo.outputPath('time-steps.csv');
  const header = 'new_york_time,utc,shadow_polygons_ms,worker_total_ms,dispatch_to_dom_ms';
  const values = steps.map(({ local, utc, shadow, worker, update }) =>
    [local, utc, shadow.toFixed(2), worker.toFixed(2), update.toFixed(2)].join(','));
  await writeFile(path, [header, ...values].join('\n') + '\n');
  await testInfo.attach('time-steps', { path, contentType: 'text/csv' });
});

test('shows the low-sun caveat with the route numbers', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#shortest-bar')).toBeVisible();
  await page.getByRole('slider', { name: 'Time in New York' }).fill('360');
  await expect(page.locator('#utc')).toContainText('2026-07-21T10:00:00.000Z');
  await expect(page.getByText(/Low sun\./)).toBeVisible();
});

test('reports endpoints that snap to the same point even at night', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#shortest-bar')).toBeVisible();
  await page.locator('#route-options > summary').click();
  await page.getByRole('button', { name: 'Load winter evening example' }).click();
  await expect(page.locator('#utc')).toContainText('2026-01-21T23:00:00.000Z');
  await page.getByLabel('End corner').selectOption(await page.getByLabel('Start corner').inputValue());
  await expect(page.locator('#status')).toContainText('snap to the same point');
  await page.locator('#route-details > summary').click();
  await expect(page.getByRole('row', { name: /^Shortest route/ }).getByRole('cell').nth(0)).toHaveText('0.0');
});

test('refuses dates beyond the solar model in the browser', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#shortest-bar')).toBeVisible();
  await page.locator('#route-details > summary').click();
  await expect(page.getByRole('row', { name: /^Shortest route/ })).toBeVisible();
  await page.getByLabel('Date in New York').fill('9999-07-21');
  await expect(page.locator('#status')).toHaveText(/through 3000/);
  await expect(page.getByRole('row', { name: /^Shortest route/ })).toBeHidden();
});

test('shows height coverage, solar position and route modeling distances on the comparison page', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByText(/141 of 1,170 buildings have no usable height/i)).toBeVisible();
  await expect(page.locator('#utc')).toContainText('2026-07-21T16:00:00.000Z');
  await expect(page.locator('#utc')).toContainText('2026-07-21 12:00:00');
  await expect(page.locator('#utc')).toContainText(/altitude.*azimuth/i);
  await page.locator('#route-details > summary').click();
  await expect(page.getByRole('columnheader', { name: /centreline/i })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: /^Inside footprints \(m\)$/i })).toBeVisible();
});

test('shares the route scale and highlights a section at 15:00 with pointer and keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  const slider = page.getByRole('slider', { name: 'Time in New York' });
  await expect(page.locator('#status')).toHaveText('36 m farther, 877 m less sun.');
  await expect(slider).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#time-help')).toBeInViewport({ ratio: 1 });
  const shortest = page.locator('#shortest-bar .route-bar');
  const shadier = page.locator('#shadier-bar .route-bar');
  const axis = page.locator('#distance-axis');
  const ratio = async (bar: typeof shortest) => (await bar.boundingBox())!.width / (await axis.boundingBox())!.width;
  expect(await ratio(shortest)).toBeCloseTo(1336.8 / 1500, 3);
  expect(await ratio(shadier)).toBeCloseTo(1372.9 / 1500, 3);
  const before = await page.locator('#shadows').getAttribute('d');

  await slider.fill('900');
  await expect(page.locator('#status')).toHaveText('39 m farther, 549 m less sun.');
  await expect(page.locator('#local-time')).toHaveText('15:00');
  await expect(page.locator('#shadows')).not.toHaveAttribute('d', before!);
  await expect(page.locator('#shortest-bar .exposure')).toHaveText('673 m in direct sun');
  await expect(page.locator('#shadier-bar .exposure')).toHaveText('124 m in direct sun');

  const first = shadier.getByRole('button').first();
  await first.hover();
  const highlight = page.locator('#segment-highlight');
  await expect(highlight).toHaveAttribute('d', /^M.+/);
  await expect(first).toHaveClass(/active/);
  await expect(page.locator('#segment-readout')).toHaveText((await first.getAttribute('aria-label'))!);
  const firstPath = await highlight.getAttribute('d');
  await first.press('ArrowRight');
  await expect(shadier.getByRole('button').nth(1)).toBeFocused();
  await expect(highlight).toHaveAttribute('d', /^M.+/);
  await expect(highlight).not.toHaveAttribute('d', firstPath!);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
  await page.locator('#route-details > summary').click();
  await page.locator('#route-options > summary').click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await expect(page.getByRole('link', { name: 'Open Database License 1.0' })).toBeVisible();
  await expect(shortest).toBeVisible();
  await expect(shadier).toBeVisible();
  await expect(slider).toBeVisible();
  await expect(page.locator('#compare')).toBeVisible();
});
