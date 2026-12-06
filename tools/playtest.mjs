/**
 * Automated "new player" playtest: drives the real game in headless Edge/Chrome, reading only the on-screen
 * text (tutorial card + hint line) and pressing the keys it tells the player to press. Saves screenshots.
 *
 * Usage: (with `npm run dev` running)  node tools/playtest.mjs [outDir] [url]
 */
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const outDir = process.argv[2] ?? 'playtest-shots';
const url = process.argv[3] ?? 'http://localhost:5173/';
const mode = process.argv[4] ?? 'tutorial'; // or 'battle' (Easy, 7 rings)
const browsers = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
];
const executablePath = browsers.find((b) => fs.existsSync(b));
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ executablePath, headless: true, args: ['--window-size=1500,900'] });
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 900 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(url, { waitUntil: 'networkidle0' });

let shotN = 0;
const t0 = Date.now();
const secs = () => ((Date.now() - t0) / 1000).toFixed(0).padStart(3);
const timeline = [];
async function shot(name) {
  const file = path.join(outDir, `${String(++shotN).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file });
  timeline.push(`${secs()}s  screenshot ${path.basename(file)}`);
}
const read = () =>
  page.evaluate(() => ({
    intro: !document.getElementById('intro').hidden,
    step: document.querySelector('#tutorial .tstep')?.innerText ?? '',
    title: document.querySelector('#tutorial h3')?.innerText ?? '',
    live: document.getElementById('tutLive')?.innerText ?? document.getElementById('hint').innerText,
    warn: document.querySelector('#tutorial .warn')?.innerText ?? '',
    banner: document.getElementById('banner').hidden ? '' : document.getElementById('banner').innerText,
    hasNext: !!document.getElementById('tutNext'),
    status: document.getElementById('status').innerText.split('\n')[0],
  }));

const held = new Set();
async function hold(keys) {
  for (const k of [...held]) if (!keys.includes(k)) { await page.keyboard.up(k); held.delete(k); }
  for (const k of keys) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
}

await shot('intro');
if (mode === 'battle') await page.click('#startBtn');
else await page.keyboard.press('Enter'); // "Start tutorial (recommended) · Enter"
let lastShot = Date.now();
await new Promise((r) => setTimeout(r, 400));

let lastTitle = '';
let lastWarn = '';
let doneSteps = new Set();
const deadline = Date.now() + 6 * 60 * 1000;
while (Date.now() < deadline) {
  const s = await read();
  if (s.title !== lastTitle) {
    timeline.push(`${secs()}s  ${s.step}: ${s.title}`);
    lastTitle = s.title;
    await shot(s.title.replace(/[^a-z]+/gi, '-').toLowerCase() || 'step');
  }
  if (mode === 'battle' && Date.now() - lastShot > 20000) {
    lastShot = Date.now();
    timeline.push(`${secs()}s  status: ${s.status} | hint: ${s.live.slice(0, 110)}`);
    await shot('battle');
  }
  if (s.warn && s.warn !== lastWarn) {
    timeline.push(`${secs()}s  WARNING shown: ${s.warn}`);
    await shot('thrown-back');
  }
  lastWarn = s.warn;
  if (s.banner) {
    timeline.push(`${secs()}s  BANNER: ${s.banner.replace(/\n/g, ' | ')}`);
    await hold([]);
    await shot('banner');
    break;
  }
  if (s.hasNext) {
    await hold([]);
    await new Promise((r) => setTimeout(r, 600)); // "reading"
    await page.click('#tutNext');
    continue;
  }
  const live = s.live;
  // Steps that ask for a specific one-off action
  if (s.title === 'Defend' && !doneSteps.has('defend')) {
    await hold(['Shift']);
    await new Promise((r) => setTimeout(r, 2600));
    await hold([]);
    doneSteps.add('defend');
    continue;
  }
  if (s.title === 'Pause and think' && !doneSteps.has('pause')) {
    await hold([]);
    await page.keyboard.press('f');
    await shot('paused');
    await new Promise((r) => setTimeout(r, 800));
    await page.keyboard.press('f');
    doneSteps.add('pause');
    continue;
  }
  if (s.title === 'Use an astra' && !doneSteps.has('astra')) {
    await page.keyboard.press('2');
    doneSteps.add('astra');
    await new Promise((r) => setTimeout(r, 300));
    await shot('astra');
    continue;
  }
  if (s.title === 'Know your enemy' && !doneSteps.has('click')) {
    // A player clicks the nearest gold circle they can see.
    const pos = await page.evaluate(() => {
      const g = window.__chakra;
      const w = g.world;
      const c = w.commanders.find((c) => w.units[c.unitId].state !== 'dead' && c.id !== 'duryodhana');
      const u = w.units[c.unitId];
      const ring = w.rings[u.ring];
      const a = ring.offset + (u.slot * Math.PI * 2) / ring.slotCount + g.view.rot;
      const r = ring.radius * g.view.scale;
      const dpr = window.devicePixelRatio || 1;
      return { x: (g.view.cx + r * Math.cos(a)) / dpr, y: (g.view.cy - r * Math.sin(a)) / dpr };
    });
    await page.mouse.click(pos.x, pos.y);
    doneSteps.add('click');
    await new Promise((r) => setTimeout(r, 300));
    await shot('commander-selected');
    continue;
  }
  // Generic: do what the hint says
  let keys = [];
  const holdKey = live.match(/[Hh]old (W|S|A|D)\b/) || live.match(/keep holding (W|S)\b/);
  if (/Driving through/.test(live)) keys = [live.match(/holding (W|S)/)[1].toLowerCase(), 'Shift'];
  else if (/closed|neighbour|red target|Hold Space|strike/.test(live)) keys = [' '];
  else if (/Orange/.test(live)) keys = ['Shift'];
  else if (holdKey) keys = [holdKey[1].toLowerCase()];
  const astraKey = live.match(/Use an astra: (\d)/);
  if (astraKey) await page.keyboard.press(astraKey[1]);
  if (/Hit from behind/.test(live) && keys[0] === ' ' && Math.random() < 0.3) keys = ['x'];
  await hold(keys);
  await new Promise((r) => setTimeout(r, 100));
}
await hold([]);
const final = await read();
timeline.push(`${secs()}s  END status: ${final.status}`);
fs.writeFileSync(path.join(outDir, 'timeline.txt'), timeline.join('\n') + '\n\nErrors:\n' + (errors.join('\n') || 'none'));
console.log(timeline.join('\n'));
console.log('\nPage errors:', errors.length ? errors : 'none');
await browser.close();
