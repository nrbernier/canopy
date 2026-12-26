// Keyboard + mouse, touch (left thumb moves, right thumb looks, tap or button leaps), and gamepad.
export class Input {
  constructor(el) {
    this.keys = new Set(); this.dx = 0; this.dy = 0; this.jump = false; this.active = false; this.stick = null; this.lookT = null; this.touch = matchMedia('(pointer: coarse)').matches; this.el = el; this.sens = 1;
    const ui = this.ui = { stick: document.getElementById('stick'), nub: document.getElementById('nub'), leap: document.getElementById('leap') };
    addEventListener('keydown', e => { if (!this.active) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault(); if (e.code == 'Space' && !e.repeat) this.jump = true; this.keys.add(e.code); });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    this.drag = null;
    el.addEventListener('mousedown', e => { if (!this.active) return; if (document.pointerLockElement !== el) { try { const p = el.requestPointerLock?.(); p?.catch?.(() => {}); } catch {} this.drag = [e.clientX, e.clientY, performance.now(), 0]; } else this.jump = true; });
    addEventListener('mousemove', e => { if (!this.active) return; if (document.pointerLockElement === el) { this.dx += e.movementX; this.dy += e.movementY; } else if (this.drag && e.buttons) { const x = e.clientX - this.drag[0], y = e.clientY - this.drag[1]; this.dx += x * 1.6; this.dy += y * 1.6; this.drag[0] = e.clientX; this.drag[1] = e.clientY; } });
    addEventListener('mouseup', () => this.drag = null);
    const R = 56, place = (t) => { const s = this.stick; let x = t.clientX - s.x, y = t.clientY - s.y, l = Math.hypot(x, y); if (l > R * 1.35) { s.x += x * (1 - R * 1.35 / l); s.y += y * (1 - R * 1.35 / l); x *= R * 1.35 / l; y *= R * 1.35 / l; l = R * 1.35; } s.dx = x / R; s.dy = y / R; ui.stick.style.transform = `translate(${s.x}px,${s.y}px)`; ui.nub.style.transform = `translate(${x}px,${y}px)`; };
    // Phones sometimes swallow the end of a touch (a system swipe, a call): forget fingers that are no longer there, or the stick stays taken.
    const lifted = (e) => { const on = (id) => [...e.touches].some(t => t.identifier === id); if (this.stick && !on(this.stick.id)) { this.stick = null; ui.stick.classList.remove('on'); } if (this.lookT && !on(this.lookT.id)) this.lookT = null; };
    this.release = () => { this.stick = this.lookT = this.drag = null; ui.stick.classList.remove('on'); this.keys.clear(); this.dx = this.dy = 0; this.jump = false; };
    addEventListener('blur', this.release); addEventListener('pagehide', this.release); document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });
    el.addEventListener('touchstart', e => { if (!this.active) return; e.preventDefault(); this.touch = true; lifted(e); for (const t of e.changedTouches) { if (t.clientX < innerWidth * .45 && !this.stick) { this.stick = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 }; ui.stick.classList.add('on'); place(t); } else if (!this.lookT) this.lookT = { id: t.identifier, x: t.clientX, y: t.clientY, t: performance.now(), m: 0 }; } }, { passive: false });
    el.addEventListener('touchmove', e => { if (!this.active) return; e.preventDefault(); lifted(e); for (const t of e.changedTouches) { if (this.stick?.id === t.identifier) place(t); else if (this.lookT?.id === t.identifier) { const l = this.lookT, x = t.clientX - l.x, y = t.clientY - l.y; l.m += Math.hypot(x, y); this.dx += x * 2.6; this.dy += y * 2.6; l.x = t.clientX; l.y = t.clientY; } } }, { passive: false });
    const end = e => { for (const t of e.changedTouches) { if (this.stick?.id === t.identifier) { this.stick = null; ui.stick.classList.remove('on'); } else if (this.lookT?.id === t.identifier) { if (performance.now() - this.lookT.t < 230 && this.lookT.m < 9) this.jump = true; this.lookT = null; } } };
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    ui.leap.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); this.jump = true; }, { passive: false }); ui.leap.addEventListener('mousedown', e => { e.preventDefault(); this.jump = true; });
  }
  read(dt) {
    const k = (...a) => a.some(c => this.keys.has(c)) ? 1 : 0; let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), y = k('KeyW', 'KeyZ', 'ArrowUp') - k('KeyS', 'ArrowDown'), run = !!k('ShiftLeft', 'ShiftRight'); if (this.keys.has('KeyQ')) x -= 1;
    if (this.stick) { x += this.stick.dx; y -= this.stick.dy; const l = Math.hypot(this.stick.dx, this.stick.dy); if (l > 1.12) run = true; if (l < .14) { x = y = 0; } }
    let yaw = this.dx * .0023 * this.sens, pitch = -this.dy * .0021 * this.sens, jump = this.jump; this.dx = this.dy = 0; this.jump = false;
    const g = navigator.getGamepads?.()?.[0]; if (g) { const z = v => Math.abs(v) < .14 ? 0 : v; x += z(g.axes[0]); y -= z(g.axes[1]); yaw += z(g.axes[2]) * 2.6 * dt; pitch -= z(g.axes[3]) * 2.1 * dt; if (g.buttons[0]?.pressed && !this.gj) jump = true; this.gj = g.buttons[0]?.pressed; run ||= g.buttons[7]?.pressed || g.buttons[10]?.pressed; }
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } return { x, y, yaw, pitch, run, jump };
  }
}
