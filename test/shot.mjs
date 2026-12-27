// Screenshots from real play, driven by emulated thumb touches on the wheel.
//   PW_DIR=<folder that has node_modules/playwright-core> node test/shot.mjs [outdir] [url]
// outdir defaults to test/shots. Without a url it starts server.js on port 3042 and stops it after.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(process.env.PW_DIR || here, 'noop.js'));
const { chromium } = require('playwright-core');

const out = path.resolve(process.argv[2] || path.join(here, 'shots'));
let url = process.argv[3], server;
mkdirSync(out, { recursive: true });
if (!url) {
  server = spawn(process.execPath, [path.join(here, '..', 'server.js')], { env: { ...process.env, PORT: '3042' }, stdio: 'ignore' });
  url = 'http://127.0.0.1:3042/';
  await new Promise(r => setTimeout(r, 700));
}
const browser = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const problems = [];
const file = name => path.join(out, name);
const wait = ms => new Promise(r => setTimeout(r, ms));

async function open(width, height) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', e => problems.push(e.message));
  page.on('response', r => { if (r.status() >= 400) problems.push(r.status() + ' ' + r.url()); });
  await page.goto(url);
  await page.waitForFunction('window.__rf', null, { timeout: 60000 });
  await wait(1500);
  const cdp = await context.newCDPSession(page);
  return { page, cdp, context, deg: 90, down: false };
}

const touch = (p, type, points) => p.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
function thumbPoint(p, wheel) {
  const a = p.deg * Math.PI / 180;
  return { x: wheel.x + Math.cos(a) * wheel.d * 0.36, y: wheel.y + Math.sin(a) * wheel.d * 0.36, id: 1 };
}
async function lift(p) { if (p.down) { await touch(p, 'touchEnd', []); p.down = false; } }

const look = page => page.evaluate(() => {
  const g = __rf.game, b = g.ball, t = g.paddle.a;
  const time = b.vz < 0 ? b.z / -b.vz : (8 - b.z) / (b.vz || 1);
  const d = b.a + b.va * time + Math.sin(g.time * 1.7) * 0.2 - t;
  return {
    state: g.state, mode: __rf.mode, combo: g.combo, score: g.score, z: b.z, vz: b.vz,
    left: g.rings.reduce((n, r) => n + r.bricks.filter(k => k.alive).length, 0),
    total: g.rings.reduce((n, r) => n + r.bricks.length, 0),
    level: __rf.level,
    want: t + d - 2 * Math.PI * Math.round(d / (2 * Math.PI)),
    target: __rf.input.target, gain: __rf.input.settings.gain, wheel: __rf.ui.geo.wheel,
  };
});

// One moment of play: launch if needed, then turn the thumb towards where the ball will land.
async function playTick(p, { miss = false } = {}) {
  const s = await look(p.page);
  if (s.mode !== 'play') return s;
  if (s.state === 'ready') {
    await lift(p);
    await wait(250);
    await p.page.tap('#launch');
    return s;
  }
  if (!p.down) { await touch(p, 'touchStart', [thumbPoint(p, s.wheel)]); p.down = true; }
  const turn = (s.want + (miss ? Math.PI : 0) - s.target) / s.gain * 180 / Math.PI;
  p.deg += Math.max(-35, Math.min(35, turn));
  await touch(p, 'touchMove', [thumbPoint(p, s.wheel)]);
  await wait(15);
  return s;
}

async function playUntil(p, done, options, seconds = 240) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const s = await playTick(p, options);
    if (await done(s)) return s;
  }
  throw new Error('timed out waiting during play');
}
const midWell = s => s.state === 'play' && s.z > 0.55 && s.z < 1.15;

// Portrait tablet and phone, in play, alongside the landscape run.
const others = Promise.all([['portrait.png', 834, 1194], ['phone.png', 402, 874]].map(async ([name, w, h]) => {
  const p = await open(w, h);
  await p.page.tap('[data-do=play]');
  await playUntil(p, s => midWell(s) && s.total - s.left >= 7);
  await p.page.screenshot({ path: file(name) });
  await p.context.close();
}));

// Landscape tablet: title, ready, a whole run through every level, then a game over.
let p = await open(1194, 834);
await p.page.screenshot({ path: file('start.png') });
await p.page.tap('[data-do=play]');
await wait(500);
await p.page.screenshot({ path: file('ready.png') });

// One whole run, level after level. A lost run starts again from level 1.
const taken = new Set();
async function once(name) {
  if (taken.has(name)) return;
  await p.page.screenshot({ path: file(name) });
  taken.add(name);
}
let combo = 0, lastLeft = Infinity, cleared = false;
for (let attempt = 0; attempt < 8 && !cleared; attempt++) {
  const end = await playUntil(p, async s => {
    const broke = s.left < lastLeft;
    lastLeft = s.left;
    if (s.level === 1 && midWell(s) && s.total - s.left >= 6 && s.combo < 2) await once('play.png');
    if (broke && s.combo >= 5 && s.combo > combo) {
      await p.page.screenshot({ path: file('combo-new.png') });
      renameSync(file('combo-new.png'), file('combo.png'));
      combo = s.combo;
    }
    // ready on level 2, once the "Level 2" message has gone
    if (s.level === 2 && s.state === 'ready' && s.mode === 'play' && !taken.has('level2-ready.png')) {
      await lift(p);
      await p.page.waitForSelector('#hint:not([hidden])');
      await wait(300);
      await once('level2-ready.png');
    }
    if (s.level > 1 && midWell(s) && s.total - s.left >= 6) await once(`level${s.level}-play.png`);
    return s.mode === 'result';
  }, {}, 600);
  await lift(p);
  cleared = end.state === 'clear';
  if (!cleared) { console.log('lost on level', end.level, '- trying again'); await p.page.tap('[data-do=again]'); lastLeft = Infinity; }
}
await wait(500);
if (cleared) await p.page.screenshot({ path: file('all-clear.png') });
console.log('all levels cleared:', cleared, 'best combo shot x' + combo, [...taken].join(' '));

await p.page.tap('[data-do=again]');
await playUntil(p, s => s.total - s.left >= 8);
await playUntil(p, s => s.mode === 'result', { miss: true });
await lift(p);
await wait(500);
await p.page.screenshot({ path: file('over.png') });
await p.context.close();

await others;

await browser.close();
server?.kill();
console.log('problems:', problems.length, [...new Set(problems)].slice(0, 6));
console.log('saved to', out);
