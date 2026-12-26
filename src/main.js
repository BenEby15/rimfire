import { Game, STEP, TAU, DEPTH } from './game.js';
import { LEVELS } from './levels.js';
import { Input, wrap } from './input.js';
import { Sound } from './audio.js';
import { UI, loadSettings, saveSettings, loadBest, saveBest } from './ui.js';

const bot = new URLSearchParams(location.search).get('bot') === '1';
const TICK = TAU / 36;           // one wheel tick every 10 degrees of paddle travel

const ui = new UI();
const settings = loadSettings();
const sound = new Sound(settings.sound);
let game, view, input;
let mode = 'start';              // start | play | pause | settings | count | ending | result
let touch = matchMedia('(pointer: coarse)').matches;
let keyboard = false;
let best = loadBest();
let acc = 0, last = performance.now(), tickAt = 0, bonus = 0, countLeft = 0, endIn = 0, readyFor = 0;
let run = 0;                     // goes up on every restart, so late callbacks can tell they are stale

function relayout() {
  const g = ui.layout(touch, settings.side);
  showControls();
  view?.layout({ width: g.width, height: g.height, cx: g.cx, cy: g.cy, rim: g.rim, dpr: g.dpr });
  if (game) ui.setStats(game.score, game.lives);
}

// HUD, wheel and pause button get out of the way for the title, the flight down and the results.
function showControls() {
  const playing = !['start', 'result'].includes(mode) && !(mode === 'ending' && game.state === 'clear');
  ui.show({ playing, touch });
}

function setMode(m) {
  mode = m;
  ui.app.dataset.mode = m;
  input.setEnabled(m === 'play' || m === 'count');
  showControls();
}

function newGame() {
  run++;
  game = new Game(LEVELS[0]);
  view.setLevel(game);
  input.reset(game.paddle.a);
  tickAt = Math.floor(game.paddle.a / TICK);
  acc = 0; bonus = 0; endIn = 0; readyFor = 0;
  ui.comboEnd(); ui.setCount(0); ui.setHint('');
  ui.setStats(game.score, game.lives);
}

function play() { ui.close(); setMode('play'); document.activeElement?.blur(); }
function restart() { newGame(); play(); }
function pause() {
  if (mode !== 'play' && mode !== 'count') return;
  setMode('pause');
  input.release(); ui.setCount(0); ui.setHint('');
  ui.paused({ resume, restart, settings: openSettings });
}
function resume() {
  ui.close(); document.activeElement?.blur();
  if (game.state !== 'play') return setMode('play');
  countLeft = 3; setMode('count'); ui.setCount(3); sound.beep(false);
}
function openSettings() {
  setMode('settings');
  ui.settings(settings, (key, value) => {
    settings[key] = value;
    saveSettings(settings);
    if (key === 'sound') { sound.unlock(); sound.setEnabled(value); }
    if (key === 'side') relayout();
    if (key === 'calm') ui.app.classList.toggle('calm', value);
  }, () => { setMode('play'); pause(); });
}

function finish(kind) {
  const newBest = game.score > best;
  if (newBest) { best = game.score; saveBest(best); }
  setMode('result');
  const left = game.rings.reduce((n, r) => n + r.bricks.filter(b => b.alive).length, 0);
  const data = { score: game.score, bonus, bestCombo: game.bestCombo, time: game.time, left, best, newBest };
  ui[kind === 'clear' ? 'cleared' : 'over'](data, restart);
}

function drain() {
  const events = game.events.splice(0);
  if (!events.length) return events;
  for (const e of events) {
    if (e.type === 'brick') ui.comboHit(e.combo, e.points);
    else if (e.type === 'paddle' || e.type === 'miss' || e.type === 'launch') ui.comboEnd();
    else if (e.type === 'clear') {
      bonus = e.bonus;
      setMode('ending'); ui.comboEnd();
      const mine = run, done = () => { if (mine === run && mode === 'ending') finish('clear'); };
      if (settings.calm) endIn = 0.7;
      else { view.flyThrough(done); endIn = 4; }   // endIn is only a safety net here
    } else if (e.type === 'over') { setMode('ending'); ui.comboEnd(); endIn = 0.9; }
  }
  sound.events(events);
  ui.setStats(game.score, game.lives);
  return events;
}

// Simple bot: aim where the ball will reach the rim, ignoring bricks, and look again every step.
function botInput() {
  const b = game.ball;
  let target = input.target, press = false;
  if (game.state === 'ready') press = (readyFor += STEP) > 0.6;
  else readyFor = 0;
  if (game.state === 'play') {
    const t = Math.abs(b.vz) < 1e-6 ? 0 : (b.vz < 0 ? b.z / -b.vz : (2 * DEPTH - b.z) / b.vz);
    const aim = b.a + b.va * t + Math.sin(game.time * 1.7) * 0.2;
    target = game.paddle.a + wrap(aim - game.paddle.a);
    input.target = target;
  }
  return { target, press };
}

function step() {
  if (mode === 'start') {
    if (!settings.calm) input.target += 0.25 * STEP;
    game.step({ target: input.target, press: false });
  } else game.step(bot ? botInput() : { target: input.target, press: input.takePress() });
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
  last = now;
  input.update(dt);

  // 'ending' keeps stepping so the rings go on turning under the flight and the last moment.
  if (mode === 'start' || mode === 'play' || mode === 'ending') {
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 60) { step(); acc -= STEP; n++; }
    if (n === 60) acc = 0;
  } else acc = 0;

  if (mode === 'count') {
    const before = Math.ceil(countLeft);
    countLeft -= dt;
    if (countLeft <= 0) { ui.setCount(0); setMode('play'); sound.beep(true); }
    else if (Math.ceil(countLeft) !== before) { ui.setCount(Math.ceil(countLeft)); sound.beep(false); }
  }
  if (endIn > 0 && (endIn -= dt) <= 0 && mode === 'ending') finish(game.state);

  const events = drain();

  const tick = Math.floor(game.paddle.a / TICK);
  if (tick !== tickAt) { tickAt = tick; if (mode === 'play') sound.tick(); }

  ui.setHint(mode === 'play' && game.state === 'ready' && !bot ? (touch ? 'Tap the button to launch' : keyboard ? 'Press Space' : 'Click to launch') : '');
  ui.drawWheel(input.spin, game.paddle.a, input.thumb);
  sound.setRumble(mode === 'play' || mode === 'start');
  view.frame(game, events, mode === 'pause' || mode === 'settings' || mode === 'count' ? 0 : dt, settings.calm);
}

async function boot() {
  input = new Input({
    app: ui.app, ring: ui.ring, button: ui.button, canvas: ui.canvas, settings, layout: () => ui.geo,
    hooks: {
      gesture: () => sound.unlock(),
      touch: () => { keyboard = false; if (!touch) { touch = true; relayout(); } },
      keys: () => { keyboard = true; },
      pause: () => { if (mode === 'pause') resume(); else if (mode === 'settings') { setMode('play'); pause(); } else pause(); },
      ready: () => game?.state === 'ready',
    },
  });
  ui.canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') keyboard = false; });
  ui.app.classList.toggle('calm', settings.calm);
  try {
    const { View } = await import('./view.js');
    view = new View(ui.canvas);
  } catch (err) {
    console.error(err);
    ui.noWebGL();
    return;
  }
  newGame();
  setMode('start');
  relayout();
  ui.start(best, play);

  ui.pauseBtn.addEventListener('click', pause);
  addEventListener('keydown', e => {
    ui.keyboard = true;
    // Enter or Space presses the main button of a screen, even before anything has focus.
    if ((e.key === 'Enter' || e.code === 'Space') && !e.repeat && !ui.screen.hidden && !e.target.closest?.('button, input')) {
      e.preventDefault(); ui.screen.querySelector('[data-first]')?.click();
    }
  }, true);
  addEventListener('pointerdown', () => { ui.keyboard = false; }, true);
  addEventListener('resize', relayout);
  addEventListener('orientationchange', () => setTimeout(relayout, 250));
  window.visualViewport?.addEventListener('resize', relayout);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); input.release(); sound.suspend(); }
    else { sound.resume(); last = performance.now(); }
  });
  ui.canvas.addEventListener('webglcontextlost', pause);

  window.__rf = { get game() { return game; }, get view() { return view; }, get ui() { return ui; }, get input() { return input; }, get mode() { return mode; } };
  if (bot) play();
  requestAnimationFrame(frame);
}

boot();
