// The world as one signed distance field: ground plus every branch, smoothly fused.
// The bark geometry is projected onto it and the squirrel walks on it, so what you see is what you climb.
import { noise3, fbm2, clamp, smooth, lerp } from './math.js';

export const GN = 512, GS = 112;            // ground grid: samples per side, metres per side
const CELL = .5, X0 = -46, Y0 = -3, NX = 184, NY = 88, MARGIN = .3;

// The forest stands on an island in a lake. The shore is a radius for every direction, with bays and points;
// the far bank is described the same way (the shader for the distant forest repeats this formula).
export const WATER = -1.3;
export const shore = (a) => 37.2 + 2.6 * Math.sin(2 * a + 2.5) + 1.9 * Math.sin(3 * a - .4) + 1.2 * Math.sin(5 * a + 1.1) + .7 * Math.sin(9 * a + .3) + .4 * Math.sin(16 * a + 2);
export const farShore = (a) => 106 + 9 * Math.sin(2 * a + .7) + 6 * Math.sin(3 * a + 2.1) + 3.5 * Math.sin(7 * a);
const inland = (x, z) => shore(Math.atan2(z, x)) - Math.hypot(x, z);   // metres from the shoreline, negative over water

export class Field {
  constructor() {
    this.h = new Float32Array(GN * GN);
    this.mounds = [];
    this.seg = []; this.n = 0;
    this.near = { branch: -1, t: 0, seg: -1 }; this.brush = 0;   // wood thinner than `brush` gives way (set while the squirrel walks)
  }
  buildGround() {
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
      const x = (i / (GN - 1) - .5) * GS, z = (j / (GN - 1) - .5) * GS;
      let y = fbm2(x * .045 + 3.1, z * .045 - 1.7, 3) * 2.1 + fbm2(x * .33, z * .33, 3) * .22;
      for (const m of this.mounds) { const d = Math.hypot(x - m[0], z - m[1]) / m[2]; if (d < 3) y += m[3] * Math.exp(-d * d); }
      const e = inland(x, z);
      if (e < 9) {
        const st = .75 + .55 * noise3(x * .11 + 4, 1.7, z * .11), rough = fbm2(x * .55 + 8, z * .55, 3) * .3;   // some banks are steep, some slip in gently
        const bank = e > 0 ? WATER + .46 * st * Math.pow(e, .86) + rough * Math.min(1, .25 + e * .3) : WATER - Math.min(3.4, (.13 * -e + .034 * e * e) * st) + rough * .5;
        y = lerp(bank, y, smooth(-.5, 9, e));
      }
      this.h[j * GN + i] = y;
    }
  }
  inland(x, z) { return inland(x, z); }
  // Under a copied tree with roots the ground repeats the patch its original grew on, so the roots sit as snugly.
  stamp(L) {
    const h0 = this.h.slice(), cell = GS / (GN - 1), own = new Field.Plain(h0);
    for (const c of L) {
      const s = c.s, r0 = c.foot * s, r1 = r0 + 1.3, co = Math.cos(c.rot), si = Math.sin(c.rot), b = c.base, y0 = own.ground(c.x, c.z), yb = own.ground(b[0], b[2]);
      const i0 = Math.floor((c.x - r1) / cell + (GN - 1) / 2), i1 = Math.ceil((c.x + r1) / cell + (GN - 1) / 2), j0 = Math.floor((c.z - r1) / cell + (GN - 1) / 2), j1 = Math.ceil((c.z + r1) / cell + (GN - 1) / 2);
      for (let j = Math.max(0, j0); j <= Math.min(GN - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(GN - 1, i1); i++) {
        const x = (i / (GN - 1) - .5) * GS - c.x, z = (j / (GN - 1) - .5) * GS - c.z, d = Math.hypot(x, z); if (d > r1) continue;
        const k = 1 - smooth(r0, r1, d), y = y0 + s * (own.ground(b[0] + (co * x - si * z) / s, b[2] + (co * z + si * x) / s) - yb), o = j * GN + i; this.h[o] = lerp(this.h[o], y, k);
      }
      c.y = y0;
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
    this.wob = new Float32Array(branches.length); this.tree = Int32Array.from(branches, b => b.tree); this.holes = [];
    const start = this.start = new Uint32Array(NX * NY * NX + 1); let k = 0;
    for (const b of branches) {
      this.wob[b.id] = b.wob || 0; if (!b.solid) continue; const m = b.pts.length - 1;
      for (let i = 0; i < m; i++, k++) {
        const p = b.pts[i], q = b.pts[i + 1], o = k * 8; S[o] = p[0]; S[o + 1] = p[1]; S[o + 2] = p[2]; S[o + 3] = p[3]; S[o + 4] = q[0]; S[o + 5] = q[1]; S[o + 6] = q[2]; S[o + 7] = q[3]; B[k] = b.id;
        F[k * 2] = b.flex0 + (b.flex1 - b.flex0) * i / m; F[k * 2 + 1] = b.flex0 + (b.flex1 - b.flex0) * (i + 1) / m;
      }
    }
    // every cell a capsule can reach
    const each = (f) => { for (let k = 0; k < n; k++) {
      const o = k * 8, px = S[o], py = S[o + 1], pz = S[o + 2], dx = S[o + 4] - px, dy = S[o + 5] - py, dz = S[o + 6] - pz, R = Math.max(S[o + 3], S[o + 7]) * 1.15 + MARGIN, R2 = (R + .87 * CELL) ** 2, dd = dx * dx + dy * dy + dz * dz + 1e-9;
      const x0 = Math.max(0, Math.floor((Math.min(px, px + dx) - R - X0) / CELL)), x1 = Math.min(NX - 1, Math.floor((Math.max(px, px + dx) + R - X0) / CELL)), y0 = Math.max(0, Math.floor((Math.min(py, py + dy) - R - Y0) / CELL)), y1 = Math.min(NY - 1, Math.floor((Math.max(py, py + dy) + R - Y0) / CELL)), z0 = Math.max(0, Math.floor((Math.min(pz, pz + dz) - R - X0) / CELL)), z1 = Math.min(NX - 1, Math.floor((Math.max(pz, pz + dz) + R - X0) / CELL));
      for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        const cx = (x + .5) * CELL + X0 - px, cy = (y + .5) * CELL + Y0 - py, cz = (z + .5) * CELL + X0 - pz; let t = (cx * dx + cy * dy + cz * dz) / dd; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = cx - dx * t, ey = cy - dy * t, ez = cz - dz * t;
        if (ex * ex + ey * ey + ez * ez <= R2) f((y * NX + z) * NX + x, k);
      }
    } };
    each((c) => { start[c + 1]++; }); for (let i = 1; i < start.length; i++) start[i] += start[i - 1];
    const list = this.list = new Uint32Array(start[start.length - 1]); each((c, k) => { list[start[c]++] = k; }); for (let i = start.length - 1; i > 0; i--) start[i] = start[i - 1]; start[0] = 0;
    this.n = n;
  }
  // Copied trees: no branches of their own here. A query near one is carried back to where its original stands.
  setCopies(L) {
    this.copies = L; const n = this.cn = 48, w = this.cw = 104 / n; this.at = Array.from({ length: n * n }, () => []);
    for (const c of L) { const R = c.reach + 1.5; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + .5) * w - 52, z = (j + .5) * w - 52; if (Math.hypot(x - c.mid[0], z - c.mid[1]) < R + w * .71) this.at[j * n + i].push(c); } }
  }
  // Signed distance to wood only (no ground); `near` tells which branch, and which copy it belongs to.
  wood(x, y, z) {
    // `cap` is only a promise that nothing is nearer; `real` is the distance to wood that is there
    let d = this.own(x, y, z, -1, this.brush); const near = this.near; near.copy = null; let real = near.branch >= 0 ? d : 1e9; this.real = real; if (!this.at) return d;
    const n = this.cn, i = Math.floor((x + 52) / this.cw), j = Math.floor((z + 52) / this.cw); if (i < 0 || j < 0 || i >= n || j >= n) return d;
    const L = this.at[j * n + i]; if (!L.length) return d;
    let b = near.branch, g = near.seg, t = near.t, r = near.r, q = near.q, w = null;
    for (const c of L) {
      if (y > c.top || Math.hypot(x - c.mid[0], z - c.mid[1]) > c.reach + .4) continue;
      const o = c.back(x, y, z), e = this.own(o[0], o[1], o[2], c.proto, Math.max(this.brush, c.s < .6 ? .0045 : .0024) / c.s) * c.s;   // needles of small spruces carry no one
      if (e < d) d = e; if (near.branch >= 0 && e < real) real = e;
      if (near.branch >= 0 && (b < 0 || near.q * c.s < q)) { b = near.branch; g = near.seg; t = near.t; r = near.r * c.s; q = near.q * c.s; w = c; }
    }
    near.branch = b; near.seg = g; near.t = t; near.r = r; near.q = q; near.copy = w; this.real = real; return d;
  }
  // Direction of the wood last found, in the world.
  axis() { const S = this.S, o = Math.max(0, this.near.seg) * 8, v = [S[o + 4] - S[o], S[o + 5] - S[o + 1], S[o + 6] - S[o + 2]], c = this.near.copy, l = Math.hypot(...v) || 1, u = [v[0] / l, v[1] / l, v[2] / l]; return c ? c.turn(u) : u; }
  // The point on the centre line of the wood last found, in the world.
  core() { const S = this.S, n = this.near, o = n.seg * 8, p = [0, 1, 2].map(k => S[o + k] + (S[o + 4 + k] - S[o + k]) * n.t); return n.copy ? n.copy.fwd(p) : p; }
  own(x, y, z, only, fine = 0) {
    const X = Math.floor((x - X0) / CELL), Y = Math.floor((y - Y0) / CELL), Z = Math.floor((z - X0) / CELL), near = this.near;
    near.branch = -1; near.r = 1; near.q = 1e9;
    if (!(X >= 0 && Z >= 0 && Y >= 0 && X < NX && Z < NX && Y < NY)) return MARGIN;
    const c = (Y * NX + Z) * NX + X, S = this.S, B = this.B, L = this.list, T = this.tree, e = this.start[c + 1];
    let d = MARGIN, dr = .05, best = 1e9, cur = -1, cd = 1e9, cr = 0;
    for (let i = this.start[c]; i <= e; i++) {
      const s = i < e ? L[i] : -1, b = s < 0 ? -2 : B[s]; if (b >= 0 && (only >= 0 ? T[b] !== only || S[s * 8 + 3] < fine : S[s * 8 + 3] < fine)) continue;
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
    if (only < 0) for (const o of this.holes) { const q = o[4] - Math.hypot(x - o[0], (y - o[1]) * o[3], z - o[2]); if (q > -.3 || q > d) { const k = .05, h = Math.max(k - Math.abs(d - q), 0) / k; d = Math.max(d, q) + h * h * k * .25; } }
    return d;
  }
  sd(x, y, z) {
    const g = (y - this.ground(x, z)) * .93, d = this.wood(x, y, z);
    if (g > .5) return Math.min(d, g);
    // only real wood swells into the ground; blending the promise as well once raised invisible steps around small trees
    const w = this.real; if (w > 1e8) return Math.min(d, g);
    const k = Math.min(.28, this.near.r * .9 + .02), h = Math.max(k - Math.abs(w - g), 0) / k;
    if (g < d) this.near.branch = -1;
    return Math.min(d, Math.min(w, g) - h * h * k * .25);
  }
  // Nearest wood at least `r0` thick, the capsules alone. `out` receives the way out of it and its thickness.
  thick(x, y, z, r0, out) {
    const X = Math.floor((x - X0) / CELL), Y = Math.floor((y - Y0) / CELL), Z = Math.floor((z - X0) / CELL); let d = 1e9; if (!(X >= 0 && Z >= 0 && Y >= 0 && X < NX && Z < NX && Y < NY)) return d;
    const c = (Y * NX + Z) * NX + X, S = this.S, L = this.list;
    for (let i = this.start[c], e = this.start[c + 1]; i < e; i++) {
      const o = L[i] * 8, r1 = S[o + 3], r2 = S[o + 7]; if (r1 < r0 && r2 < r0) continue; const ax = S[o], ay = S[o + 1], az = S[o + 2], dx = S[o + 4] - ax, dy = S[o + 5] - ay, dz = S[o + 6] - az, px = x - ax, py = y - ay, pz = z - az;
      let t = (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz + 1e-12); t = t < 0 ? 0 : t > 1 ? 1 : t; const r = r1 + (r2 - r1) * t; if (r < r0) continue;
      const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t, l = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1e-6; if (l - r < d) { d = l - r; out[0] = qx / l; out[1] = qy / l; out[2] = qz / l; out[3] = r; }
    }
    return d;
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
Field.Plain = class { constructor(h) { this.h = h; } }; Field.Plain.prototype.ground = Field.prototype.ground;
