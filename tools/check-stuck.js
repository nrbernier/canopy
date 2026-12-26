// Does anything stop the squirrel? Thousands of straight walks from all over: forest floor, trunks, limbs and twigs.
// An invisible or tiny obstacle must never hold it. A stall is most of a second at full stick with less than 6 cm gained.
async () => {
  const g = game, P = g.P, f = g.field, out = [], len = (a) => Math.hypot(...a), dt = 1 / 60, R = (() => { let s = 4711; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
  const wood = g.F.branches.filter(b => b.solid !== false && b.rMax > .008 && b.pts.length > 4 && b.pts[b.pts.length >> 1][1] > .1);
  const kinds = { 'forest floor': 0, 'big wood': 1, 'limbs': 2, 'twigs': 3 }, N = window.STUCK_N || 700;
  for (const k in kinds) {
    let n = 0, st = 0, dead = 0, T = 0, lost = 0, tips = 0; const where = {}, eg = [];
    for (let i = 0; i < N; i++) {
      const a = R() * 6.283; if (!kinds[k]) { const r = 27 * Math.sqrt(R()), b = R() * 6.283, x = Math.cos(b) * r, z = Math.sin(b) * r; if (f.wood(x, f.ground(x, z), z) < .06) continue; P.place([x, f.ground(x, z) + .03, z], [Math.cos(a), 0, Math.sin(a)], .1); }
      else { const L = wood.filter(b => kinds[k] == 1 ? b.rMax > .12 : kinds[k] == 2 ? b.rMax > .03 && b.rMax < .1 : b.rMax < .02), b = L[R() * L.length | 0], q = b.pts[1 + (R() * (b.pts.length - 2) | 0)], d = [R() - .5, R() - .3, R() - .5], l = len(d); if (q[1] < .05) continue; P.place(q.slice(0, 3).map((x, c) => x + d[c] / l * (q[3] + .02)), [R() - .5, R() - .5, R() - .5], .1); }
      n++; const run = R() < .4; let from = P.p.slice(), t = 0, was = false, d0 = P.fwd.slice();
      for (let s = 0; s < 420; s++) {
        P.update(dt, { x: 0, y: 1, yaw: 0, pitch: 0, run }, g.wind); T += dt; if (!isFinite(P.p[0])) { lost++; break; } if (P.swim || P.air) break;
        if ((t += dt) >= .8) { const gone = len(P.p.map((x, c) => x - from[c])); if (gone < .06) { if (was && !P.hop) break; was = true; st++; f.sd(...P.p); const B = P.branch >= 0 ? g.F.branches[P.branch] : null, tipOf = B && [B.pts.at(-1), B.pts[0]].some((e, i) => (!i || B.loose) && e[3] < .012 && len((P.copy ? P.copy.fwd(e) : e).slice(0, 3).map((x, c) => x - P.p[c])) < .09); if (tipOf) { st--; tips++; break; } const w = P.p[1] < -.25 && f.ground(P.p[0], P.p[2]) < -.2 ? 'shore' : P.branch < 0 ? 'floor' : (P.copy ? 'copy ' : '') + 'r' + (P.r > .12 ? '>12cm' : P.r > .034 ? '3-12cm' : '<3cm');
              // can it get away by turning?
              const p = P.p.slice(), n0 = P.n.slice(), f0 = P.fwd.slice(); let free = 0; for (let c = 1; c < 8; c++) { P.p = p.slice(); P.n = n0.slice(); P.fwd = f0.slice(); P.v = [0, 0, 0]; P.update(dt, { x: 0, y: 0, yaw: c * .785, pitch: 0 }, g.wind); for (let z = 0; z < 50; z++) P.update(dt, { x: 0, y: 1, yaw: 0, pitch: 0 }, g.wind); if (len(P.p.map((x, c) => x - p[c])) > .12) free++; }
              if (!free) dead++; where[w] = (where[w] || 0) + 1; if (eg.length < 6) eg.push(p.map(x => x.toFixed(2)).join(',') + ' fwd ' + f0.map(x => x.toFixed(1)) + ' n ' + n0.map(x => x.toFixed(1)) + ' ' + w + (P.branch >= 0 ? ' ' + g.F.trees[g.F.branches[P.branch].tree].key : '') + ' free ' + free + '/7'); break; } from = P.p.slice(); t = 0; }
      }
    }
    out.push(`${k}: ${n} walks, ${st} stalls (${(100 * st / n).toFixed(1)}%), no way out ${dead}, lost ${lost}, stopped at a twig's end ${tips} | ${JSON.stringify(where)}`, ...eg.map(x => '    ' + x));
  }
  return out;
}
