// Can a bird be placed by ear? Its song is rendered from eight directions, 4 m away, and the two ears compared.
async () => {
  const { Sound } = await import('/js/audio.js'), out = [], sr = 44100, dirs = { ahead: [0, 0, -4], behind: [0, 0, 4], above: [0, 4, 0], 'ahead, up': [0, 2.8, -2.8], left: [-4, 0, 0], right: [4, 0, 0], far: [0, 0, -60] };
  const render = async (at, k, plain) => {
    const c = new OfflineAudioContext(2, sr * 3, sr), S = new Sound(); S.ctx = c; S.ear = [0, 0, 0]; S.right = [1, 0, 0]; S.out = c.createGain(); S.out.connect(c.destination); S.rev = c.createGain(); S.noise = c.createBuffer(2, sr, sr);
    const m = {}; const cp = c.createPanner.bind(c); c.createPanner = () => { const p = cp(); if (plain) Object.defineProperty(p, 'panningModel', { set() {}, get: () => 'equalpower' }); m.p = p; return p; };
    const t = S.place(at, .2, .5), g = c.createGain(); g.connect(t); for (const f of [2200, 3100, 4300, 5600, 7000]) { const o = c.createOscillator(), a = c.createGain(); a.gain.value = .2; o.frequency.value = f; o.connect(a).connect(g); o.start(.5); o.stop(2.5); }
    const b = await c.startRendering(), band = (ch, f) => { const d = b.getChannelData(ch); let x = 0, y = 0; for (let i = sr; i < sr * 2; i++) { const w = 2 * Math.PI * f * i / sr; x += d[i] * Math.cos(w); y += d[i] * Math.sin(w); } return 20 * Math.log10(2 * Math.hypot(x, y) / sr + 1e-9); };
    return { model: m.p.panningModel, L: [2200, 3100, 4300, 5600, 7000].map(f => band(0, f)), R: [2200, 3100, 4300, 5600, 7000].map(f => band(1, f)) };
  };
  for (const plain of [true, false]) { const res = {}; for (const k in dirs) res[k] = await render(dirs[k], k, plain); const rms = (a, b) => Math.sqrt([...a.L.map((x, i) => x - b.L[i]), ...a.R.map((x, i) => x - b.R[i])].reduce((s, x) => s + x * x, 0) / 10), lev = (r) => (10 * Math.log10([...r.L, ...r.R].reduce((s, x) => s + 10 ** (x / 10), 0))).toFixed(1);
    out.push(`${plain ? 'left/right only' : '3D'}: ahead vs behind ${rms(res.ahead, res.behind).toFixed(1)} dB apart, ahead vs above ${rms(res.ahead, res.above).toFixed(1)}, above vs behind ${rms(res.above, res.behind).toFixed(1)} | left ear minus right, bird left ${(res.left.L.reduce((a, b) => a + b) / 5 - res.left.R.reduce((a, b) => a + b) / 5).toFixed(1)}, right ${(res.right.L.reduce((a, b) => a + b) / 5 - res.right.R.reduce((a, b) => a + b) / 5).toFixed(1)} | loudness ${Object.keys(res).map(k => k + ' ' + lev(res[k])).join(', ')} | far model ${res.far.model}`); }
  // the live game: start the sound, let everybody sing, and count what it costs
  const S = game.S; S.start(game.F, game.field); await new Promise(r => setTimeout(r, 1500)); let near = 0, all = 0; const cp = S.ctx.createPanner.bind(S.ctx); const L = []; S.ctx.createPanner = () => { const p = cp(); L.push(p); return p; };
  for (let i = 0; i < 30; i++) game.step(1 / 60, { x: 0, y: 0, yaw: 0, pitch: 0 }); if (!game.birds.bound) game.birds.bind(); for (const b of S.birds) S.sing(b); out.push('songs ' + S.birds.map((b, i) => `${b.k}${b.body ? '*' : ''} ${L[i].panningModel}`).join(', ') + ' (* a visible bird) | sound ' + S.ctx.state);
  return out;
}
