// Grows the forest: every hero tree gets its own species, posture and inhabitants.
import { rng, v3, clamp, lerp, smooth, quatFromBasis, noise3 } from './math.js';
import { WATER, shore } from './field.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, rot } = v3;
const UP = [0, 1, 0], TAU = Math.PI * 2;

// bark layer indices, in the order the textures are loaded
export const MATS = ['oak', 'beech', 'pine', 'spruce', 'plane', 'linden', 'lichen', 'birch', 'dead', 'moss', 'litter', 'soil'];
export const LEAVES = ['oak', 'beech', 'birch', 'maple', 'linden', 'hornbeam', 'hazel', 'ivy', 'dead', 'fir', 'fern', 'grass'];
export const TWIGS = ['oak', 'beech', 'birch', 'maple', 'linden', 'hornbeam', 'hazel', 'ivy', 'spruce', 'pine', 'fern', 'polypody', 'reed', 'lily'];
const M = (n) => MATS.indexOf(n), T = (n) => TWIGS.indexOf(n);

export class Forest {
  constructor() { this.branches = []; this.twigs = []; this.clumps = []; this.trees = []; this.props = []; }
  branch(tree, level, pts, o = {}) {
    const b = { id: this.branches.length, tree: tree.id, level, pts, solid: o.solid !== false, wob: o.wob || 0, mat: o.mat ?? tree.mat, moss: o.moss ?? tree.moss, tint: o.tint || tree.tint, flex0: o.flex0 || 0, flex1: o.flex1 || 0, parent: o.parent ?? -1, far: o.far, loose: o.loose };
    this.branches.push(b); return b;
  }
  twig(clump, kind, p, dir, up, scale, flex, tint) {
    let y = norm(dir), x = cross(y, up); if (len(x) < .05) x = cross(y, [1, 0, .3]); x = norm(x); const z = cross(x, y);
    const q = quatFromBasis(x, y, z);
    clump.items.push(this.twigs.length); this.twigs.push([p[0], p[1], p[2], scale, q[0], q[1], q[2], q[3], flex, tint, kind, clump.tree]);
  }
  clump(tree, kind) { const c = { tree: tree.id, kind, items: [] }; this.clumps.push(c); return c; }
  tree(o) { const t = { id: this.trees.length, tint: () => [1, 1, 1], moss: .3, ...o }; this.trees.push(t); return t; }
}

// A wandering tapered path. Returns points [x,y,z,r].
function spine(R, p, d, L, r0, r1, ds, o = {}) {
  const n = Math.max(2, Math.ceil(L / ds)), h = L / n, pts = []; let w = [0, 0, 0]; d = norm(d); p = p.slice(0, 3);
  for (let i = 0; i <= n; i++) {
    const t = i / n; pts.push([p[0], p[1], p[2], r1 + (r0 - r1) * Math.pow(1 - t, o.taper ?? 1)]);
    if (o.path) { const q = o.path(t); p = q; continue; }
    w = mad(mul(w, .72), [R.g(), R.g(), R.g()], (o.gnarl ?? .2) * Math.sqrt(h));
    d = add(d, w); d[1] += ((o.up || 0) - (o.droop || 0) * t) * h; if (o.level && t > .15) d[1] *= 1 - o.level * h;
    if (o.minY !== undefined && d[1] < o.minY) d[1] += (o.minY - d[1]) * .35;
    d = norm(d); p = mad(p, d, h);
  }
  return pts;
}
const at = (pts, t) => { const f = clamp(t, 0, .9999) * (pts.length - 1), i = f | 0, g = f - i, a = pts[i], b = pts[i + 1]; return { p: mix(a, b, g), r: lerp(a[3], b[3], g), d: norm(sub(b, a)) }; };
const sideways = (d, az) => { let x = cross(d, UP); if (len(x) < .05) x = cross(d, [1, 0, 0]); x = norm(x); return rot(x, d, az); };

// The outline a species' crown fills: half its width at height t (0 at the lowest limb, 1 at the top).
const SHAPE = {
  dome: (t) => t < .4 ? lerp(.62, 1, Math.sin(t / .4 * Math.PI / 2)) : Math.pow(1 - Math.pow((t - .4) / .6, 1.75), .82),     // beech, oak, maple
  oval: (t) => t < .32 ? lerp(.55, 1, Math.sin(t / .32 * Math.PI / 2)) : Math.pow(1 - Math.pow((t - .32) / .68, 1.7), .8),   // linden, birch, hornbeam
  cone: (t) => Math.pow(1 - t, .78) * smooth(-.12, .1, t),                                                                   // spruce
  cloud: (t) => t < .5 ? lerp(.5, 1, Math.sin(t / .5 * Math.PI / 2)) : Math.pow(1 - Math.pow((t - .5) / .5, 2.2), .6),       // an old Scots pine
};
// How long a limb may grow before it leaves that outline.
function reach(E, p, d, bend, wiggle) {
  let q = p.slice(0, 3), l = 0; d = norm(d); const h = .2;
  while (l < 18) { const t = (q[1] - E.y0) / (E.y1 - E.y0), w = t >= 1 ? 0 : E.R * wiggle * SHAPE[E.shape](clamp(t, 0, 1)); if (Math.hypot(q[0] - E.x, q[2] - E.z) > w || t >= 1) break; q = mad(q, d, h); d = norm([d[0], d[1] + bend * h, d[2]]); l += h; }
  return l - (E.twig ?? .8);
}
// Limbs -> branches -> branchlets -> leafy twigs, shared by most species.
function crown(F, R, tree, trunk, s) {
  let az = R() * TAU;
  for (let i = 0; i < s.n; i++) {
    const u = s.n > 1 ? i / (s.n - 1) : 0, t = lerp(s.from, s.to, Math.pow(u, s.bunch || 1)) + R.g() * .008, a = at(trunk.pts, t);
    az += s.whorl ? TAU / s.whorl + (i % s.whorl == 0 ? .5 : 0) : 2.4 + R.g() * .45;
    if (s.azFix) az = s.azFix(i, az);
    const ang = s.angle(u, R), side = sideways(a.d, az), dir = add(mul(a.d, Math.cos(ang)), mul(side, Math.sin(ang))), lb = s.limb || {};
    const L = s.env ? Math.max(s.least || .35, reach(s.env, a.p, dir, (lb.up || 0) - (lb.droop || 0) * .5, R.r(.84, 1.06))) : s.length(u, R, az);
    if (L < .3) continue;
    const r0 = Math.min(a.r * .62, s.thick * Math.pow(L, 1.15)), clumpK = T(s.twig);
    const limb = F.branch(tree, 1, spine(R, a.p, dir, L, r0, .0026, clamp(r0 * .9, .09, .22), s.limb), { flex0: .02 + .05 * u, flex1: .42, parent: trunk.id, wob: s.wob || .12 });
    branchlets(F, R, tree, limb, L, s, clumpK, u);
  }
  // the leader: shoots pointing up around the very top
  const e = trunk.pts[trunk.pts.length - 1], c = F.clump(tree, T(s.twig)); if (s.to > .96) for (let i = 0; i < 6; i++) { const p = at(trunk.pts, 1 - i * .006), z = i * 2.4; F.twig(c, T(s.twig), i ? p.p : e, [Math.cos(z) * .16 * i, 1, Math.sin(z) * .16 * i], [Math.cos(z), .1, Math.sin(z)], s.size * R.r(.75, 1), 1, R()); }
}
function branchlets(F, R, tree, limb, L, s, kind, u) {
  const young = clamp(.42 + L * .26, .45, 1);   // short limbs near the top carry short shoots, so crowns end in a point or a dome
  const n = Math.max(2, Math.round(L * (s.density || 2) * (1 - (s.bare || .22)))); let side = R() < .5 ? 1 : -1;
  for (let j = 0; j < n; j++) {
    const t = lerp(s.bare || .22, .985, (j + R() * .5) / n), a = at(limb.pts, t); side = -side;
    let l = (1 - t) * L * (s.sub || .42) * 1.25 + .45 + R() * .4; l = Math.min(l, (s.subMax || 3) * 1.15) * young;
    const az = (side > 0 ? 0 : Math.PI) + R.g() * (s.flat ? .35 : 1.1), ang = (s.subAng || .85) + R.g() * .22;
    const dir = add(mul(a.d, Math.cos(ang)), mul(sideways(a.d, az), Math.sin(ang)));
    const r0 = Math.min(a.r * .75, .0058 * Math.pow(l, 1.05) + .0055), fx = lerp(.1, .42, t);
    const b = F.branch(tree, 2, spine(R, a.p, dir, l, r0, .0022, .11, s.twiglet || s.limb), { flex0: fx, flex1: Math.min(1, fx + .4), parent: limb.id });
    const c = F.clump(tree, kind), m = Math.max(1, Math.round(l * (s.density3 || 4.2))); let sd = 1;
    for (let k = 0; k < m; k++) {
      const q = lerp(.16, .97, (k + R() * .6) / m), e = at(b.pts, q); sd = -sd;
      const l3 = (.22 + (1 - q) * l * .33 + R() * .22) * (s.l3 || 1) * young, a3 = .8 + R.g() * .25;
      const d3 = add(mul(e.d, Math.cos(a3)), mul(sideways(e.d, (sd > 0 ? 0 : Math.PI) + R.g() * (s.flat ? .3 : .9)), Math.sin(a3)));
      const f3 = Math.min(1, fx + .4 * q), pts = spine(R, e.p, d3, l3, Math.min(e.r * .8, .0065), .0017, .12, s.twiglet || s.limb);
      F.branch(tree, 3, pts, { flex0: f3, flex1: 1, parent: b.id, solid: true });
      s.leafy(F, R, c, kind, pts, f3, s, young);
    }
    s.leafy(F, R, c, kind, b.pts.slice(-3), 1, s, young);
  }
  if (!limb.leafEnd) { const c = F.clump(tree, kind); s.leafy(F, R, c, kind, limb.pts.slice(-3), .6, s, young); }
}
const leafy = (F, R, c, kind, pts, flex, s, young = 1) => {
  const e = pts[pts.length - 1], d = norm(sub(e, pts[pts.length - 2])), n = s.perTwig || 4;
  const lift = s.lift ?? .12;
  F.twig(c, kind, e, [d[0], d[1] * (s.flatten ?? .6) + lift, d[2]], norm([R.g() * .35, 1, R.g() * .35]), s.size * young * R.r(.9, 1.25), 1, R());
  for (let i = 1; i < n; i++) {
    const a = at(pts, R.r(.25, .85)), sg = R() < .5 ? 0 : Math.PI, dir = add(mul(a.d, .55), mul(sideways(a.d, sg + R.g() * .4), .85));
    F.twig(c, kind, a.p, [dir[0], dir[1] * .5 + lift, dir[2]], norm([R.g() * .4, 1, R.g() * .4]), s.size * young * R.r(.7, 1.05), flex, R());
  }
};
function roots(F, R, tree, base, r, n, spread, y0, o = {}) {
  let az = R() * TAU;
  for (let i = 0; i < n; i++) {
    az += TAU / n + R.g() * .3; const L = spread * R.r(.7, 1.25), d = [Math.cos(az), 0, Math.sin(az)], r0 = r * R.r(.36, .5), h = r * R.r(.7, 1.35), bend = R.g() * .5, side = [-d[2], 0, d[0]];
    const pts = []; const m = Math.ceil(L / .13);
    for (let k = 0; k <= m; k++) {
      const t = k / m, out = r * .35 + L * t, x = base[0] + d[0] * out + side[0] * bend * t * t * L, z = base[2] + d[2] * out + side[2] * bend * t * t * L;
      const g = F.groundAt(x, z), y = g + (h * Math.pow(1 - t, 3.2)) + .02 - t * t * r0 * .9 + noise3(x * 2, 0, z * 2) * .05 * t;
      pts.push([x, y, z, lerp(r0, r0 * .24, Math.pow(t, .8))]);
    }
    F.branch(tree, 1, pts, { wob: .22, moss: (o.moss ?? tree.moss) + .25, flex0: 0, flex1: 0, far: false });
  }
}
const trunkPts = (R, base, H, r0, r1, o) => {
  const flare = o.flare ?? .35, p = spine(R, [base[0], base[1] - .35, base[2]], [o.lean?.[0] || 0, 1, o.lean?.[1] || 0], H, r0, r1, o.ds || .2, o);
  p.forEach((q) => { const h = Math.max(0, q[1] - base[1]); q[3] *= 1 + flare * Math.exp(-h / (r0 * 1.1)); });
  return p;
};

// ---- the outer belt ---------------------------------------------------------------------------------------------------
// Toward the shore stand turned, scaled and tilted repeats of the trees grown above. They share their originals' bark
// and leaves in memory, but and the distance field knows how to look them up there, so all of them can be climbed.
const YOUNG = [['beech', 8.6, -6.2, 17, .12], ['hornbeam', 8.6, 10.4, 15, .11], ['maple', -8.4, -7.8, 17, .12], ['beech', -12, 5.6, 18, .13], ['hornbeam', 7.6, -15.6, 14, .1], ['maple', -4.6, 15.4, 16, .11], ['beech', 21.4, 12, 16, .11], ['linden', -18.4, -6.6, 17, .125], ['beech', 10.8, 16, 15, .1], ['hornbeam', -6.6, -17.4, 15, .11], ['maple', 19.6, -8.6, 16, .11], ['beech', 3, 11.2, 14, .1], ['linden', -11.6, 20.4, 16, .11], ['hornbeam', 11, 1.4, 13, .095]];
const NAMES = { birch: 'A birch by the lake', beech2: 'A young beech', spruce2: 'A spruce', pine: 'A Scots pine', horn: 'A twisted hornbeam', hazel: 'A hazel' };
const FOOT = { birch: 1.7, beech2: 1.9, spruce2: 2.1, pine: 2.2, horn: 2.3, hazel: 1 };
const PIER = 2.62;   // where the trunk lies in the water, seen from the middle of the island
function belt(field, S) {
  const R = rng(2024), out = [], taken = [...Object.values(S).map(p => [...p, 3.1]), ...YOUNG.map(y => [y[1], y[2], 2.1]), [-6.4, -7.2, 2], [5.4, -11, 2]];
  const put = (key, a, e, room, s, o = {}) => { const r = shore(a) - e, x = Math.cos(a) * r, z = Math.sin(a) * r; if (taken.some(t => Math.hypot(t[0] - x, t[1] - z) < t[2] + room)) return false; taken.push([x, z, room]); out.push({ key, x, z, s, a, tilt: o.tilt || 0, rot: R() * TAU, foot: FOOT[key] || 0, base: FOOT[key] ? (([X, Z]) => [X, 0, Z])(S[key == 'spruce2' ? 'pine2' : key]) : null }); return true; };
  const young = () => 'young' + R.i(YOUNG.length);
  // a few lean out over the water, looking for light
  for (let i = 0; i < 11; i++) put(i % 4 == 1 ? 'birch' : young(), i / 11 * TAU + R.g() * .16, R.r(.9, 2.4), 1.6, R.r(.78, 1.05), { tilt: i % 4 == 1 ? R.r(.1, .2) : R.r(.22, .62) });
  // tall trees between the heart of the wood and the shore
  const mix = [young, young, young, young, () => 'birch', () => 'beech2', () => 'spruce2', () => 'spruce2', () => 'pine', () => 'horn'];
  for (let i = 0, n = 0; i < 1600 && n < 38; i++) { const a = R() * TAU, r = lerp(22, shore(a) - 2.6, Math.sqrt(R())); const k = mix[n % mix.length](); if (put(k, a, shore(a) - r, 2.1, k == 'pine' || k == 'horn' ? R.r(.8, 1) : R.r(.85, 1.2), { tilt: k.startsWith('young') ? Math.abs(R.g()) * .1 : 0 })) n++; }
  // and an understory that closes the view: hazel, and spruces still in their first decades
  for (let i = 0, n = 0; i < 3000 && n < 48; i++) { const a = R() * TAU, e = lerp(1.2, 14, Math.pow(R(), 1.35)), sp = n % 5 < 2; if (put(sp ? 'spruce2' : 'hazel', a, e, 1.05, sp ? R.r(.2, .42) : R.r(.7, 1.2))) n++; }
  // a scattering of the same in the heart of the wood, clear of the place where the game begins
  for (let i = 0, n = 0; i < 900 && n < 15; i++) { const a = R() * TAU, r = R.r(6.5, 24), x = Math.cos(a) * r, z = Math.sin(a) * r, sp = n % 5 > 2; if (Math.hypot(x + 7, z - 13) < 4 || Math.hypot(x + 6.6, z - 8.6) < 4) continue; if (put(sp ? 'spruce2' : 'hazel', a, shore(a) - r, .9, sp ? R.r(.16, .3) : R.r(.45, .85))) n++; }
  return out;
}
function raise(F, field, plan) {
  for (const c of plan) {
    const t = F.trees.find(t => t.key == c.key), s = c.s, h = c.rot / 2, k = Math.sin(c.tilt / 2);
    // turn about the trunk, then lean outward: tilt axis lies along the shore
    const T = [Math.sin(c.a) * k, 0, -Math.cos(c.a) * k, Math.cos(c.tilt / 2)], Y = [0, Math.sin(h), 0, Math.cos(h)], q = [T[3] * Y[0] + T[0] * Y[3] + T[1] * Y[2] - T[2] * Y[1], T[3] * Y[1] - T[0] * Y[2] + T[1] * Y[3] + T[2] * Y[0], T[3] * Y[2] + T[0] * Y[1] - T[1] * Y[0] + T[2] * Y[3], T[3] * Y[3] - T[0] * Y[0] - T[1] * Y[1] - T[2] * Y[2]];
    const turn = (v, w) => { const [a, b, d] = q, e = 2 * (b * v[2] - d * v[1]), f = 2 * (d * v[0] - a * v[2]), g = 2 * (a * v[1] - b * v[0]); return [v[0] + w * e + b * g - d * f, v[1] + w * f + d * e - a * g, v[2] + w * g + a * f - b * e]; };
    const y = c.y ?? field.ground(c.x, c.z), B = t.base, X = { s, q, src: B, at: [c.x, y, c.z], proto: t.id, bush: c.key == 'hazel' || s < .5, turn: (v) => turn(v, q[3]), fwd: (p) => { const v = turn([(p[0] - B[0]) * s, (p[1] - B[1]) * s, (p[2] - B[2]) * s], q[3]); return [v[0] + c.x, v[1] + y, v[2] + c.z]; }, back: (x, Y, z) => { const v = turn([x - c.x, Y - y, z - c.z], -q[3]); return [v[0] / s + B[0], v[1] / s + B[1], v[2] / s + B[2]]; } };
    let a = [1e9, 1e9], b = [-1e9, -1e9]; X.top = -1e9; for (const h of F.branches) if (h.tree == t.id) for (const e of [h.pts[0], h.pts[h.pts.length >> 1], h.pts[h.pts.length - 1]]) { const p = X.fwd(e); a = [Math.min(a[0], p[0]), Math.min(a[1], p[2])]; b = [Math.max(b[0], p[0]), Math.max(b[1], p[2])]; X.top = Math.max(X.top, p[1] + .6); }
    X.mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; X.reach = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + .3;
    const tree = F.tree({ name: NAMES[c.key] || t.name, key: 'belt', base: X.at, H: t.H * s, mat: t.mat, moss: t.moss, leaf: t.leaf, tint: t.tint, copy: X }); X.tree = tree.id; F.copies.push(X);
  }
}

export function plant(field, opt = {}) {
  const F = new Forest();
  // where the trees stand (x, z); mounds are raised before anything grows
  const S = {
    oak: [0, 0], beech: [15.8, 6.6], pine: [-13.6, 13.4], spruce: [-14.2, -13], plane: [14, -12.6], birch: [4.2, 18.4], linden: [-19.6, .6], snag: [1.8, -17.8], horn: [23, -3], hazel: [-6.6, 8.6], beech2: [-4.6, -24.6], lichen: [15.4, 19.6], pine2: [-4.6, 26],
  };
  for (const k in S) { const [x, z] = S[k]; field.mounds.push([x, z, k == 'oak' ? 5.2 : 2.3, k == 'oak' ? .8 : .3]); }
  field.mounds.push([-9.4, 1.6, 2.4, .35], [8, 12.3, 1.8, .3]);
  field.buildGround(); const plan = belt(field, S); field.stamp(plan.filter(c => c.foot)); F.groundAt = (x, z) => field.ground(x, z);
  const base = (k) => [S[k][0], field.ground(...S[k]), S[k][1]];

  { // 1. The old oak: many centuries, wide and heavy, moss and ferns on limbs as thick as trees, a hollow to sit in
    const R = rng(11), p = base('oak'), t = F.tree({ name: 'The old oak', key: 'oak', base: p, H: 25, mat: M('oak'), moss: .6, leaf: 'oak' });
    const tr = F.branch(t, 0, trunkPts(R, p, 20.5, 1.52, .02, { gnarl: .06, up: .34, taper: .84, flare: .3, ds: .17 }), { wob: .17, flex1: .05 });
    roots(F, R, t, p, 1.42, 11, 3.9);
    crown(F, R, t, tr, { n: 24, from: .21, to: .97, twig: 'oak', size: .54, thick: .0235, wob: .2, limb: { gnarl: .25, up: .07, taper: .92, minY: -.06 }, twiglet: { gnarl: .5, up: .3 }, env: { x: p[0], z: p[2], y0: p[1] + 4, y1: p[1] + 24.5, R: 14, shape: 'dome' }, angle: (u, R) => lerp(1.4, .42, Math.pow(u, 1.1)) + R.g() * .08, density: 1.5, sub: .36, subMax: 4, density3: 3, bare: .24, leafy });
    // stubs of long-dead limbs, handy steps on the way up
    for (const [h, az, L] of [[.07, .9, .6], [.12, 3.6, .8], [.095, 5.1, .4], [.155, 1.9, .55], [.175, 4.4, .7]]) { const a = at(tr.pts, h), d = sideways(a.d, az); F.branch(t, 1, spine(R, a.p, [d[0], .25, d[2]], a.r + L, .2, .09, .09, { gnarl: .3 }), { wob: .3, mat: M('dead'), moss: .5 }); }
  }
  { // 2. Beech: a smooth column, foliage in level floors
    const R = rng(23), p = base('beech'), t = F.tree({ name: 'The great beech', key: 'beech', base: p, H: 34, mat: M('beech'), moss: .2, leaf: 'beech', tint: () => [.93, .95, .97] });
    const tr = F.branch(t, 0, trunkPts(R, p, 31, .70, .012, { gnarl: .03, up: .2, taper: .68, flare: .42, ds: .18 }), { wob: .07, flex1: .3 });
    roots(F, R, t, p, .68, 9, 2.2);
    crown(F, R, t, tr, { n: 38, from: .29, to: .975, twig: 'beech', size: .54, thick: .0135, wob: .05, flat: true, limb: { gnarl: .13, up: .12, droop: .2 }, twiglet: { gnarl: .2, level: .9 }, env: { x: p[0], z: p[2], y0: p[1] + 9, y1: p[1] + 32.6, R: 8.6, shape: 'dome' }, angle: (u, R) => lerp(1.12, .34, Math.pow(u, .8)) + R.g() * .08, density: 2, sub: .4, density3: 2.6, bare: .28, flatten: .25, lift: .02, leafy });
  }
  { // 3. Scots pine: bare orange mast, then an open crown, the lookout
    const R = rng(37), p = base('pine'), t = F.tree({ name: 'The Scots pine', key: 'pine', base: p, H: 29, mat: M('pine'), moss: .12, leaf: 'pine', tint: (h) => mix([.72, .7, .72], [1.18, .86, .62], smooth(6, 14, h)) });
    const tr = F.branch(t, 0, trunkPts(R, p, 27.4, .40, .02, { gnarl: .04, up: .2, taper: .55, flare: .25, ds: .18, lean: [.03, -.05] }), { wob: .06, flex1: .32 });
    roots(F, R, t, p, .44, 6, 1.4);
    crown(F, R, t, tr, { n: 24, from: .63, to: .985, twig: 'pine', size: .42, thick: .0165, wob: .15, limb: { gnarl: .42, up: .1, level: .16 }, twiglet: { gnarl: .4, up: .6 }, env: { x: p[0], z: p[2], y0: p[1] + 17.5, y1: p[1] + 29, R: 4.6, shape: 'cloud' }, angle: (u, R) => lerp(1.35, .45, u) + R.g() * .12, density: 2.4, sub: .42, density3: 4.4, bare: .32, l3: .8, flatten: .8, lift: .5, leafy, perTwig: 4 });
    let az = 1; for (let h = .09; h < .62; h += .034) { az += 2.2 + R(); const a = at(tr.pts, h), d = sideways(a.d, az); F.branch(t, 1, spine(R, a.p, [d[0], .1, d[2]], a.r + R.r(.12, .75), .032, .016, .08, { gnarl: .5 }), { mat: M('dead'), wob: .1, moss: .1, flex1: .05 }); }
  }
  const spruce = (seed, k, H, r, key, name) => { // whorls like a spiral stair
    const R = rng(seed), p = base(k), t = F.tree({ name, key, base: p, H, mat: M('spruce'), moss: .28, leaf: 'spruce', tint: () => [.86, .84, .84] });
    const tr = F.branch(t, 0, trunkPts(R, p, H, r, .008, { gnarl: .012, up: .08, taper: .66, flare: .4, ds: .18 }), { wob: .07, flex1: .3 });
    roots(F, R, t, p, r, 7, .7 + r * 2.4);
    crown(F, R, t, tr, { n: Math.round(H * 4.6), whorl: 5, from: .055, to: .992, twig: 'spruce', size: .6, thick: .0092, wob: .05, flat: true, limb: { gnarl: .07, droop: -.16, up: -.05 }, twiglet: { gnarl: .15, droop: .55 }, env: { x: p[0], z: p[2], y0: p[1] + H * .03, y1: p[1] + H + .3, R: H * .14 + .7, shape: 'cone', twig: .5 }, least: .3, angle: (u, R) => lerp(1.8, .8, Math.pow(u, 1.4)) + R.g() * .05, density: 2.3, sub: .3, subMax: 1.1, density3: 2.1, bare: .2, l3: .8, flatten: .8, lift: -.12, leafy, perTwig: 5 });
    return t;
  };
  spruce(41, 'spruce', 37, .56, 'spruce', 'The giant spruce');
  { // 5. Plane: pale patchwork bark, big palmate leaves
    const R = rng(53), p = base('plane'), t = F.tree({ name: 'The plane tree', key: 'plane', base: p, H: 24, mat: M('plane'), moss: .1, leaf: 'maple' });
    const tr = F.branch(t, 0, trunkPts(R, p, 11.5, .62, .24, { gnarl: .07, up: .2, taper: .8, flare: .28, ds: .18, lean: [-.05, .04] }), { wob: .12, flex1: .05 });
    roots(F, R, t, p, .62, 6, 1.5);
    const sp = { n: 11, from: .1, to: .97, twig: 'maple', size: .62, thick: .0165, wob: .12, limb: { gnarl: .24, up: .06, droop: .06 }, twiglet: { gnarl: .35, up: .25 }, env: { x: p[0], z: p[2], y0: p[1] + 5.5, y1: p[1] + 23.5, R: 8, shape: 'dome' }, angle: (u, R) => lerp(1.15, .4, u) + R.g() * .1, density: 1.8, sub: .42, density3: 2.4, bare: .24, leafy };
    const top = tr.pts[tr.pts.length - 1], az0 = .6;
    for (let i = 0; i < 3; i++) { const az = az0 + i * TAU / 3, m = F.branch(t, 0, spine(R, at(tr.pts, .93).p, [Math.cos(az) * .62, 1, Math.sin(az) * .62], 12.2, .25, .012, .17, { gnarl: .14, up: .3, taper: .9 }), { wob: .1, flex0: .04, flex1: .35, parent: tr.id }); crown(F, R, t, m, sp); }
    crown(F, R, t, tr, { ...sp, n: 7, from: .45, to: .86 });
  }
  { // 6. Birch clump: three white stems, fine hanging twigs
    const R = rng(67), p = base('birch'), t = F.tree({ name: 'The birches', key: 'birch', base: p, H: 20, mat: M('birch'), moss: .16, leaf: 'birch' });
    [[-.42, .1, 19, .19, -.07, .03], [.36, .3, 20.5, .21, .1, .06], [.08, -.45, 17, .16, .02, -.13]].forEach(([dx, dz, H, r, lx, lz]) => {
      const b = [p[0] + dx, field.ground(p[0] + dx, p[2] + dz), p[2] + dz], tr = F.branch(t, 0, trunkPts(R, b, H, r, .006, { gnarl: .05, up: .16, taper: .72, flare: .5, ds: .17, lean: [lx, lz] }), { wob: .06, flex1: .5 });
      roots(F, R, t, b, r, 5, .8);
      crown(F, R, t, tr, { n: 26, from: .28, to: .985, twig: 'birch', size: .42, thick: .0105, wob: .04, limb: { gnarl: .16, up: .16, droop: .42 }, twiglet: { gnarl: .2, droop: 1.6 }, env: { x: b[0] + lx * 9, z: b[2] + lz * 9, y0: b[1] + H * .27, y1: b[1] + H + .2, R: 3.3, shape: 'oval' }, least: .7, angle: (u, R) => lerp(.85, .4, u) + R.g() * .1, density: 2.1, sub: .42, density3: 2.6, bare: .2, flatten: 1, lift: -.75, leafy, perTwig: 4 });
    });
  }
  { // 7. Linden wrapped in ivy
    const R = rng(71), p = base('linden'), t = F.tree({ name: 'The ivy linden', key: 'linden', base: p, H: 29, mat: M('linden'), moss: .4, leaf: 'linden', ivy: 24 });
    const tr = F.branch(t, 0, trunkPts(R, p, 27, .62, .012, { gnarl: .04, up: .24, taper: .7, flare: .4, ds: .18, lean: [.03, .02] }), { wob: .16, flex1: .3 });
    roots(F, R, t, p, .6, 8, 1.9);
    crown(F, R, t, tr, { n: 38, from: .26, to: .98, twig: 'linden', size: .5, thick: .0142, wob: .12, limb: { gnarl: .2, up: .16, droop: .18 }, twiglet: { gnarl: .3, droop: .2 }, env: { x: p[0], z: p[2], y0: p[1] + 7, y1: p[1] + 28.8, R: 7, shape: 'oval' }, angle: (u, R) => lerp(1.0, .34, Math.pow(u, .85)) + R.g() * .1, density: 1.9, sub: .4, density3: 2.6, bare: .26, leafy });
  }
  { // 8. The snag: a dead tree, bark gone, bracket fungi, woodpecker holes
    const R = rng(83), p = base('snag'), t = F.tree({ name: 'The dead tree', key: 'snag', base: p, H: 12, mat: M('dead'), moss: .34, leaf: null });
    const tr = F.branch(t, 0, trunkPts(R, p, 11.8, .47, .17, { gnarl: .06, up: .15, taper: .8, flare: .35, ds: .16, lean: [.06, .05] }), { wob: .16 });
    roots(F, R, t, p, .47, 6, 1.5);
    const a = tr.pts[tr.pts.length - 1]; for (let i = 0; i < 5; i++) { const z = i * 1.3 + R(); F.branch(t, 1, spine(R, [a[0] + Math.cos(z) * .09, a[1] - .25, a[2] + Math.sin(z) * .09], [Math.cos(z) * .2, 1, Math.sin(z) * .2], R.r(.5, 1.3), .075, .008, .07, { gnarl: .15 }), { wob: .3, moss: 0 }); }
    let az = 0; for (let i = 0; i < 12; i++) { az += 2.4 + R.g() * .3; const e = at(tr.pts, .3 + i * .055), d = sideways(e.d, az), L = R.r(.8, 3.6); const l = F.branch(t, 1, spine(R, e.p, [d[0], R.r(.1, .6), d[2]], L + e.r, .03 + L * .02, .012, .1, { gnarl: .5, up: .1 }), { wob: .16, flex1: .12, moss: .1 }); if (L > 1.4) for (let j = 0; j < 4; j++) { const q = at(l.pts, R.r(.4, .9)); F.branch(t, 2, spine(R, q.p, add(mul(q.d, .7), sideways(q.d, R() * TAU)), R.r(.3, 1), .012, .004, .09, { gnarl: .6 }), { flex0: .1, flex1: .3, moss: 0 }); } }
  }
  { // 9. Twisted hornbeam: strands wound together
    const R = rng(97), p = base('horn'), t = F.tree({ name: 'The twisted hornbeam', key: 'horn', base: p, H: 17, mat: M('beech'), moss: .55, leaf: 'hornbeam', tint: () => [.74, .75, .74] });
    const N = 4, H = 7.5; for (let i = 0; i < N; i++) {
      const a0 = i * TAU / N + R() * .4, r = R.r(.17, .25), pts = []; const n = 48;
      for (let k = 0; k <= n; k++) { const q = k / n, y = q * H, a = a0 + q * 5.2 + Math.sin(q * 5 + i) * .25, rad = lerp(.27, .15, smooth(0, .5, q)) + .75 * Math.pow(smooth(.72, 1, q), 1.5) + .26 * Math.exp(-y / .35); const x = p[0] + Math.cos(a) * rad + Math.sin(y * .55) * .3, z = p[2] + Math.sin(a) * rad + Math.sin(y * .42 + 1) * .25; pts.push([x, p[1] - .3 + y, z, r * lerp(1.05, .62, q)]); }
      const tr = F.branch(t, 0, pts, { wob: .14, flex1: .04 }), e = at(pts, .97), m = F.branch(t, 0, spine(R, e.p, add(mul(e.d, .8), [0, .7, 0]), 9.2, e.r, .01, .16, { gnarl: .22, up: .4 }), { wob: .12, flex0: .04, flex1: .4, parent: tr.id });
      crown(F, R, t, m, { n: 11, from: .06, to: .97, twig: 'hornbeam', size: .5, thick: .0145, wob: .1, flat: true, limb: { gnarl: .26, up: .05, droop: .1 }, twiglet: { gnarl: .3, level: .8 }, env: { x: p[0], z: p[2], y0: p[1] + 6.5, y1: p[1] + 17, R: 5.2, shape: 'oval' }, angle: (u, R) => lerp(1.1, .4, u) + R.g() * .1, density: 2.2, sub: .42, density3: 3.2, bare: .18, flatten: .4, lift: .02, leafy });
    }
    roots(F, R, t, p, .42, 7, 1.5);
  }
  { // 10. Hazel coppice: a fountain of whippy stems
    const R = rng(101), p = base('hazel'), t = F.tree({ name: 'The hazel', key: 'hazel', base: p, H: 5.5, mat: M('beech'), moss: .5, leaf: 'hazel', tint: () => [.72, .6, .47] });
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4, o = .1 + .05 * Math.sqrt(i) * 2, L = R.r(3.4, 5.8), q = [p[0] + Math.cos(a) * o, 0, p[2] + Math.sin(a) * o]; q[1] = field.ground(q[0], q[2]) - .15;
      const m = F.branch(t, 1, spine(R, q, [Math.cos(a) * .42, 1, Math.sin(a) * .42], L, R.r(.022, .042), .003, .12, { gnarl: .16, droop: .3, up: .06 }), { flex1: .7 });
      branchlets(F, R, t, m, L, { density: 2.3, sub: .26, density3: 2.6, bare: .3, twiglet: { gnarl: .3, level: .5 }, limb: {}, size: .46, flatten: .3, lift: .02, leafy, flat: true }, T('hazel'), 0);
    }
  }
  { // 11. Second beech, slender, leaning toward the light
    const R = rng(113), p = base('beech2'), t = F.tree({ name: 'The young beech', key: 'beech2', base: p, H: 23, mat: M('beech'), moss: .3, leaf: 'beech', tint: () => [.85, .88, .9] });
    const tr = F.branch(t, 0, trunkPts(R, p, 21.5, .25, .008, { gnarl: .05, up: .2, taper: .7, flare: .5, ds: .18, lean: [.08, .05] }), { wob: .08, flex1: .35 });
    roots(F, R, t, p, .26, 6, 1.0);
    crown(F, R, t, tr, { n: 30, from: .31, to: .98, twig: 'beech', size: .5, thick: .0125, wob: .05, flat: true, limb: { gnarl: .15, up: .1, droop: .2 }, twiglet: { gnarl: .2, level: .9 }, env: { x: p[0], z: p[2], y0: p[1] + 7, y1: p[1] + 23.2, R: 4.4, shape: 'dome' }, angle: (u, R) => lerp(1.1, .36, u) + R.g() * .08, density: 2.2, sub: .4, density3: 3.2, bare: .18, flatten: .25, lift: .02, leafy });
  }
  { // 12. The lichen oak, forked low
    const R = rng(127), p = base('lichen'), t = F.tree({ name: 'The lichen oak', key: 'lichen', base: p, H: 21, mat: M('lichen'), moss: .3, leaf: 'oak' });
    const tr = F.branch(t, 0, trunkPts(R, p, 4.2, .55, .42, { gnarl: .08, taper: 1, flare: .35, ds: .16 }), { wob: .2 });
    roots(F, R, t, p, .55, 7, 1.7);
    [[-.62, .1], [.55, -.35]].forEach(([dx, dz]) => { const m = F.branch(t, 0, spine(R, at(tr.pts, .86).p, [dx, 1, dz], 15.6, .33, .014, .17, { gnarl: .16, up: .5, taper: .9 }), { wob: .16, flex1: .3, parent: tr.id }); crown(F, R, t, m, { n: 14, from: .12, to: .97, twig: 'oak', size: .48, thick: .0185, wob: .18, limb: { gnarl: .36, up: .16 }, twiglet: { gnarl: .5, up: .3 }, env: { x: p[0], z: p[2], y0: p[1] + 5, y1: p[1] + 20.5, R: 7, shape: 'dome' }, angle: (u, R) => lerp(1.2, .42, u) + R.g() * .1, density: 1.8, sub: .4, density3: 2.6, bare: .24, leafy }); });
  }
  // young trees reaching for the light in between: the footbridges of the canopy
  YOUNG.forEach(([k, x, z, H, r], i) => {
    const R = rng(300 + i * 7), p = [x, field.ground(x, z), z], hb = k == 'hornbeam', t = F.tree({ name: 'A young ' + k, key: 'young' + i, base: p, H, mat: M(k == 'linden' ? 'linden' : 'beech'), moss: .22, leaf: k, tint: () => k == 'maple' ? [.82, .78, .7] : hb ? [.74, .75, .74] : [.92, .94, .95] });
    const tr = F.branch(t, 0, trunkPts(R, p, H, r, .006, { gnarl: .07, up: .22, taper: .78, flare: .5, ds: .16, lean: [R.g() * .06, R.g() * .06] }), { wob: .05, flex1: .6 });
    crown(F, R, t, tr, { n: 26, from: .27, to: .985, twig: k, size: k == 'maple' ? .58 : .5, thick: .011, wob: .04, flat: true, limb: { gnarl: .18, up: .06, droop: .14 }, twiglet: { gnarl: .22, level: .8 }, env: { x: x + tr.pts[tr.pts.length >> 1][0] - p[0], z: z + tr.pts[tr.pts.length >> 1][2] - p[2], y0: p[1] + H * .27, y1: p[1] + H + .3, R: 1.75 + H * .1, shape: hb || k == 'linden' ? 'oval' : 'dome' }, angle: (u, R) => lerp(1.15, .4, u) + R.g() * .1, density: 1.9, sub: .42, density3: 2.5, bare: .22, flatten: .3, lift: .02, leafy });
  });
  spruce(131, 'pine2', 24, .34, 'spruce2', 'The far spruce');
  { // 13. The fallen trunk, a mossy bridge
    const R = rng(139), a = [-6.4, 0, -7.2], b = [5.4, 0, -11]; a[1] = field.ground(a[0], a[2]) + .32; b[1] = field.ground(b[0], b[2]) + .95;
    const t = F.tree({ name: 'The fallen trunk', key: 'log', base: a, H: 2, mat: M('dead'), moss: .95, leaf: null, tint: () => [.62, .55, .46] });
    const pts = []; for (let i = 0; i <= 66; i++) { const q = i / 66, m = mix(a, b, q); pts.push([m[0] + Math.sin(q * 4) * .16, m[1] + Math.sin(q * 3.1) * .1, m[2] + Math.sin(q * 5 + 1) * .12, lerp(.46, .28, q)]); }
    F.branch(t, 0, pts, { wob: .22, loose: true }); const d = norm(sub(b, a));
    for (let i = 0; i < 11; i++) { const z = i * TAU / 11 + R() * .3, s = rot(norm(cross(d, UP)), d, z); F.branch(t, 1, spine(R, mad(pts[1], d, .1), add(mul(s, 1), mul(d, -.35)), R.r(.5, 1.05), .13, .02, .07, { gnarl: .7 }), { wob: .3, moss: .5 }); }
    for (const [q, z, L] of [[.42, 1.3, 1.5], [.6, 2.1, 1], [.8, .8, 1.9], [.9, 2.6, 1.2]]) { const e = at(pts, q), s = rot(norm(cross(d, UP)), d, -z); F.branch(t, 1, spine(R, e.p, add(s, mul(d, .3)), L, .075, .02, .09, { gnarl: .4 }), { wob: .25, moss: .7 }); }
    t.log = pts;
  }
  { const R = rng(151), t = F.tree({ name: 'Fallen branches', key: 'sticks', base: [0, 0, 0], H: 1, mat: M('oak'), moss: .35, leaf: null }); for (let i = 0; i < 130; i++) { const a = R() * TAU, q = 3 + 25 * Math.sqrt(R()), x = Math.cos(a) * q, z = Math.sin(a) * q, L = R.r(.35, 1.9), r = R.r(.007, .018) + L * .008, d = R() * TAU, pts = spine(R, [x, 0, z], [Math.cos(d), 0, Math.sin(d)], L, r, r * .4, .09, { gnarl: .55 }); for (const p of pts) p[1] = field.ground(p[0], p[2]) + r * .7 + (p[1]) * .35; const b = F.branch(t, 1, pts, { loose: true, wob: .15, mat: M(['oak', 'beech', 'dead', 'birch'][R.i(4)]), moss: R.r(0, .7) }); if (L > .8) for (let j = 0; j < 3; j++) { const e = at(pts, R.r(.3, .9)); F.branch(t, 2, spine(R, e.p, [R.g(), .35, R.g()], R.r(.15, .5), e.r * .6, .003, .07, { gnarl: .6 }), { mat: b.mat, moss: b.moss }); } } }
  { // a dead limb that came down by the clearing and rests on its own twigs: the robin's lookout
    const R = rng(157), t = F.tree({ name: 'Fallen branches', key: 'perch', base: [-6.9, 0, 10.2], H: 1, mat: M('dead'), moss: .12, leaf: null, tint: () => [.86, .8, .72] }), pts = [], a = [-7.75, 10.0], b = [-6.0, 10.35];
    for (let i = 0; i <= 26; i++) { const q = i / 26, x = lerp(a[0], b[0], q) + .07 * Math.sin(q * 5), z = lerp(a[1], b[1], q) - .09 * Math.sin(q * 4), g = field.ground(x, z); pts.push([x, g + .02 + .40 * Math.pow(Math.sin(Math.min(1, q * 1.12) * Math.PI * .5 + (q > .55 ? (q - .55) * .5 : 0)), 1.4) + .02 * Math.sin(q * 11), z, lerp(.036, .010, q)]); }
    F.branch(t, 1, pts, { loose: true, wob: .12 });
    for (const [q, d, L] of [[.42, [.25, -.85, .75], .52], [.55, [.45, .8, -.5], .42], [.68, [.3, -.75, -.8], .5], [.82, [.75, .5, .45], .36]]) { const e = at(pts, q), c = spine(R, e.p, d, L, e.r * .62, .003, .07, { gnarl: .4 }); for (const p of c) p[1] = Math.max(p[1], field.ground(p[0], p[2]) + .004); F.branch(t, 2, c, { moss: 0 }); }
  }
  { // 14. A trunk that slid into the lake long ago: a pier for squirrels
    const R = rng(163), a = PIER, d = [Math.cos(a), 0, Math.sin(a)], r = shore(a), p0 = [d[0] * (r - 4.4), 0, d[2] * (r - 4.4)], p1 = [d[0] * (r + 7.6) - d[2] * 1.6, WATER - .16, d[2] * (r + 7.6) + d[0] * 1.6]; p0[1] = field.ground(p0[0], p0[2]) + .34;
    const t = F.tree({ name: 'The drowned trunk', key: 'pier', base: p0, H: 2, mat: M('dead'), moss: .5, leaf: null, tint: () => [.7, .66, .6] }), pts = [];
    for (let i = 0; i <= 62; i++) { const q = i / 62, m = mix(p0, p1, q); pts.push([m[0] + Math.sin(q * 5) * .1, m[1] + .16 * Math.sin(q * Math.PI) + Math.sin(q * 7) * .03, m[2] + Math.sin(q * 4 + 1) * .12, lerp(.33, .15, q)]); }
    F.branch(t, 0, pts, { wob: .2, loose: true }); const l = norm(sub(p1, p0));
    for (let i = 0; i < 9; i++) { const z = i * TAU / 9 + R() * .3, s = rot(norm(cross(l, UP)), l, z); F.branch(t, 1, spine(R, mad(pts[1], l, .1), add(s, mul(l, -.4)), R.r(.4, .9), .1, .016, .07, { gnarl: .7 }), { wob: .3, moss: .4 }); }
    for (const [q, z, L] of [[.34, 1.2, 1.5], [.5, 2.2, 1.1], [.62, .9, 1.9], [.74, 1.9, 1.5], [.86, 1.3, 1.1]]) { const e = at(pts, q), s = rot(norm(cross(l, UP)), l, -z), b = F.branch(t, 1, spine(R, e.p, add(s, mul(l, .45)), L, .05, .012, .08, { gnarl: .45, up: .12 }), { wob: .2, moss: .2 }); for (let j = 0; j < 3; j++) { const f = at(b.pts, R.r(.35, .9)); F.branch(t, 2, spine(R, f.p, add(mul(f.d, .6), sideways(f.d, R() * TAU)), R.r(.25, .8), .011, .004, .07, { gnarl: .6 }), { moss: .1 }); } }
  }
  join(F);
  F.belt = plan; F.copies = []; if (opt.belt !== false) raise(F, field, plan);
  return F;
}

// The wind moves every point by how pliant it is there, so a branch must start exactly as pliant as the wood it grows from,
// or the two part company in a gust. From there it only grows more supple.
function join(F) {
  const wood = new Map(); for (const b of F.branches) { if (!wood.has(b.tree)) wood.set(b.tree, []); wood.get(b.tree).push(b); }
  const foot = (b, q, best) => { for (let i = 1; i < b.pts.length; i++) { const a = b.pts[i - 1], d = sub(b.pts[i], a), u = clamp(((q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1] + (q[2] - a[2]) * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2] + 1e-12), 0, 1), l = Math.hypot(q[0] - a[0] - d[0] * u, q[1] - a[1] - d[1] * u, q[2] - a[2] - d[2] * u); if (l < best[0]) { best[0] = l; best[1] = b.flex0 + (b.flex1 - b.flex0) * (i - 1 + u) / (b.pts.length - 1); } } return best; };
  for (const b of F.branches) {
    if (!(b.flex0 || b.flex1)) continue; const best = [.5, -1]; if (b.parent >= 0) foot(F.branches[b.parent], b.pts[0], best); else for (const p of wood.get(b.tree)) if (p.level < b.level && p.id < b.id) foot(p, b.pts[0], best);
    if (best[1] >= 0) { b.flex1 = Math.min(1, Math.max(b.flex1, best[1] + .04)); b.flex0 = best[1]; }
  }
}

// Second pass, once the distance field exists: things that live on the bark and the floor.
export function inhabit(F, field, opt = {}) {
  const T0 = T('ivy'), n = [0, 0, 0], R = rng(7);
  const project = (p, off = 0) => { for (let i = 0; i < 6; i++) { const d = field.sd(p[0], p[1], p[2]) - off; field.grad(p[0], p[1], p[2], .02, n); p = mad(p, n, -d * .9); } return p; };
  const find = (k) => F.trees.find(t => t.key == k), trunkOf = (t) => F.branches.find(b => b.tree == t.id && b.level == 0);
  { // ivy climbs by feeling for the bark in front of it
    const t = find('linden'), tr = trunkOf(t);
    for (let v = 0; v < t.ivy; v++) {
      const a = v / t.ivy * TAU + R.g() * .2, H = R.r(3.5, 13.5) * (v % 3 ? 1 : .55); let p = project([t.base[0] + Math.cos(a) * 1.5, t.base[1] + .1, t.base[2] + Math.sin(a) * 1.5], .008), w = 0, c = F.clump(t, T0), k = 0; const pts = [];
      for (let h = 0; h < H; h += .085) {
        field.grad(p[0], p[1], p[2], .03, n); w = w * .85 + R.g() * .16; const side = norm(cross(n, UP)), up = norm(cross(side, n));
        pts.push([p[0], p[1], p[2], lerp(.011, .004, h / H)]);
        const reps = h < H * .25 ? 1 : 1.35; if (R() < reps * .82) { const q = mad(mad(p, side, R.g() * .13), up, R.g() * .05), m = project(q, .012); field.grad(m[0], m[1], m[2], .02, n); F.twig(c, T0, m, add(mul(up, .5), mul(side, R.g() * 1.2)), n, R.r(.2, .32), 0, R()); if (++k % 26 == 0) c = F.clump(t, T0); }
        p = project(mad(mad(p, up, .085), side, w * .085), .008);
      }
      { const e = pts[pts.length - 1]; field.own(e[0], e[1], e[2], t.id); } F.branch(t, 3, pts, { flex1: field.flexNear(), solid: false, mat: MATS.indexOf('linden'), moss: 0, tint: () => [.55, .42, .3] });
    }
  }
  const fernOn = (tree, br, t0, t1, count, size, need = .55) => { // polypody ferns root in the moss on top of limbs
    const c = F.clump(tree, T('polypody')); for (let i = 0; i < count; i++) { const a = at(br.pts, R.r(t0, t1)); const p = project([a.p[0] + R.g() * a.r * .5, a.p[1] + a.r * 1.2, a.p[2] + R.g() * a.r * .5]); field.grad(p[0], p[1], p[2], .02, n); if (n[1] < need) continue; const side = norm([R.g(), .15, R.g()]); F.twig(c, T('polypody'), p, side, n, size * R.r(.7, 1.3), .1, R()); }
  };
  { const t = find('oak'); F.branches.filter(b => b.tree == t.id && b.level == 1 && b.pts[0][3] > .16 && b.far !== false && b.mat == t.mat && b.pts[0][1] - t.base[1] < 9.5).forEach((b, i) => { if (i < 14) fernOn(t, b, .05, .42, 12, .27); }); }
  { const t = find('log'); const b = trunkOf(t); fernOn(t, b, .1, .95, 20, .24); fernOn(t, b, .1, .95, 14, .2, .3); }
  { const t = find('lichen'); F.branches.filter(b => b.tree == t.id && b.level == 1 && b.pts[0][3] > .08 && b.far !== false).slice(0, 8).forEach(b => fernOn(t, b, .06, .4, 5, .22)); }
  // hollow and woodpecker holes
  const carve = (key, h, az, r, squash) => { const t = find(key), a = at(trunkOf(t).pts, 0), tr = trunkOf(t); let q = 0; while (q < 1 && at(tr.pts, q).p[1] < t.base[1] + h) q += .002; const e = at(tr.pts, q), d = [Math.cos(az), 0, Math.sin(az)]; const s = e.r * 1.02; field.holes.push([e.p[0] + d[0] * s, e.p[1], e.p[2] + d[2] * s, squash, r]); const H = [mad(e.p, d, s), d, r, squash]; F.hollows.push(H); return H; }; F.hollows = [];
  { // the hollow goes where no limb or root passes through it
    const t = find('oak'), tr = trunkOf(t), others = F.branches.filter(b => b.tree == t.id && b !== tr); let best = [-1, 3.9, 2.2];
    for (let h = 3; h < 5.4; h += .3) for (let k = 0; k < 40; k++) { const az = k / 40 * TAU; let e = tr.pts[0]; for (const q of tr.pts) if (Math.abs(q[1] - t.base[1] - h) < Math.abs(e[1] - t.base[1] - h)) e = q; const c = [e[0] + Math.cos(az) * e[3], e[1], e[2] + Math.sin(az) * e[3]]; let m = 9; for (const b of others) for (const q of b.pts) m = Math.min(m, Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) - q[3]); m += .25 * Math.cos(az - 2.2); if (m > best[0]) best = [m, h, az]; }
    F.hollow = carve('oak', best[1], best[2], .52, .7);
  }
  carve('snag', 5.4, .7, .1, .8); carve('snag', 7.1, .95, .085, .85); carve('snag', 6.2, 3.6, .09, .85);
  // bracket fungi and mushrooms
  const bracket = (key, h, az, size, kind) => { const t = find(key), tr = trunkOf(t); let q = 0; while (q < 1 && at(tr.pts, q).p[1] < t.base[1] + h) q += .004; const e = at(tr.pts, q), d = [Math.cos(az), 0, Math.sin(az)]; const p = project(mad(e.p, d, e.r * 1.05)); field.grad(p[0], p[1], p[2], .03, n); F.props.push({ kind, p, n: n.slice(), s: size, a: R() * TAU }); };
  for (let i = 0; i < 15; i++) bracket('snag', 1.1 + i * .27 + R.g() * .1, .4 + R.g() * .5 + (i % 3) * .5, R.r(.09, .24), 0);
  for (let i = 0; i < 6; i++) bracket('birch', 1.6 + i * .8, 2 + R.g() * 1.1, R.r(.07, .13), 0);
  { const t = find('log'); for (let g = 0; g < 10; g++) { const q = R.r(.06, .94), z = R.g() * .9; for (let i = 0; i < 9; i++) { const e = at(t.log, clamp(q + R.g() * .012, 0, 1)), a = z + R.g() * .3; const p = project([e.p[0] + R.g() * .05, e.p[1] + Math.cos(a) * e.r, e.p[2] + Math.sin(a) * e.r]); field.grad(p[0], p[1], p[2], .02, n); F.props.push({ kind: 1, p, n: norm(add(mul(n, .5), [R.g() * .2, .9, R.g() * .2])), s: R.r(.022, .05), a: R() * TAU }); } } }
  if (F.copies.length) field.setCopies(F.copies);   // everything planted from here on keeps clear of the outer belt too
  for (let g = 0; g < 34; g++) { const x = R.r(-31, 31), z = R.r(-31, 31); for (let i = 0; i < 1 + R.i(5); i++) { const X = x + R.g() * .3, Z = z + R.g() * .3, y = field.ground(X, Z); if (field.wood(X, y + .05, Z) < .06) continue; F.props.push({ kind: 1, p: [X, y, Z], n: norm([R.g() * .2, 1, R.g() * .2]), s: R.r(.03, .075), a: R() * TAU }); } }
  // the fern understory gathers in drifts
  const floor = { id: F.trees.length, name: 'floor', key: 'floor', base: [0, 0, 0] }; F.trees.push(floor); const cells = new Map();
  for (let i = 0; i < 6400; i++) {
    const x = R.r(-43, 43), z = R.r(-43, 43), m = noise3(x * .16 + 9, 2.2, z * .16) + noise3(x * .5, 5, z * .5) * .4, e = field.inland(x, z); if (e < .7 || Math.hypot(x + 7, z - 13) < 1.5 || m < (.02 + R() * .3) * clamp((e - 1) / 9, .1, 1)) continue;
    const y = field.ground(x, z); if (field.wood(x, y + .1, z) < .16) continue; field.grad(x, y, z, .1, n);
    const k = Math.floor(x / 4) + ',' + Math.floor(z / 4); if (!cells.has(k)) cells.set(k, F.clump(floor, T('fern')));
    F.twig(cells.get(k), T('fern'), [x, y - .02, z], [R.g(), .02, R.g()], norm([n[0], n[1] + .4, n[2]]), R.r(.45, 1.0), .5, R());
  }
  // along the water: beds of reed, and water lilies in the sheltered shallows
  const near = (kind, x, z) => { const k = kind + Math.floor(x / 3) + ',' + Math.floor(z / 3); if (!cells.has(k)) cells.set(k, F.clump(floor, T(kind))); return cells.get(k); }, Q = rng(29);
  for (let i = 0; i < 5200; i++) { const a = Q() * TAU, e = Q.r(-3.4, .35), r = shore(a) - e, x = Math.cos(a) * r, z = Math.sin(a) * r, y = field.ground(x, z), bed = noise3(Math.cos(a) * 3.1 + 7, 1, Math.sin(a) * 3.1) + .3 * noise3(x * .6, 3, z * .6); if (bed < .1 || y < WATER - .85 || y > WATER + .1 || field.wood(x, WATER, z) < .12) continue; F.twig(near('reed', x, z), T('reed'), [x, y - .04, z], [Q.g() * .09, 1, Q.g() * .09], [Q.g(), .02, Q.g()], Q.r(1.25, 1.95) * (.8 + .4 * clamp(bed * 1.5, 0, 1)), .55, Q()); }
  for (let i = 0; i < 1500; i++) { const a = Q() * TAU, e = -Q.r(1.8, 8), r = shore(a) - e, x = Math.cos(a) * r, z = Math.sin(a) * r, y = field.ground(x, z), bed = noise3(Math.cos(a) * 2.3 - 5, 4, Math.sin(a) * 2.3); if (bed < .22 || y > WATER - .3 || y < WATER - 1.7 || field.wood(x, WATER, z) < .2) continue; F.twig(near('lily', x, z), T('lily'), [x, WATER + .004, z], [Q.g(), 0, Q.g()], [0, 1, 0], Q.r(.42, .72), 0, Q()); }
  if (opt.belt !== false) dress(F, field);
  return F;
}

// Last touch on the leaves: each spray takes the sway of the very spot it grows from, and none may run into a limb.
// One that would is turned away from the wood, then made smaller, and as a last resort left out.
const PROBE = [[0, .45], [0, .75], [0, 1], [-.25, .35], [.25, .35], [-.42, .62], [.42, .62], [-.33, .88], [.33, .88], [0, .25], [-.18, .5], [.18, .5], [-.2, 1.02], [.2, 1.02], [-.5, .45], [.5, .45]];
function dress(F, field) {
  const o = [0, 0, 0, 0], floor = F.trees.findIndex(t => t.key == 'floor'), low = [T('ivy'), T('polypody')], q = [0, 0, 0, 0];
  // how deep the worst part of a spray sits, and the way out
  const worst = (w, Q, s, out) => {
    let m = 0; for (const [a, b] of PROBE) {   // a point of the flat spray, turned by Q
      const cx = -Q[2] * b + Q[3] * a, cy = Q[2] * a + Q[3] * b, cz = Q[0] * b - Q[1] * a, x = w[0] + s * (a + 2 * (Q[1] * cz - Q[2] * cy)), y = w[1] + s * (b + 2 * (Q[2] * cx - Q[0] * cz)), z = w[2] + s * 2 * (Q[0] * cy - Q[1] * cx);
      const d = field.thick(x, y, z, .013, o), k = .03 + .07 * Math.min(1, o[3]) - d; if (d < 1 && k > m) { m = k; out[0] = o[0]; out[1] = o[1]; out[2] = o[2]; }
    }
    return m;
  };
  for (const c of F.clumps) {
    if (c.tree == floor) continue; const keep = [];
    for (const id of c.items) {
      const w = F.twigs[id]; field.own(w[0], w[1], w[2], c.tree); w[8] = field.flexNear(); if (low.includes(c.kind)) { keep.push(id); continue; }
      let Q = w.slice(4, 8), s = w[3]; const out = [0, 0, 0]; let m = worst(w, Q, s, out); if (m > 0) {
        const axis = (Q, v) => { const c1 = [Q[1] * v[2] - Q[2] * v[1] + Q[3] * v[0], Q[2] * v[0] - Q[0] * v[2] + Q[3] * v[1], Q[0] * v[1] - Q[1] * v[0] + Q[3] * v[2]]; return add(v, mul(cross(Q, c1), 2)); };
        let dir = axis(Q, [0, 1, 0]); const up = axis(Q, [0, 0, 1]);
        for (let k = 0; k < 18 && m > 0; k++) { dir = norm(mad(dir, out, .3)); if (k > 4) s = Math.max(s * .9, w[3] * .5); let x = cross(dir, up); if (len(x) < .05) x = cross(dir, [1, 0, .3]); x = norm(x); Q = quatFromBasis(x, dir, cross(x, dir)); m = worst(w, Q, s, out); }
        if (m > .004) continue; w[3] = s; for (let k = 0; k < 4; k++) w[4 + k] = Q[k];
      }
      keep.push(id);
    }
    c.items = keep;
  }
}
