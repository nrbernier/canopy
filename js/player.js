// The squirrel. It sticks to the distance field, so trunks, undersides and twigs are all just "floor".
import { v3, clamp, lerp, smooth } from './math.js';
import { WATER } from './field.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, rot } = v3, UP = [0, 1, 0];
// Leaps are thrown, not flown: one push, then only gravity. A squirrel leaves the ground at 3 m/s or so in the laboratory
// (Boulinguez-Ambroise et al. 2023, grey squirrels) and somewhat faster in earnest; at SPRING it rises 1.4 m, crosses 2.8 m on
// the level, and goes farther only by losing height.
const EYE = .088, REACH = 8, G = 9.81, SPRING = 5.2, within = (D) => D[1] + len(D) <= SPRING * SPRING / G;

export class Player {
  constructor(field) {
    this.f = field; this.p = [0, 0, 0]; this.n = [0, 1, 0]; this.fwd = [0, 0, -1]; this.pitch = 0; this.v = [0, 0, 0]; this.air = false; this.airT = 0; this.phase = 0; this.eye = [0, 0, 0]; this.speed = 0; this.flex = 0; this.x = 0; this.xv = 0; this.dip = 0; this.dipV = 0; this.aim = null; this.aimT = 0; this.on = { step() {}, leap() {}, land() {}, splash() {}, stroke() {} }; this.swim = false; this.stroke = 0; this.g = [0, 1, 0]; this.r = 1; this.shakeAt = [0, 0, 0]; this.view = { p: [0, 0, 0], f: [0, 0, -1], up: UP, fov: 1.2 }; this.fov = 1.2; this.motion = .7; this.raise = 0; this.lift = null; this.sway = [0, 0, 0]; this.swayed = [0, 0, 0]; this.d = [0, 0, -1]; this.top = UP; this.turning = false; this.way = [0, 0, -1]; this.hop = null; this.jam = { t: 0, p: [0, 0, 0], tries: 0 }; this.g8 = { mode: 'bound', phi: 0, stride: .5, moving: 0, arc: 0, nod: 0, roll: 0, still: 0 };
  }
  // Put the squirrel on the nearest surface to p, facing d.
  place(p, d, pitch = 0) {
    this.p = p.slice(); for (let i = 0; i < 40; i++) { const s = this.f.sd(...this.p); if (Math.abs(s) < .002) break; this.f.grad(...this.p, .02, this.g); this.p = mad(this.p, this.g, -s * .8); }
    this.n = this.normal().slice(); this.fwd = this.tangent(d); this.pitch = pitch; this.air = this.swim = false; this.hop = null; this.jam.t = 0; this.v = [0, 0, 0]; this.eye = mad(this.p, this.n, EYE); this.swayed = [0, 0, 0]; this.sway = [0, 0, 0]; this.sup = null; this.sense();
  }
  tangent(d) { let t = mad(d, this.n, -dot(d, this.n)); if (len(t) < .05) t = mad(UP, this.n, -this.n[1]); if (len(t) < .05) t = cross(this.n, [1, 0, 0]); return norm(t); }
  sense() { this.f.sd(...this.p); const N = this.f.near; this.r = N.branch < 0 ? 9 : N.r; this.flex = this.f.flexNear(); this.branch = N.branch; this.copy = N.copy; if (N.branch >= 0) this.along = this.f.axis(); }
  normal() { this.sense(); const g = this.f.grad(...this.p, clamp(this.r * .7, .012, .07), this.g); return dot(g, g) > .5 ? g : len(this.n) > .5 ? this.n : UP; }   // out in the open the field has no direction to offer
  turnTo(N, k, max = 9) { // rotate the whole body so its up moves toward N, carrying the heading along
    const c = clamp(dot(this.n, N), -1, 1); if (c > .999999) return; let ax = cross(this.n, N); if (len(ax) < 1e-4) ax = cross(this.n, this.fwd); ax = norm(ax); const a = Math.min(Math.acos(c) * k, max); this.n = norm(rot(this.n, ax, a)); this.fwd = this.tangent(rot(this.fwd, ax, a));
  }
  // The head. It looks where it likes (d, with the crown of the head toward top) while the body keeps its own heading (fwd, n):
  // at rest only the head turns, and the body shuffles round once the neck would have to go too far; on the move the body
  // goes where the head looks. The head is held level with the world as animals hold it, whatever the slope underfoot, except
  // when it looks straight up or down, where the bark says which way is up.
  look() { if (this.fwd !== this.f0 || this.pitch !== this.p0) this.face(); return this.d; }
  face() { this.d = norm(add(mul(this.fwd, Math.cos(this.pitch)), mul(this.n, Math.sin(this.pitch)))); this.top = norm(add(mul(this.n, Math.cos(this.pitch)), mul(this.fwd, -Math.sin(this.pitch)))); this.top = this.crown() || this.top; this.f0 = this.fwd; this.p0 = this.pitch; this.turning = false; this.hand = 1; }   // set from outside
  level() { return smooth(.22, .62, this.off()); }
  off() { return Math.sqrt(Math.max(0, 1 - this.d[1] * this.d[1])); }   // from the vertical
  crown() { const L = this.level() * .96, u = mix(this.n, UP, L), t = mad(u, this.d, -dot(u, this.d)); return len(t) > .06 ? norm(t) : null; }
  heading() { // the way along the surface that lies in the line of sight; looking into the bark it is up the picture, looking straight out it stays
    const d = this.d, h = dot(d, this.n), t = mad(d, this.n, -h), k = smooth(.42, .12, len(t)); if (k == 0) return norm(t); const o = h < 0 ? this.tangent(this.top) : this.fwd; return this.tangent(add(t, mul(o, k * .4))); }
  steer(dt, inp, go) {
    this.look(); const L = Math.max(smooth(.5, .95, this.off()), smooth(.5, .85, this.n[1])), turn = (ax, a) => { this.d = norm(rot(this.d, ax, a)); this.top = norm(rot(this.top, ax, a)); };
    if (inp.yaw) turn(norm(mix(this.top, UP, L)), -inp.yaw);
    if (inp.pitch) { // not over backwards
      const ax = norm(cross(this.d, this.top)), d = rot(this.d, ax, inp.pitch), u = rot(this.top, ax, inp.pitch), up0 = this.top[1]; if (!(u[1] < -.2 && u[1] < up0)) turn(ax, inp.pitch); }
    // On slender wood the body lies along it and stays so, whatever the head does. It faces about only to walk the other way.
    const F = this.fwd, slim = this.branch >= 0 && this.r < .06 && this.along && !this.air && !this.swim; let h = this.heading();
    if (slim) { const ax = this.tangent(this.along), s = Math.sign(dot(ax, F)) || 1, t = dot(this.d, ax) * s; h = mul(ax, go && t < -.3 ? -s : s); }
    const off = Math.atan2(dot(cross(F, h), this.n), dot(F, h)), up = dot(this.d, this.n), max = lerp(1.6, .45, smooth(.08, -.5, up));
    let w = 0; if (go) { w = off * (1 - Math.exp(-dt * 14)); this.turning = false; } else { const stay = !slim && Math.abs(this.n[1]) < .7; if (stay) this.turning = false; else if (Math.abs(off) > (slim ? .1 : max)) this.turning = true; else if (Math.abs(off) < (slim ? .03 : .2)) this.turning = false; if (this.turning) w = clamp(off * (1 - Math.exp(-dt * 5)), -3.2 * dt, 3.2 * dt); const over = Math.abs(off) - max * 1.1; if (!stay && !slim && over > Math.abs(w)) w = Math.sign(off) * over; }
    if (w) this.fwd = norm(rot(F, this.n, w));
    const c = dot(cross(this.fwd, this.n), cross(this.d, this.top)); if (Math.abs(c) > .25) this.hand = Math.sign(c); if (this.hand < 0) inp = { ...inp, x: -inp.x };   // right is right in the picture, also below a branch
    // going along with the nose in the bark or in the air: the eyes come back to the way ahead
    if (go && inp.y > .3 && Math.abs(inp.pitch) < .002 && Math.abs(up) > .8 && !this.air) { const ax = cross(this.d, this.fwd); if (len(ax) > .02) turn(norm(ax), Math.min(1, (Math.abs(up) - .8) * 8) * dt * 1.6); }
    return inp;
  }
  // Wherever the body has been carried and turned in the meantime, the head has come along.
  follow(dt, n, f) {
    const a = cross(f, n), b = cross(this.fwd, this.n), to = (v) => norm(add(add(mul(this.fwd, dot(v, f)), mul(this.n, dot(v, n))), mul(b, dot(v, a)))); if (n !== this.n || f !== this.fwd) { this.d = to(this.d); this.top = to(this.top); }
    this.top = norm(mad(this.top, this.d, -dot(this.top, this.d))); const T = this.crown(); if (T) { const q = Math.atan2(dot(cross(this.top, T), this.d), dot(this.top, T)); this.top = norm(rot(this.top, this.d, clamp(q * (1 - Math.exp(-dt * 9)), -3.6 * dt, 3.6 * dt))); }
    this.pitch = Math.asin(clamp(dot(this.d, this.n), -1, 1)); this.f0 = this.fwd; this.p0 = this.pitch;
  }
  // Where would a leap land? Straight ahead first, then a small cone around it, so thin branches are easy to catch.
  target() {
    const d = this.look(), o = this.eye, s = norm(cross(d, this.n)), u = cross(s, d);
    for (const [a, b] of [[0, 0], [.035, 0], [-.035, 0], [0, .035], [0, -.035], [.075, .03], [-.075, .03], [.05, -.07], [-.05, -.07], [0, .09]]) {
      const q = norm(add(d, add(mul(s, a), mul(u, b)))), t = this.f.ray(o, q, REACH, .1); if (t < .35) { if (t > 0 && a == 0 && b == 0 && !this.air) return null; continue; } const T = mad(o, q, t); if (T[1] < WATER + .03 || !within(sub(T, this.p))) continue; return { p: T, d: t };
    }
    // what we look at is too far or too high: whatever offers a hold on the way there will do, the farthest first
    const g = [0, 0, 0]; for (let t = 3; t > .5; t -= .14) { let q = mad(o, d, t); if (!within(sub(q, this.p))) continue; let s = this.f.sd(...q); if (s > .10 + t * .12) continue; for (let i = 0; i < 6 && Math.abs(s) > .004; i++) { this.f.grad(...q, .012, g); q = mad(q, g, -s); s = this.f.sd(...q); } if (Math.abs(s) > .01 || this.f.near.r < .006 || q[1] < WATER + .03) continue; const D = sub(q, this.p), l = len(D); if (l < .5 || !within(D) || dot(D, d) < l * .85) continue; return { p: q, d: l }; }
    return null;
  }
  // Is the way free along this arc? Twigs are brushed aside; anything thicker is not.
  free(o, v, T, goal) { const n = Math.ceil(len(v) * T / .045); for (let i = 1; i < n; i++) { const t = i / n * T, p = [o[0] + v[0] * t, o[1] + v[1] * t - .5 * G * t * t, o[2] + v[2] * t]; if (len(sub(p, goal)) < .14) return true; if (t > .06 && this.f.sd(...p) < .012 && this.f.near.r > .011) return false; } return true; }
  leap() {
    if (this.air) return false; const a = this.target(), from = mad(this.p, this.n, .05); let v;
    // All the arcs that arrive there lie between a flat quick one and a high slow one, both at full strength; the one between
    // that needs the least push is the natural choice, a little flatter than that the usual one. Others serve where wood is in the way.
    if (a) { const D = sub(a.p, from), L = Math.max(len(D), .05), S = Math.max(SPRING * SPRING - G * D[1], G * L), q = Math.sqrt(Math.max(0, S * S - G * G * L * L)), flat = Math.sqrt(2 * (S - q)) / G, high = Math.sqrt(2 * (S + q)) / G, easy = Math.sqrt(2 * L / G);
      for (const k of [.55, .8, .3, 1, .1, 1.3, 1.7]) { const t = this.T = Math.max(.12, k < 1 ? lerp(flat, easy, k) : lerp(easy, high, k - 1)); v = [D[0] / t, D[1] / t + .5 * G * t, D[2] / t]; if (this.free(from, v, t, a.p)) break; } this.from = from; this.v0 = v.slice(); this.f.sd(...a.p); a.n = this.f.grad(...a.p, clamp(this.f.near.r * .7, .012, .07), [0, 0, 0]).slice(); }
    else v = mul(norm(add(this.look(), add(mul(this.n, .2), [0, .22, 0]))), SPRING * .92);
    this.hop = null; this.v = v; this.p = from; this.air = true; this.airT = 0; this.goal = a; this.xv -= .5 * this.flex; this.on.leap(this.flex); return true;
  }
  // Whatever goes wrong with the numbers, the picture must not: back to where everything was still in order.
  sane() {
    let s = 0; for (const v of [this.p, this.v, this.n, this.fwd, this.d, this.top, this.eye]) s += v[0] + v[1] + v[2]; if (isFinite(s) && len(this.n) > .5 && len(this.top) > .5) this.good = [this.p.slice(), this.n.slice(), this.fwd.slice()]; else if (this.good) { const [p, n, f] = this.good; this.v = [0, 0, 0]; this.x = this.xv = this.dip = this.dipV = 0; this.hop = this.goal = null; this.place(p, f, 0); if (!(len(this.n) > .5)) this.n = n.slice(); }
  }
  update(dt, inp, wind) {
    this.sane();
    inp = this.steer(dt, inp, this.air || this.swim || !!this.hop || Math.hypot(inp.x, inp.y) > .02); const n0 = this.n, f0 = this.fwd;
    if (this.swim) this.paddle(dt, inp); else if (this.air) this.fly(dt, inp); else {
      // Twigs far thinner than what the squirrel stands on bend aside; only wood of its own measure can carry or stop it.
      const r = this.branch < 0 ? .05 : this.r; this.sup = this.sup == null || r > this.sup ? r : this.sup + (r - this.sup) * (1 - Math.exp(-dt * 5)); this.f.brush = this.branch < 0 ? .007 : Math.min(.009, this.sup * .3);
      if (this.hop) this.skip(dt, inp); else this.crawl(dt, inp); this.f.brush = 0;
    }
    // branch spring under our weight, and the body's own suspension
    const K = 170, C = 3.4; this.xv += (-K * this.x - C * this.xv) * dt; this.x += this.xv * dt; this.dipV += (-260 * this.dip - 24 * this.dipV) * dt; this.dip += this.dipV * dt;
    this.follow(dt, n0, f0);
    this.aimT -= dt; if (this.aimT < 0) { this.aim = this.air ? null : this.target(); this.aimT = .09; }
    this.camera(dt, wind);
    this.sane();
  }
  // Three ways of going. Open ground: bounds, with a push, a short flight and a landing on the front paws.
  // Steep bark: quick surges. Slender twigs: a careful walk.
  stride(dt, m, run) {
    const G = this.g8, steep = Math.abs(this.n[1]) < .62, mode = this.r < .034 || m > .02 && m < .3 ? 'walk' : steep ? 'climb' : 'bound';   // slowly, one paw after the other, wherever it is
    if (mode != G.mode && (G.phi < .12 || G.phi > .9 || m < .02)) G.mode = mode;
    const L = G.mode == 'bound' ? (run ? .86 : .54) : G.mode == 'climb' ? (run ? .5 : .33) : .19; G.stride += (L * lerp(.75, 1, m) - G.stride) * (1 - Math.exp(-dt * 8));
    const sp = this.speed, k = G.phi; G.go = sp > (G.go ? .03 : .05); if (G.go) { G.phi += sp * dt / G.stride; G.still = 0; } else { G.still += dt; if (G.phi > 0) { G.phi += dt * 3.4; if (G.phi >= 1) G.phi = 0; } }
    if (G.phi >= 1) { G.phi -= Math.floor(G.phi); if (sp > .12) { this.on.step(this.r, this.branch, sp, 0); this.xv -= .075 * this.flex * sp; } }
    if (k < .24 && G.phi >= .24 && sp > .12) this.on.step(this.r, this.branch, sp * .8, 1);
    // body height over one stride: compress on landing, then a ballistic arc
    const f = G.phi, st = .3, live = clamp(sp / (G.mode == 'bound' ? 1.5 : 1.2), 0, 1); let arc, nod, roll = 0;
    if (G.mode == 'bound') { const A = run ? .058 : .038; if (f < st) { const u = f / st; arc = -.013 * Math.sin(u * Math.PI); nod = -.03 * Math.sin(u * Math.PI) + .02 * u; } else { const u = (f - st) / (1 - st); arc = 4 * A * u * (1 - u); nod = .02 + .035 * Math.cos(u * Math.PI) - .02 * u; } }
    else if (G.mode == 'climb') { arc = .010 * Math.sin((f - .25) * Math.PI * 2); nod = .016 * Math.sin((f - .1) * Math.PI * 2); roll = .012 * Math.sin(f * Math.PI * 2); }
    else { arc = .0032 * Math.sin(f * Math.PI * 4); nod = .006 * Math.sin(f * Math.PI * 4 + 1); roll = .022 * Math.sin(f * Math.PI * 2); }
    const M = this.motion * live, e = 1 - Math.exp(-dt * 30); G.arc += (arc * M - G.arc) * e; G.nod += (nod * M - G.nod) * e; G.roll += (roll * M - G.roll) * e; G.live = live;
  }
  pulse() { const G = this.g8, f = G.phi, w = lerp(.35, 1, this.motion); return G.mode == 'bound' ? 1 + w * (f < .3 ? -.34 * Math.sin(f / .3 * Math.PI) + .02 : .15 * Math.sin((f - .3) / .7 * Math.PI)) : G.mode == 'climb' ? 1 + w * .42 * Math.sin((f - .06) * Math.PI * 2) : 1 + w * .16 * Math.sin(f * Math.PI * 4); }
  crawl(dt, inp) {
    const side = cross(this.fwd, this.n), m = Math.min(1, Math.hypot(inp.x, inp.y)), thin = lerp(.42, 1, smooth(.006, .06, this.r)), steep = smooth(.75, .4, Math.abs(this.n[1])), top = lerp(inp.run ? 3.9 : 1.75, inp.run ? 3.0 : 1.55, steep) * thin * m;
    if (this.branch >= 0 && this.r < .012 && this.along && this.thread(dt, inp, m, top)) return;
    let want = [0, 0, 0]; if (m > .02) want = mul(norm(add(mul(this.fwd, inp.y), mul(side, inp.x))), top);
    // On slender wood there are only two ways to go. Whatever the push, it becomes movement along the wood, never circling on the spot.
    const slim = this.branch >= 0 ? 1 - smooth(.026, .05, this.r) : 0; if (m > .02 && slim > 0 && this.along) {
      const w = mul(want, 1 / top), al = dot(this.along, w), s = Math.abs(al) > .22 ? Math.sign(al) : Math.sign(dot(this.along, this.way)) || 1, ax = mul(this.along, s), go = top * Math.max(Math.abs(al), Math.abs(inp.y) > .4 ? .8 : .45);
      let round = mad(w, ax, -dot(w, ax)); round = mad(round, this.n, -dot(round, this.n)); want = mix(want, add(mul(ax, go), mul(round, Math.min(.5, 2.2 * (this.r + .004)) * Math.min(1, Math.abs(inp.x) * 1.5))), slim); this.way = ax;
      if (Math.abs(inp.y) > .4 && Math.abs(inp.yaw) < .004) this.fwd = this.tangent(mix(this.fwd, mul(ax, Math.sign(inp.y)), 1 - Math.exp(-dt * 4.5 * slim)));
    } else if (m > .02) this.way = norm(want);
    // Around a limb it goes at the pace of a squirrel peering round the other side, not in whirls.
    if (m > .02 && this.branch >= 0 && this.r < 1) { const a = this.along, par = mul(a, dot(want, a)), round = sub(want, par), l = len(round), cap = (inp.run ? 2.7 : 2) * (this.r + .07); if (l > cap) want = add(par, mul(round, cap / l)); }
    // On slender branches: drift gently toward the upper side and line up with the wood, as a squirrel would.
    if (m > .02 && this.r < .16 && this.branch >= 0) {
      let ax = this.along; const slim = 1 - smooth(.04, .16, this.r); if (dot(ax, this.fwd) < 0) ax = mul(ax, -1);
      const al = dot(ax, this.fwd); if (al > lerp(.3, .55, smooth(.06, .16, this.r)) && inp.y > .5 && Math.abs(inp.yaw) < .002) this.fwd = this.tangent(mix(this.fwd, ax, 1 - Math.exp(-dt * 2.2 * slim * inp.y)));
      if (Math.abs(inp.x) < .3 && Math.abs(ax[1]) < .8) { let u = mad(UP, ax, -ax[1]); u = mad(u, this.n, -dot(u, this.n)); const l = len(u); if (l > .02) want = add(want, mul(u, Math.min(.75, 5 * (this.r + .006)) * slim * Math.min(1, l * 2))); }
    }
    this.v = mix(this.v, want, 1 - Math.exp(-dt * 9)); this.v = mad(this.v, this.n, -dot(this.v, this.n)); this.speed = len(this.v); this.stride(dt, m, inp.run); const pace = this.pulse();
    if (this.speed > .01) {
      const steps = Math.ceil(this.speed * pace * dt / .012); for (let i = 0; i < steps; i++) {
        let q = mad(this.p, this.v, dt * pace / steps);
        for (let k = 0; k < 3; k++) { const s = this.f.sd(...q); if (Math.abs(s) < .0006) break; this.f.grad(...q, .008, this.g); q = mad(q, this.g, -clamp(s, -.05, .05)); }
        // at the water's edge a squirrel turns along the shore rather than getting its feet wet
        if (q[1] < WATER + .012 && q[1] < this.p[1]) { let u = norm(mad(UP, this.g, -this.g[1])); const d = dot(this.v, u); if (d < 0) this.v = mad(this.v, u, -d * 1.02); if (len(this.v) < .02) break; continue; }
        this.p = q;
        this.v = mad(this.v, this.g, -dot(this.v, this.g) * .9);
      }
    } else { const s = this.f.sd(...this.p); if (Math.abs(s) > .001) { this.f.grad(...this.p, .01, this.g); this.p = mad(this.p, this.g, -s * .5); } }
    const N = this.normal(); this.turnTo(N, 1 - Math.exp(-dt * lerp(13, 8, smooth(.02, .3, this.r)) * (this.speed > .3 ? 1.25 : 1)), dt * 6.5);
    this.pushing(dt, m, top, want);
  }
  // Held up although pushing on? Then hop over whatever is in the way.
  pushing(dt, m, top, want) {
    const J = this.jam; if (m < .35) { J.t = 0; J.p = this.p.slice(); J.tries = 0; return; } J.t += dt;
    if (J.t > .22) { const gone = len(sub(this.p, J.p)), due = top * J.t; if (gone < due * .3 && gone < .05) { this.hurdle(norm(want), J.tries++); } else J.tries = 0; J.t = 0; J.p = this.p.slice(); }
  }
  // The thinnest twigs are straddled: the squirrel follows their centre line exactly, belly to the wood, back to the sky.
  thread(dt, inp, m, top) {
    const f = this.f; let a = this.along, side = cross(this.fwd, this.n), w = add(mul(this.fwd, inp.y), mul(side, inp.x)), al = dot(a, w), s = Math.abs(al) > .22 * m ? Math.sign(al) : Math.sign(dot(a, this.way)) || 1; if (m < .02) s = Math.sign(dot(a, this.v)) || 1; a = mul(a, s);
    const go = m > .02 ? top * clamp(Math.max(Math.abs(al) / m, Math.abs(inp.y) > .4 ? .85 : .5), 0, 1) : 0; let sp = Math.max(0, dot(this.v, a)); sp += (go - sp) * (1 - Math.exp(-dt * 9)); this.speed = sp; this.stride(dt, m, false);
    const D = sp * this.pulse() * dt, steps = Math.max(1, Math.ceil(D / .008)); let on = false;
    for (let i = 0; i < steps; i++) {
      const q = mad(this.p, a, D / steps); if (f.sd(...q) > .05) break; const N = f.near; if (N.branch < 0 || N.r > .014) { this.p = q; this.v = mul(a, sp); this.way = a; return false; }
      let b = f.axis(); const e = dot(a, b); if (e < 0) b = mul(b, -1);
      if (Math.abs(e) < .5 && N.branch != this.branch && len(sub(q, this.last || q)) < .035) { this.p = q; on = true; continue; }   // another twig crosses: pass over it
      const c = f.core(); if (len(sub(q, c)) > .04) break; let u = mad(this.n, b, -dot(this.n, b)); u = len(u) > .05 ? norm(u) : norm(cross(b, [b[2], 0, b[0] + .01])); this.p = mad(c, u, N.r); this.branch = N.branch; a = b; on = true; this.last = this.p.slice();
    }
    this.v = mul(a, sp); if (m > .02) this.way = a; let u = mad(this.n, a, -dot(this.n, a)); u = len(u) > .05 ? norm(u) : this.n; let up = mad(UP, a, -a[1]); const l = len(up);
    if (Math.abs(inp.x) > .5 && Math.abs(inp.y) < .5) u = rot(u, this.fwd, inp.x * 1.5 * dt); else if (l > .35 && m > .02) { up = mul(up, 1 / l); const c = clamp(dot(u, up), -1, 1), g = Math.min(Math.acos(c), 3.2 * dt * l); if (g > .001) { let x = cross(u, up); x = len(x) < .02 ? a : norm(x); u = rot(u, x, g); } }
    this.turnTo(norm(u), 1 - Math.exp(-dt * 14), dt * 6.5); if (Math.abs(inp.y) > .4 && Math.abs(inp.yaw) < .004) this.fwd = this.tangent(mix(this.fwd, mul(a, Math.sign(inp.y)), 1 - Math.exp(-dt * 4.5)));
    this.sense(); this.pushing(dt, m, top, a); return true;
  }
  // Look for footing just beyond an obstacle, straight ahead first, then to the sides.
  hurdle(way, tries) {
    const f = this.f, n0 = this.n.slice(), from = this.p.slice(), way0 = this.tangent(way), n = [0, 0, 0]; let best = null, bq = -1e9;
    for (const a of tries > 2 ? [0, .4, -.4, .8, -.8, 1.3, -1.3] : [0, .4, -.4, .8, -.8]) { const d = rot(way0, n0, a); for (const l of [.07, .11, .16, .21]) for (const h of [.06, .12]) {
      let q = mad(mad(from, n0, h), d, l); if (f.sd(...q) < .012 || f.sd(...mad(mad(from, n0, h * .9), d, l * .5)) < .008 || f.sd(...mad(from, n0, h * .6)) < .006) continue;
      let ok = false; for (let i = 0; i < 9; i++) { const s = f.sd(...q); if (Math.abs(s) < .0015) { ok = true; break; } f.grad(...q, .01, n); q = mad(q, n, -s * .95); if (len(sub(q, from)) > .3) break; }
      if (!ok || q[1] < WATER + .03) continue; f.sd(...q); if (f.near.branch >= 0 && f.near.r < .0022) continue; f.grad(...q, .012, n); const D = sub(q, from), on = dot(D, way0); if (on < .045 || dot(n, n0) < -.35) continue;
      const sc = on * 4 - Math.abs(a) * .35 - Math.abs(dot(D, n0)) * 2 + dot(n, n0) * .15; if (sc > bq) { bq = sc; best = q.slice(); }
    } }
    if (!best) return false; const L = len(sub(best, from)); f.grad(...best, .012, n); this.hop = { a: from, b: best, n: n.slice(), t: 0, T: .1 + L * .45, h: .018 + L * .16 }; this.on.step(this.r, this.branch, 1.2, 0); return true;
  }
  skip(dt, inp) {
    const H = this.hop; H.t += dt; const u = Math.min(1, H.t / H.T), was = this.p, up = norm(add(this.n, H.n)); this.p = mad(mix(H.a, H.b, u), up, 4 * H.h * u * (1 - u)); this.v = mul(sub(this.p, was), .6 / dt); this.speed = Math.min(1.6, len(this.v)); this.stride(dt, .6, false); this.turnTo(H.n, 1 - Math.exp(-dt * 14), dt * 7);
    if (u >= 1) { this.p = H.b.slice(); this.hop = null; this.sense(); this.v = mad(this.v, this.n, -dot(this.v, this.n)); if (len(this.v) > 1.2) this.v = mul(norm(this.v), 1.2); this.jam.t = 0; this.jam.p = this.p.slice(); this.on.step(this.r, this.branch, 1.2, 1); }
  }
  fly(dt, inp) {
    this.airT += dt; const side = cross(this.fwd, this.n);
    if (this.goal) { // follow the exact arc to the spot the ring was on
      const t = Math.min(this.airT, this.T), o = this.from, w = this.v0, q = [o[0] + w[0] * t, o[1] + w[1] * t - .5 * G * t * t, o[2] + w[2] * t]; this.v = mul(sub(q, this.p), 1 / dt);
    } else { this.v[1] -= G * dt; if (this.v[1] < -8) this.v[1] = -8; this.v = add(this.v, mul(add(mul(this.fwd, inp.y), mul(side, inp.x)), 1.6 * dt)); }
    const L = len(this.v) * dt, steps = Math.max(1, Math.ceil(L / .03)); let hit = false;
    for (let i = 0; i < steps && !hit; i++) { this.p = mad(this.p, this.v, dt / steps); const s = this.f.sd(...this.p); if (s < .012 && (this.airT > .13 || s < -.01) && this.airT > .05 && (!this.goal || this.f.near.r > .011 || len(sub(this.p, this.goal.p)) < .14)) hit = true; }
    if (this.goal && this.airT >= this.T) { hit = true; this.v = [this.v0[0], this.v0[1] - G * this.T, this.v0[2]]; }
    if (!hit && this.p[1] < WATER - .02 && this.f.ground(this.p[0], this.p[2]) < WATER - .07) { // in it goes
      const imp = len(this.v); this.swim = true; this.swimT = 0; this.goal = null; this.p[1] = WATER; this.v = mul([this.v[0], 0, this.v[2]], .35); this.dipV -= Math.min(2.2, imp * .3); this.on.splash(this.p, imp); return;
    }
    if (this.p[1] < this.f.ground(this.p[0], this.p[2]) - .3) { this.p[1] = this.f.ground(this.p[0], this.p[2]) + .05; hit = true; }
    if (!hit) { const late = this.goal ? smooth(.45, .9, this.airT / this.T) : 0; if (late > 0) this.turnTo(this.goal.n, (1 - Math.exp(-dt * 9)) * late, dt * 5); else if (this.airT > .12) this.turnTo(UP, 1 - Math.exp(-dt * 2.6)); return; }   // feet reach for the bark
    const imp = Math.min(8, len(this.v)); this.v = mul(norm(this.v), imp); this.air = false; for (let i = 0; i < 8; i++) { const s = this.f.sd(...this.p); if (Math.abs(s) < .001) break; this.f.grad(...this.p, .012, this.g); this.p = mad(this.p, this.g, -s); }
    this.sense(); this.sup = null; this.xv -= imp * .16 * this.flex; this.dipV -= imp * .16; this.v = mul(this.v, .18); this.shakeAt = this.p.slice(); this.on.land(imp, this.r, this.flex, this.branch); this.goal = null;
  }
  // Squirrels can swim, and head straight for land. Left alone, ours does; steering helps, but not out into the lake.
  paddle(dt, inp) {
    this.swimT += dt; this.airT = 1; this.turnTo(UP, 1 - Math.exp(-dt * 5)); const side = cross(this.fwd, this.n), m = Math.min(1, Math.hypot(inp.x, inp.y)), r = Math.hypot(this.p[0], this.p[2]) || 1, home = [-this.p[0] / r, 0, -this.p[2] / r], out = -this.f.inland(this.p[0], this.p[2]);
    let want = m > .05 ? mul(norm(add(mul(this.fwd, inp.y), mul(side, inp.x))), .85 * m) : mul(home, .5); want[1] = 0; const away = -dot(want, home); if (away > 0) want = mad(want, home, away * smooth(1.5, 4, out)); if (out > 4) want = mad(want, home, .4);
    if (m < .05 && Math.abs(inp.yaw) < .001) { const a = Math.atan2(dot(cross(this.fwd, home), this.n), dot(this.fwd, home)); this.fwd = norm(rot(this.fwd, this.n, clamp(a, -1, 1) * dt * .8)); }
    this.v = mix(this.v, want, 1 - Math.exp(-dt * 2.2)); this.v[1] = 0; this.speed = len(this.v); const was = this.stroke; this.stroke += dt * (1.1 + this.speed * 1.3); if (Math.floor(was * 2) != Math.floor(this.stroke * 2)) this.on.stroke(this.p, this.speed);
    const q = mad(this.p, this.v, dt); q[1] = WATER - .034 + .006 * Math.sin(this.stroke * 6.283 * 2) + .004 * Math.sin(this.swimT * 2.1);
    const deep = this.f.ground(q[0], q[2]), wood = this.f.wood(q[0], WATER, q[2]), leave = () => { this.swim = this.air = false; for (let i = 0; i < 24; i++) { const s = this.f.sd(...this.p); if (Math.abs(s) < .001) break; this.f.grad(...this.p, .012, this.g); this.p = mad(this.p, this.g, -s * .9); } this.sense(); this.v = mul(this.v, .5); this.on.land(.8, this.r, this.flex, this.branch); };
    this.p = q; if (deep > WATER - .05) { this.p[1] = deep + .01; leave(); } else if (wood < .05) { this.p[1] = WATER + .03; leave(); }
  }
  camera(dt, wind) {
    this.raise += ((this.air || !this.lift ? 0 : this.lift(this.branch, this.r)) - this.raise) * (1 - Math.exp(-dt * 5));
    const G = this.g8, sp = Math.min(1, this.speed / 3) * (this.air ? 0 : 1), h = EYE + this.raise + this.dip * .5 + (this.air ? 0 : G.arc), w = wind(this.p, this.flex);
    if (this.air) { G.arc *= Math.exp(-dt * 12); G.nod *= Math.exp(-dt * 6); G.roll *= Math.exp(-dt * 6); G.phi = 0; }
    let e = add(mad(this.p, this.n, h), w); w[1] += this.x * this.flex; e[1] += this.x * this.flex; this.sway = w;   // the wood under the feet gives this much, and eye and paws go with it
    const k = this.air ? 1 - Math.exp(-dt * 40) : 1 - Math.exp(-dt * 34); this.eye = mix(this.eye, e, k); this.swayed = mix(this.swayed, w, k); if (len(sub(this.eye, e)) > .5) { this.eye = e; this.swayed = w.slice(); }
    // never let the eye sink into bark
    const q = sub(this.eye, this.swayed), s = this.f.sd(...q); if (s < .035) { this.f.grad(...q, .02, this.g); this.eye = mad(this.eye, this.g, .035 - s); }
    const side = norm(cross(this.d, this.top)), d = rot(this.d, side, G.nod); let up = rot(this.top, side, G.nod); up = norm(add(up, mul(side, G.roll)));
    this.fov = lerp(this.fov, 1.2 + (this.air ? .1 : .05 * sp), 1 - Math.exp(-dt * 5));
    this.view.p = this.eye; this.view.f = d; this.view.up = up; this.view.fov = this.fov;
  }
}
