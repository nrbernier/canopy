// Builds one real 3D twig per species (every leaf a curved, folded strip carrying a scanned leaf),
// at three levels of detail. Unit twigs grow along +Y with their upper face toward +Z.
import { rng, v3, quatFromBasis, lerp, clamp } from './math.js';
import { TWIGS, LEAVES } from './trees.js';
const { add, mul, mad, norm, cross, rot, sub, len } = v3, TAU = Math.PI * 2;

class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.v = []; this.i = []; this.j = []; this.k = []; this.area = 0; }
  vert(p, n, u, v, l, piv, ph) { this.p.push(...p); this.n.push(...n); this.u.push(u, v, l); this.v.push(...piv, ph); return this.p.length / 3 - 1; }
  // leaf strip: ns segments long; fold = V along the midrib; curl = droop of the tip
  leaf(base, dir, nor, L, rc, layer, ns, ph, o = {}) {
    dir = norm(dir); let side = norm(cross(dir, nor)); nor = cross(side, dir); const wide = o.wide || 1, cols = o.flat ? [0, 1] : [0, .5, 1], [x, y, w, h, px] = rc, fold = o.fold ?? .16, curl = o.curl ?? .25, base0 = this.p.length / 3;
    let p = base.slice(), d = dir, n = nor; const step = L / ns, bend = curl / ns; this.area += L * L * w / h * .6 * wide;
    for (let i = 0; i <= ns; i++) {
      const s = i / ns;
      for (const c of cols) { const u = c == .5 ? clamp(px, x, x + w) : x + w * c, off = (u - px) / h * L * wide, q = add(mad(p, side, off), mul(n, Math.abs(off) * fold + (o.wave || 0) * Math.sin(s * 9 + c * 5) * L)); const nn = norm(mad(n, side, -Math.sign(off) * fold * (c == .5 ? 0 : 1))); this.vert(q, nn, u, y + h * (1 - s), layer, base, ph); }
      p = mad(p, d, step); d = rot(d, side, -bend); n = rot(n, side, -bend);
    }
    const C = cols.length; for (let i = 0; i < ns; i++) for (let c = 0; c < C - 1; c++) { const a = base0 + i * C + c; this.i.push(a, a + 1, a + C, a + 1, a + C + 1, a + C); }
  }
  stem(pts, r0, r1, ph, sides = 3) {
    const b = this.p.length / 3; pts.forEach((p, i) => { const d = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(0, i - 1)])), x = norm(cross(d, [.3, .1, 1])), y = cross(d, x), r = lerp(r0, r1, i / (pts.length - 1)); for (let k = 0; k < sides; k++) { const a = k / sides * TAU, n = add(mul(x, Math.cos(a)), mul(y, Math.sin(a))); this.vert(mad(p, n, r), n, 0, 0, -1, p, ph); } });
    for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < sides; k++) { const a = b + i * sides + k, c = b + i * sides + (k + 1) % sides; (this.apart ? this.j : this.i).push(a, a + sides, c, c, a + sides, c + sides); }
  }
  // a winter bud: a slim pointed spindle where the leaf will come
  bud(p, d, L, w, ph) { d = norm(d); const x = norm(cross(d, [.2, .9, .4])), y = cross(d, x), b = this.p.length / 3; this.vert(p, mul(d, -1), 0, 0, -7, p, ph); for (let k = 0; k < 3; k++) { const a = k / 3 * TAU, n = add(mul(x, Math.cos(a)), mul(y, Math.sin(a))); this.vert(mad(mad(p, d, L * .38), n, w), n, 0, 0, -7, p, ph); } this.vert(mad(p, d, L), d, 0, 0, -7, p, ph); for (let k = 0; k < 3; k++) { const n = (k + 1) % 3; this.k.push(b, b + 1 + n, b + 1 + k, b + 4, b + 1 + k, b + 1 + n); } }
  // leaves first, then wood, then buds, so that each season can draw just what it has
  close() { this.parts = [this.i.length, this.j.length, this.k.length]; this.i = this.i.concat(this.j, this.k); return this; }
  needle(p, d, n, L, w, ph, seg = 1, piv = p) {
    const s = mul(norm(cross(d, n)), w * .5), b = this.p.length / 3; let q = p.slice(); d = norm(d); const sd = norm(s);
    for (let i = 0; i <= seg; i++) { const k = i == seg ? .25 : 1; this.vert(mad(q, s, -k), norm(cross(sd, d)), 0, 0, -2, piv, ph); this.vert(mad(q, s, k), norm(cross(sd, d)), 0, 0, -2, piv, ph); q = mad(q, d, L / seg); d = rot(d, sd, -.18); }
    for (let i = 0; i < seg; i++) { const a = b + i * 2; this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } this.area += L * w;
  }
}
const curve = (p, d, L, n, bend, R, jig = .08) => { const o = [p]; d = norm(d); for (let i = 0; i < n; i++) { p = mad(p, d, L / n); o.push(p); d = norm(add(d, [bend[0] / n + R.g() * jig, bend[1] / n + R.g() * jig, bend[2] / n + R.g() * jig * .6])); } return o; };
const along = (c, t) => { const f = t * (c.length - 1), i = Math.min(c.length - 2, f | 0), g = f - i; return { p: v3.mix(c[i], c[i + 1], g), d: norm(sub(c[i + 1], c[i])) }; };

const BROAD = { // L: leaf length relative to the twig; ang: leaf angle; alternate leaves along main stem and side shoots
  oak: { L: .25, n: 6, shoots: 4, ns: 4, ang: .85, tilt: .5, curl: .5, bunch: true }, beech: { L: .175, n: 8, shoots: 5, ns: 5, ang: .9, tilt: .16, curl: .22 },
  birch: { L: .125, n: 9, shoots: 6, ns: 5, ang: .8, tilt: .7, curl: .35, hang: true }, maple: { L: .31, n: 4, shoots: 2, ns: 3, ang: .8, tilt: .35, curl: .6 },
  linden: { L: .22, n: 6, shoots: 4, ns: 4, ang: .85, tilt: .3, curl: .5 }, hornbeam: { L: .18, n: 8, shoots: 5, ns: 5, ang: .9, tilt: .18, curl: .25 }, hazel: { L: .24, n: 5, shoots: 3, ns: 4, ang: .9, tilt: .25, curl: .45 },
};
function broad(name, rects, lod) {
  const s = BROAD[name], R = rng(17 + TWIGS.indexOf(name)), g = new Geo(), layer = LEAVES.indexOf(name), ns = lod == 0 ? 4 : 1, budL = { beech: .062, oak: .026, hornbeam: .032 }[name] || .030; g.apart = true; const opt = { flat: lod > 0, curl: s.curl, fold: lod ? 0 : .18, wave: lod ? 0 : .012 };
  let k = 0; const put = (p, d, up, L) => { const rc = rects[k++ % rects.length], ph = R(); if (!lod) g.bud(p, d, budL, name == 'beech' ? .0062 : .0085, ph); g.leaf(p, d, norm(add(up, [R.g() * s.tilt, R.g() * s.tilt, 0])), L * (ns == 1 ? 1.02 : 1), rc, layer, ns, ph, opt); };
  const line = (c, n, L, th) => { { const ph = R(); if (lod == 0) g.stem(c, th, th * .45, ph); else g.stem([c[0], c[c.length >> 1], c[c.length - 1]], th * 1.15, th * .7, ph); } let sd = R() < .5 ? 1 : -1; for (let i = 0; i < n; i++) { const t = s.bunch ? lerp(.35, 1, Math.pow((i + .5) / n, .55)) : lerp(.12, .97, (i + .5) / n), a = along(c, Math.min(t, .999)); sd = -sd; const z = [0, 0, 1], side = norm(cross(a.d, z)); const an = s.ang * (1.15 - .5 * t) + R.g() * .18, d = add(mul(a.d, Math.cos(an)), mul(side, Math.sin(an) * sd)); d[2] += R.g() * .22 + (s.hang ? -.35 : .04); put(a.p, d, z, L * R.r(.75, 1.15) * (t < .25 ? .8 : 1)); } const e = along(c, .999); put(e.p, add(e.d, [R.g() * .2, 0, R.g() * .15]), [0, 0, 1], L * .95); };
  const main = curve([0, 0, 0], [0, 1, .03], .78, 6, [R.g() * .2, 0, s.hang ? -.4 : -.12], R); line(main, s.n, s.L, .0085);
  let sd = 1; for (let i = 0; i < s.shoots; i++) { const t = lerp(.12, .72, i / s.shoots + .08), a = along(main, t); sd = -sd; const side = norm(cross(a.d, [0, 0, 1])), c = curve(a.p, add(mul(a.d, .8), mul(side, .72 * sd)), lerp(.46, .24, t) * R.r(.85, 1.1), 4, [0, .3, s.hang ? -.5 : -.12], R); line(c, Math.max(2, Math.round(s.n * .55)), s.L * .92, .0055); }
  return g.close();
}
function conifer(kind, rects, lod) {
  const R = rng(kind == 'pine' ? 5 : 6), g = new Geo();
  if (kind == 'spruce') {
    const main = curve([0, 0, 0], [0, 1, 0], .92, 7, [0, 0, -.18], R, .03), arms = [[main, 1]]; let sd = 1;
    for (let i = 0; i < 9; i++) { const t = .1 + i * .088, a = along(main, t); sd = -sd; const side = norm(cross(a.d, [0, 0, 1])); arms.push([curve(a.p, add(mul(a.d, .75), mul(side, .8 * sd)), lerp(.44, .16, t) * R.r(.85, 1.1), 4, [0, .25, -.22], R, .04), .9]); }
    for (const [c, k] of arms) {
      let L = 0; for (let i = 1; i < c.length; i++) L += len(sub(c[i], c[i - 1]));
      if (lod != 1) { const far = lod == 2; g.stem(c, .0075 * k, .004, R()); const n = Math.round(L * (far ? 120 : 150));   // 2: fewer, broader needles, to be photographed for the distance
        for (let i = 0; i < n; i++) { const a = along(c, i / n), z = i * 2.4 + R.g() * .4, side = norm(cross(a.d, [0, 0, 1])), up = cross(side, a.d); let o = add(mul(side, Math.cos(z)), mul(up, Math.sin(z) * .75 + .22)); g.needle(a.p, add(mul(a.d, .8), o), a.d, .043 * R.r(.8, 1.15) * (far ? 1.15 : 1), far ? .015 : .0058, R(), 1); } }
      else { const a = along(c, 0), e = c[c.length - 1], d = sub(e, a.p), rc = rects[R.i(rects.length)]; for (const z of [0, 1.15, -1.15]) g.leaf(a.p, d, rot([0, 0, 1], norm(d), z), L * 1.12, rc, LEAVES.indexOf('fir'), 1, R(), { flat: true, curl: .1, fold: 0, wide: .40 }); }
    }
  } else { // pine: bare wood, then bottlebrush tufts of long paired needles
    const main = curve([0, 0, 0], [0, 1, 0], .55, 4, [0, 0, .25], R, .06), arms = [main]; for (let i = 0; i < 4; i++) { const a = along(main, .25 + i * .17), z = i * 2.3; arms.push(curve(a.p, [Math.cos(z) * .75, .8, Math.sin(z) * .55 + .25], .3 * R.r(.8, 1.1), 3, [0, .3, .4], R, .05)); }
    for (const c of arms) { g.stem(c, .013, .009, R()); const n = lod == 0 ? 120 : 34; for (let i = 0; i < n; i++) { const t = Math.pow(i / n, .75) * .999, a = along(c, lerp(.3, .999, t)), z = i * 2.4, side = norm(cross(a.d, [.2, .1, 1])), up = cross(side, a.d), o = add(mul(side, Math.cos(z)), mul(up, Math.sin(z))); g.needle(a.p, add(mul(a.d, lerp(.55, 1.5, t)), o), a.d, .2 * R.r(.8, 1.15), lod == 0 ? .0062 : .0175, R(), lod == 0 ? 2 : 1); } }
  }
  return g;
}
function fern(kind, rects, lod) {
  const R = rng(kind == 'fern' ? 31 : 32), g = new Geo(), poly = kind == 'polypody', n = poly ? 7 : 10, ns = [9, 5, 3][lod], layer = LEAVES.indexOf('fern');
  for (let i = 0; i < n; i++) { const a = i / n * TAU * (poly ? 1 : 1) + R.g() * .25, el = poly ? R.r(.5, 1.1) : R.r(.85, 1.2), o = [Math.cos(a), Math.sin(a), 0], d = add(mul(o, Math.cos(el)), [0, 0, Math.sin(el)]), up = add(mul(o, -Math.sin(el)), [0, 0, Math.cos(el)]); g.leaf(mul(o, poly ? .1 * R() : .025), d, up, R.r(.75, 1.05) * (poly ? .9 : 1), rects[i % rects.length], layer, ns, R(), { wide: poly ? 1.25 : 1.55, curl: poly ? R.r(1.1, 1.8) : R.r(1.2, 1.9), fold: .22, flat: lod == 2 }); }
  return g;
}
function ivy(rects, lod) {
  const R = rng(41), g = new Geo(); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .14 * Math.sqrt(i) , p = [Math.cos(a) * r, Math.sin(a) * r, .02 + R() * .05], z = R.g() * .7; g.leaf(p, [Math.sin(z), Math.cos(z), .25 + R() * .25], [R.g() * .4, -.2 + R.g() * .35, 1], .3 * R.r(.65, 1.15), rects[i % rects.length], LEAVES.indexOf('ivy'), lod ? 1 : 3, R(), { flat: lod > 0, fold: .1, curl: .35 }); }
  return g;
}
// a tuft of common reed, one unit tall: canes, long arching leaves, and last year's plumes
function reed(rects, lod) {
  const R = rng(47), g = new Geo(), layer = LEAVES.indexOf('grass');
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4, q = .035 + .05 * Math.sqrt(i), h = R.r(.68, .96), c = curve([Math.cos(a) * q, -.06, Math.sin(a) * q], [Math.cos(a) * .05 + R.g() * .04, 1, Math.sin(a) * .05 + R.g() * .04], h, lod ? 1 : 5, [R.g() * .07, 0, R.g() * .07], R, .015), plume = i % 3 != 2;
    if (lod) { const d = sub(c[1], c[0]); g.needle(c[0], d, [Math.cos(a), 0, Math.sin(a)], h, .0052, R(), 1, [0, 0, 0]); } else g.stem(c, .0030, .0017, R());
    const n = 5; for (let k = 0; k < n; k++) { const e = along(c, Math.min(.995, .3 + k * .155 + R() * .05)), z = a + k * Math.PI + R.g() * .5, o = [Math.cos(z), 0, Math.sin(z)]; g.leaf(e.p, add(mul(e.d, 1.05), mul(o, .8)), add(mul(e.d, .8), mul(o, -.8)), R.r(.24, .37), rects[(i + k) % rects.length], layer, lod ? 2 : 4, R(), { flat: true, fold: 0, curl: R.r(1, 1.9), wide: .62 }); }
    if (plume) { const e = along(c, .999), m = lod ? 7 : 44, L = R.r(.12, .17), sw = R.g() * 2; for (let k = 0; k < m; k++) { const z = k * 2.4 + sw, t = k / m, b = g.p.length / 3; g.needle(mad(e.p, [0, 1, 0], L * t * .85), add([Math.cos(z) * .55, 1, Math.sin(z) * .55], [.3 * Math.cos(sw), -.1, .3 * Math.sin(sw)]), [Math.cos(z), 0, Math.sin(z)], L * (.42 - .2 * t) * R.r(.7, 1.2), lod ? .012 : .0034, R(), 1, e.p); for (let j = b * 3 + 2; j < g.u.length; j += 3) g.u[j] = -6; } }
  }
  return g;
}
// water lilies: a handful of floating pads, and on some of them a flower
function lily(lod) {
  const R = rng(53), g = new Geo(), N = lod ? 9 : 18;
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4 + .4, q = i ? .19 * Math.sqrt(i) + .08 : 0, o = [Math.cos(a) * q, Math.sin(a) * q, .002 * i], r = R.r(.13, .21), t0 = R() * TAU, b = g.p.length / 3; g.vert(o, [0, 0, 1], 0, 0, -4, o, R());
    for (let k = 0; k <= N; k++) { const u = k / N, z = t0 + .16 + u * (TAU - .32), w = r * (1 + .03 * Math.sin(z * 5 + i)); g.vert([o[0] + Math.cos(z) * w, o[1] + Math.sin(z) * w, o[2] + .004 * Math.sin(z * 3 + i) + .003], norm([Math.cos(z) * -.12, Math.sin(z) * -.12, 1]), u, 1, -4, o, .5); if (k) g.i.push(b, b + k, b + k + 1); }
    g.area += r * r * 3;
  }
  const c = [.17, .13, .012]; for (const [n, el, L, w] of lod ? [[7, .5, .085, .05]] : [[8, .28, .095, .042], [8, .7, .085, .036], [6, 1.1, .065, .028]]) for (let k = 0; k < n; k++) { const z = k / n * TAU + el, d = [Math.cos(z) * Math.cos(el), Math.sin(z) * Math.cos(el), Math.sin(el)], sd = [-Math.sin(z), Math.cos(z), 0], nn = norm(cross(d, sd)), b = g.p.length / 3; for (const [t, x] of [[0, .25], [.5, 1], [1, .06]]) for (const e of [-1, 1]) { const p = add(mad(c, d, L * t), mul(sd, e * x * w * .5)); p[2] += (t == .5 ? -.006 : 0); g.vert(p, nn, e, t, -5, p, .5); } g.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4, b + 3, b + 5, b + 4); }
  return g;
}
// little plants for the floor; here +Y is up and leaves spread in x,z
export function floorGeometry(rects) {
  const R = rng(61), leaf = new Geo(); { const nx = 2, nz = 4; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) leaf.vert([(i / nx - .5) * .48, 0, j / nz], [0, 1, 0], i / nx, j / nz, 0, [0, 0, 0], 0); for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * 3 + i; leaf.i.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); } }
  const grass = new Geo(); for (let i = 0; i < 7; i++) { const a = i * 2.4 + R.g() * .3, t = R.r(.12, .5), d = [Math.cos(a) * t, 1, Math.sin(a) * t]; grass.leaf([Math.cos(a) * .07, 0, Math.sin(a) * .07], d, [Math.cos(a), -.3, Math.sin(a)], R.r(.55, 1.1), rects.grass[i % rects.grass.length], LEAVES.indexOf('grass'), 4, R(), { flat: true, fold: 0, curl: R.r(.4, 1.5), wide: 1.1 }); }
  const sorrel = new Geo(); for (let k = 0; k < 4; k++) { const a = k * 1.7 + .4, r = k ? .75 : 0, b = [Math.cos(a) * r, 0, Math.sin(a) * r], h = R.r(.7, 1.15), top = [b[0] + R.g() * .12, h, b[2] + R.g() * .12]; sorrel.stem([b, [b[0], h * .5, b[2]], top], .016, .012, R()); for (let i = 0; i < 3; i++) { const z = a + i * TAU / 3; sorrel.leaf(top, [Math.cos(z), .28, Math.sin(z)], [-Math.cos(z) * .3, 1, -Math.sin(z) * .3], .5, rects.sorrel[i % 2], LEAVES.indexOf('linden'), 2, R(), { fold: .3, curl: .9, wide: 1.25 }); } }
  const tuft = new Geo(); for (let i = 0; i < 6; i++) { const a = i * 2.4, o = [Math.cos(a), 0, Math.sin(a)], w = .13, b = tuft.p.length / 3, s = [-o[2], 0, o[0]]; tuft.vert([o[0] * .25 - s[0] * w, -.1, o[2] * .25 - s[2] * w], [0, 1, 0], 0, 0, -3, [0, 0, 0], 0); tuft.vert([o[0] * .25 + s[0] * w, -.1, o[2] * .25 + s[2] * w], [0, 1, 0], 1, 0, -3, [0, 0, 0], 0); tuft.vert([o[0] * .85, 1, o[2] * .85], norm([o[0], 1.2, o[2]]), .5, 1, -3, [0, 0, 0], 0); tuft.i.push(b, b + 1, b + 2); }
  // wood anemones: a thin stalk, three cut leaves in a whorl and one white star of six
  const anemone = new Geo(); if (rects.maple) for (let k = 0; k < 2; k++) { const a = k * 2.2 + .7, r = k ? .55 : 0, b = [Math.cos(a) * r, 0, Math.sin(a) * r], h = R.r(.72, 1.05), w = [b[0] + R.g() * .05, h * .62, b[2] + R.g() * .05], top = [w[0] + R.g() * .06, h, w[2] + R.g() * .06], face = norm([R.g() * .45, 1, R.g() * .45]); anemone.stem([b, w, top], .013, .009, R());
    for (let i = 0; i < 3; i++) { const z = a + i * TAU / 3 + R.g() * .15; anemone.leaf(w, [Math.cos(z), .10, Math.sin(z)], [-Math.cos(z) * .1, 1, -Math.sin(z) * .1], .40, rects.maple[i % rects.maple.length], LEAVES.indexOf('maple'), 2, R(), { fold: .12, curl: .55, wide: .9 }); }
    const X = norm(cross(face, [.3, .1, 1])), Y = cross(face, X); for (let i = 0; i < 6; i++) { const z = i * TAU / 6 + (i % 2) * .08, o = norm(add(add(mul(X, Math.cos(z)), mul(Y, Math.sin(z))), mul(face, .28))), sd = norm(cross(face, o)), n = norm(cross(o, sd)), q = anemone.p.length / 3; for (const [t, x] of [[0, .3], [.55, 1], [1, .22]]) for (const e of [-1, 1]) anemone.vert(add(mad(top, o, .16 * t), mul(sd, e * x * .048)), n[1] < 0 ? mul(n, -1) : n, e, t, -5, top, .5); anemone.i.push(q, q + 1, q + 2, q + 1, q + 3, q + 2, q + 2, q + 3, q + 4, q + 3, q + 5, q + 4); } }
  return { leaf, grass, sorrel, tuft, anemone };
}
export const sprayForCard = (rects) => conifer('spruce', rects.fir, 2);
export function twigGeometry(rects) {
  const out = TWIGS.map((k) => {
    const lods = [0, 1].map((l) => BROAD[k] ? broad(k, rects[k], l) : k == 'spruce' || k == 'pine' ? conifer(k, rects.fir, l) : k == 'ivy' ? ivy(rects.ivy, l) : k == 'reed' ? reed(rects.grass, l) : k == 'lily' ? lily(l) : fern(k, rects.fern, l));
    if (k == 'fern' || k == 'polypody') lods.push(fern(k, rects.fern, 2));
    // bounds of the flat picture used far away
    let b = [1e9, -1e9, 1e9, -1e9]; const p = lods[0].p; for (let i = 0; i < p.length; i += 3) { b[0] = Math.min(b[0], p[i]); b[1] = Math.max(b[1], p[i]); b[2] = Math.min(b[2], p[i + 1]); b[3] = Math.max(b[3], p[i + 1]); }
    const m = .02; b = [b[0] - m, b[1] + m, b[2] - m, b[3] + m];
    const card = !(k == 'fern' || k == 'polypody' || k == 'ivy' || k == 'lily');
    if (card) { const g = new Geo(), l = TWIGS.indexOf(k); // a gently folded and drooping card
      const xs = [b[0], (b[0] + b[1]) / 2, b[1]], ys = [b[2], (b[2] + b[3]) / 2, b[3]], w = b[1] - b[0], h = b[3] - b[2]; const vee = k == 'pine' ? .5 : .32;
      for (const y of ys) for (const x of xs) { const e = Math.abs(x - xs[1]) / w * 2; g.vert([x, y, -e * w * .5 * vee + .06 - Math.pow((y - b[2]) / h, 2) * .12], [0, 0, 1], (x - b[0]) / w, (y - b[2]) / h, l, [0, 0, 0], .5); }
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i; g.i.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
      if (k == 'pine' || k == 'spruce' || k == 'reed') { const o = g.p.length / 3; for (const y of [ys[0], ys[2]]) for (const x of [xs[0], xs[2]]) g.vert([0, y, x * .7], [1, 0, 0], (x - b[0]) / w, (y - b[2]) / h, l, [0, 0, 0], .5); g.i.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      lods.push(g); }
    return { name: k, lods, box: b, card, area: lods[0].area };
  });
  return out;
}

// Lathed mushroom and bracket shapes, with colour per vertex
export function fungi() {
  const lathe = (prof, seg, half) => { const p = [], n = [], c = [], ix = []; prof.forEach(([r, y, col], i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; for (let k = 0; k <= seg; k++) { const t = half ? k / seg * Math.PI : k / seg * TAU, x = Math.cos(t), z = Math.sin(t); p.push(x * r, y, z * r); n.push(-dy / l * x, dr / l, -dy / l * z); c.push(...col); } }); const w = seg + 1; for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < seg; k++) { const a = i * w + k; ix.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); } return { p, n, c, ix }; };
  const st = [.52, .44, .32], cap = [.32, .13, .045], edge = [.42, .22, .09], gill = [.5, .4, .28];
  return { mushroom: lathe([[.001, 1.42, cap], [.22, 1.4, cap], [.45, 1.3, cap], [.62, 1.14, cap], [.72, .96, edge], [.7, .91, edge], [.45, .97, gill], [.16, 1.0, gill], [.11, .9, st], [.09, .5, st], [.1, .2, st], [.15, -.12, st]], 18), bracket: lathe([[.001, .26, [.16, .11, .075]], [.35, .22, [.2, .135, .085]], [.7, .13, [.3, .2, .12]], [.95, .02, [.5, .4, .28]], [1, -.05, [.62, .54, .42]], [.93, -.1, [.6, .52, .4]], [.5, -.16, [.55, .47, .36]], [.001, -.26, [.45, .38, .28]]], 22, true) };
}
