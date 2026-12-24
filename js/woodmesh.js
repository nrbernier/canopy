// Turns branch skeletons into a grid of surface points stored in textures.
// The vertex shader reads those grids and tessellates them on the fly, adding real bark relief up close.
import { v3, clamp, rng, lerp } from './math.js';
const { sub, cross, dot, norm, len, mad } = v3, TAU = Math.PI * 2;
export const WTEX = 2048;

const nSideOf = (r) => r > .85 ? 112 : r > .3 ? 64 : r > .12 ? 32 : r > .05 ? 16 : r > .018 ? 10 : r > .0085 ? 6 : 5;
// Where every branch's grid lives in the shared table.
export function layout(F) { let total = 0; for (const b of F.branches) { b.rMax = Math.max(...b.pts.map(p => p[3])); b.nSide = nSideOf(b.rMax); b.base = total; total += b.nSide * b.pts.length; } return total; }

// Surface points for branches [from, to): the heavy part, run in workers.
export function sculpt(F, field, from, to, pos, nor, off, tick) {
  const n = [0, 0, 0];
  for (let bi = from; bi < to; bi++) {
    const b = F.branches[bi], P = b.pts, m = P.length, N = b.nSide, fit = b.level <= 2 && b.rMax > .01 && b.solid;
    let T = norm(sub(P[1], P[0])), X = Math.abs(T[1]) > .9 ? norm(cross([1, 0, 0], T)) : norm(cross([0, 1, 0], T)), w = 0, along = 0;
    for (let i = 0; i < m; i++) {
      const p = P[i], t = norm(sub(P[Math.min(m - 1, i + 1)], P[Math.max(0, i - 1)]));
      X = norm(mad(X, t, -dot(X, t))); const Y = cross(t, X), r = p[3], rlim = r * 1.45 + .06;
      along += i ? len(sub(p, P[i - 1])) : 0; const fitR = fit && (b.level < 2 ? r > .02 || along < .3 : along < .22);
      const flex = b.flex0 + (b.flex1 - b.flex0) * i / (m - 1);
      for (let j = 0; j < N; j++) {
        const a = j / N * TAU, c = Math.cos(a), s = Math.sin(a), d = [X[0] * c + Y[0] * s, X[1] * c + Y[1] * s, X[2] * c + Y[2] * s]; let q = r * .97;
        if (fitR) {
          q = r * .8; let e = field.sd(p[0] + d[0] * q, p[1] + d[1] * q, p[2] + d[2] * q); if (e > 0) q = r * .3;
          for (let k = 0; k < 9; k++) { if (k || q < r * .5) e = field.sd(p[0] + d[0] * q, p[1] + d[1] * q, p[2] + d[2] * q); if (e > -.0012 && (e < .0015 || !k)) break; q -= e * .97; if (q > rlim) { q = rlim; break; } }   // deep inside blended wood the field overstates the distance: step back when overshooting
        }
        let own = true; if (fitR && q > r * .5) { field.wood(p[0] + d[0] * q, p[1] + d[1] * q, p[2] + d[2] * q); const nr = field.near; if (nr.branch >= 0 && nr.branch != b.id) { const k = Math.min(.26, Math.min(r, nr.r) * 1.3); const dive = q - r - nr.q - .45 * k - .006; if (dive > 0) q = Math.max(q - dive * 1.3, Math.min(q, r * .9)); } }
        const o = (b.base - off + i * N + j) * 4, x = p[0] + d[0] * q, y = p[1] + d[1] * q, z = p[2] + d[2] * q; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; pos[o + 3] = r;
        if (fitR && own) field.grad(x, y, z, clamp(r * .12, .003, .03), n); else { n[0] = d[0]; n[1] = d[1]; n[2] = d[2]; }
        // octahedral normal
        const l = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]); let u = n[0] / l, v = n[2] / l; if (n[1] < 0) { const uu = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), vv = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = uu; v = vv; }
        nor[o] = u; nor[o + 1] = v; nor[o + 2] = flex; nor[o + 3] = w;
      }
      if (i < m - 1) w += len(sub(P[i + 1], p)) / (TAU * (r + P[i + 1][3]) * .5);
    }
    if (tick && bi % 300 == 0) tick((bi - from) / (to - from));
  }
}

// Cut the finished grids into half-metre chunks for culling and level of detail.
export function cut(F, pos, nor, total) {
  const H = Math.ceil(total / WTEX), chunks = [], R = rng(5);
  for (const b of F.branches) {
    const P = b.pts, m = P.length, N = b.nSide, tree = F.trees[b.tree];
    // cut into chunks of roughly half a metre
    const circ = TAU * b.rMax, cc = Math.max(1, Math.round(circ / .62)), cols = (N == 112 ? [8, 16] : [1, 2, 4, 8]).filter(k => N % k == 0).reduce((a, k) => Math.abs(k - cc) < Math.abs(a - cc) ? k : a), nc = N / cols;
    let L = 0; for (let i = 0; i < m - 1; i++) L += len(sub(P[i + 1], P[i])); const nr = Math.max(1, Math.round((m - 1) / Math.max(1, L / .55))), seed = R();
    for (let i = 0; i < m - 1; i += nr) {
      const rr = Math.min(nr, m - 1 - i), a = P[i], e = P[i + rr], mid = P[i + (rr >> 1)], rad = Math.max(a[3], mid[3]);
      const tn = (b.tint || tree.tint)(mid[1] - tree.base[1]);
      for (let c = 0; c < cols; c++) {
        // bounds from the real vertices
        let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
        for (let ii = i; ii <= i + rr; ii++) for (let j = 0; j <= nc; j++) { const o = (b.base + ii * N + (c * nc + j) % N) * 4; for (let k = 0; k < 3; k++) { const q = pos[o + k]; if (q < lo[k]) lo[k] = q; if (q > hi[k]) hi[k] = q; } }
        chunks.push({ b, base: b.base, N, ring: i, rings: rr, col: c * nc, cols: nc, seed, mat: b.mat, moss: b.moss, tint: tn, tree: b.tree, r: rad, c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], R: len(sub(hi, lo)) / 2, level: b.level });
      }
    }
  }
  // chunk table: four texels each
  const cw = 1024, ch = Math.ceil(chunks.length * 4 / cw), tab = new Float32Array(cw * ch * 4);
  chunks.forEach((c, i) => tab.set([c.base, c.N, c.ring, c.rings, c.col, c.cols, c.seed, c.mat, c.tint[0], c.tint[1], c.tint[2], c.moss, 0, c.r, c.level, 0], i * 16));
  return { pos, nor, w: WTEX, h: H, chunks, tab, cw, ch, total };
}
