import { Field, WATER, shore } from './field.js';
import { plant, inhabit } from './trees.js';
import { WTEX, layout, sculpt, cut, pack, astray } from './woodmesh.js';
import { Renderer } from './render.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { Paws } from './paws.js';
import { Birds } from './birds.js';
import { Insects } from './insects.js';
import { TIERS, pickTier, save } from './quality.js';
import { clamp, lerp, noise3 } from './math.js';

const $ = (id) => document.getElementById(id), canvas = $('c'), tier = pickTier(), q = { ...TIERS[tier] }, test = new URLSearchParams(location.search).has('test');
const breathe = () => new Promise(r => setTimeout(r, 0)), prog = { tex: 0, bark: 0, light: 0 };
const show = (t) => { const p = prog.tex * .4 + prog.bark * .5 + prog.light * .1; $('fill').style.transform = `scaleX(${p})`; if (t) $('stage').textContent = t; };

// Bark is sculpted by a few workers side by side; if workers are unavailable, do it here.
async function sculptAll(F, field) {
  const total = layout(F), H = Math.ceil(total / WTEX), pos = new Float32Array(WTEX * H * 4), nor = new Float32Array(WTEX * H * 4), n = clamp((navigator.hardwareConcurrency || 4) - 1, 1, 4), done = Array(n).fill(0);
  const wood = pack(F), job = (i) => new Promise((ok, no) => {
    const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); let quiet = 0; const end = (f, x) => { clearTimeout(quiet); w.terminate(); f(x); }, alive = () => { clearTimeout(quiet); quiet = setTimeout(end, 25000, no, new Error('worker silent')); }; alive();
    w.onerror = (e) => { e.preventDefault?.(); end(no, new Error('worker: ' + (e.message || 'could not start'))); };
    w.onmessage = ({ data: d }) => { alive(); if (d.pos) { if (d.total !== total) return end(no, new Error('worker: another forest')); pos.set(d.pos, d.a * 4); nor.set(d.nor, d.a * 4); done[i] = 1; end(ok); } else done[i] = d.p; prog.bark = done.reduce((a, b) => a + b, 0) / n; show(); };
    w.postMessage({ i, n, wood, h: field.h, holes: field.holes });
  });
  for (const r of await Promise.allSettled(done.map((_, i) => job(i)))) if (r.reason) console.warn(r.reason.message);
  // whatever did not arrive, or lies away from its branch, is made here
  const gap = astray(F, pos); if (gap) {
    console.warn('sculpting branches ' + gap + ' here'); const at = field.at; field.at = undefined;
    for (let i = gap[0]; i < gap[1]; i += 300) { const to = Math.min(gap[1], i + 300); sculpt(F, field, i, to, pos, nor, 0); prog.bark = (i - gap[0]) / (gap[1] - gap[0]); show(); await breathe(); }
    field.at = at;
  }
  prog.bark = 1; return cut(F, pos, nor, total);
}

async function boot() {
  const T0 = performance.now(), log = (s) => console.log('[' + (performance.now() - T0 | 0) + 'ms] ' + s);
  const R = new Renderer(canvas, q), field = new Field(); show('Gathering leaves'); await breathe();
  const tex = R.loadTextures(p => { prog.tex = p; show(); }), F = plant(field); field.setBranches(F.branches); inhabit(F, field); log('forest grown'); show('Growing bark'); await breathe();
  const W = await sculptAll(F, field); log('wood ' + W.total); await tex; log('textures'); show('Letting the light in'); await breathe();
  R.build(F, field, W); log('built'); prog.light = .3; show(); await breathe(); await R.bakeLight(breathe); log('light'); prog.light = .6; show(); await breathe(); await R.bakePhotos(breathe); R.bakePano(); log('photos'); prog.light = 1; show(); await breathe();

  const fit = () => { const d = Math.min(devicePixelRatio || 1, 2.5); let w = Math.max(320, innerWidth) * d, h = Math.max(320, innerHeight) * d; const k = Math.min(1, Math.sqrt(q.maxPx / (w * h))); R.resize(Math.round(w * k), Math.round(h * k), scale); };
  let scale = q.scale, time = 0; fit(); addEventListener('resize', fit);

  // wind on the CPU, identical to the shader's, so the eye sways with the branch it sits on
  const wind = (P, flex) => { const t = time, g = R.u.uGust.value * (.5 + .5 * Math.sin(P[0] * .11 + P[2] * .07 - t * .5)), k = (g + .12) * flex * flex * .075; return [(.35 + .6 * Math.sin(t * 1.1 + P[0] * .35 + P[1] * .2) + .22 * Math.sin(t * 2.6 + P[2] * 1.3)) * k, (.3 * Math.sin(t * 1.6 + P[2] * .5 + P[0] * .3) + .176 * Math.sin(t * 3 + P[0] * 1.1 + P[2])) * k, (.18 + .6 * Math.cos(t * .9 + P[2] * .35 + P[1] * .15) + .22 * Math.cos(t * 2.2 + P[0] * 1.2)) * k]; };
  const P = new Player(field), input = new Input(canvas), S = new Sound(), home = () => { P.place([-7, field.ground(-7, 13) + .1, 13], [4, 0, -10], .1); };
  home(); const st = window.claude?.hot?.data; if (st?.p) { P.place(st.p, st.f, st.a || 0); } window.claude?.hot?.snapshot?.(() => ({ p: P.p, f: P.fwd, a: P.pitch }));
  let leafy = 0; P.on = { step: (r, b, v) => { S.step(r, b, v); if (Math.random() < leafy * .5) S.rustle(.12 + leafy * .2); }, leap: (f) => S.leap(f), land: (...a) => { S.land(...a); navigator.vibrate?.(9); }, splash: (p, v) => { S.splash(p, v); R.ripple(p[0], p[2], Math.min(.55, .12 + v * .05), time); navigator.vibrate?.(16); }, stroke: (p, v) => { S.stroke(v); R.ripple(p[0], p[2], .05 + .07 * v, time); } };

  const paws = new Paws(R, field, q.fur, F), birds = new Birds(R, F, field, S), insects = new Insects(R, F, field, S);

  P.lift = (b, r) => b >= 0 ? paws.bark(b, r) : paws.lump(P.p);   // the eye rides on what is seen: ridges of old bark, lumps of the forest floor

  // place names, as on the little labels in a botanical garden
  let label = '', labelT = 0; const heroes = F.trees.filter(t => t.key != 'floor' && t.key != 'sticks' && t.key != 'perch');
  const naming = (dt) => { labelT -= dt; if (labelT > 0) return; labelT = .5; const b = P.branch >= 0 && !P.air ? F.branches[P.branch] : null, t = b && (P.copy ? F.trees[P.copy.tree] : F.trees[b.tree]), n = t && heroes.includes(t) ? t.name : ''; if (n && n != label) { label = n; $('place').textContent = n; $('place').classList.remove('on'); void $('place').offsetWidth; $('place').classList.add('on'); } };

  // The lake: waves lap where the shore is nearest, and now and then a fish rises.
  let rise = 9; const water = () => { const a = Math.atan2(P.p[2], P.p[0]), r = shore(a), d = Math.hypot(r - Math.hypot(P.p[0], P.p[2]), P.p[1] - WATER); if (d < 14) S.lap([Math.cos(a) * r, WATER, Math.sin(a) * r], d); if (time > rise) { rise = time + 8 + Math.random() * 22; const b = a + (Math.random() - .5) * 1.6, q = shore(b) + 4 + Math.random() * 16; R.ripple(Math.cos(b) * q, Math.sin(b) * q, .16 + Math.random() * .16, time); if (d < 25) S.plop([Math.cos(b) * q, WATER, Math.sin(b) * q]); } };

  // Keep the frame rate up by trading resolution first, then reach of fine detail.
  let acc = 0, cnt = 0, hold = 0, ceil = 1, worst = 0, ease = 0; const L = R.live, base = { ...L };
  const adapt = (ms) => { if (ms > 250) return; acc += ms; if (++cnt < 40) return; const a = acc / cnt; acc = cnt = 0; hold--; const floor = q.scale * .62;
    if (a > 20.5) { if (scale > floor + .01) { scale = Math.max(floor, scale * (a > 30 ? .82 : .91)); R.setScale(scale); ceil = Math.min(ceil, scale * 1.06); hold = 8; } else if (ease < 1) { ease = Math.min(1, ease + .34); detail(); hold = 8; } }
    else if (a < 17.6 && hold < 0) { if (ease > 0) { ease = Math.max(0, ease - .34); detail(); } else if (scale < Math.min(q.scale, ceil)) { scale = Math.min(q.scale, ceil, scale * 1.07); R.setScale(scale); } hold = 10; } };
  const detail = () => { const k = 1 - ease * .5; L.near = base.near * k; L.leaf0 = base.leaf0 * k; L.leaf1 = base.leaf1 * k; L.thinLeaf = base.thinLeaf * k; L.thin = base.thin * (1 + ease * .8); R.m.half.uniforms.uSteps.value = Math.round(q.shafts * (1 - ease * .4)); R.m.half.uniforms.uAO.value = Math.round(q.ao * (1 - ease * .4)); };

  let last = 0, playing = false, fade = 0, stopped = false; const dot = $('aim');
  // Sit still with a bird ahead and the eyes settle on it: the view narrows by a third, slowly, and lets go at the first step.
  let still = 0, focus = 0; const gaze = (dt, inp, v) => { still = P.speed < .12 && !P.air && !P.swim && !inp.x && !inp.y && Math.abs(inp.yaw) + Math.abs(inp.pitch) < .02 ? still + dt : 0; const on = still > .9 && P.motion > 0 && birds.watched(v); focus += ((on ? 1 : 0) - focus) * (1 - Math.exp(-dt * (on ? .9 : still > 0 ? .7 : 2.6))); if (focus > .001) v.fov = 2 * Math.atan(Math.tan(v.fov / 2) / (1 + .55 * focus)); };
  const step = (dt, inp) => {
    inp.yaw /= 1 + .55 * focus; inp.pitch /= 1 + .55 * focus;
    time += dt; const u = R.u; u.uGust.value = clamp(.42 + .5 * noise3(time * .055, 3.3, 0) + .22 * noise3(time * .21, 8.1, 0), .12, 1);
    if (inp.jump) P.leap(); P.update(dt, inp, wind); lens(P.view); gaze(dt, inp, P.view); paws.update(dt, P); birds.update(dt, P, time, wind); insects.update(dt, P, time); if (!birds.bound && S.birds.length) birds.bind(); u.uBodyOn.value = 1; u.uShake.value.set(P.p[0], P.p[1], P.p[2], P.x); u.uStand.value.set(P.n[0], P.n[1], P.n[2], P.air || P.swim ? 0 : 1); leafy += (clamp((R.nearLeaves || 0) / 60, 0, 1) - leafy) * (1 - Math.exp(-dt * 4)); S.update(dt, P.view, u.uGust.value, leafy, P.speed); naming(dt); water();
  };
  const frame = (t) => { if (stopped) return; requestAnimationFrame(frame); const ms = t - last; last = t; const dt = clamp(ms / 1000, .001, .05); if (document.hidden) return; adapt(ms);
    const inp = playing ? input.read(dt) : { x: 0, y: 0, yaw: Math.sin(time * .16) * .0005, pitch: 0 }; step(dt, inp); fade += ((playing ? 1 : .82) - fade) * (1 - Math.exp(-dt * 1.4)); R.m.fin.uniforms.uFade.value = fade; R.render(P.view, dt, time);
    dot.className = playing ? P.air ? 'air' : P.aim ? 'reach' : 'idle' : ''; };

  // tall phone screens need a wider lens
  const lens = (v) => { const a = R.outW / R.outH; if (a < 1.1) v.fov = clamp(2 * Math.atan(Math.tan(v.fov * .5) * .72 / a), v.fov, 1.66); };
  const g = window.game = { lens, paws, birds, insects, R, field, F, W, P, S, input, wind, step, home, get time() { return time; }, get focus() { return focus; } };
  if (test) (await import('./debug.js')).install(g, canvas);
  // compile every shader before the curtain rises
  lens(P.view); R.render(P.view, .016, 0); await breathe(); for (let i = 1; i < 4; i++) { R.render(P.view, .5, i * .016); await breathe(); }
  document.body.classList.add('ready'); $('go').disabled = false; window.ready = true; log('ready');
  if (!test) requestAnimationFrame(t => { last = t; frame(t); });

  const enter = () => { playing = true; input.active = true; document.body.classList.add('play'); if (input.touch) document.body.classList.add('touch'); S.start(F, field); try { if (!input.touch) { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } } catch {} canvas.focus?.(); };
  $('go').addEventListener('click', enter); addEventListener('keydown', e => { if (!playing && e.code == 'Enter') enter(); });
  const panel = (on) => { document.body.classList.toggle('menu', on); input.active = playing && !on; if (on) input.release(); if (on) document.exitPointerLock?.(); $('gear').setAttribute('aria-expanded', on); };
  $('gear').addEventListener('click', () => panel(!document.body.classList.contains('menu'))); $('close').addEventListener('click', () => panel(false)); addEventListener('keydown', e => { if (e.code == 'KeyM' && playing) sound(); });
  const sound = () => { S.set(!S.on); $('snd').setAttribute('aria-pressed', S.on); $('snd').textContent = S.on ? 'On' : 'Off'; }; $('snd').addEventListener('click', sound);
  $('sens').addEventListener('input', e => { input.sens = +e.target.value; save('sens', input.sens); }); input.sens = +(save('sens') || 1); $('sens').value = input.sens;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches; P.motion = +(save('motion') ?? (calm ? 0 : .7)); $('mot').value = P.motion; $('mot').addEventListener('input', e => { P.motion = +e.target.value; save('motion', P.motion); });
  const front = (on) => { paws.show(on); $('pawb').setAttribute('aria-pressed', on); $('pawb').textContent = on ? 'On' : 'Off'; }; if (save('paws') === 'off') front(false); $('pawb').addEventListener('click', () => { const on = $('pawb').getAttribute('aria-pressed') != 'true'; front(on); save('paws', on ? 'on' : 'off'); });
  document.querySelectorAll('[data-q]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.q == tier); b.addEventListener('click', () => { save('tier', b.dataset.q); location.reload(); }); });
  $('back').addEventListener('click', () => { home(); R.reset = 1; panel(false); });
  document.addEventListener('visibilitychange', () => { if (S.ctx) document.hidden ? S.ctx.suspend() : S.ctx.resume(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stopped = true; fail('The graphics memory was reclaimed by the system. Reload to come back, or pick a lower detail.'); });
}
const fail = (m) => { document.body.classList.add('failed'); $('stage').textContent = m; };
boot().catch(e => { console.error(e); window.failed = String(e.stack || e); fail(/WebGL|colour buffers/.test(e.message) ? 'This browser cannot run the forest: it needs WebGL 2 graphics. (' + e.message + ')' : 'Something went wrong while growing the forest: ' + e.message); });
