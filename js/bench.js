// The performance test: a fixed tour of the forest, the same on every device, and a report to pass on.
// A phone never shows more frames than its screen refreshes, so frames per second alone hide how hard it works. Therefore every
// place is timed twice: as played, and as a burst of frames drawn one after the other with nothing in between, which gives the true cost of one.
import { v3, clamp, lerp } from './math.js';
const { sub, norm } = v3, $ = (id) => document.getElementById(id), still = { x: 0, y: 0, yaw: 0, pitch: 0 }, one = (x) => x.toFixed(1);
const mid = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1] ?? 0; }, at = (a, k) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * k))] ?? 0; };
const next = () => new Promise(ok => { let done = false; const end = (t) => { if (!done) { done = true; ok(t); } }; requestAnimationFrame(end); setTimeout(() => end(performance.now()), 1500); });

export async function bench(h) {
  const { R, P, F, field, tracks, rate } = h, gl = R.r.getContext(), px = new Uint8Array(4), T0 = performance.now(), secs = h.quick ? .8 : 5;
  let stop = '', part = 0; const parts = 9, live = () => { if (stop) throw new Error(stop); }, hide = () => { if (document.hidden) stop = 'The test needs the game in view all the time. Start it again and leave the phone alone for a moment.'; };
  document.addEventListener('visibilitychange', hide); $('benchx').onclick = () => { stop = 'cancelled'; };
  const say = (t) => { part++; $('bencht').textContent = t; $('benchn').textContent = `${Math.min(part, parts)} of ${parts}`; };
  const draw = (dt) => { h.lens(P.view); R.m.fin.uniforms.uFade.value = 1; R.render(P.view, dt, h.time()); };

  // as played: one frame per refresh, resolution adapting as it does in the game
  const play = async (input, forest = true) => {
    const ms = [], js = []; let last = await next(), t0 = last, i = 0, beatAt = last; const was = rate.half; while (last - t0 < secs * 1000 || i < 6) { live(); const a = performance.now(); h.step(clamp((ms.at(-1) || 16) / 1000, .001, .05), { ...still, ...input(i++) }); if (forest) h.passing(1 / 60); js.push(performance.now() - a); draw(.016); let t; do { t = await next(); live(); const tick = t - beatAt; beatAt = t; if (rate.due(tick, t - last)) break; } while (true); ms.push(t - last); rate.adapt(t - last); last = t; }
    const sum = ms.reduce((a, b) => a + b, 0); return { fps: 1000 * ms.length / sum, slow: at(ms, .95), worst: Math.max(...ms), late: ms.filter(m => m > rate.beat * 1.6).length, n: ms.length, js: js.reduce((a, b) => a + b, 0) / js.length, scale: R.scale, ease: rate.ease, half: rate.half, turned: rate.half != was, even: ms.slice(-60).filter(m => Math.abs(m - rate.beat) < 5).length / Math.min(60, ms.length) };
  };
  // the true cost of a frame: reading one pixel back makes the graphics chip finish everything first
  const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const burst = async (extra, times = 5) => { live(); draw(.016); sync(); let a = performance.now(); draw(.016); sync(); const n = clamp(Math.round(90 / Math.max(1, performance.now() - a)), 1, 10), r = []; for (let k = 0; k < (h.quick ? 1 : times); k++) { await next(); live(); a = performance.now(); for (let i = 0; i < n; i++) { extra?.(); draw(.016); } sync(); r.push((performance.now() - a) / n); } return mid(r); };
  const fixed = async (extra) => { const s = R.scale; if (Math.abs(s - rate.full) > .001) R.setScale(rate.full); const c = await burst(extra), o = { ms: c, tris: R.stats.tris, calls: R.stats.calls }; if (R.scale !== s) R.setScale(s); return o; };
  const go = (n, o = {}) => { for (let i = 0; i < n; i++) h.step(1 / 60, { ...still, ...o }); };

  // ---- where
  const oak = F.trees.find(t => /old oak/i.test(t.name || '')), limbs = F.branches.filter(b => F.trees[b.tree] === oak && b.solid), bole = limbs.find(b => b.level == 0), stand = (b, k, up = 1) => { const i = Math.floor((b.pts.length - 2) * k), q = b.pts[i], e = b.pts[i + 1]; P.place([q[0], q[1] + q[3] * up + .02, q[2]], sub(e, q), -.1); };
  const top = F.branches.filter(b => b.solid && b.level <= 2).reduce((a, b) => b.pts.at(-1)[1] > a.pts.at(-1)[1] ? b : a), big = limbs.filter(b => b.level == 1).reduce((a, b) => b.pts[0][3] > a.pts[0][3] ? b : a);
  const PLACES = [
    ['Forest floor, running', () => h.home(), (i) => ({ y: 1, run: true, yaw: Math.sin(i / 40) * .012 })],
    ['Climbing the old oak', () => { const q = bole.pts[Math.floor(bole.pts.length * .2)]; P.place([q[0] + q[3] + .05, q[1], q[2]], [0, 1, 0], 0); }, () => ({ y: 1 })],
    ['In the crown, looking round', () => stand(big, .5), () => ({ yaw: .014 })],
    ['Tree top, looking out', () => stand(top, .75), () => ({ yaw: .010 })],
  ], rows = [], out = [];
  let failed = null;
  try {
    say('How often the screen refreshes'); { const t = []; let last = await next(); for (let i = 0; i < (h.quick ? 6 : 50); i++) { live(); const n = await next(); t.push(n - last); last = n; } rate.idle = mid(t); }
    rate.fresh();
    for (const [name, put, input] of PLACES) { say(name); put(); go(30); R.reset = 1; for (let i = 0; i < 4; i++) { draw(.3); await next(); } const p = await play(input), small = await burst(), c = await fixed(); rows.push({ name, ...p, ...c, small }); }

    say('What each part costs'); const costs = []; h.home(); go(30); const kept = R.scale; R.setScale(rate.full); draw(.3); await next();
    { const all = (await fixed()).ms, layer = (list) => { const m = list.filter(Boolean), was = m.map(x => x.layers.mask); m.forEach(x => { x.layers.mask = 0; }); return () => m.forEach((x, i) => { x.layers.mask = was[i]; }); }, skip = (...k) => { const pass = R.pass, mats = k.map(x => R.m[x]); R.pass = function (m, t) { if (!mats.includes(m)) pass.call(this, m, t); }; return () => { delete R.pass; }; };
      const test = async (name, off) => { const d = []; for (let k = 0; k < (h.quick ? 1 : 5); k++) { const a = await burst(null, 1), undo = off(); let b; try { b = await burst(null, 1); } finally { undo(); } d.push(a - b); } costs.push([name, mid(d)]); }; costs.all = all;   // in turns, so that a chip that warms up or slows down does not blur the result
      await test('leaves', () => layer(R.leaf.flat())); await test('wood', () => layer(R.wood)); await test('moss and floor plants', () => layer([R.tufts, ...R.floor])); await test('ground', () => layer(R.rings)); await test('paws and fur', () => layer([h.paws.chest, ...h.paws.arms.map(a => a.mesh)]));
      await test('outer trees', () => layer(R.copies.flatMap(c => [...c.meshes, ...c.away]))); await test('light shafts and shade', () => skip('half')); await test('sky, mist and lake', () => skip('comp')); await test('smoothing', () => skip('taa')); await test('glow', () => skip('down', 'up'));
      const s = rate.full; R.setScale(s * .7); costs.push(['half of all pixels', all - await burst()]); R.setScale(rate.full); let t = performance.now(); const n = h.quick ? 10 : 120; for (let i = 0; i < n; i++) h.step(1 / 60, still); costs.push(['animals, body and sound (processor)', (performance.now() - t) / n]); live(); const loom = h.loom(), done = () => R.setScale(kept); costs.push(['moving sun and shadows', (await fixed(loom)).ms - all]); done(); }

    for (const [name, day, hour, kind] of [['Rain on the forest floor', 169, 15, 'rain'], ['Snowfall, with tracks', 15, 13, 'snow']]) { say(name); const t = performance.now(); await h.dress(day, hour, kind); const change = performance.now() - t; h.home(); go(40); go(90, { y: 1 }); go(40); draw(.3); await next(); const p = await play(() => ({ y: 1, yaw: .006 }), false), small = await burst(), c = await fixed(); rows.push({ name, ...p, ...c, small, change }); }
    say('Once more, now that it is warm'); await h.summer(); PLACES[0][1](); go(30); draw(.3); await next(); const again = (await fixed()).ms;

    // ---- the report
    const G = gl.getExtension('WEBGL_debug_renderer_info'), chip = G ? gl.getParameter(G.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER), hz = 1000 / rate.idle, worst = rows.reduce((a, b) => b.ms > a.ms ? b : a), least = rows.reduce((a, b) => b.fps < a.fps ? b : a), capped = rate.idle > 28 && rate.idle < 40;
    const goal = Math.min(hz, rate.half ? 30 : 60), verdict = least.fps > goal * .93 ? 'Smooth everywhere' : least.fps > goal * .75 ? 'Mostly smooth' : least.fps > 24 ? 'Playable, with a hard time in places' : 'Too heavy for this device', room = 1000 / goal / worst.ms;
    const hint = capped ? 'The screen gives this page only 30 frames per second. On an iPhone that is usually Low Power Mode (yellow battery). Switch it off and test again to see what the phone can do.' : room > 1.7 && !capped && h.tier != 'high' ? 'There is room to spare: try the next higher detail.' : room < .7 && h.tier != 'low' ? 'A lower detail would give a sharper and steadier picture.' : room < .7 ? 'Even the lowest detail is hard work for it. The report shows which parts cost the most.' : 'This detail suits the device.';
    out.push(`Canopy performance, ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`, `${verdict}. ${hint}`, '', `Screen: ${innerWidth}x${innerHeight} at ${devicePixelRatio || 1}, refresh ${one(hz)} per second`, `Chip: ${chip}, ${navigator.hardwareConcurrency || '?'} cores${navigator.deviceMemory ? ', ' + navigator.deviceMemory + ' GB' : ''}`, `Browser: ${navigator.userAgent}`, `Shown ${matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'from the home screen' : window.top !== window ? 'inside another page' : 'in the browser'}. Loaded in ${one(h.loaded / 1000)} s`, `Detail: ${h.tier}, picture ${R.outW}x${R.outH}, drawn at ${Math.round(rate.full * 100)}% when there is time. Frames: ${rate.pace == 'auto' ? 'automatic, now ' + (rate.half ? 'a steady 30' : 'up to 60') : rate.pace == '30' ? 'a steady 30' : 'up to 60'}`, '', 'PLACES: frames per second | slowest 5% | worst | late frames | evenly spaced | drawn at | true cost of a frame');
    for (const r of rows) out.push(`${r.name}: ${one(r.fps)} | ${one(r.slow)} ms | ${one(r.worst)} ms | ${r.late} of ${r.n} | ${Math.round(r.even * 100)}%${r.turned ? ', changed to a steady 30 here' : ''} | ${Math.round(r.scale * 100)}%${r.ease ? `, detail eased ${Math.round(r.ease * 100)}%` : ''} | ${one(r.ms)} ms (${one(r.small)} as drawn), ${one(r.js)} of processor per frame, ${(r.tris / 1e6).toFixed(2)} M triangles, ${r.calls} calls${r.change ? `, change took ${one(r.change / 1000)} s` : ''}`);
    out.push('', `PARTS, on the forest floor (whole frame ${one(costs.all)} ms): what is saved without them. Below zero: they hide more than they cost`); for (const [n, c] of costs) out.push(`${n}: ${one(c)} ms`);
    out.push('', `Heat: ${rows.map(r => one(r.ms)).join(', ')} in order. The first place again at the end: ${one(again)} ms against ${one(rows[0].ms)} at the start`, `Graphics errors: ${gl.getError() || 'none'}. Textures ${R.r.info.memory.textures}, meshes ${R.r.info.memory.geometries}. Test took ${Math.round((performance.now() - T0) / 1000)} s`);
    return { verdict, hint, rows, costs, text: out.join('\n') };
  } catch (e) { failed = e; return { error: stop || String(e.message || e) }; }
  finally { document.removeEventListener('visibilitychange', hide); $('benchx').onclick = null; if (Math.abs(R.scale - rate.full) > .001) R.setScale(rate.full); if (failed && !stop) console.error(failed); }
}
