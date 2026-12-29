// A year in the forest: the sun against known sunrise and sunset times, the light at several hours of every season (never
// black, never burnt out), what is awake and what is heard, whether graphics memory stays level as seasons come and go, and
// whether coming back to the summer morning gives the very same picture.
async () => {
  const g = game, { R, P, birds, insects, S, moment, DAYS } = g, out = [], A = await import('/js/almanac.js'), rest = () => new Promise(r => setTimeout(r, 0)), idle = { x: 0, y: 0, yaw: 0, pitch: 0 };
  const hm = (h) => Math.floor(h) + ':' + String(Math.round(h % 1 * 60)).padStart(2, '0');
  // Lausanne, from the Swiss almanac: [day of year, rise, set] in clock time
  let worst = 0; for (const [d, r, s] of [[15, 8.18, 17.22], [79, 6.62, 18.72], [118, 6.42, 20.63], [172, 5.67, 21.48], [265, 7.30, 19.47], [296, 8.02, 18.47], [355, 8.23, 16.78]]) { const [a, b] = A.sunTimes(d); worst = Math.max(worst, Math.abs(a - r), Math.abs(b - s)); } out.push(`sun times: worst difference ${(worst * 60).toFixed(0)} min`);
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 36; const c = cv.getContext('2d', { willReadFrequently: true });
  const look = async () => { const im = new Image(); im.src = g.shot(); await im.decode(); c.drawImage(im, 0, 0, 64, 36); const d = c.getImageData(0, 0, 64, 36).data, l = []; for (let i = 0; i < d.length; i += 4) l.push((d[i] * .3 + d[i + 1] * .6 + d[i + 2] * .1) / 255); return { d, mean: l.reduce((a, b) => a + b) / l.length, dark: l.filter(x => x < .02).length / l.length, burnt: l.filter(x => x > .985).length / l.length }; };
  const still = async () => { g.home(); R.reset = 1; for (let i = 0; i < 16; i++) { P.update(.016, idle, () => [0, 0, 0]); g.lens(P.view); R.render(P.view, .5, 10 + i * .016); } return look(); };
  const wake = async (d, h) => { await R.dress(moment(d, h), rest); S.season(R.now); birds.season(R.now); insects.season(R.now); g.home(); for (let i = 0; i < 90; i++) g.step(1 / 60, idle); }, mem = [], bare = async () => { birds.mesh.visible = false; g.paws.show(false); for (const k of ['fl', 'hv', 'ants', 'beetles']) insects[k].m.visible = false; R.fall.visible = R.motes.visible = false; const p = await still(); g.paws.show(true); R.motes.visible = true; return p; }, first = await bare();
  for (const [name, d] of Object.entries(DAYS)) for (const h of (window.HOURS || [6.5, 12, 18, 1])) {
    await wake(d, h); const p = await still(), L = R.now.light, seen = birds.mesh.visible ? birds.b.filter(b => !b.K.kite && b.dist < 30).length : 0, who = S.who ? Object.entries(S.who).filter(([, w]) => w > .03).map(([k, w]) => k + ' ' + w.toFixed(1)).join(', ') : '', err = R.gl.getError(); mem.push(R.r.info.memory.textures);
    const bad = [p.mean < .035 && 'TOO DARK', p.mean > .75 && 'TOO BRIGHT', p.burnt > .12 && 'BURNT OUT', err && 'GL ERROR ' + err, L.sunHeight > 5 && !seen && 'NO BIRDS', P.p.some(x => !isFinite(x)) && 'LOST'].filter(Boolean).join(', ');
    out.push(`${name} ${hm(h)} ${A.phrase(d, h)}: brightness ${p.mean.toFixed(2)}, black ${(p.dark * 100).toFixed(0)}%, burnt ${(p.burnt * 100).toFixed(0)}%, ${(R.stats.tris / 1e6).toFixed(2)} M triangles | birds ${seen}, butterflies ${insects.day ? 'out' : 'away'} | ${who}${bad ? ' <<< ' + bad : ''}`);
  }
  await wake(DAYS.summer, A.MORNING); const last = await bare(); let diff = 0; for (let i = 0; i < last.d.length; i++) diff += Math.abs(last.d[i] - first.d[i]) / last.d.length; out.push(`back to the summer morning: average difference ${diff.toFixed(1)} of 255${diff > 4 ? ' <<< NOT THE SAME' : ''} | textures ${mem[0]} at first, ${mem.at(-1)} at last`);
  return out;
}
