// Plays level 1 with bots of different skill. Randomness lives only here.
import { pathToFileURL } from 'node:url';
import { Game, STEP, TAU } from '../src/game.js';
import { LEVELS } from '../src/levels.js';

export const SKILLS = {
  perfect:  { delay: 0,    error: 0,     aim: 0.7 },
  good:     { delay: 0.16, error: 0.085, aim: 0.6 },
  average:  { delay: 0.24, error: 0.125, aim: 0.5 },
  beginner: { delay: 0.34, error: 0.165, aim: 0.45 },
};
// Same hands, different intent: does choosing where to catch the ball pay?
export const STYLES = {
  safe:  { delay: 0, error: 0.03, aim: 0.08 },
  aimer: { delay: 0, error: 0.03, aim: 0.85, choose: 15 },
};

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const wrap = (a) => (((a + Math.PI) % TAU) + TAU) % TAU - Math.PI;
const gauss = (rand) => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand());

function clone(game) {
  const g = Object.assign(Object.create(Game.prototype), game);
  g.ball = { ...game.ball };
  g.paddle = { ...game.paddle };
  g.events = [];
  g.rings = game.rings.map((ring) => {
    const slotMap = ring.slotMap.map((b) => b && { ...b });
    return { ...ring, slotMap, bricks: slotMap.filter(Boolean) };
  });
  return g;
}

// Run a copy forward, paddle removed, to just before the ball crosses the rim.
function toRim(g) {
  const input = { target: null, press: false };
  const half = g.paddle.half;
  g.paddle.half = -10;
  for (let i = 0; i < 240 * 30 && g.state === 'play'; i++) {
    const b = g.ball;
    if (b.vz < 0 && b.z > 0 && b.z + b.vz * STEP <= 0) break;
    g.step(input);
    g.events.length = 0;
  }
  g.paddle.half = half;
  return g;
}

const landing = (g) => g.ball.a - (g.ball.va / g.ball.vz) * g.ball.z;

// Try offsets from the coming bounce and keep the one that breaks the most before the next one.
export function chooseOffset(arrival, count, limit, rand) {
  let best = [], most = -1;
  for (let i = 0; i < count; i++) {
    const offset = -limit + (2 * limit * i) / (count - 1);
    const g = clone(arrival);
    g.paddle.a = landing(g) - offset * (g.paddle.half + g.ball.r);
    g.paddle.v = 0;
    g.step({ target: null, press: false });
    g.events.length = 0;
    toRim(g);
    const combo = g.combo + (g.state === 'clear' ? 100 : 0);
    if (combo > most) { most = combo; best = [offset]; }
    else if (combo === most) best.push(offset);
  }
  return best[Math.floor(rand() * best.length)];
}

export function play(seed, skill, { level = LEVELS[0], lives = 3, score = 0, maxSeconds = 400, onStep } = {}) {
  const rand = rng(seed);
  const game = new Game(level, { lives, score });
  // Each seed also starts the wall at a different rotation.
  const phase = rand() * TAU;
  for (const ring of game.rings) ring.rot = phase;
  let target = game.paddle.a, pending = null, wait = 0.3, paddleHits = 0, ticks = 0;
  let offset = 0, error = 0, replan = false;
  const newRally = () => { offset = (rand() * 2 - 1) * skill.aim; error = gauss(rand) * skill.error; replan = true; };
  newRally();
  while ((game.state === 'ready' || game.state === 'play') && ticks < maxSeconds / STEP) {
    let press = false;
    if (game.state === 'ready') {
      wait -= STEP;
      if (wait <= 0) press = true;
    }
    game.step({ target, press });
    ticks++;
    onStep?.(game);
    for (const e of game.events) {
      if (e.type === 'paddle') { paddleHits++; newRally(); }
      if (e.type === 'launch' || (!skill.choose && (e.type === 'brick' || e.type === 'core'))) replan = true;
      if (e.type === 'ready') { wait = 0.5; pending = null; newRally(); }
    }
    game.events.length = 0;
    if (replan && game.state === 'play') {
      replan = false;
      // the player sees the new path after their reaction time
      const arrival = toRim(clone(game));
      if (skill.choose && arrival.state === 'play') offset = chooseOffset(arrival, skill.choose, skill.aim, rand);
      const goal = landing(arrival) - offset * (game.paddle.half + game.ball.r) + error;
      const at = pending ? pending.at : ticks * STEP + skill.delay;
      pending = { at, goal };
    }
    if (pending && ticks * STEP >= pending.at) {
      target = game.paddle.a + wrap(pending.goal - game.paddle.a);
      pending = null;
    }
  }
  return { cleared: game.state === 'clear', time: game.time, score: game.score, bestCombo: game.bestCombo, paddleHits, lives: game.lives, livesLost: lives - game.lives };
}

// All levels in order; lives and score carry over.
export function playRun(seed, skill, { onStep } = {}) {
  let lives = 3, score = 0, reached = 0;
  for (const [i, level] of LEVELS.entries()) {
    const r = play(seed + i * 100003, skill, { level, lives, score, onStep });
    ({ lives, score } = r);
    if (!r.cleared) break;
    reached = i + 1;
  }
  return { cleared: reached, lives, score };
}

const median = (list) => {
  if (!list.length) return NaN;
  const s = [...list].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const runs = Number(process.argv[2] ?? 200);
  const pct = (n, of) => `${Math.round((100 * n) / of)}%`;
  const row = (r, n) => ({
    'clear rate': pct(r.filter((x) => x.cleared).length, n),
    'median clear s': Number(median(r.filter((x) => x.cleared).map((x) => x.time)).toFixed(1)),
    'median score': median(r.map((x) => x.score)),
    'median best combo': median(r.map((x) => x.bestCombo)),
    'max combo': Math.max(...r.map((x) => x.bestCombo)),
    'median paddle hits': median(r.map((x) => x.paddleHits)),
    'mean lives lost': Number((r.reduce((t, x) => t + x.livesLost, 0) / n).toFixed(2)),
  });
  const batch = (n, skill, level) => Array.from({ length: n }, (_, i) => play(1000 + i, skill, { level }));

  for (const level of LEVELS) {
    console.log(`\n${level.name}`);
    const table = {};
    for (const [name, skill] of Object.entries(SKILLS)) table[name] = row(batch(runs, skill, level), runs);
    const n = Math.min(runs, 100);
    for (const [name, style] of Object.entries(STYLES)) table[name] = row(batch(n, style, level), n);
    console.table(table);
  }

  console.log('\nFull run, lives carry over');
  const full = {};
  for (const [name, skill] of Object.entries(SKILLS)) {
    const r = Array.from({ length: runs }, (_, i) => playRun(1000 + i, skill));
    const past = (k) => pct(r.filter((x) => x.cleared >= k).length, runs);
    full[name] = { ...Object.fromEntries(LEVELS.map((_, i) => [`cleared L${i + 1}`, past(i + 1)])), 'median score': median(r.map((x) => x.score)) };
  }
  console.table(full);
}
