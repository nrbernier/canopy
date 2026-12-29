// Footprints in the snow. A bounding squirrel sets its small front feet down first, side by side, and swings the bigger hind
// feet past them, so in each group of four the hind prints (45 by 35 mm, five toes) lie ahead of the front ones (35 by 25 mm,
// four toes). Every print is a small patch of the snow with a real hollow in it; new snow fills them again.
import * as THREE from '../lib/three.module.min.js';
import { TRACK_VS, TRACK_FS } from './glsl.js';
import { v3, clamp, lerp, smooth } from './math.js';
const { add, sub, mul, mad, dot, cross, len, norm } = v3, TILE = 64, SIZE = .064;

// Depth of a print, in millimetres from the middle of the foot, toes forward: 1 deepest, below 0 the snow pushed up around it.
const FEET = [
  { pads: [[0, -2, 8, 7.5], [-3.5, -10, 4.6, 4.4], [3.5, -10, 4.6, 4.4]], toes: [[-3, 6, -4, 14], [3, 6, 4, 14], [-7.5, 3, -11, 9.5], [7.5, 3, 11, 9.5]], r: 2.5, claw: 4.4 },
  { pads: [[0, -2, 11, 8], [0, -11, 7.5, 9], [0, -17, 5.6, 5.5]], toes: [[-5.5, 6, -6.5, 17], [0, 7, 0, 18.5], [5.5, 6, 6.5, 17], [-11, 2, -15, 9], [11, 2, 15, 9]], r: 2.7, claw: 3.6 }];
export function print(k, x, y) {
  const F = FEET[k], hyp = Math.hypot; let deep = 0, near = 99; const soft = (d, e) => smooth(e, -e, d);
  for (const [cx, cy, rx, ry] of F.pads) { const d = (hyp((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry); near = Math.min(near, d); deep = Math.max(deep, soft(d, 2.2)); }
  for (const [ax, ay, bx, by] of F.toes) { const ex = bx - ax, ey = by - ay, t = clamp(((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey), 0, 1), d = hyp(x - ax - ex * t, y - ay - ey * t) - F.r, l = hyp(ex, ey), c = hyp(x - bx - ex / l * F.claw, y - by - ey / l * F.claw) - .5; near = Math.min(near, d); deep = Math.max(deep, .86 * soft(d, 1.5), .5 * soft(c, 1.1)); }
  const sunk = smooth(4, -2.5, near) * .34, u = clamp((near - 1) / 10, 0, 1), rim = .025 * Math.sin(u * Math.PI) ** 2 * (.7 + .3 * Math.sin(x * .5 + y * .37 + k)); return sunk + deep * .66 - rim;
}
// Kept in half floats, with its own smaller copies: in eight bits the slopes would come out in steps.
const half = (x) => { if (x <= 0) return 0; let e = Math.floor(Math.log2(x)); if (e < -14) return Math.round(x * 16777216); let m = Math.round((x / 2 ** e - 1) * 1024); if (m == 1024) { m = 0; e++; } return (e + 15) << 10 | m; };
const sheet = () => { const n = TILE; let w = n * 2, h = n, F = new Float32Array(w * h); for (let k = 0; k < 2; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = (i + .5) / n * 64 - 32, y = (j + .5) / n * 64 - 32; F[j * w + k * n + i] = .2 + .8 * print(k, x, y) * smooth(32, 27, Math.max(Math.abs(x), Math.abs(y))); }
  const mips = []; while (true) { const D = new Uint16Array(w * h * 4); F.forEach((v, i) => { D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = half(v); D[i * 4 + 3] = half(1); }); mips.push({ data: D, width: w, height: h }); if (w == 1 && h == 1) break; const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), G = new Float32Array(W * H), a = w > 1 ? 1 : 0, b = h > 1 ? 1 : 0; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = i * (a + 1), y = j * (b + 1); G[j * W + i] = (F[y * w + x] + F[y * w + x + a] + F[(y + b) * w + x] + F[(y + b) * w + x + a]) / 4; } F = G; w = W; h = H; }
  const t = new THREE.DataTexture(mips[0].data, n * 2, n, THREE.RGBAFormat, THREE.HalfFloatType); t.mipmaps = mips; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };

export class Tracks {
  constructor(R, field, paws, count) {
    this.R = R; this.f = field; this.paws = paws; this.max = count; this.n = 0; this.at = 0; this.fallen = 0; this.last = []; this.was = ['', '']; this.phi = 0; this.rest = 0; this.heavy = 0;
    const g = new THREE.InstancedBufferGeometry(), Q = 4, p = [], ix = []; for (let j = 0; j <= Q; j++) for (let i = 0; i <= Q; i++) p.push(i / Q * 2 - 1, j / Q * 2 - 1); for (let j = 0; j < Q; j++) for (let i = 0; i < Q; i++) { const a = j * (Q + 1) + i; ix.push(a, a + 1, a + Q + 1, a + 1, a + Q + 2, a + Q + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 2)); g.setIndex(ix); this.A = ['aP', 'aN', 'aK'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 0;
    this.u = { value: 0 }; this.mesh = new THREE.Mesh(g, R.mat(TRACK_VS, TRACK_FS, { side: 2, u: { tPrint: { value: sheet() }, uFallen: this.u } })); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.visible = false; R.scene.add(this.mesh);
  }
  clear() { this.n = this.at = 0; this.last = []; this.mesh.geometry.instanceCount = 0; this.mesh.visible = false; }
  // One foot: where, on what, toes which way; kind 0 front, 1 hind; side -1 left, 1 right.
  put(p, n, d, kind, side, deep, P) {
    if (n[1] < .62) return; const wood = P.branch >= 0; if (wood && P.r < .055) return; if (!wood && p[1] < this.R.u.uWater.value + .10) return;
    for (const q of this.last) if (q[1] == kind && len(sub(q[0], p)) < .012) return; this.last.push([p, kind]); if (this.last.length > 8) this.last.shift();
    const i = this.at * 4, [a, b, c] = this.A.map(x => x.array), t = norm(sub(d, mul(n, dot(d, n)))); a.set([...p, Math.atan2(t[0], t[2])], i); b.set([...n, wood ? 1 + P.r : 0], i); c.set([this.fallen, deep, kind + (side < 0 ? 2 : 0), wood ? P.flex : 0], i);
    for (const x of this.A) { x.addUpdateRange(i, 4); x.needsUpdate = true; } this.at = (this.at + 1) % this.max; this.n = Math.min(this.max, this.n + 1); this.mesh.geometry.instanceCount = this.n;
  }
  ground(p) { const g = this.paws.ground(p, 3); return g; }
  landed(imp) { this.heavy = clamp(.5 + imp * .16, .6, 1.5); this.rest = 0; }
  update(dt, P, falling) {
    const snow = this.R.u.uSnow.value; this.fallen += falling * dt; this.u.value = this.fallen; if (snow < .3) { if (this.n) this.clear(); return; } this.mesh.visible = this.n > 0;
    const G = P.g8, F = P.fwd, N = P.n, S = norm(cross(F, N)), going = P.speed > .05, v = going ? norm(P.v) : F, deep = clamp(.72 + P.speed * .08, .7, 1);
    if (P.air || P.swim) { this.was = ['', '']; this.phi = 0; this.away = true; return; }
    const hind = (o, d, w, k) => { for (const s of [-1, 1]) { const g = this.ground(mad(mad(P.p, v, o), S, s * w)); this.put(g.p, g.n, norm(mad(d, S, s * .16)), 1, s, k, P); } };
    this.paws.arms.forEach((a, i) => {
      if (a.st == 'plant' && a.p && this.was[i] !== a.p) this.put(a.p, a.n, norm(mad(a.d, S, a.s * .08)), 0, a.s, this.heavy || deep * .9, P);
      else if (a.st != 'plant' && this.was[i] && G.mode == 'walk' && going) { const q = this.was[i], g = this.ground(mad(mad(q, v, -.010), S, a.s * .008)); this.put(g.p, g.n, norm(mad(v, S, a.s * .14)), 1, a.s, deep, P); }   // at a walk the hind foot steps where the front foot was
      this.was[i] = a.st == 'plant' ? a.p : null; });
    if (this.away) { this.away = false; hind(-.045, F, .034, this.heavy || 1); }
    else if (going && G.mode != 'walk' && this.phi < .24 && G.phi >= .24) hind(.004, v, .033, deep);   // in a bound they swing past the front feet and land ahead of them
    this.rest = going ? 0 : this.rest + dt; if (this.rest > .25 && this.rest - dt <= .25) hind(-.085, F, .030, .8); this.phi = G.phi; this.heavy = 0;
  }
}
