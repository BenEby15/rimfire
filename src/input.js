// Thumb wheel, mouse and keys. All of them write one absolute, unwrapped target angle.
const TAU = Math.PI * 2;
export const wrap = d => d - TAU * Math.round(d / TAU);
const DEAD = 0.18;          // share of the wheel radius where the angle means nothing
const TAP_MS = 260, TAP_PX = 10;

export class Input {
  constructor({ app, ring, button, canvas, settings, layout, hooks }) {
    this.ring = ring; this.button = button; this.settings = settings; this.layout = layout; this.hooks = hooks;
    this.enabled = false;
    this.target = 0;
    this.pressed = false;
    this.spin = 0;            // how far the thumb has turned the wheel, for the visual cue
    this.thumb = null;        // {x, y} in wheel units (-100..100) while the ring is held
    this.turner = null;       // {id, angle, x, y, at, moved, box}
    this.keys = { ArrowLeft: false, ArrowRight: false };
    this.held = 0;            // seconds an arrow has been down
    this.buttonId = null;

    // Any touch, anywhere, switches the game to the wheel.
    addEventListener('pointerdown', e => { hooks.gesture(); if (e.pointerType === 'touch') hooks.touch(); }, true);
    // Safari only lets audio start (or restart after a lock or app switch) from a finished tap or a click.
    for (const t of ['pointerup', 'touchend', 'click']) addEventListener(t, () => hooks.gesture(), { capture: true, passive: true });

    ring.addEventListener('pointerdown', e => this.ringDown(e));
    ring.addEventListener('pointermove', e => this.ringMove(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) ring.addEventListener(t, e => this.ringUp(e));

    button.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      this.buttonId = e.pointerId; button.classList.add('down');
      try { button.setPointerCapture(e.pointerId); } catch {}
      this.press();
    });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(t, e => { if (e.pointerId === this.buttonId) { this.buttonId = null; button.classList.remove('down'); } });
    button.addEventListener('click', e => { if (e.detail === 0) this.press(); });  // Enter or a screen reader

    canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.point(e); });
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { this.point(e); this.press(); } });

    addEventListener('keydown', e => this.key(e, true));
    addEventListener('keyup', e => this.key(e, false));
    addEventListener('blur', () => this.release());

    // Keep Safari from zooming, selecting, bouncing or opening menus.
    const stop = e => e.preventDefault();
    for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'selectstart', 'dblclick', 'dragstart']) addEventListener(t, stop, { passive: false });
    app.addEventListener('touchmove', e => { if (!e.target.closest?.('#screen')) e.preventDefault(); }, { passive: false });
    addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    // iOS still shows the loupe or zooms on a double tap unless the touch itself is cancelled.
    for (const el of [canvas, ring, button]) for (const t of ['touchstart', 'touchend']) el.addEventListener(t, e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  }

  reset(a) { this.target = a; this.pressed = false; this.release(); }
  release() {
    this.turner = null; this.thumb = null; this.held = 0;
    this.keys.ArrowLeft = this.keys.ArrowRight = false;
    this.buttonId = null; this.button.classList.remove('down');
  }
  setEnabled(on) { this.enabled = on; if (!on) { this.pressed = false; this.held = 0; } }
  press() { if (this.enabled) this.pressed = true; }
  takePress() { const p = this.pressed; this.pressed = false; return p; }

  read(e, box) {
    const R = box.width / 2, x = e.clientX - (box.left + R), y = e.clientY - (box.top + R);
    return { angle: Math.hypot(x, y) < R * DEAD ? null : Math.atan2(y, x), x: x / R * 100, y: y / R * 100 };
  }
  ringDown(e) {
    if (this.turner || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const box = this.ring.getBoundingClientRect(), p = this.read(e, box);
    try { this.ring.setPointerCapture(e.pointerId); } catch {}
    this.turner = { id: e.pointerId, angle: p.angle, x: e.clientX, y: e.clientY, at: performance.now(), moved: 0, box };
    this.thumb = p;
  }
  ringMove(e) {
    const t = this.turner;
    if (!t || e.pointerId !== t.id) return;
    e.preventDefault();
    const list = e.getCoalescedEvents?.() ?? [];
    for (const c of list.length ? list : [e]) {
      const p = this.read(c, t.box);
      if (p.angle !== null && t.angle !== null) {
        const d = wrap(p.angle - t.angle);
        this.spin += d;
        if (this.enabled) this.target += d * this.settings.gain;
      }
      t.angle = p.angle;
      t.moved = Math.max(t.moved, Math.hypot(c.clientX - t.x, c.clientY - t.y));
      this.thumb = p;
    }
  }
  ringUp(e) {
    const t = this.turner;
    if (!t || e.pointerId !== t.id) return;
    this.turner = null; this.thumb = null;
    if (e.type === 'pointerup' && t.moved < TAP_PX && performance.now() - t.at < TAP_MS && this.hooks.ready()) this.press();
  }

  point(e) {
    if (!this.enabled) return;
    const l = this.layout(), x = e.clientX - l.cx, y = e.clientY - l.cy;
    if (Math.hypot(x, y) < l.rim * 0.1) return;
    this.target += wrap(Math.atan2(y, x) - this.target);
  }

  key(e, down) {
    if (down) this.hooks.gesture();
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (down && (e.code === 'Escape' || e.code === 'KeyP')) { if (!e.repeat) this.hooks.pause(); e.preventDefault(); return; }
    if (!this.enabled) { if (!down && e.key in this.keys) this.keys[e.key] = false; return; }
    if (e.key in this.keys) { this.keys[e.key] = down; e.preventDefault(); if (down) this.hooks.keys(); }
    else if (e.code === 'Space') { e.preventDefault(); if (down && !e.repeat) { this.hooks.keys(); this.press(); } }
  }

  update(dt) {
    const dir = (this.keys.ArrowRight ? 1 : 0) - (this.keys.ArrowLeft ? 1 : 0);
    if (!dir || !this.enabled) { this.held = 0; return; }
    this.held += dt;
    this.target += dir * (3.2 + 6.8 * Math.min(1, this.held / 0.22)) * dt;
  }
}
