// How often does a player get to see a bird? Four ways of playing, six walks of a minute and a half each from places all over the island, on a phone held sideways.
// Seen: in the picture, nothing solid in the way, at most one spray of leaves in between, and at least so many points long.
async () => {
  const g = game, P = g.P, B = g.birds, out = [], len = (a) => Math.hypot(...a), dt = 1 / 30, H = 390, asp = 844 / 390; g.R.resize(844, 390, 1);
  const R = (() => { let s = 77; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const styles = { strolling: { y: .55, pause: .3 }, running: { y: 1, run: true, pause: .08 }, climbing: { y: .8, pause: .25, tree: true }, 'sitting still': { y: 0, pause: 1 } };
  for (const name in styles) {
    const S = styles[name]; let yaw = 0, wait = 0, go = 5, stuck = 0, last = [0, 0, 0]; const n = 540 / dt; let near = 0, any = 0, some = 0, clear = 0, firstT = -1, sights = 0, was = 0, gap = 0, wet = 0, long = 0, ds = [], fly = 0, kinds = {}, kite = 0, sum = 0, looks = 0;
    for (let i = 0; i < n; i++) {
      if (i % (n / 6) == 0) { const w = i / (n / 6), a = w * 1.05 + .4, r = 7 + (w % 3) * 6; if (w) { for (let k = 0; k < 40; k++) { const x = Math.cos(a + k * .1) * r, z = Math.sin(a + k * .1) * r, y = g.field.ground(x, z); if (g.field.wood(x, y + .2, z) > .15) { P.place([x, y + .1, z], [-z, 0, x], .1); break; } } } else g.home(); B.ready = false; gap = was = 0; go = 5; wait = 0; yaw = 0;
        if (S.tree) { const T = g.F.trees.filter(t => ['oak', 'beech', 'linden', 'plane', 'lichen', 'horn'].includes(t.key))[w], b = g.F.branches.filter(b => b.tree == T.id && b.level == 1 && b.pts[0][1] > 3)[w * 2 + 1], q = b.pts[b.pts.length >> 2]; P.place([q[0], q[1] + q[3] + .05, q[2]], [q[0] - T.base[0], 0, q[2] - T.base[2]], .1); } }
      if (go > 0) { go -= dt; if (go <= 0) wait = S.pause ? 3 + 9 * R() * S.pause * 2 : 0; } else { wait -= dt; if (wait <= 0) go = 5 + R() * 14 * (1 - S.pause); }
      yaw = yaw * .985 + (R() - .5) * .006; const inp = { x: 0, y: go > 0 ? S.y : 0, yaw: yaw * .5 + (go > 0 ? 0 : .012 * Math.sin(i * .012)), pitch: (.12 - P.pitch) * .02, run: S.run };
      if (i % 90 == 0) { if (len(P.p.map((x, k) => x - last[k])) < .25 && go > 0) stuck = 25; last = P.p.slice(); } if (stuck > 0) { stuck--; inp.yaw = .09; }
      if (g.field.inland(P.p[0], P.p[2]) < 6) { const a = Math.atan2(-P.p[2], -P.p[0]), c = P.fwd; if (c[0] * Math.cos(a) + c[2] * Math.sin(a) < .3) inp.yaw = .05; }
      if (S.tree && i % 200 == 150) inp.jump = !!P.target?.();
      g.step(dt, inp); if (i % 15) continue; looks++; if (P.swim) wet++;
      const v = P.view, f = v.f, r0 = [f[1] * v.up[2] - f[2] * v.up[1], f[2] * v.up[0] - f[0] * v.up[2], f[0] * v.up[1] - f[1] * v.up[0]], rl = len(r0), r = r0.map(x => x / rl), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], th = Math.tan(v.fov / 2); let best = 0, bb = null;
      for (const b of B.b) { const D = b.c.map((x, k) => x - v.p[k]), l = len(D), z = D[0] * f[0] + D[1] * f[1] + D[2] * f[2], X = D[0] * r[0] + D[1] * r[1] + D[2] * r[2], Y = D[0] * u[0] + D[1] * u[1] + D[2] * u[2]; if (b.K.kite ? 0 : l < 12) near++;
        if (z < .1 || Math.abs(X / z) > th * asp || Math.abs(Y / z) > th) continue; const px = b.scale * 1.7 / z / th * H / 2; if (px < 7) continue; if (B.veil(v.p, b.c) > 1) continue; if (b.K.kite) { kite++; continue; } if (px > best) { best = px; bb = b; } }
      const T = i * dt; if (best) { some++; if (best > 14) clear++; sum += best; ds.push(bb.dist); kinds[bb.K.name] = (kinds[bb.K.name] || 0) + 1; if (bb.st == 'fly') fly++; if (firstT < 0) firstT = T; if (!was) sights++; was = 4; gap = 0; } else { was = Math.max(0, was - 1); gap += .5; long = Math.max(long, gap); }
    }
    ds.sort((a, b) => a - b); out.push(`${name}: a bird in view ${(100 * some / looks).toFixed(0)}% of the time (clearly ${(100 * clear / looks).toFixed(0)}%), first after ${firstT.toFixed(0)} s, ${(sights / 9).toFixed(1)} sightings a minute, longest without ${long.toFixed(0)} s | usual distance ${(ds[ds.length >> 1] || 0).toFixed(1)} m, size ${(sum / Math.max(1, some)).toFixed(0)} px, flying ${(100 * fly / Math.max(1, some)).toFixed(0)}% | within 12 m ${(near / looks).toFixed(1)} | swimming ${(100 * wet / looks).toFixed(0)}% | kite ${(100 * kite / looks).toFixed(0)}% | ${JSON.stringify(kinds)}`);
  }
  return out;
}
