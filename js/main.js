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
import { TIERS, trim, pickTier, save } from './quality.js';
import { Flow, Weather } from './flow.js';
import { Tracks } from './tracks.js';
import { clamp, lerp, noise3 } from './math.js';
import { moment, today, seasonOf, dateOf, sunTimes, sunAt, phrase, falls, DAYS, MONTHS, MORNING } from './almanac.js';

const $ = (id) => document.getElementById(id), canvas = $('c'), tier = pickTier(), q = trim({ ...TIERS[tier] }), test = new URLSearchParams(location.search).has('test');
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
  // the season, the hour and the sky as they were left; or, if so chosen, the date and hour outside
  const flow = new Flow(R), when = { season: 'summer', hour: MORNING, pace: 'day', sky: 'auto' }; try { const w = JSON.parse(save('when') || '{}'); if (DAYS[w.season]) when.season = w.season; if (w.hour >= 0 && w.hour < 24) when.hour = +w.hour; if (w.live) when.pace = 'live'; if (['still', 'day', 'live'].includes(w.pace)) when.pace = w.pace; if (['auto', 'fair', 'grey', 'fog', 'wet'].includes(w.sky)) when.sky = w.sky; } catch {}
  if (test) when.pace = 'still', when.sky = 'fair'; const date = () => when.pace == 'live' ? today().day : DAYS[when.season], which = () => { flow.pace = when.pace; flow.W.jump(date()); return flow.at(date(), when.pace == 'live' ? today().hour : when.hour); }; flow.W.choose(when.sky, date());
  const first = which(); R.setMoment(first); flow.begin(first); R.build(F, field, W); log('built'); prog.light = .3; show(); await breathe(); await R.bakeLight(breathe); log('light'); prog.light = .6; show(); await breathe(); await R.bakePhotos(breathe); R.bakePano(); log('photos'); prog.light = 1; show(); await breathe();

  const fit = () => { const d = Math.min(devicePixelRatio || 1, 2.5); let w = Math.max(320, innerWidth) * d, h = Math.max(320, innerHeight) * d; const k = Math.min(1, Math.sqrt(q.maxPx / (w * h))); R.resize(Math.round(w * k), Math.round(h * k), scale); };
  let scale = q.scale, time = 0; fit(); addEventListener('resize', fit);

  // wind on the CPU, identical to the shader's, so the eye sways with the branch it sits on
  const wind = (P, flex) => { const t = time, g = R.u.uGust.value * (.5 + .5 * Math.sin(P[0] * .11 + P[2] * .07 - t * .5)), k = (g + .12) * flex * flex * .075; return [(.35 + .6 * Math.sin(t * 1.1 + P[0] * .35 + P[1] * .2) + .22 * Math.sin(t * 2.6 + P[2] * 1.3)) * k, (.3 * Math.sin(t * 1.6 + P[2] * .5 + P[0] * .3) + .176 * Math.sin(t * 3 + P[0] * 1.1 + P[2])) * k, (.18 + .6 * Math.cos(t * .9 + P[2] * .35 + P[1] * .15) + .22 * Math.cos(t * 2.2 + P[0] * 1.2)) * k]; };
  const P = new Player(field), input = new Input(canvas), S = new Sound(), home = () => { P.place([-7, field.ground(-7, 13) + .1, 13], [4, 0, -10], .1); };
  home(); const st = window.claude?.hot?.data; if (st?.p) { P.place(st.p, st.f, st.a || 0); } window.claude?.hot?.snapshot?.(() => ({ p: P.p, f: P.fwd, a: P.pitch }));
  let leafy = 0; P.on = { step: (r, b, v) => { S.step(r, b, v); if (Math.random() < leafy * .5) S.rustle(.12 + leafy * .2); }, leap: (f) => S.leap(f), land: (...a) => { tracks.landed(a[0]); S.land(...a); navigator.vibrate?.(9); }, splash: (p, v) => { S.splash(p, v); R.ripple(p[0], p[2], Math.min(.55, .12 + v * .05), time); navigator.vibrate?.(16); }, stroke: (p, v) => { S.stroke(v); R.ripple(p[0], p[2], .05 + .07 * v, time); } };

  const paws = new Paws(R, field, q.fur, F), tracks = new Tracks(R, field, paws, q.tracks), birds = new Birds(R, F, field, S), insects = new Insects(R, F, field, S);

  const nature = (M) => { S.season(M); birds.season(M); insects.season(M); }; nature(R.now);

  P.lift = (b, r) => b >= 0 ? paws.bark(b, r) : paws.lump(P.p);   // the eye rides on what is seen: ridges of old bark, lumps of the forest floor

  // place names, as on the little labels in a botanical garden
  let label = '', labelT = 0; const heroes = F.trees.filter(t => t.key != 'floor' && t.key != 'sticks' && t.key != 'perch');
  const naming = (dt) => { labelT -= dt; if (labelT > 0) return; labelT = .5; const b = P.branch >= 0 && !P.air ? F.branches[P.branch] : null, t = b && (P.copy ? F.trees[P.copy.tree] : F.trees[b.tree]), n = t && heroes.includes(t) ? t.name : ''; if (n && n != label) { label = n; $('place').textContent = n; $('place').classList.remove('on'); void $('place').offsetWidth; $('place').classList.add('on'); } };

  // The lake: waves lap where the shore is nearest, and now and then a fish rises.
  let rise = 9; const water = () => { const a = Math.atan2(P.p[2], P.p[0]), r = shore(a), d = Math.hypot(r - Math.hypot(P.p[0], P.p[2]), P.p[1] - WATER); if (d < 14) S.lap([Math.cos(a) * r, WATER, Math.sin(a) * r], d); if (time > rise) { rise = time + 8 + Math.random() * 22; const b = a + (Math.random() - .5) * 1.6, q = shore(b) + 4 + Math.random() * 16; R.ripple(Math.cos(b) * q, Math.sin(b) * q, .16 + Math.random() * .16, time); if (d < 25) S.plop([Math.cos(b) * q, WATER, Math.sin(b) * q]); } };

  // Keep the frame rate up by trading resolution first, then reach of fine detail.
  let acc = 0, cnt = 0, hold = 0, ceil = 1, worst = 0, ease = 0; const L = R.live, base = { ...L };
  // A screen shows a frame at each of its beats or not at all, so a device that just misses sixty a second stumbles between sixty and thirty,
  // and fewer pixels hardly help. If two steps down have not brought it to sixty, every second beat is left out: thirty, even, sharp and cool.
  // 'auto' finds out by itself and remembers; 30 and 60 are the player's own choice.
  let pace = ['30', '60'].includes(save('fps')) ? save('fps') : 'auto', half = pace == '30' || pace == 'auto' && save('half') === tier, beat = 1000 / (half ? 30 : 60), low = 0;
  const halve = (on) => { half = on; beat = 1000 / (on ? 30 : 60); scale = q.scale; ease = 0; ceil = 1; low = acc = cnt = 0; hold = 6; R.setScale(scale); detail(); };
  const adapt = (ms) => { if (ms > 250) return; acc += ms; if (++cnt < 40) return; const a = acc / cnt; acc = cnt = 0; hold--; const floor = q.scale * .62;
    if (a > beat * (half ? 1.12 : 1.23)) { if (!half && pace == 'auto' && ++low > 2) { halve(true); listen = []; return; } if (scale > floor + .01) { scale = Math.max(floor, scale * (a > beat * 1.8 ? .82 : .91)); R.setScale(scale); ceil = Math.min(ceil, scale * 1.06); hold = 8; } else if (ease < 1) { ease = Math.min(1, ease + .34); detail(); hold = 8; } }
    else { low = Math.max(0, low - .25); if (a < beat * 1.056 && hold < 0) { if (ease > 0) { ease = Math.max(0, ease - .34); detail(); } else if (scale < Math.min(q.scale, ceil *= 1.02)) { scale = Math.min(q.scale, ceil, scale * 1.07); R.setScale(scale); } hold = 10; } } };
  // Leaves out beats. A screen that itself keeps to thirty, to save power, says nothing about the device: that is not remembered, and when the game comes back into view
  // we look again. To tell, a few beats pass without drawing, a tenth of a second or two.
  let saver = false, listen = null; const due = (tick, since) => {
    if (listen) { listen.push(tick); if (listen.length < 9) return false; const m = listen.slice(1).sort((a, b) => a - b)[4]; listen = null; cnt = 0; acc = beat - since; if (m > 28) saver = true; else if (m < 22) { if (saver) { saver = false; halve(false); } else save('half', tier); } return true; }
    return !half || since > 1000 / 30 - 6; };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && half && saver && pace == 'auto') listen = []; });
  const detail = () => { const k = 1 - ease * .5; L.near = base.near * k; L.leaf0 = base.leaf0 * k; L.leaf1 = base.leaf1 * k; L.thinLeaf = base.thinLeaf * k; L.thin = base.thin * (1 + ease * .8); R.m.half.uniforms.uSteps.value = Math.round(q.shafts * (1 - ease * .4)); R.m.half.uniforms.uAO.value = Math.round(q.ao * (1 - ease * .4)); };

  let trial = false, loaded = 0, beatAt = 0, last = 0, playing = false, fade = 0, stopped = false; const dot = $('aim');
  // Sit still with a bird ahead and the eyes settle on it: the view narrows by a third, slowly, and lets go at the first step.
  let still = 0, focus = 0; const gaze = (dt, inp, v) => { still = P.speed < .12 && !P.air && !P.swim && !inp.x && !inp.y && Math.abs(inp.yaw) + Math.abs(inp.pitch) < .02 ? still + dt : 0; const on = still > .9 && P.motion > 0 && birds.watched(v); focus += ((on ? 1 : 0) - focus) * (1 - Math.exp(-dt * (on ? .9 : still > 0 ? .7 : 2.6))); if (focus > .001) v.fov = 2 * Math.atan(Math.tan(v.fov / 2) / (1 + .55 * focus)); };
  // To another hour or season: eyes close, the light of the whole forest is made again, eyes open.
  let lid = 1, open = 1, asleep = false, next = null, busy = false; const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const doze = async (M) => {
    next = M; if (busy) return; busy = true; const T = performance.now();
    try { while (next) { const M = next; next = null; $('doze').textContent = `${M.season[0].toUpperCase() + M.season.slice(1)}, ${phrase(M.day, M.hour).toLowerCase()}`; document.body.classList.add('doze'); open = 0; await wait(test ? 0 : lid > .02 ? 950 : 60); lid = 0; asleep = true; await breathe(); if (M.day !== R.now.day) tracks.clear(); await R.dress(M, breathe); flow.begin(M); nature(M); birds.update(.016, P, time, wind); for (let i = 0; i < 3; i++) { R.m.fin.uniforms.uFade.value = 0; lens(P.view); R.render(P.view, .5, time); await breathe(); } R.reset = 1; } }
    finally { asleep = busy = false; open = 1; acc = cnt = 0; document.body.classList.remove('doze'); log('dozed ' + (performance.now() - T | 0)); }
  };
  let lean = [0, 0, 0], seat = -1;
  const step = (dt, inp) => {
    inp.yaw /= 1 + .55 * focus; inp.pitch /= 1 + .55 * focus;
    time += dt; const u = R.u; u.uGust.value = clamp((.42 + .5 * noise3(time * .055, 3.3, 0) + .22 * noise3(time * .21, 8.1, 0)) * R.now.weather.wind, .10, 1);
    if (inp.jump) P.leap(); P.update(dt, inp, wind); lens(P.view); gaze(dt, inp, P.view); paws.update(dt, P); tracks.update(dt, P, R.now.weather.flakes / (flow.pace == 'live' ? 3600 : 200)); birds.update(dt, P, time, wind); insects.update(dt, P, time); if (!birds.bound && S.birds.length) birds.bind(); u.uBodyOn.value = 1; u.uShake.value.set(P.p[0], P.p[1], P.p[2], P.x); u.uSway.value.set(...(P.air || P.swim || P.branch !== seat ? [0, 0, 0] : P.sway.map((x, i) => x - lean[i]))); lean = P.sway; seat = P.branch; u.uStand.value.set(P.n[0], P.n[1], P.n[2], P.air || P.swim ? 0 : 1); leafy += (clamp((R.nearLeaves || 0) / 60, 0, 1) - leafy) * (1 - Math.exp(-dt * 4)); S.update(dt, P.view, u.uGust.value, leafy, P.speed); naming(dt); water();
  };
  // Time and weather go on, a sliver of work each frame.
  let tock = 0, kept = 0; const passing = (dt) => { if (busy) return; flow.update(dt); tock += dt; if (tock < .5) return; birds.hour(R.now); insects.hour(R.now, tock); S.hour(R.now); kept += tock; tock = 0; if (when.pace == 'day') when.hour = flow.hour; if (kept > 15) { kept = 0; if (!test && when.pace == 'day') save('when', JSON.stringify(when)); } if (document.body.classList.contains('sky') && !held) sheet(); };
  const frame = (t) => { if (stopped) return; requestAnimationFrame(frame); const tick = t - beatAt; beatAt = t; if (!trial && !asleep && !document.hidden && !due(tick, t - last)) return; const ms = t - last; last = t; const dt = clamp(ms / 1000, .001, .05); if (document.hidden || trial) return; if (asleep) { if (playing) input.read(dt); return; } adapt(ms);
    const inp = playing ? input.read(dt) : { x: 0, y: 0, yaw: Math.sin(time * .16) * .0005, pitch: 0 }; step(dt, inp); if (!stopped) passing(dt); fade += ((playing ? 1 : .82) - fade) * (1 - Math.exp(-dt * 1.4)); lid += (open - lid) * (1 - Math.exp(-dt * (open ? 1.9 : 5.5))); R.m.fin.uniforms.uFade.value = fade * lid; R.render(P.view, dt, time);
    dot.className = playing ? P.air ? 'air' : P.aim ? 'reach' : 'idle' : ''; };

  // tall phone screens need a wider lens
  const lens = (v) => { const a = R.outW / R.outH; if (a < 1.1) v.fov = clamp(2 * Math.atan(Math.tan(v.fov * .5) * .72 / a), v.fov, 1.66); };
  const g = window.game = { lens, paws, tracks, birds, insects, R, field, F, W, P, S, input, wind, step, home, doze, flow, passing, moment, DAYS, get time() { return time; }, get focus() { return focus; } };
  if (test) (await import('./debug.js')).install(g, canvas);
  // compile every shader before the curtain rises
  lens(P.view); R.render(P.view, .016, 0); await breathe(); for (let i = 1; i < 4; i++) { R.render(P.view, .5, i * .016); await breathe(); }
  document.body.classList.add('ready'); $('go').disabled = false; window.ready = true; loaded = performance.now() - T0; log('ready');
  if (!test) requestAnimationFrame(t => { last = t; frame(t); });

  const enter = () => { playing = true; input.active = true; document.body.classList.add('play'); if (input.touch) document.body.classList.add('touch'); S.start(F, field); try { if (!input.touch) { const p = canvas.requestPointerLock?.(); p?.catch?.(() => {}); } } catch {} canvas.focus?.(); };
  $('go').addEventListener('click', enter); addEventListener('keydown', e => { if (!playing && e.code == 'Enter') enter(); });
  const panel = (on) => { sky(false); document.body.classList.toggle('menu', on); input.active = playing && !on; if (on) input.release(); if (on) document.exitPointerLock?.(); $('gear').setAttribute('aria-expanded', on); };
  $('gear').addEventListener('click', () => panel(!document.body.classList.contains('menu'))); $('close').addEventListener('click', () => panel(false)); addEventListener('keydown', e => { if (e.code == 'KeyM' && playing) sound(); });
  // ---- season, time and weather
  let held = false; const hhmm = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60) % 24}:${String(m % 60).padStart(2, '0')}`; }, sheet = () => {
    const live = when.pace == 'live', M = live ? today() : { day: DAYS[when.season], hour: when.hour }, [a, b] = sunTimes(M.day), [d, m] = dateOf(M.day), s = seasonOf(M.day), press = (q, k, v) => document.querySelectorAll(`[data-${q}]`).forEach(x => x.setAttribute('aria-pressed', x.dataset[k] == v));
    press('season', 'season', live ? s : when.season); press('pace', 'pace', when.pace); press('sky', 'sky', when.sky); if (!held) $('hour').value = M.hour; $('hour').disabled = live;
    $('hourt').textContent = `${phrase(M.day, M.hour)}, ${hhmm(M.hour)}`; $('dayt').textContent = `${live ? 'Today' : `${d} ${MONTHS[m]}`}. Sun up ${hhmm(a)}, down ${hhmm(b)}.`; $('hour').setAttribute('aria-valuetext', $('hourt').textContent); $('wet').textContent = falls(M.day) == 'snow' ? 'Snow' : 'Rain';
    if (sheet.day !== M.day) { sheet.day = M.day; const col = (h) => { const e = sunAt(M.day, h)[0] * 57.3; return e < -8 ? '#1b2740' : e < -2 ? '#4a4f78' : e < 5 ? '#d98a52' : e < 14 ? '#d9c084' : '#8fb7d6'; }; $('hour').style.setProperty('--day', `linear-gradient(90deg,${Array.from({ length: 49 }, (_, i) => `${col(i / 2)} ${(i / 48 * 100).toFixed(1)}%`).join(',')})`); }
  };
  let later = 0; const change = (ms) => { sheet(); save('when', JSON.stringify(when)); clearTimeout(later); later = setTimeout(() => { held = false; doze(which()); }, ms); }, each = (k, f) => document.querySelectorAll(`[data-${k}]`).forEach(x => x.addEventListener('click', () => f(x.dataset[k])));
  const sky = (on) => { if (on) { panel(false); sheet(); document.exitPointerLock?.(); } document.body.classList.toggle('sky', on); input.active = playing && !on; if (on) input.release(); $('when').setAttribute('aria-expanded', on); };
  $('when').addEventListener('click', () => sky(!document.body.classList.contains('sky'))); $('skyx').addEventListener('click', () => sky(false));
  each('season', (s) => { if (when.pace == 'live') { when.pace = 'day'; when.hour = today().hour; } when.season = s; change(250); });
  $('hour').addEventListener('input', e => { held = true; when.hour = +e.target.value; change(900); });
  // only a jump in time needs closed eyes; a new pace or other weather comes about by itself
  each('pace', (p) => { const was = when.pace; if (p == was) return; if (was == 'live') { const n = today(); when.season = seasonOf(n.day); when.hour = n.hour; } when.pace = p; if (p == 'live' || was == 'live') change(250); else { flow.pace = p; when.hour = flow.hour; sheet(); save('when', JSON.stringify(when)); } });
  each('sky', (k) => { when.sky = k; flow.W.choose(k, R.now.day); sheet(); save('when', JSON.stringify(when)); }); sheet();
  // back after a while, with the hour outside: the light has moved on
  document.addEventListener('visibilitychange', () => { if (document.hidden || when.pace != 'live' || busy) return; const n = today(), o = R.now; if (n.day != o.day || Math.abs(n.hour - o.hour) > .4) doze(which()); });
  const sound = () => { S.set(!S.on); $('snd').setAttribute('aria-pressed', S.on); $('snd').textContent = S.on ? 'On' : 'Off'; }; $('snd').addEventListener('click', sound);
  $('sens').addEventListener('input', e => { input.sens = +e.target.value; save('sens', input.sens); }); input.sens = +(save('sens') || 1); $('sens').value = input.sens;
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches; P.motion = +(save('motion') ?? (calm ? 0 : .7)); $('mot').value = P.motion; $('mot').addEventListener('input', e => { P.motion = +e.target.value; save('motion', P.motion); });
  const front = (on) => { paws.show(on); $('pawb').setAttribute('aria-pressed', on); $('pawb').textContent = on ? 'On' : 'Off'; }; if (save('paws') === 'off') front(false); $('pawb').addEventListener('click', () => { const on = $('pawb').getAttribute('aria-pressed') != 'true'; front(on); save('paws', on ? 'on' : 'off'); });
  const fps = () => document.querySelectorAll('[data-fps]').forEach(b => b.setAttribute('aria-pressed', b.dataset.fps == pace)); fps(); document.querySelectorAll('[data-fps]').forEach(b => b.addEventListener('click', () => { pace = b.dataset.fps; save('fps', pace); if (pace == 'auto') save('half', ''); saver = false; listen = null; halve(pace == '30'); fps(); }));
  document.querySelectorAll('[data-q]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.q == tier); b.addEventListener('click', () => { save('tier', b.dataset.q); location.reload(); }); });
  // ---- the performance test
  const judge = async (quick) => {
    if (trial || busy) return; panel(false); clearTimeout(later); trial = true; input.active = false; input.release(); document.body.classList.add('bench'); $('bencht').textContent = 'Getting ready'; $('benchn').textContent = ''; const was = [P.p.slice(), P.fwd.slice()], pace = flow.pace, dress = async (M) => { tracks.clear(); await R.dress(M, breathe); flow.begin(M); nature(M); };
    const calmDay = async (d, h, kind) => { const W = new Weather(); W.auto = false; W.kind = kind; W.jump(d); await dress(moment(d, h, W.now)); };
    const rate = { adapt, due, get half() { return half; }, get pace() { return pace; }, full: q.scale, idle: beat, get beat() { return beat; }, get ease() { return ease; }, fresh() { halve(half); } };
    let res; try { const { bench } = await import('./bench.js'); await calmDay(DAYS.summer, MORNING, 'fair'); res = await bench({ R, P, F, field, paws, tracks, rate, step, passing, lens, home, tier, quick, loaded, time: () => time, dress: calmDay, summer: () => calmDay(DAYS.summer, MORNING, 'fair'), loom: () => { flow.pace = 'day'; return () => passing(1 / 60); } }); } catch (e) { res = { error: String(e.message || e) }; }
    flow.pace = pace; rate.fresh(); P.place(was[0], was[1], 0); $('bencht').textContent = 'Putting everything back'; await breathe(); await dress(which()); R.reset = 1; acc = cnt = 0; trial = false; document.body.classList.remove('bench'); input.active = playing; if (res.error == 'cancelled') return res;
    document.body.classList.add('report'); input.active = false; $('verdict').textContent = res.error ? 'The test did not finish' : res.verdict; $('hint').textContent = res.error || res.hint; $('numbers').value = res.text || ''; $('numbers').hidden = $('copy').hidden = !res.text; $('copy').textContent = 'Copy the report'; $('bars').replaceChildren(...(res.rows || []).map(x => { const d = document.createElement('div'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = x.name; b.textContent = Math.round(x.fps); d.append(a, b); return d; })); return res; };
  $('bench').addEventListener('click', () => judge()); g.judge = judge;
  $('copy').addEventListener('click', async () => { const n = $('numbers'); let ok = false; try { await navigator.clipboard.writeText(n.value); ok = true; } catch { n.focus(); n.select(); n.setSelectionRange(0, n.value.length); try { ok = document.execCommand('copy'); } catch {} } $('copy').textContent = ok ? 'Copied' : 'Press and hold the text to copy it'; });
  $('reportx').addEventListener('click', () => { document.body.classList.remove('report'); input.active = playing; });
  $('back').addEventListener('click', () => { home(); R.reset = 1; panel(false); });
  document.addEventListener('visibilitychange', () => { if (S.ctx) document.hidden ? S.ctx.suspend() : S.ctx.resume(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); stopped = true; fail('The graphics memory was reclaimed by the system. Reload to come back, or pick a lower detail.'); });
}
const fail = (m) => { document.body.classList.add('failed'); $('stage').textContent = m; };
boot().catch(e => { console.error(e); window.failed = String(e.stack || e); fail(/WebGL|colour buffers/.test(e.message) ? 'This browser cannot run the forest: it needs WebGL 2 graphics. (' + e.message + ')' : 'Something went wrong while growing the forest: ' + e.message); });
