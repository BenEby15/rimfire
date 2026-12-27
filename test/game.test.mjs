import assert from 'node:assert/strict';
import { Game, STEP, DEPTH, TAU } from '../src/game.js';
import { LEVELS } from '../src/levels.js';
import { play, playRun, rng, SKILLS, STYLES } from './bot.mjs';

const DEG = Math.PI / 180;
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (err) { failed++; console.log(`FAIL ${name}\n${err.stack}`); }
}
const idle = { target: null, press: false };
const press = { target: null, press: true };
const wrapPi = (a) => (((a + Math.PI) % TAU) + TAU) % TAU - Math.PI;
const level = (...rings) => ({ name: 't', rings: rings.map((r) => ({ z0: 1.3, z1: 1.64, spin: 0, slots: 12, ...r })) });
const run = (game, seconds, input = idle) => { for (let i = 0; i < seconds / STEP; i++) game.step(input); };
const until = (game, type, input = idle, seconds = 20) => {
  for (let i = 0; i < seconds / STEP; i++) {
    game.events.length = 0;
    game.step(typeof input === 'function' ? input(game) : input);
    const e = game.events.find((x) => x.type === type);
    if (e) return e;
  }
  assert.fail(`no '${type}' event`);
};
const inFlight = (game, ball) => { game.state = 'play'; Object.assign(game.ball, ball); return game; };

function overlap(game) {
  let worst = 0;
  const b = game.ball;
  for (const ring of game.rings) for (const brick of ring.bricks) {
    if (!brick.alive) continue;
    const hw = (brick.a1 - brick.a0) / 2;
    const dx = wrapPi(b.a - ring.rot - brick.a0 - hw);
    const ex = Math.max(Math.abs(dx) - hw, 0);
    const ez = Math.max(ring.z0 - b.z, b.z - ring.z1, 0);
    worst = Math.max(worst, b.r - Math.hypot(ex, ez));
  }
  return worst;
}

function invariants(game) {
  const b = game.ball;
  assert.ok(overlap(game) <= 0.02, `overlap ${overlap(game)} at a=${b.a} z=${b.z} t=${game.time}`);
  assert.ok(b.z + b.r <= DEPTH + 1e-9, `past the core ${b.z}`);
  if (b.z < 0) assert.ok(game.state !== 'play' || b.vz < 0, `below the rim while rising ${b.z}`);
  if (game.state === 'play') {
    assert.ok(Math.abs(b.vz) >= 0.35 * game.speed - 1e-9, `flat ball ${b.vz}`);
    assert.ok(Math.abs(Math.hypot(b.va, b.vz) - game.speed) < 1e-6, 'speed drifted');
    assert.ok(b.a >= 0 && b.a < TAU);
  }
}

test('level 1 matches the contract', () => {
  const [l] = LEVELS;
  assert.equal(l.rings.length, 3);
  for (const r of l.rings) { assert.equal(r.map.length, r.slots); assert.ok(r.spin > 0 && r.z0 >= 1.3 && r.z1 <= 3.1); }
  assert.equal(l.rings.map((r) => r.map.replaceAll('.', '')).join('').length, 33);
  for (const r of l.rings) assert.match(r.map, /^[ros.]+$/, 'level 1 is single-hit only');
  assert.ok(new Game(l).rings.every((r) => r.bricks.every((b) => b.hits === 1)));
  assert.equal(new Game(l).speed, 3.0);
});

test('every level has a valid map and layout', () => {
  assert.equal(LEVELS.length, 3);
  assert.equal(new Set(LEVELS.map((l) => l.name)).size, 3);
  let speed = 0;
  for (const l of LEVELS) {
    const g = new Game(l);
    assert.ok(g.startSpeed > speed, 'each level starts faster');
    speed = g.startSpeed;
    assert.ok(g.par > 0);
    let z = 1.1;
    for (const r of l.rings) {
      assert.equal(r.map.length, r.slots);
      assert.match(r.map, /^[ros.]+$/, 'single-hit only before level 6');
      assert.ok(r.spin > 0, 'all turn the same way before level 11');
      assert.ok(r.z0 >= z - 1e-9 && r.z1 > r.z0 && r.z1 <= 3.3 + 1e-9);
      z = r.z1 + 2 * g.ball.r + 0.02;           // no room to pinch the ball between rings
    }
  }
});

test('lives and score carry over; a level keeps its own speed and par', () => {
  const next = new Game(LEVELS[1], { lives: 2, score: 500 });
  assert.deepEqual([next.lives, next.score, next.speed, next.par], [2, 500, 3.15, 70]);
  next.step(press);
  next.speed = 4.4;
  inFlight(next, { a: next.paddle.a + Math.PI, z: 0.01, va: 0, vz: -4.4 });
  until(next, 'miss');
  assert.equal(next.speed, 3.15);
  assert.equal(next.lives, 1);
  assert.equal(next.score, 500);

  const last = new Game(level({ map: 'r...........' }), { lives: 1, score: 900 });
  assert.deepEqual([last.speed, last.par], [3.0, 60]);
  last.par = 70;
  last.time = 65;
  last.hitBrick(last.rings[0].bricks[0], 0);
  assert.equal(last.score, 900 + 10 + 50);

  const run = playRun(1000, SKILLS.perfect);
  assert.equal(run.cleared, 3);
  const first = play(1000, SKILLS.perfect);
  assert.ok(run.score > first.score);
});

test('determinism: same inputs give identical state', () => {
  const sim = () => {
    const g = new Game(LEVELS[0]), rand = rng(7), log = [];
    let target = 0;
    for (let i = 0; i < 240 * 60; i++) {
      if (i % 120 === 0) target = g.ball.a + (rand() - 0.5) * 0.5;
      g.step({ target, press: i % 300 === 0 });
      log.push(...g.events.splice(0));
    }
    return JSON.stringify([g, log]);
  };
  assert.equal(sim(), sim());
});

test('scoring is 10*n: 15 in a row = 1200; paddle resets the combo', () => {
  const g = new Game(level({ map: 'rrrrrrrrrrrr' }, { z0: 2, z1: 2.3, map: 'rrrrrrrrrrrr' }));
  for (let i = 0; i < 15; i++) g.hitBrick(g.rings[i < 12 ? 0 : 1].bricks[i % 12], i < 12 ? 0 : 1);
  assert.equal(g.score, 1200);
  assert.equal(g.combo, 15);
  assert.equal(g.bestCombo, 15);
  inFlight(g, { a: g.paddle.a, z: 0.005, va: 0, vz: -g.speed });
  until(g, 'paddle');
  assert.equal(g.combo, 0);
  assert.equal(g.bestCombo, 15);
});

test('lower case takes one hit, upper case two; only the breaking hit scores', () => {
  const g = new Game(level({ map: 'rosROS......' }));
  assert.deepEqual(g.rings[0].bricks.map((b) => [b.kind, b.hits]),
    [['red', 1], ['orange', 1], ['silver', 1], ['red', 2], ['orange', 2], ['silver', 2]]);
  const tough = g.rings[0].bricks[5];
  g.hitBrick(tough, 0);
  assert.ok(tough.alive && g.score === 0 && g.combo === 0);
  g.hitBrick(tough, 0);
  assert.ok(!tough.alive && g.score === 10);
});

test('paddle.v is smooth: 60 Hz pointer jumps bend like continuous motion', () => {
  const bend = (hz, bounceStep) => {
    const g = new Game(LEVELS[0]);
    const from = g.paddle.a, every = 240 / hz;
    const target = (i) => from + 3 * STEP * (Math.floor(i / every) * every + 1);
    for (let i = 0; i < bounceStep; i++) g.step({ target: target(i), press: false });
    const speed = g.speed;
    inFlight(g, { a: g.paddle.a + 0.1, z: 0.5 * speed * STEP, va: 0, vz: -speed });
    g.step({ target: target(bounceStep), press: false });
    const e = g.events.find((x) => x.type === 'paddle');
    return Math.atan2(g.ball.va, g.ball.vz) / DEG - e.offset * 58;
  };
  for (const hz of [60, 120]) for (let i = 240; i < 264; i++) {
    const smooth = bend(240, i), jumpy = bend(hz, i);
    assert.ok(smooth > 1, `no bend ${smooth}`);
    assert.ok(Math.abs(jumpy - smooth) < 0.5, `${hz} Hz, step ${i}: ${jumpy} vs ${smooth}`);
  }
});

test('aiming pays on every level: the aimer scores at least twice the safe catcher', () => {
  for (const l of LEVELS) {
    const median = (style) => Array.from({ length: 80 }, (_, i) => play(1000 + i, style, { level: l }).score).sort((x, y) => x - y)[40];
    const aimer = median(STYLES.aimer), safe = median(STYLES.safe);
    assert.ok(aimer >= 2 * safe, `${l.name}: ${aimer} vs ${safe}`);
  }
});

test('clear bonus', () => {
  for (const [time, bonus] of [[10.5, 500], [59.9, 10], [75, 0]]) {
    const g = new Game(level({ map: 'r...........' }));
    g.time = time;
    g.hitBrick(g.rings[0].bricks[0], 0);
    assert.equal(g.state, 'clear');
    assert.equal(g.score, 10 + bonus);
    assert.deepEqual(g.events.at(-1), { type: 'clear', bonus });
  }
});

test('miss, lives, relaunch and game over', () => {
  const g = new Game(LEVELS[0]);
  for (let life = 3; life > 0; life--) {
    assert.equal(g.state, 'ready');
    g.step(press);
    assert.equal(g.state, 'play');
    g.speed = 4;
    inFlight(g, { a: g.paddle.a + Math.PI, z: 0.01, va: 0, vz: -4 });
    const e = until(g, 'miss');
    assert.equal(e.livesLeft, life - 1);
    assert.equal(g.lives, life - 1);
    assert.equal(g.combo, 0);
    assert.equal(g.speed, 3.0);
  }
  assert.equal(g.state, 'over');
  assert.ok(g.events.some((e) => e.type === 'over'));
  g.step(press);
  assert.equal(g.state, 'over');
});

test('paddle: moves at 16 rad/s, unwrapped targets several turns away', () => {
  const g = new Game(LEVELS[0]);
  const from = g.paddle.a, target = from + 3 * TAU + 1;
  g.step({ target, press: false });
  assert.ok(Math.abs(g.paddle.a - from - 16 * STEP) < 1e-12);
  run(g, 3, { target, press: false });
  assert.ok(Math.abs(g.paddle.a - target) < 1e-9);
  assert.ok(Math.abs(wrapPi(g.ball.a - target)) < 1e-9, 'ball follows while ready');
});

test('paddle hits across the 0/TAU seam and many turns away', () => {
  for (const turns of [-7, 0, 1, 5]) {
    for (const [ballA, padA] of [[0.05, -0.1], [TAU - 0.05, 0.1], [0, 0.3], [TAU - 0.01, -0.3]]) {
      const g = new Game(LEVELS[0]);
      g.paddle.a = padA + turns * TAU;
      inFlight(g, { a: ballA, z: 0.005, va: 0, vz: -2.7 });
      const e = until(g, 'paddle', idle, 0.1);
      assert.ok(Math.sign(e.offset) === Math.sign(wrapPi(ballA - padA)), 'offset sign');
      assert.equal(Math.sign(g.ball.va), Math.sign(e.offset));
    }
  }
});

test('bounce angle stays between 3 and 62 degrees', () => {
  for (let off = -0.36; off <= 0.3601; off += 0.01) {
    for (const move of [-10, 0, 10]) {
      const g = new Game(LEVELS[0]);
      const pad = g.paddle.a;
      g.paddle.v = move * 1.6;                              // up to full paddle speed
      inFlight(g, { a: pad + off + move * STEP * 0.5, z: 0.5 * g.speed * STEP, va: 0, vz: -g.speed });
      g.step({ target: move ? pad + move : null, press: false });
      const e = g.events.find((x) => x.type === 'paddle');
      if (!e) continue;
      const angle = Math.atan2(Math.abs(g.ball.va), g.ball.vz) / DEG;
      assert.ok(angle >= 3 - 1e-9 && angle <= 62 + 1e-9, `angle ${angle}`);
      assert.ok(g.ball.vz > 0);
    }
  }
});

test('no tunnelling at max speed: paddle, brick faces, brick sides', () => {
  for (let i = 0; i < 2000; i++) {
    const rand = rng(i);
    const g = new Game(level({ map: 'r.....r.....', spin: 0.4, z1: 1.4 }));
    g.speed = 5.2;
    const va = 5.2 * 0.93 * (rand() < 0.5 ? -1 : 1) * rand(), vz = Math.sqrt(5.2 ** 2 - va * va);
    const t = 0.1, z = 1.35, a = 0.26 + 0.4 * t;   // aim at the first brick after 0.1 s
    inFlight(g, { a: ((a - va * t) % TAU + TAU) % TAU, z: z - vz * t, va, vz });
    let hit = false;
    for (let k = 0; k < 40; k++) { g.step(idle); invariants(g); hit ||= g.events.some((e) => e.type === 'brick'); }
    assert.ok(hit, `passed through, seed ${i}`);

    const p = new Game(LEVELS[0]);
    p.speed = 5.2;
    p.paddle.a = 1;
    inFlight(p, { a: ((1 - va * t) % TAU + TAU) % TAU, z: vz * t, va, vz: -vz });
    until(p, 'paddle', idle, 0.2);
  }
});

test('a flush seam acts as a flat face and breaks only one brick', () => {
  const g = new Game(level({ map: 'rrr.........' }));
  const seam = TAU / 12;
  inFlight(g, { a: seam, z: 1.2, va: 1.0, vz: Math.sqrt(2.7 ** 2 - 1) });
  g.speed = 2.7;
  until(g, 'brick', idle, 0.2);
  assert.equal(g.rings[0].bricks.filter((b) => !b.alive).length, 1);
  assert.ok(g.ball.va > 0.9 && g.ball.vz < 0, 'no snag on the seam');
});

test('runs wrap across slot 11 to slot 0', () => {
  const g = new Game(level({ map: 'r..........r' }));
  inFlight(g, { a: 0, z: 1.2, va: 0.3, vz: Math.sqrt(2.7 ** 2 - 0.09) });
  until(g, 'brick', idle, 0.2);
  assert.ok(g.ball.vz < 0 && g.ball.va > 0.25);
});

test('the stall nudge changes the angle deterministically and keeps the speed', () => {
  const make = () => inFlight(new Game(LEVELS[0]), { a: 1, z: 0.6, va: 1, vz: Math.sqrt(2.7 ** 2 - 1) });
  const a = make(), b = make();
  a.idle = b.idle = 12 - STEP / 2;
  const before = a.ball.va;
  a.step(idle); b.step(idle);
  assert.ok(Math.abs(a.ball.va - before) > 0.2);
  assert.equal(a.ball.va, b.ball.va);
  assert.ok(a.idle === 0);
  invariants(a);
});

test('long bot games: invariants hold on every step', () => {
  let n = 0;
  for (const l of LEVELS) for (const skill of Object.values(SKILLS)) for (let seed = 0; seed < 12; seed++) {
    const r = play(seed, skill, { level: l, onStep: (g) => { invariants(g); n++; } });
    assert.ok(r.time < 300, 'game never finished');
  }
  assert.ok(n > 500000);
});

test('stress: random levels, fast spin, max speed, autopilot paddle', () => {
  for (let seed = 0; seed < 150; seed++) {
    const rand = rng(seed + 99);
    const map = () => Array.from({ length: 12 }, () => '.rrsSR'[Math.floor(rand() * 6)]).join('');
    const spin = () => (rand() - 0.5) * 2.4;
    const g = new Game(level(
      { z0: 0.9, z1: 1.2, spin: spin(), map: map() },
      { z0: 1.34, z1: 1.7, spin: spin(), map: map() },
      { z0: 3.6, z1: 3.86, spin: spin(), map: map() },
    ));
    let last = 0;
    for (let i = 0; i < 240 * 40 && g.state !== 'clear'; i++) {
      if (seed % 2 && g.state === 'play') g.setSpeed(5.2);
      g.step({ target: g.paddle.a + wrapPi(g.ball.a + 0.2 * Math.sin(i / 500) - g.paddle.a), press: true });
      invariants(g);
      if (g.events.some((e) => e.type === 'paddle' || e.type === 'brick')) last = i;
      assert.ok(i - last <= 240 * 13, 'looped without contact');
      g.events.length = 0;
    }
  }
});

console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
