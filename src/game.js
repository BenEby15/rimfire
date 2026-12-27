// Pure, deterministic game logic. No DOM, no randomness, no clock.
// Flat (a, z) space on a radius-1 cylinder: a is both angle and arc length.

export const TAU = Math.PI * 2;
export const STEP = 1 / 240;
export const DEPTH = 4;

const BALL_R = 0.06;
const PADDLE_HALF = 0.30;
const PADDLE_MAX_V = 16;
const SPEED_START = 3.0;      // a level may set its own `speed`
const PAR_SECONDS = 60;       // a level may set its own `par`
const SPEED_MAX = 5.2;
const SPEED_PER_HIT = 1.015;
const SPEED_PER_SECOND = 0.008;
const DEG = Math.PI / 180;
const BOUNCE_MAX = 58 * DEG;
const BOUNCE_CAP = 62 * DEG;
const BOUNCE_MIN = 3 * DEG;
const PADDLE_BEND = 8 * DEG;      // extra angle at full paddle speed
const LAUNCH_ANGLE = 24 * DEG;
const MIN_VZ = 0.35;              // fraction of speed
const MISS_Z = -0.35;
const STALL_SECONDS = 12;
const PADDLE_V_TAU = 0.045;       // smoothing time constant of paddle.v, seconds
const V_BLEND = 1 - Math.exp(-STEP / PADDLE_V_TAU);
// Lower case takes one hit, upper case two.
const KINDS = {
  r: { kind: 'red', hits: 1 }, o: { kind: 'orange', hits: 1 }, s: { kind: 'silver', hits: 1 },
  R: { kind: 'red', hits: 2 }, O: { kind: 'orange', hits: 2 }, S: { kind: 'silver', hits: 2 },
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrapTau = (a) => ((a % TAU) + TAU) % TAU;
const wrapPi = (a) => wrapTau(a + Math.PI) - Math.PI;   // [-PI, PI)

// Living neighbours merge into one solid run, so a seam between them is a flat face.
function buildRuns(ring) {
  const n = ring.slots, w = TAU / n, at = ring.slotMap;
  const alive = (i) => { const b = at[((i % n) + n) % n]; return b !== null && b.alive; };
  let start = -1;
  for (let i = 0; i < n; i++) if (!alive(i)) { start = i; break; }
  if (start < 0) return [{ c: 0, hw: Math.PI, full: true }];
  const runs = [];
  let from = -1;
  for (let k = 1; k <= n; k++) {
    const i = start + k;
    if (alive(i)) { if (from < 0) from = i; }
    else if (from >= 0) {
      runs.push({ c: (from + i) * w / 2, hw: (i - from) * w / 2, full: false });
      from = -1;
    }
  }
  return runs;
}

export class Game {
  constructor(level, { lives = 3, score = 0 } = {}) {
    this.state = 'ready';
    this.time = 0;
    this.lives = lives;
    this.score = score;
    this.combo = 0;
    this.bestCombo = 0;
    this.startSpeed = level.speed ?? SPEED_START;
    this.par = level.par ?? PAR_SECONDS;
    this.speed = this.startSpeed;
    this.paddle = { a: Math.PI / 2, half: PADDLE_HALF, v: 0 };
    this.ball = { a: Math.PI / 2, z: BALL_R, va: 0, vz: 0, r: BALL_R };
    this.events = [];
    this.launches = 0;
    this.idle = 0;                // seconds since the last paddle or brick contact
    this.nudges = 0;
    let id = 0;
    this.rings = level.rings.map(({ z0, z1, spin, slots, map }) => {
      const slotMap = [];
      for (let i = 0; i < slots; i++) {
        const def = KINDS[map[i]];
        slotMap.push(def ? { id: id++, a0: i * TAU / slots, a1: (i + 1) * TAU / slots, kind: def.kind, hits: def.hits, alive: true } : null);
      }
      const ring = { z0, z1, rot: 0, spin, slots, slotMap, bricks: slotMap.filter(Boolean), runs: null };
      ring.runs = buildRuns(ring);
      return ring;
    });
    this.remaining = id;
  }

  step(input) {
    const paddleFrom = this.paddle.a;
    this.movePaddle(input.target);
    for (const ring of this.rings) ring.rot = wrapTau(ring.rot + ring.spin * STEP);

    if (this.state === 'ready') {
      this.holdBall();
      if (input.press) this.launch();
      return;
    }
    if (this.state !== 'play') return;

    const ball = this.ball;
    this.time += STEP;
    this.setSpeed(this.speed + SPEED_PER_SECOND * STEP);

    const a0 = ball.a, z0 = ball.z;
    ball.a += ball.va * STEP;
    ball.z += ball.vz * STEP;

    if (z0 > 0 && ball.z <= 0 && ball.vz < 0) this.tryPaddle(a0, z0, paddleFrom);
    ball.a = wrapTau(ball.a);

    if (ball.z + ball.r >= DEPTH && ball.vz > 0) {
      ball.z = DEPTH - ball.r;
      ball.vz = -ball.vz;
      this.events.push({ type: 'core', a: ball.a });
    }

    for (let i = 0; i < this.rings.length && this.state === 'play'; i++) this.collideRing(i);
    if (this.state !== 'play') return;

    if (ball.z < MISS_Z) { this.miss(); return; }

    this.idle += STEP;
    if (this.idle >= STALL_SECONDS) this.nudge();
  }

  movePaddle(target) {
    const p = this.paddle;
    let d = 0;
    if (Number.isFinite(target)) {
      const max = PADDLE_MAX_V * STEP;
      d = clamp(target - p.a, -max, max);
      p.a += d;
    }
    // Smoothed, because pointer targets arrive far less often than steps.
    p.v += (d / STEP - p.v) * V_BLEND;
  }

  holdBall() {
    const b = this.ball;
    b.a = wrapTau(this.paddle.a);
    b.z = b.r;
    b.va = 0;
    b.vz = 0;
  }

  launch() {
    const side = this.launches++ % 2 === 0 ? 1 : -1;
    const bend = (this.paddle.v / PADDLE_MAX_V) * PADDLE_BEND;
    this.aim(side * LAUNCH_ANGLE + bend, side);
    this.state = 'play';
    this.combo = 0;
    this.idle = 0;
    this.events.push({ type: 'launch' });
  }

  // theta is measured from straight down the well (+z), positive toward +a.
  aim(theta, fallbackSign) {
    const sign = Math.sign(theta) || fallbackSign || 1;
    const t = sign * clamp(Math.abs(theta), BOUNCE_MIN, BOUNCE_CAP);
    this.ball.va = this.speed * Math.sin(t);
    this.ball.vz = this.speed * Math.cos(t);
  }

  setSpeed(next) {
    const s = Math.min(SPEED_MAX, next);
    const k = s / this.speed;
    this.ball.va *= k;
    this.ball.vz *= k;
    this.speed = s;
  }

  tryPaddle(a0, z0, paddleFrom) {
    const ball = this.ball, p = this.paddle;
    const f = z0 / (z0 - ball.z);                       // fraction of the step at which z = 0
    const hitA = a0 + (ball.a - a0) * f;
    const padA = paddleFrom + (p.a - paddleFrom) * f;
    const d = wrapPi(hitA - padA);
    const reach = p.half + ball.r;
    if (Math.abs(d) > reach) return;
    const offset = clamp(d / reach, -1, 1);
    this.setSpeed(this.speed * SPEED_PER_HIT);
    this.aim(offset * BOUNCE_MAX + (p.v / PADDLE_MAX_V) * PADDLE_BEND, Math.sign(ball.va));
    const rest = (1 - f) * STEP;
    ball.a = hitA + ball.va * rest;
    ball.z = ball.vz * rest;
    this.combo = 0;
    this.idle = 0;
    this.events.push({ type: 'paddle', a: wrapTau(hitA), offset });
  }

  collideRing(index) {
    const ring = this.rings[index], ball = this.ball, r = ball.r;
    if (ball.z + r <= ring.z0 || ball.z - r >= ring.z1) return;

    const local = wrapTau(ball.a - ring.rot);
    let best = null;
    for (const run of ring.runs) {
      const dx = wrapPi(local - run.c);
      const px = run.full ? dx : clamp(dx, -run.hw, run.hw);
      const pz = clamp(ball.z, ring.z0, ring.z1);
      const ex = dx - px, ez = ball.z - pz;
      const d = Math.hypot(ex, ez);
      let nx, nz, depth;
      if (d > 1e-9) {
        if (d >= r) continue;
        nx = ex / d; nz = ez / d; depth = r - d;
      } else {
        // Centre inside the run: leave through the closest face.
        const low = ball.z - ring.z0, high = ring.z1 - ball.z;
        const side = run.full ? Infinity : run.hw - Math.abs(dx);
        if (side < Math.min(low, high)) { nx = Math.sign(dx) || 1; nz = 0; depth = side + r; }
        else { nx = 0; nz = low < high ? -1 : 1; depth = Math.min(low, high) + r; }
      }
      if (!best || depth > best.depth) best = { nx, nz, depth, run, px };
    }
    if (!best) return;

    const { nx, nz, depth, run, px } = best;
    ball.a = wrapTau(ball.a + nx * depth);
    ball.z += nz * depth;

    // Reflect in the ring's rotating frame.
    let rva = ball.va - ring.spin, vz = ball.vz;
    const dot = rva * nx + vz * nz;
    if (dot >= 0) return;                               // already separating
    rva -= 2 * dot * nx;
    vz -= 2 * dot * nz;
    this.bounceVelocity(rva + ring.spin, vz, nx, nz, ring.spin);

    // Which brick: the one under the contact point.
    const inset = run.full ? px : clamp(px, -run.hw + 1e-7, run.hw - 1e-7);
    const slot = Math.floor(wrapTau(run.c + inset) / (TAU / ring.slots)) % ring.slots;
    const brick = ring.slotMap[slot];
    if (brick && brick.alive) this.hitBrick(brick, index);
  }

  // Restore the current speed, then keep |vz| >= MIN_VZ * speed, heading away from the contact.
  bounceVelocity(va, vz, nx, nz, spin) {
    const s = this.speed;
    const mag = Math.hypot(va, vz) || 1;
    va *= s / mag;
    vz *= s / mag;
    const away = Math.abs(nz) > 0.2 ? Math.sign(nz) : (Math.sign(vz) || 1);
    const vzAbs = Math.max(Math.abs(vz), MIN_VZ * s);
    vz = away * vzAbs;
    let vaAbs = Math.sqrt(Math.max(0, s * s - vz * vz));
    let dir = Math.sign(va) || Math.sign(nx) || 1;
    if (Math.abs(nx) > 0.5) {                           // a side face must be left behind, even as it turns
      dir = Math.sign(nx);
      vaAbs = Math.max(vaAbs, Math.abs(spin) + 0.15);
      vz = away * Math.sqrt(s * s - vaAbs * vaAbs);
    }
    this.ball.va = dir * vaAbs;
    this.ball.vz = vz;
  }

  hitBrick(brick, ringIndex) {
    const ring = this.rings[ringIndex];
    this.idle = 0;
    brick.hits -= 1;
    let points = 0;
    if (brick.hits <= 0) {
      brick.alive = false;
      this.remaining -= 1;
      ring.runs = buildRuns(ring);
      this.combo += 1;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      points = 10 * this.combo;
      this.score += points;
    }
    this.events.push({ type: 'brick', id: brick.id, ring: ringIndex, a: this.ball.a, z: this.ball.z, kind: brick.kind, combo: this.combo, points });
    if (this.remaining === 0) {
      const bonus = Math.max(0, this.par - Math.floor(this.time)) * 10;
      this.score += bonus;
      this.state = 'clear';
      this.events.push({ type: 'clear', bonus });
    }
  }

  nudge() {
    const ball = this.ball;
    const side = this.nudges++ % 2 === 0 ? 1 : -1;
    const theta = Math.atan2(ball.va, Math.abs(ball.vz)) + side * 17 * DEG;
    const down = Math.sign(ball.vz) || -1;
    this.aim(theta, side);
    ball.vz *= down;
    this.idle = 0;
  }

  miss() {
    this.lives -= 1;
    this.combo = 0;
    this.idle = 0;
    this.speed = this.startSpeed;
    this.events.push({ type: 'miss', a: this.ball.a, livesLeft: this.lives });
    if (this.lives > 0) {
      this.state = 'ready';
      this.holdBall();
      this.events.push({ type: 'ready' });
    } else {
      this.state = 'over';
      this.ball.va = 0;
      this.ball.vz = 0;
      this.events.push({ type: 'over' });
    }
  }
}
