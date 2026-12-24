// The world as one signed distance field: ground plus every branch, smoothly fused.
// The bark geometry is projected onto it and the squirrel walks on it, so what you see is what you climb.
import { noise3, fbm2, clamp, smooth } from './math.js';

export const GN = 512, GS = 112;            // ground grid: samples per side, metres per side
const CELL = .5, X0 = -40, Y0 = -3, NX = 160, NY = 88, MARGIN = .3;

export class Field {
  constructor() {
    this.h = new Float32Array(GN * GN);
    this.mounds = [];
    this.seg = []; this.n = 0;
    this.near = { branch: -1, t: 0, seg: -1 };
  }
  buildGround() {
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const x = (i / (GN - 1) - .5) * GS, z = (j / (GN - 1) - .5) * GS;
      let y = fbm2(x * .045 + 3.1, z * .045 - 1.7, 3) * 2.1 + fbm2(x * .33, z * .33, 3) * .22;
      for (const m of this.mounds) { const d = Math.hypot(x - m[0], z - m[1]) / m[2]; if (d < 3) y += m[3] * Math.exp(-d * d); }
      this.h[j * GN + i] = y;
    }
  }
  ground(x, z) {
    const u = clamp((x / GS + .5) * (GN - 1), 0, GN - 1.001), v = clamp((z / GS + .5) * (GN - 1), 0, GN - 1.001);
    const i = u | 0, j = v | 0, f = u - i, g = v - j, h = this.h, k = j * GN + i;
    return (h[k] * (1 - f) + h[k + 1] * f) * (1 - g) + (h[k + GN] * (1 - f) + h[k + GN + 1] * f) * g;
  }
  // Branches: arrays of points [x,y,z,r]; flex tells how much wind moves them.
  setBranches(branches) {
    let n = 0; for (const b of branches) if (b.solid) n += b.pts.length - 1;
    const S = this.S = new Float32Array(n * 8), B = this.B = new Uint32Array(n), F = this.F = new Float32Array(n * 2);
    this.wob = new Float32Array(branches.length); this.holes = [];
    let k = 0;
    const count = new Uint32Array(NX * NY * NX + 1), items = [];
    for (const b of branches) {
      this.wob[b.id] = b.wob || 0;
      if (!b.solid) continue;
      const m = b.pts.length - 1;
      for (let i = 0; i < m; i++, k++) {
        const p = b.pts[i], q = b.pts[i + 1];
        S.set([p[0], p[1], p[2], p[3], q[0], q[1], q[2], q[3]], k * 8); B[k] = b.id;
        F[k * 2] = b.flex0 + (b.flex1 - b.flex0) * i / m; F[k * 2 + 1] = b.flex0 + (b.flex1 - b.flex0) * (i + 1) / m;
        const R = Math.max(p[3], q[3]) * 1.15 + MARGIN;
        const lo = [0, 1, 2].map(a => Math.floor((Math.min(p[a], q[a]) - R - (a == 1 ? Y0 : X0)) / CELL)), hi = [0, 1, 2].map(a => Math.floor((Math.max(p[a], q[a]) + R - (a == 1 ? Y0 : X0)) / CELL));
        for (let y = Math.max(0, lo[1]); y <= Math.min(NY - 1, hi[1]); y++) for (let z = Math.max(0, lo[2]); z <= Math.min(NX - 1, hi[2]); z++) for (let x = Math.max(0, lo[0]); x <= Math.min(NX - 1, hi[0]); x++) {
          // reject cells the capsule cannot reach
          const cx = (x + .5) * CELL + X0, cy = (y + .5) * CELL + Y0, cz = (z + .5) * CELL + X0, dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2];
          const t = clamp(((cx - p[0]) * dx + (cy - p[1]) * dy + (cz - p[2]) * dz) / (dx * dx + dy * dy + dz * dz + 1e-9), 0, 1);
          if (Math.hypot(cx - p[0] - dx * t, cy - p[1] - dy * t, cz - p[2] - dz * t) > R + .87 * CELL) continue;
          const c = (y * NX + z) * NX + x; count[c + 1]++; items.push(c, k);
        }
      }
    }
    for (let i = 1; i < count.length; i++) count[i] += count[i - 1];
    const start = this.start = count, list = this.list = new Uint32Array(items.length / 2), at = start.slice();
    for (let i = 0; i < items.length; i += 2) list[at[items[i]]++] = items[i + 1];
    this.n = n;
  }
  // Signed distance to wood only (no ground). `only` limits it to one branch.
  wood(x, y, z) {
    const X = Math.floor((x - X0) / CELL), Y = Math.floor((y - Y0) / CELL), Z = Math.floor((z - X0) / CELL), near = this.near;
    near.branch = -1; near.r = 1; near.q = 1e9;
    if (!(X >= 0 && Z >= 0 && Y >= 0 && X < NX && Z < NX && Y < NY)) return MARGIN;
    const c = (Y * NX + Z) * NX + X, S = this.S, B = this.B, L = this.list, e = this.start[c + 1];
    let d = MARGIN, dr = .05, best = 1e9, cur = -1, cd = 1e9, cr = 0;
    for (let i = this.start[c]; i <= e; i++) {
      const s = i < e ? L[i] : -1, b = s < 0 ? -2 : B[s];
      if (b !== cur) {
        if (cur >= 0 && cd < 1e8) {                         // fuse the finished branch into the total
          const w = this.wob[cur]; if (w > 0 && cd < .3) { const f = .9 / (cr + .06); cd -= w * cr * noise3(x * f, y * f * .6, z * f); }
          if (d >= MARGIN) { d = cd < MARGIN ? cd : MARGIN; dr = cr; }
          else { const k = Math.min(.26, Math.min(cr, dr) * 1.3) + .003, h = Math.max(k - Math.abs(d - cd), 0) / k; if (cd < d) dr = cr; d = Math.min(d, cd) - h * h * k * .25; }
        }
        cur = b; cd = 1e9; if (b < 0) break;
      }
      const o = s * 8, ax = S[o], ay = S[o + 1], az = S[o + 2], dx = S[o + 4] - ax, dy = S[o + 5] - ay, dz = S[o + 6] - az, px = x - ax, py = y - ay, pz = z - az;
      let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz + 1e-12); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t, r = S[o + 3] + (S[o + 7] - S[o + 3]) * t, q = Math.sqrt(qx * qx + qy * qy + qz * qz) - r;
      if (q < cd) { cd = q; cr = r; if (q < best) { best = q; near.branch = b; near.seg = s; near.t = t; near.r = r; near.q = q; } }
    }
    for (const o of this.holes) { const q = o[4] - Math.hypot(x - o[0], (y - o[1]) * o[3], z - o[2]); if (q > -.3 || q > d) { const k = .05, h = Math.max(k - Math.abs(d - q), 0) / k; d = Math.max(d, q) + h * h * k * .25; } }
    return d;
  }
  sd(x, y, z) {
    const g = (y - this.ground(x, z)) * .93, d = this.wood(x, y, z);
    if (g > .5) return Math.min(d, g);
    const k = Math.min(.28, this.near.r * .9 + .02), h = Math.max(k - Math.abs(d - g), 0) / k;
    if (g < d) this.near.branch = -1;
    return Math.min(d, g) - h * h * k * .25;
  }
  flexNear() { const n = this.near; if (n.branch < 0) return 0; return this.F[n.seg * 2] + (this.F[n.seg * 2 + 1] - this.F[n.seg * 2]) * n.t; }
  grad(x, y, z, e, out) {
    // tetrahedral differences: four samples instead of six
    const a = this.sd(x + e, y - e, z - e), b = this.sd(x - e, y - e, z + e), c = this.sd(x - e, y + e, z - e), d = this.sd(x + e, y + e, z + e);
    let gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d; const l = Math.hypot(gx, gy, gz) || 1;
    out[0] = gx / l; out[1] = gy / l; out[2] = gz / l; return out;
  }
  // Sphere-trace; returns distance or -1.
  ray(o, d, max, min = 0) {
    let t = min;
    for (let i = 0; i < 140 && t < max; i++) {
      const s = this.sd(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
      if (s < .004) return t;
      t += Math.max(s * .85, .006);
    }
    return -1;
  }
}
