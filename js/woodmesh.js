// Turns branch skeletons into a grid of surface points stored in textures.
// The vertex shader reads those grids and tessellates them on the fly, adding real bark relief up close.
import { v3, clamp, rng, lerp } from './math.js';
const { sub, cross, dot, norm, len, mad } = v3, TAU = Math.PI * 2;
export const WTEX = 2048;

const nSideOf = (r) => r > .85 ? 112 : r > .3 ? 64 : r > .12 ? 32 : r > .05 ? 16 : r > .018 ? 10 : r > .0085 ? 6 : 5;
// The rings of a branch's bark: one per point of its path, then a few more that close the end.
// Thick ends get a rounded or, on broken wood, a splintered stump; thin ones run out to a point.
function skin(b) {
  if (b.skin) return b.skin; const L = b.pts.map((p, i) => ({ p, i, a: 0 })), m = b.pts.length, cap = (i, s) => { const p = b.pts[i], n = p[3] > .06 ? 5 : p[3] > .012 ? 3 : 1; return Array.from({ length: n }, (_, k) => ({ p, i, a: s * (k + 1) / n * Math.PI / 2 })); };
  L.push(...cap(m - 1, 1)); if (b.loose) L.unshift(...cap(0, -1).reverse()); b.lead = L.findIndex(q => !q.a); return b.skin = L;
}
// Where every branch's grid lives in the shared table.
export function layout(F) { let total = 0; for (const b of F.branches) { b.rMax = Math.max(...b.pts.map(p => p[3])); b.nSide = nSideOf(b.rMax); b.base = total; total += b.nSide * skin(b).length; } return total; }

// The branches as plain numbers, to hand to the workers.
export function pack(F) {
  const B = F.branches, n = B.reduce((a, b) => a + b.pts.length, 0), head = new Float64Array(B.length * 9), pts = new Float64Array(n * 4); let o = 0;
  B.forEach((b, i) => { head.set([b.pts.length, b.tree, b.level, b.mat, b.flex0, b.flex1, b.solid ? 1 : 0, b.loose ? 1 : 0, b.wob || 0], i * 9); for (const p of b.pts) { pts[o++] = p[0]; pts[o++] = p[1]; pts[o++] = p[2]; pts[o++] = p[3]; } });
  return { head, pts };
}
export function unpack({ head, pts }) {
  const B = []; let o = 0; for (let i = 0; i < head.length / 9; i++) { const h = head.subarray(i * 9, i * 9 + 9), P = []; for (let k = 0; k < h[0]; k++, o += 4) P.push([pts[o], pts[o + 1], pts[o + 2], pts[o + 3]]); B.push({ id: i, pts: P, tree: h[1], level: h[2], mat: h[3], flex0: h[4], flex1: h[5], solid: !!h[6], loose: !!h[7], wob: h[8] }); }
  return B;
}
// Is every strip of bark where its branch is? Returns the first and last branch that are not, or null.
export function astray(F, pos) {
  let a = -1, z = -1; F.branches.forEach((b, i) => {
    const S = skin(b); for (let h = 0; h < S.length; h++) { const p = S[h].p, far = p[3] * 1.8 + .1; for (let j = 0; j < b.nSide; j += b.nSide >> 1 || 1) { const o = (b.base + h * b.nSide + j) * 4; if (!(Math.abs(pos[o] - p[0]) < far && Math.abs(pos[o + 1] - p[1]) < far && Math.abs(pos[o + 2] - p[2]) < far && Math.abs(pos[o + 3] - p[3]) < 1e-3)) { if (a < 0) a = i; z = i; return; } } }
  });
  return a < 0 ? null : [a, z + 1];
}

// Surface points for branches [from, to): the heavy part, run in workers.
export function sculpt(F, field, from, to, pos, nor, off, tick) {
  const n = [0, 0, 0];
  for (let bi = from; bi < to; bi++) {
    const b = F.branches[bi], S = skin(b), P = b.pts, m = P.length, broken = b.mat == 8, N = b.nSide, fit = b.level <= 2 && b.rMax > .01 && b.solid;
    let T = norm(sub(P[1], P[0])), X = Math.abs(T[1]) > .9 ? norm(cross([1, 0, 0], T)) : norm(cross([0, 1, 0], T)), w = 0, along = 0;
    for (let h = 0; h < S.length; h++) {
      const { p, i, a: tip } = S[h], ct = Math.cos(tip), st = Math.sin(tip), t = norm(sub(P[Math.min(m - 1, i + 1)], P[Math.max(0, i - 1)]));
      X = norm(mad(X, t, -dot(X, t))); const Y = cross(t, X), r = p[3], rlim = r * 1.45 + .06;
      along += i && !tip ? len(sub(p, P[i - 1])) : 0; const fitR = fit && (b.level < 2 ? r > .02 || along < .3 : along < .22);
      const flex = b.flex0 + (b.flex1 - b.flex0) * i / (m - 1);
      for (let j = 0; j < N; j++) {
        const a = j / N * TAU, c = Math.cos(a), s = Math.sin(a), d = [X[0] * c + Y[0] * s, X[1] * c + Y[1] * s, X[2] * c + Y[2] * s].map((x, k) => x * ct + t[k] * st); let q = r * .97;
        if (fitR) {
          q = r * .8; let e = field.sd(p[0] + d[0] * q, p[1] + d[1] * q, p[2] + d[2] * q); if (e > 0) q = r * .3;
          for (let k = 0; k < 9; k++) { if (k || q < r * .5) e = field.sd(p[0] + d[0] * q, p[1] + d[1] * q, p[2] + d[2] * q); if (e > -.0012 && (e < .0015 || !k)) break; q -= e * .97; if (q > rlim) { q = rlim; break; } }   // deep inside blended wood the field overstates the distance: step back when overshooting
        }
        let own = true; if (tip && r > .02 && broken) q *= 1 - Math.abs(st) * (.34 + .16 * Math.sin(a * 5 + bi) * ct + .1 * Math.sin(a * 11 + bi * 2) * ct);
        if (fitR && !tip && q > r * .5) { field.wood(p[0] + d[0] * q, p[1] + d[1] * q, p[2] + d[2] * q); const nr = field.near; if (nr.branch >= 0 && nr.branch != b.id) { const k = Math.min(.26, Math.min(r, nr.r) * 1.3); const dive = q - r - nr.q - .45 * k - .006; if (dive > 0) q = Math.max(q - dive * 1.3, Math.min(q, r * .9)); } }
        const o = (b.base - off + h * N + j) * 4, x = p[0] + d[0] * q, y = p[1] + d[1] * q, z = p[2] + d[2] * q; pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; pos[o + 3] = r;
        if (fitR && own) field.grad(x, y, z, clamp(r * .12, .003, .03), n); else { n[0] = d[0]; n[1] = d[1]; n[2] = d[2]; }
        // octahedral normal
        const l = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]); let u = n[0] / l, v = n[2] / l; if (n[1] < 0) { const uu = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1), vv = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = uu; v = vv; }
        nor[o] = u; nor[o + 1] = v; nor[o + 2] = flex; nor[o + 3] = w;
      }
      const e = S[h + 1]; if (e) w += e.i == i ? Math.abs(e.a - tip) / TAU : len(sub(e.p, p)) / (TAU * (r + e.p[3]) * .5);
    }
    if (tick && bi % 300 == 0) tick((bi - from) / (to - from));
  }
}

// Cut the finished grids into half-metre chunks for culling and level of detail.
export function cut(F, pos, nor, total) {
  const H = Math.ceil(total / WTEX), chunks = [], R = rng(5);
  for (const b of F.branches) {
    const P = skin(b).map(q => q.p), m = P.length, first = b.lead, last = b.lead + b.pts.length - 1, N = b.nSide, tree = F.trees[b.tree];
    // cut into chunks of roughly half a metre
    const circ = TAU * b.rMax, cc = Math.max(1, Math.round(circ / .62)), cols = (N == 112 ? [8, 16] : [1, 2, 4, 8]).filter(k => N % k == 0).reduce((a, k) => Math.abs(k - cc) < Math.abs(a - cc) ? k : a), nc = N / cols;
    let L = 0; for (let i = 0; i < m - 1; i++) L += len(sub(P[i + 1], P[i])); const nr = Math.max(1, Math.round((m - 1) / Math.max(1, L / .55))), seed = R();
    for (let i = 0, rr; i < m - 1; i += rr) {
      const stop = i < first ? first : i < last && P[last][3] > .012 ? last : m - 1; rr = Math.min(nr, stop - i); if (i < first || i >= last) rr = stop - i; const a = P[i], e = P[i + rr], mid = P[i + (rr >> 1)], rad = Math.max(a[3], mid[3]);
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
