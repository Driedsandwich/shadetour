import { execFile } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const zoomed = new WeakSet();

function cues(api, scene) {
  const start = performance.now();
  return (sentence, offset = 0) => {
    const at = (scene.sentences[sentence].t0 + offset) * 1000;
    return api.wait(Math.max(0, at - (performance.now() - start)));
  };
}

async function zoom(api, target, scale) {
  await api.zoom(target, scale);
  zoomed.add(api);
}

async function wide(api) {
  if (zoomed.delete(api)) await api.unzoom();
}

async function frameComparison(api, margin = 12) {
  await api.page.locator('#shortest-bar').waitFor({ state: 'visible', timeout: 2000 });
  await api.page.locator('.comparison').evaluate((section, margin) => {
    window.scrollTo({
      top: section.getBoundingClientRect().top + window.scrollY - margin,
      behavior: 'instant',
    });
  }, margin);
}

async function dragTime(api, minute, duration, maxSteps = 12) {
  const slider = api.page.locator('#time');
  const { min, max, value, step, width } = await slider.evaluate(input => ({
    min: Number(input.min),
    max: Number(input.max),
    value: input.valueAsNumber,
    step: Number(input.step),
    width: input.getBoundingClientRect().width,
  }));
  // The native range thumb is 20 CSS pixels wide (src/app/style.css).
  const inset = 10;
  const position = time => (inset + (width - 2 * inset) * (time - min) / (max - min)) / width;
  await api.point(slider, { x: position(value), y: 0.5 });
  const box = await slider.boundingBox();
  const steps = Math.min(maxSteps, Math.abs(minute - value) / step);
  await api.page.mouse.down();
  try {
    for (let i = 1; i <= steps; i++) {
      const time = value + (minute - value) * i / steps;
      await api.page.mouse.move(box.x + box.width * position(time), box.y + box.height / 2);
      await api.wait(duration / steps);
    }
  } finally {
    await api.page.mouse.up();
  }
  const local = String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
  await api.page.waitForFunction(time => document.querySelector('#utc').textContent.includes(' ' + time + ':00'), local, { timeout: 1500 });
}

// Choose both corners at noon and compare, without showing the list boxes opening.
async function walk(api, from, to) {
  await api.page.locator('#time').fill('720');
  await api.page.locator('#start').selectOption({ label: from });
  await api.page.locator('#end').selectOption({ label: to });
  await api.page.locator('#compare').click();
}

const study = [
  ['Random pairs', '200'],
  ['Saved as much as the first walk', '1'],
  ['Median sun avoided', '143 m'],
  ['Median extra walk', '11 m'],
  ['No gain', '35'],
];

function studyRows(count) {
  return study.map(([name, value], i) => `
    <tr style="visibility:${i < count ? 'visible' : 'hidden'}">
      <th scope="row" style="font-weight:450">${name}</th>
      <td style="font-weight:650">${value}</td>
    </tr>`).join('');
}

const escapeHtml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

async function command(api, text) {
  const prompt = text.split(' ').map(word => `<span style="white-space:nowrap">${escapeHtml(word)}</span>`).join(' ');
  await api.card(`<pre style="font-size:33px;line-height:1.35;overflow-wrap:anywhere"><strong>$ ${prompt}</strong><br><br><span id="stdout"></span></pre>`);
  const { stdout } = await exec('sh', ['-c', text], {
    cwd: api.root,
    env: { ...process.env, NO_COLOR: '1' },
    timeout: 8000,
  });
  return stdout.split(/\r?\n/).map(line => line.replace(/\x1b\[[0-9;]*m/g, '').trim()).filter(Boolean);
}

export default {
  async S01(api, scene) {
    const at = cues(api, scene);
    await at(1);
    await frameComparison(api);
    await api.mark('#map-caption');
    await api.mark('#local-time');

    await at(2);
    await api.unmark();
    await zoom(api, '#status', 1.70);
    await api.mark('#shortest-bar .exposure');

    await at(3);
    await api.unmark();
    await api.mark('#status');
    await at(3, 2.2);
    await api.unmark();
    await api.mark('#shadier-bar .exposure');
  },

  async S02(api, scene) {
    const at = cues(api, scene);
    await api.unmark();
    if (!zoomed.has(api)) {
      await frameComparison(api);
      await zoom(api, '#status', 1.70);
    }
    await api.mark('#distance-axis');

    await at(1, -0.85);
    await api.unmark();
    await wide(api);
    await frameComparison(api, 1);
    await zoom(api, '.result-header', 1.70);
    await api.mark('.legend');
    await api.mark('#bar-direction');

    await at(2);
    await api.unmark();
    await api.mark('#shortest-bar .route-bar');
    await api.mark('#shadier-bar .route-bar');

    await at(3, -0.95);
    await api.unmark();
    await wide(api);
    await frameComparison(api);
    const bar = api.page.locator('#shadier-bar');
    await api.point(bar.getByRole('button', { name: /^Sun from 943\.5 to / }));
    await at(3, 1.45);
    await api.point(bar.getByRole('button', { name: /^Shade from 411\.6 to / }));
  },

  async S03(api, scene) {
    const at = cues(api, scene);
    await wide(api);
    await frameComparison(api);
    await dragTime(api, 900, 3800);

    await at(2, -0.5);
    await walk(api, '6th Avenue & West 36th Street', '6th Avenue & West 45th Street');
    await api.page.getByText('Found no route up to 10% longer with less direct sun.').waitFor({ state: 'visible', timeout: 2000 });
    await at(3, -0.4);
    await zoom(api, '#status', 1.72);
  },

  async S04(api, scene) {
    const at = cues(api, scene);
    await wide(api);
    await walk(api, '6th Avenue & West 45th Street', 'East 36th Street & Park Avenue');
    await api.page.locator('#shadier-bar').waitFor({ state: 'visible', timeout: 2000 });
    await zoom(api, '#status', 1.72);

    await at(1);
    // The noon figures are from the repository's RESULT.md, "21 July 2026 evaluation".
    await api.card(`
      <h1 style="font-size:46px">21 July 2026 · 12:00 EDT</h1>
      <p>Detour cap 10%</p>
      <table style="font-size:39px">
        <thead><tr><th scope="col">Measure</th><th scope="col">Result</th></tr></thead>
        <tbody>${studyRows(1)}</tbody>
      </table>`);
    await wide(api);
    await at(1, 3.4);
    await api.setCard('tbody', studyRows(2));
    await at(2, 0.4);
    await api.setCard('tbody', studyRows(3));
    await at(2, 3.4);
    await api.setCard('tbody', studyRows(4));
    await at(3);
    await api.setCard('tbody', studyRows(5));
  },

  async S05(api, scene) {
    const at = cues(api, scene);
    await command(api, 'node scripts/crosscheck/sample.ts > points.json');
    await at(0, 3.2);
    const lines = await command(api, 'python3 scripts/crosscheck/crosscheck.py points.json');
    if (lines.length !== 4 || !lines.every(line => line.includes('384 of 384'))) throw new Error('The cross-check did not agree: ' + lines.join(' | '));
    for (let count = 1; count <= 4; count++) {
      await at(1, (count - 1) * 1.1);
      await api.setCard('#stdout', escapeHtml(lines.slice(0, count).join('\n')));
    }
  },

  async S06(api, scene) {
    const at = cues(api, scene);
    await api.app();
    await frameComparison(api);
    await zoom(api, '#map', 1.58);

    await at(1, -0.85);
    await wide(api);
    await zoom(api, '#height-coverage', 2.38);
    await api.mark('#height-coverage');

    await at(2, -0.85);
    await api.unmark();
    await wide(api);
  },
};
