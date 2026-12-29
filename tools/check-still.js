// Sitting still, creeping and turning at some two hundred places: do the paws stay put? And does the world stay level when the head turns?
async () => {
  const g = game, P = g.P, out = [], V = (await import('/js/math.js')).v3, idle = { x: 0, y: 0, yaw: 0, pitch: 0 }, B = g.F.branches.filter(b => b.solid && b.level <= 3 && b.pts[0][3] > .006); let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const settle = () => { const b = B[Math.floor(rnd() * B.length)], q = b.pts[Math.floor(b.pts.length * (.15 + .7 * rnd()))]; P.place([q[0] + (rnd() - .5) * .05, q[1] + q[3] * (rnd() < .7 ? 1 : -1), q[2] + (rnd() - .5) * .05], [rnd() - .5, rnd() - .5, rnd() - .5], 0); const walk = rnd() < .5; for (let i = 0; i < 40; i++) g.step(1 / 60, { ...idle, y: walk ? 1 : 0 }); for (let i = 0; i < 70; i++) g.step(1 / 60, { ...idle }); };
  for (const [name, inp] of [['sitting still', {}], ['creeping', { y: .12 }], ['turning', { yaw: .02 }], ['walking', { y: .6 }]]) {
    let steps = 0, quick = 0; seed = 5; for (let k = 0; k < 200; k++) { settle(); const was = g.paws.arms.map(a => a.st), last = [-99, -99]; for (let i = 0; i < 180; i++) { g.step(1 / 60, { ...idle, ...inp }); g.paws.arms.forEach((a, j) => { if (a.st != was[j] && a.st == 'step') { steps++; if (i - last[j] < 22) quick++; last[j] = i; } was[j] = a.st; }); } }
    out.push(`${name}: ${steps} paws put elsewhere in 200 times 3 s, ${quick} of them again within a third of a second`);
  }
  let worst = 0, sum = 0, n = 0; for (let k = 0; k < 120; k++) { settle(); if (Math.abs(P.view.f[1]) > .75) continue; let r = 0; for (let i = 0; i < 180; i++) { P.update(1 / 60, { ...idle, yaw: .035 }, g.wind); if (i < 60) continue; const d = P.view.f, l = V.norm(V.mad([0, 1, 0], d, -d[1])); r = Math.max(r, Math.acos(Math.min(1, V.dot(l, P.view.up))) * 57.3); } worst = Math.max(worst, r); sum += r; n++; }
  out.push(`looking all the way round at ${n} places: the horizon leans ${(sum / n).toFixed(1)} degrees on average at its worst moment, ${worst.toFixed(1)} at most`); return out;
}
