# Rimfire: shared build contract (stage 1, one level)

Rimfire is a very hard brick breaker played down a round well, inspired by the 2006 iPod game Vortex.
All art, sound and text are original. Plain ES modules, no build step, no network requests, no downloads. Three.js is in vendor/three.

Three levels so far, played as one run: lives and score carry over, clearing a level flies straight into the next, and Play again starts from level 1.
No power-ups or leaderboard yet. Do not build placeholders for them. `?level=2` starts on that level for testing and never saves a best score.

## The model: Breakout wrapped around a cylinder
Everything lives on the inside wall of a well of radius 1. Two coordinates:
- `a` angle in radians, wraps at TAU. a=0 is screen right, a increases CLOCKWISE on screen (screen y points down).
- `z` depth. z=0 is the rim (paddle plane, nearest the camera). z=DEPTH (4) is the glowing core (floor).
The ball travels ON the wall surface. Because the radius is 1, arc length equals angle, so it is flat 2D Breakout with a wrapped x axis.
The camera looks straight down the axis from height 1.5 above the rim, so depth z appears at screen radius `rimRadius * 1.5/(1.5+z)`.

## src/game.js (pure logic, no DOM, no Math.random, deterministic)
```js
export const TAU, STEP = 1/240, DEPTH = 4;
export class Game {
  constructor(level, { lives = 3, score = 0 } = {})
  step(input)        // advance exactly STEP. input = { target: number|null, press: boolean }
  // target: absolute UNWRAPPED paddle angle wanted. press: true only on the step the button was pressed
  state   // 'ready' (ball sits on paddle) | 'play' | 'clear' | 'over'
  time    // seconds spent in 'play' this level
  lives, score, combo, bestCombo
  paddle  // { a (unwrapped), half, v }
  ball    // { a, z, va, vz, r }   r = 0.06
  speed
  rings   // [{ z0, z1, rot, spin, bricks: [{ id, a0, a1, kind, hits, alive }] }]  world angle = ring.rot + a0
  events  // array; step() pushes, main drains every frame
}
```
Events: `{type:'launch'}`, `{type:'paddle', a, offset}` (offset -1..1), `{type:'brick', id, ring, a, z, kind, combo, points}`,
`{type:'core', a}`, `{type:'miss', a, livesLeft}`, `{type:'ready'}`, `{type:'clear', bonus}`, `{type:'over'}`.

Rules:
- Paddle: half-width 0.30 rad, moves toward target at up to 16 rad/s. Ball bounces when it reaches z=0 within the paddle plus ball radius. Swept test, no tunnelling.
- Bounce direction comes from where it lands: offset -1..1 maps to up to 58 degrees from straight down. A little of the paddle's speed may bend it further, capped at 62 degrees. Never exactly straight: keep at least 3 degrees.
- The ball bounces off the core at z=DEPTH and off bricks (top, bottom and sides, in the ring's rotating frame, corners handled). It never gets stuck, never passes through bricks. |vz| is always at least 0.35 * speed.
- Speed starts at 3.0 units/s, rises 1.5% per paddle hit and slowly with time, capped at 5.2. After a miss it drops back to the start speed.
- Score: nth brick since the last paddle touch is worth 10*n. Paddle touch, miss or launch resets combo to 0.
- Clear bonus: max(0, par - floor(time)) * 10. par is 60 unless the level sets its own.
- Miss: ball passes z < -0.35. lives -= 1. If any left, state 'ready' with the ball on the paddle, otherwise 'over'.

## src/levels.js
`export const LEVELS = [ { name, speed?, par?, rings: [{ z0, z1, spin, slots, map }] } ]`. `map` is a string of length `slots`: r red, o orange, s silver, . gap; upper case takes two hits.
Level 1: three rings of 12 slots between z=1.3 and z=3.1, neighbouring rings turning slowly in the same direction at slightly different speeds, about 33 bricks, front ring has a few gaps so a good player can sneak the ball behind the wall for a combo. There must be open space between the last ring and the core.

## src/view.js (Three.js)
```js
export class View {
  constructor(canvas)              // throws if WebGL is unavailable
  setLevel(game)
  layout({ width, height, cx, cy, rim, dpr })   // CSS px: well centre and rim radius on screen, off-centre is allowed
  frame(game, events, dt, calm)    // render one frame; calm = reduced motion
  flyThrough(done)                 // about 1.6 s flight down through the core, then done()
}
```

## src/input.js, src/audio.js, src/main.js, src/ui.js, index.html, style.css, server.js
main.js owns the loop: accumulate real time, run fixed STEPs (cap 60 per frame), drain events, call view.frame and audio.

Ownership: builder A = game.js, levels.js, test/. Builder B = view.js and test/view-demo.html. Builder C = everything else.
Nobody edits another builder's file or this contract. If the contract is wrong, say so in your report.
