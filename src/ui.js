// Layout, HUD, screens and saved settings.
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// The paddle and its frame stand proud of the rim: this is how far, in rim radii, the view draws them.
const EXT = 1.19;

const DEFAULTS = { side: 'right', gain: 1.25, sound: true, calm: null };
export function loadSettings() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem('rimfire.settings')) || {}; } catch {}
  const out = { ...DEFAULTS, ...s };
  out.side = out.side === 'left' ? 'left' : 'right';
  out.gain = clamp(Number(out.gain) || 1.25, 0.75, 2);
  out.sound = out.sound !== false;
  out.calm = typeof out.calm === 'boolean' ? out.calm : matchMedia('(prefers-reduced-motion: reduce)').matches;
  return out;
}
export function saveSettings(s) { try { localStorage.setItem('rimfire.settings', JSON.stringify(s)); } catch {} }
// Best score of a whole run. (The one-level version used another key; the two don't compare.)
const BEST = 'rimfire.best.run';
export function loadBest() { try { return Math.max(0, Number(localStorage.getItem(BEST)) || 0); } catch { return 0; } }
export function saveBest(v) { try { localStorage.setItem(BEST, String(v)); } catch {} }

// Seven segment digits, drawn as six sided bars in a 10 x 18 cell.
const H = y => `M1.6 ${y}l1.2-1.2h4.4l1.2 1.2-1.2 1.2H2.8z`;
const V = (x, y) => `M${x} ${y}l1.2 1.2v4.8l-1.2 1.2-1.2-1.2v-4.8z`;
const SEG = [H(1.2), V(8.8, 1.6), V(8.8, 9.2), H(16.8), V(1.2, 9.2), V(1.2, 1.6), H(9)];
const DIGITS = ['012345', '12', '01643', '01623', '5612', '05623', '056423', '012', '0123456', '012356'];
function digits(value, count, x, y, scale, blank = true) {
  const text = String(value).padStart(count, ' ').slice(-count);
  return [...text].map((ch, i) => {
    const lit = ch === ' ' ? '' : DIGITS[+ch];
    return `<g transform="translate(${x + i * 13 * scale} ${y}) scale(${scale})">${SEG.map((d, s) => `<path class="seg${lit.includes(String(s)) ? '' : ' off'}" d="${d}"/>`).join('')}</g>`;
  }).join('');
}

export class UI {
  constructor() {
    this.app = $('app'); this.screen = $('screen'); this.hud = $('hud'); this.lives = $('lives'); this.score = $('score');
    this.combo = $('combo'); this.hint = $('hint'); this.count = $('count'); this.wheel = $('wheel'); this.ring = $('ring');
    this.button = $('launch'); this.pauseBtn = $('pause'); this.canvas = $('well'); this.level = $('level'); this.banner = $('banner');
    this.knurl = $('knurl'); this.index = $('index'); this.thumb = $('thumb'); this.safe = $('safe');
    this.current = null;
    this.keyboard = false;       // only show focus on screens when keys are in use
    this.shown = {};
    this.geo = { width: 1, height: 1, cx: 0, cy: 0, rim: 1, dpr: 1 };
    this.points = 0;
    this.knurl.innerHTML = Array.from({ length: 36 }, (_, i) => `<line x1="73" y1="0" x2="${i % 9 ? 86 : 89}" y2="0" class="${i % 9 ? '' : 'major'}" transform="rotate(${i * 10})"/>`).join('');
  }

  // Works out where the well, wheel, HUD and pause button go.
  layout(touch, side) {
    const W = this.app.clientWidth, Ht = this.app.clientHeight;
    const cs = getComputedStyle(this.safe);
    const sT = parseFloat(cs.paddingTop) || 0, sR = parseFloat(cs.paddingRight) || 0, sB = parseFloat(cs.paddingBottom) || 0, sL = parseFloat(cs.paddingLeft) || 0;
    const landscape = W >= Ht, pad = clamp(Math.round(Math.min(W, Ht) * 0.014), 6, 16);
    const right = side !== 'left', B = 48;
    let cx, cy, rim, D = 0, wx = 0, wy = 0;
    const size = r => { const w = Math.round(clamp(r * 0.4, 100, 164)); return { sw: w, sh: Math.round(w * 0.42), lw: Math.round(w * 0.64) }; };

    if (!touch) {
      cx = (sL + W - sR) / 2; cy = (sT + Ht - sB) / 2;
      rim = (Math.min(W - sL - sR, Ht - sT - sB) / 2 - 2) / EXT;
    } else if (landscape) {
      D = Math.round(clamp(Ht * 0.312, 190, 270));
      cy = (sT + Ht - sB) / 2;
      rim = ((Ht - sT - sB) / 2 - 2) / EXT;
      const place = () => {
        cx = right ? sL + pad + rim * EXT : W - sR - pad - rim * EXT;
        wx = right ? W - sR - pad - D / 2 : sL + pad + D / 2;
        wy = Ht - sB - pad - D / 2;
        return Math.hypot(wx - cx, wy - cy) >= rim * EXT + D / 2 + 4 && rim * EXT * 2 <= W - sL - sR - 2 * pad;
      };
      const full = rim;
      while (!place() && rim > full * 0.82) rim -= 2;
      while (!place() && D > 180) D -= 2;
      while (!place() && rim > 80) rim -= 2;
    } else {
      rim = ((W - 2 * Math.max(sL, sR)) / 2 - 2) / EXT;
      D = W >= 700 ? 264 : 240;
      const under = () => size(rim).sh + 8;
      const place = () => {
        cx = W / 2;
        // keep the pause button off the rim
        const dx = Math.abs((right ? W - sR - 8 - B : sL + 8 + B) - cx);
        const r = rim * EXT;
        cy = Math.max(sT + 4 + r, dx < r ? sT + 8 + B + Math.sqrt(r * r - dx * dx) + 2 : 0);
        return Ht - sB - 14 - cy - rim * EXT - under();
      };
      while (place() < D && D > 200) D -= 2;
      while (place() < D && rim > 90) rim -= 2;
      wx = right ? W - sR - 14 - D / 2 : sL + 14 + D / 2;
      wy = Ht - sB - 14 - D / 2;
      // spare room on tall screens: lift the wheel towards the thumb
      wy -= clamp((wy - D / 2 - (cy + rim * EXT + under())) * 0.25, 0, 60);
    }
    rim = Math.floor(rim);

    const { sw, sh, lw } = size(rim);
    const clearsRim = b => Math.hypot(clamp(cx, b.x, b.x + b.w) - cx, clamp(cy, b.y, b.y + b.h) - cy) >= rim * EXT;
    const left = sL + pad, farRight = W - sR - pad, bottom = Ht - sB - pad;
    let lives = { x: left, y: bottom - sh, w: lw, h: sh }, score = { x: farRight - sw, y: bottom - sh, w: sw, h: sh };
    if (touch && !landscape) {
      const floor = wy - D / 2 - sh - 4;
      let y = Math.min(cy + rim * 0.8, floor);
      while (y < floor && !(clearsRim({ ...lives, y }) && clearsRim({ ...score, y }))) y += 2;
      lives.y = score.y = y;
    } else if (touch) {
      const far = right ? lives : score, near = right ? score : lives, above = wy - D / 2 - 14 - sh;
      near.y = above;
      if (!clearsRim(far)) {
        far.y = above;
        far.x = right ? near.x - far.w - 10 : near.x + near.w + 10;
        if (!clearsRim(far)) { far.x = right ? farRight - far.w : left; far.y = above - sh - 10; }
      }
    } else {
      for (const p of [lives, score]) if (!clearsRim(p)) p.y = sT + pad + (p === score ? B + 10 : 0);
    }

    const g = this.geo = { width: W, height: Ht, cx, cy, rim, dpr: Math.min(devicePixelRatio || 1, 2), touch, landscape, wheel: D ? { x: wx, y: wy, d: D } : null, hud: { lives, score } };
    const box = (el, b) => Object.assign(el.style, { left: b.x + 'px', top: b.y + 'px', width: b.w + 'px', height: b.h + 'px' });
    box(this.lives, lives); box(this.score, score);
    // level number: the top corner the pause button isn't in
    const vw = rim >= 300 ? 100 : 72, vh = vw * 28 / 72, pauseSide = touch ? right : true;
    box(this.level, { x: pauseSide ? sL + 8 : W - sR - 8 - vw, y: sT + 8, w: vw, h: vh });
    Object.assign(this.banner.style, { left: cx + 'px', top: cy + 'px', fontSize: clamp(rim * 0.17, 28, 60) + 'px' });
    if (D) box(this.wheel, { x: wx - D / 2, y: wy - D / 2, w: D, h: D });
    const pauseRight = touch ? right : true;
    Object.assign(this.pauseBtn.style, { left: (pauseRight ? W - sR - 8 - B : sL + 8) + 'px', top: (sT + 8) + 'px' });
    Object.assign(this.hint.style, { left: cx + 'px', top: cy + rim * 0.62 + 'px' });
    Object.assign(this.count.style, { left: cx + 'px', top: cy + 'px' });
    Object.assign(this.combo.style, { left: cx + 'px', top: cy + 'px' });
    this.app.style.setProperty('--cx', cx + 'px'); this.app.style.setProperty('--cy', cy + 'px');
    // the title sits over the well, as far as the screen allows
    const room = Math.max(0, W / 2 - 220), tall = Math.max(0, Ht / 2 - 190);
    this.app.style.setProperty('--dx', clamp(cx - W / 2, -room, room) + 'px'); this.app.style.setProperty('--dy', clamp(cy - Ht / 2, -tall, tall) + 'px');
    this.shown = {};
    return g;
  }

  setStats(score, lives, level) {
    const s = this.shown;
    if (s.level !== level) {
      s.level = level;
      this.level.setAttribute('aria-label', 'Level ' + level);
      this.level.innerHTML = `<svg viewBox="0 0 72 28" aria-hidden="true"><path class="plate" d="M7 1H71V21L65 27H1V7z"/><text x="36" y="19" text-anchor="middle">Level ${level}</text></svg>`;
    }
    if (s.score !== score) {
      s.score = score;
      this.score.setAttribute('aria-label', 'Score ' + score);
      this.score.innerHTML = `<svg viewBox="0 0 100 42" aria-hidden="true"><path class="plate" d="M11 1H99V31L89 41H1V11z"/><path class="trim" d="M14 5h81v24M86 37H5V14"/>${digits(score, 5, 14.5, 10, 1.15)}</svg>`;
    }
    if (s.lives !== lives) {
      s.lives = lives;
      this.lives.setAttribute('aria-label', 'Lives ' + lives);
      this.lives.innerHTML = `<svg viewBox="0 0 64 42" aria-hidden="true"><path class="plate" d="M1 1H53L63 11V41H11L1 31z"/><path class="trim" d="M5 28V5h46M59 14v23H14"/><path class="heart" d="M21 31C9 23 9 17 11 14c2-4 7-4 10 0 3-4 8-4 10 0 2 3 2 9-10 17z"/>${digits(lives, 1, 40, 10, 1.15)}</svg>`;
    }
  }

  // Combo counter: stays inside the core, where the ball can't go.
  comboHit(combo, points) {
    this.points += points;
    if (combo < 2) return;
    const core = this.geo.rim * 0.27;
    const px = Math.max(16, Math.min(core * 0.5 + combo, core * 0.74));
    this.combo.style.fontSize = px + 'px';
    this.combo.firstElementChild.textContent = 'x' + combo;
    this.combo.lastElementChild.textContent = this.points;
    this.combo.classList.add('on');
  }
  comboEnd() { this.points = 0; this.combo.classList.remove('on'); }

  setHint(text) {
    if (this.shown.hint === text) return;
    this.shown.hint = text;
    this.hint.hidden = !text;
    this.hint.textContent = text || '';
  }
  setBanner(title, note) {
    this.banner.hidden = !title;
    if (!title) return;
    this.banner.firstElementChild.textContent = title;
    this.banner.lastElementChild.textContent = note;
  }
  setCount(n) { this.count.hidden = !n; this.count.textContent = n || ''; }

  drawWheel(spin, paddle, thumb) {
    if (this.wheel.hidden) return;
    this.knurl.setAttribute('transform', `rotate(${(spin * 180 / Math.PI).toFixed(2)})`);
    this.index.setAttribute('transform', `rotate(${(paddle * 180 / Math.PI).toFixed(2)})`);
    this.wheel.classList.toggle('turning', !!thumb);
    this.thumb.setAttribute('opacity', thumb ? 1 : 0);
    if (thumb) {
      const r = Math.hypot(thumb.x, thumb.y) || 1, k = Math.min(1, 80 / r);
      this.thumb.setAttribute('cx', thumb.x * k); this.thumb.setAttribute('cy', thumb.y * k);
    }
  }

  show({ playing, touch, flying = false }) {
    this.hud.hidden = !playing;
    this.hud.classList.toggle('away', flying);
    this.pauseBtn.hidden = !(playing || flying);
    this.wheel.hidden = !(playing && touch);
  }

  open(name, html, { wide = false, label } = {}) {
    this.current = name;
    this.screen.hidden = false;
    this.screen.className = name === 'start' ? 'title-screen' : 'scrim';
    this.screen.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" tabindex="-1" role="dialog" aria-modal="true" aria-label="${label}">${html}</div>`;
    this.screen.scrollTop = 0;
    this.screen.querySelector(this.keyboard ? '[data-first]' : '.sheet')?.focus({ preventScroll: true });
  }
  close() { this.current = null; this.screen.hidden = true; this.screen.innerHTML = ''; }
  on(map) { for (const [id, fn] of Object.entries(map)) this.screen.querySelector(`[data-do="${id}"]`)?.addEventListener('click', fn); }

  start(best, play) {
    this.open('start', `<h1>Rimfire</h1><div class="rule"></div><p>Spin the wheel. Break every brick.</p>
      <div class="actions"><button class="btn primary" type="button" data-do="play" data-first>Play</button></div>
      ${best ? `<p class="sub">Best score ${best}</p>` : ''}`, { label: 'Rimfire' });
    this.on({ play });
  }
  paused(actions) {
    this.open('pause', `<h2>Paused</h2><div class="actions">
      <button class="btn primary" type="button" data-do="resume" data-first>Resume</button>
      <button class="btn" type="button" data-do="restart">Restart run</button>
      <button class="btn" type="button" data-do="settings">Settings</button></div>`, { label: 'Paused', wide: true });
    this.on(actions);
  }
  settings(s, change, back) {
    const pair = (key, a, b) => `<div class="choice" role="group" aria-labelledby="l-${key}">${[a, b].map(([v, t]) => `<button class="btn" type="button" data-key="${key}" data-v="${v}" aria-pressed="${String(s[key]) === v}">${t}</button>`).join('')}</div>`;
    this.open('settings', `<h2>Settings</h2><div class="fields">
      <div class="field"><div class="label" id="l-side">Wheel side</div>${pair('side', ['left', 'Left'], ['right', 'Right'])}</div>
      <div class="field"><label class="label" for="gain"><span>Wheel speed</span><output id="gain-out">${s.gain.toFixed(2)}x</output></label><input id="gain" type="range" min="0.75" max="2" step="0.05" value="${s.gain}"></div>
      <div class="field"><div class="label" id="l-sound">Sound</div>${pair('sound', ['true', 'On'], ['false', 'Off'])}</div>
      <div class="field"><div class="label" id="l-calm">Reduce motion</div>${pair('calm', ['true', 'On'], ['false', 'Off'])}</div>
      </div><div class="actions"><button class="btn primary" type="button" data-do="back" data-first>Done</button></div>`, { label: 'Settings', wide: true });
    for (const b of this.screen.querySelectorAll('[data-key]')) b.addEventListener('click', () => {
      const { key, v } = b.dataset;
      change(key, key === 'side' ? v : v === 'true');
      for (const o of this.screen.querySelectorAll(`[data-key="${key}"]`)) o.setAttribute('aria-pressed', o === b);
    });
    const range = this.screen.querySelector('#gain');
    range.addEventListener('input', () => { const v = Number(range.value); this.screen.querySelector('#gain-out').textContent = v.toFixed(2) + 'x'; change('gain', v); });
    this.on({ back });
  }
  result(name, title, score, note, rows, again) {
    this.open(name, `<h2>${title}</h2><p class="figure" aria-label="Score ${score}">${score}</p>${note}
      <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
      <div class="actions"><button class="btn primary" type="button" data-do="again" data-first>Play again</button></div>`, { label: title, wide: true });
    this.on({ again });
  }
  cleared(d, again) {
    const time = `${Math.floor(d.time / 60)}:${String(Math.floor(d.time % 60)).padStart(2, '0')}`;
    this.result('clear', 'All levels cleared', d.score, d.newBest ? '<p class="badge">New best score</p>' : `<p class="sub">Best score ${d.best}</p>`,
      [['Best combo', 'x' + d.bestCombo], ['Total time', time], ['Lives left', d.lives], ['Last bonus', d.bonus]], again);
  }
  over(d, again) {
    this.result('over', 'Game over', d.score, d.newBest ? '<p class="badge">New best score</p>' : '',
      [['Level reached', d.level], ['Best combo', 'x' + d.bestCombo], ['Bricks left', d.left], ['Best score', d.best]], again);
  }
  noWebGL() {
    this.show({ playing: false });
    this.open('nogl', '<h2>Rimfire</h2><p>This browser has 3D graphics turned off. Try another browser.</p>', { label: 'Rimfire' });
  }
}
