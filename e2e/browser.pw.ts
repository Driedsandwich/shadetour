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
    expect(new URL(request).pathname).toMatch(/^\/verification\/shadetour\/assets\/[^/]+\.(css|js)$/);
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

  // Move through two times synchronously and verify the latest requested time renders.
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

test('says so when only routes more than 10% longer have less sun', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#status')).toHaveText('36 m farther, 877 m less sun.');
  await page.locator('#start').selectOption({ label: '6th Avenue & West 36th Street' });
  await page.locator('#end').selectOption({ label: '6th Avenue & West 45th Street' });
  await page.locator('#compare').click();
  await expect(page.locator('#status')).toHaveText('Found no route up to 10% longer with less direct sun. Longer ones are in Route details.');
  await expect(page.locator('#shortest-bar .exposure')).toHaveText('442 m in direct sun');
  await expect(page.locator('#shadier-bar')).toBeHidden();
  await page.locator('#route-details > summary').click();
  await expect(page.locator('#route-rows tr')).toHaveCount(2);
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

  // A route with less sun exists at 13:45, but it is 27% longer. The second bar stays within 10%.
  await slider.fill('825');
  await expect(page.locator('#status')).toHaveText('14 m farther, 348 m less sun.');
  expect(await ratio(shortest)).toBeCloseTo(1336.8 / 1500, 3);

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

test('fits both exposure-coloured routes and can switch to the whole area', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Metres in the sun' })).toBeVisible();
  await expect(page.getByText('Each bar runs from your start on the left to your destination.')).toHaveCount(1);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'result');

  const map = page.locator('#map');
  const comparison = page.locator('.comparison');
  expect((await map.boundingBox())!.width / (await comparison.boundingBox())!.width).toBeCloseTo(0.4, 2);
  const focused = (await map.getAttribute('viewBox'))!;
  const toggle = page.getByRole('button', { name: 'Whole area' });
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const whole = (await map.getAttribute('viewBox'))!;
  expect(Number(whole.split(' ')[2])).toBeGreaterThan(Number(focused.split(' ')[2]));
  await toggle.press('Space');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(map).toHaveAttribute('viewBox', focused);

  const geometry = await map.evaluate((svg: SVGSVGElement) => {
    const style = (selector: string) => getComputedStyle(svg.querySelector(selector)!);
    const extent = (selector: string) => svg.querySelector<SVGPathElement>(selector)!.getBBox();
    const { x, y, width, height } = svg.viewBox.baseVal;
    const routes = ['#shortest', '#shadier'].map((id) => {
      const bounds = extent(id + ' .route-casing');
      return {
        fits: bounds.x > x && bounds.y > y && bounds.x + bounds.width < x + width
          && bounds.y + bounds.height < y + height,
        sun: style(id + ' .route-sun').stroke,
        shade: style(id + ' .route-shade').stroke,
        sunLength: svg.querySelector<SVGPathElement>(id + ' .route-sun')!.getTotalLength(),
        shadeLength: svg.querySelector<SVGPathElement>(id + ' .route-shade')!.getTotalLength(),
        length: svg.querySelector<SVGPathElement>(id + ' .route-casing')!.getTotalLength(),
      };
    });
    return { routes, mask: style('#shadier').maskImage, dash: style('#alternative-dash-line').strokeDasharray,
      sun: getComputedStyle(document.querySelector('.swatch.sun')!).backgroundColor };
  });
  for (const route of geometry.routes) {
    expect(route.fits).toBe(true);
    expect(route.sun).toBe(geometry.sun);
    expect(route.shade).not.toBe(route.sun);
    expect(route.sunLength).toBeGreaterThan(0);
    expect(route.shadeLength).toBeGreaterThan(0);
    expect(Math.abs(route.sunLength + route.shadeLength - route.length)).toBeLessThan(1);
  }
  expect(geometry.routes[0].shade).toBe(geometry.routes[1].shade);
  expect(geometry.mask).toContain('alternative-dashes');
  expect(geometry.dash).not.toBe('none');
  await expect(page.locator('#alternative-dash-line')).toHaveAttribute('d',
    (await page.locator('#shadier .route-casing').getAttribute('d'))!);
});

test('keeps the last numbers visible and redraws shadows and the bars while the slider is held', async ({ page }) => {
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message: { type: string; input?: { minute: number } }) {
      if (message.type === 'calculate' && message.input?.minute !== 720) {
        window.setTimeout(() => post.call(this, message, {}), 300);
      } else {
        post.call(this, message, {});
      }
    };
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('./');
  const status = page.locator('#status');
  const exposure = page.locator('#shortest-bar .exposure');
  const overlay = page.locator('#shadows');
  const slider = page.getByRole('slider');
  await expect(status).toHaveText('36 m farther, 877 m less sun.');
  const noon = (await overlay.getAttribute('d'))!;
  const box = (await slider.boundingBox())!;
  const point = (minute: number) => box.x + 10 + (box.width - 20) * (minute - 360) / 840;
  const y = box.y + box.height / 2;
  await page.mouse.move(point(720), y);
  await page.mouse.down();
  await page.mouse.move(point(840), y);
  await expect(slider).toHaveAttribute('aria-valuetext', '14:00 New York time');
  await expect(status).toHaveText('36 m farther, 877 m less sun.');
  await expect(exposure).toHaveText('1,153 m in direct sun');
  await expect(overlay).toHaveAttribute('d', noon);
  await expect(page.locator('#utc')).toContainText('2026-07-21T18:00:00.000Z');
  await expect(overlay).not.toHaveAttribute('d', noon);
  await expect(exposure).not.toHaveText('1,153 m in direct sun');
  await page.mouse.move(point(900), y);
  await expect(page.locator('#utc')).toContainText('2026-07-21T19:00:00.000Z');
  await expect(exposure).toHaveText('673 m in direct sun');
  await page.mouse.up();

  await page.locator('#shortest-bar .bar-piece').first().focus();
  await slider.evaluate((input: HTMLInputElement) => {
    for (const minute of ['915', '930']) {
      input.value = minute;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await expect(page.locator('#utc')).toContainText('2026-07-21T19:30:00.000Z');
  await expect(page.locator('#shortest-bar .bar-piece:focus')).toHaveCount(1);
  await expect(page.locator('#segment-highlight')).toHaveAttribute('d', /^M/);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test('plays from 10:00 to 16:00 with motion preference ' + reducedMotion, async ({ page, context }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('./', { waitUntil: 'load' });
    const requests: string[] = [];
    context.on('request', (request) => requests.push(request.url()));
    const play = page.getByRole('button', { name: 'Play time' });
    const slider = page.getByRole('slider');
    await expect(page.locator('#shortest-bar')).toBeVisible();
    await slider.evaluate((input) => {
      const times: string[] = [];
      input.dataset.playbackTimes = '';
      new MutationObserver(() => {
        const time = input.getAttribute('aria-valuetext')!.slice(0, 5);
        if (time !== times.at(-1)) times.push(time);
        input.dataset.playbackTimes = times.join(',');
      }).observe(input, { attributes: true, attributeFilter: ['aria-valuetext'] });
    });

    await play.press('Enter');
    await expect(page.getByRole('button', { name: 'Pause time' })).toBeFocused();
    await expect(slider).toHaveAttribute('aria-valuetext', '10:00 New York time');
    await expect(slider).toHaveAttribute('aria-valuetext', '16:00 New York time', { timeout: 8000 });
    await expect(page.locator('#utc')).toContainText('2026-07-21T20:00:00.000Z');
    await expect(play).toBeFocused();
    const times = (await slider.getAttribute('data-playback-times'))!.split(',');
    expect(times[0]).toBe('10:00');
    expect(times.at(-1)).toBe('16:00');
    if (reducedMotion === 'reduce') {
      expect(times).toEqual(['10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00']);
    } else {
      expect(times).toContain('10:15');
      expect(times.length).toBeGreaterThanOrEqual(20);
      await play.press('Enter');
      await page.getByRole('button', { name: 'Pause time' }).press('Enter');
      await expect(play).toBeFocused();
      await slider.press('ArrowRight');
      await expect(page.locator('#utc')).toContainText('2026-07-21T14:15:00.000Z');
    }
    expect(requests).toEqual([]);
  });
}
