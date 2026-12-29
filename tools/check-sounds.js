// The voices of the night and the rain, rendered to samples: how loud each is and where its energy lies.
async () => {
  const { Sound } = await import('/js/audio.js'), out = [], sr = 32000; Object.assign(game.S, {});
  for (const k of ['owl', 'frog', 'cricket', 'bush', 'robin', 'hiss', 'patter', 'drips']) {
    const c = new OfflineAudioContext(2, sr * 9, sr), s = new Sound(); s.ctx = c; s.ear = [0, 0, 0]; s.right = [1, 0, 0]; s.out = c.createGain(); s.out.connect(c.destination); s.rev = c.createGain(); s.noise = c.createBuffer(2, sr, sr); let t = 0;
    const loud = { cricket: .05, bush: .022, hiss: .085, patter: .44, drips: .36 }[k]; if (loud) s.insects(k, loud); else t = s.sing({ k, at: k == 'robin' ? [6, 3, 0] : k == 'owl' ? [40, 16, 38] : [30, 0, 30] });
    const b = await c.startRendering(), d = b.getChannelData(0); let e = 0, pk = 0; for (const x of d) { e += x * x; pk = Math.max(pk, Math.abs(x)); } const at = [300, 500, 800, 1200, 1800, 2700, 4000, 6000, 9000, 13000].map(f => { let m = 0; for (const q of [.93, 1, 1.07]) { let x = 0, y = 0; for (let i = 0; i < d.length; i += 1) { const w = 2 * Math.PI * f * q * i / sr; x += d[i] * Math.cos(w); y += d[i] * Math.sin(w); } m += Math.hypot(x, y); } return [f, m]; }).sort((a, b) => b[1] - a[1]);
    out.push(`${k}: ${t.toFixed(1)} s, rms ${(20 * Math.log10(Math.sqrt(e / d.length) + 1e-9)).toFixed(0)} dB, peak ${pk.toFixed(3)}, strongest near ${at.slice(0, 2).map(x => x[0] + ' Hz').join(', ')}${isFinite(e) ? '' : ' <<< BROKEN'}`);
  }
  return out;
}
