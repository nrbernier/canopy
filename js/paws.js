// The squirrel's own front legs and chest, seen from its eyes. Paws are planted on the real surface and stay there
// while the body passes over them; fur is drawn as shells of fine strands.
import * as THREE from '../lib/three.module.min.js';
import { COMMON, LIGHT } from './glsl.js';
import { v3, clamp, lerp, smooth } from './math.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, rot } = v3, TAU = Math.PI * 2;
const SC = 1.2, UPPER = .041 * SC, FORE = .045 * SC, HAND = .019 * SC;   // slightly long, so they can be seen at work

// ---- shape: an arm at rest along +Y, back of the paw toward +Z ------------------------------------------------------
function armGeometry() {
  const p = [], n = [], w = [], f = [], u = [], ix = [];   // position, normal, (bone, blend, fur, tone), (pivot xyz, curl), uv
  const ring = (pts, seg, o) => { const b = p.length / 3; pts.forEach((q, i) => { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], T = norm(sub(c.c, a.c)); let X = norm(cross(T, [0, 0, 1])); const Z = cross(X, T); const dr = (c.r - a.r) / (len(sub(c.c, a.c)) || 1); for (let k = 0; k <= seg; k++) { const t = k / seg * TAU, cs = Math.cos(t), sn = Math.sin(t), e = add(mul(X, cs * q.r), mul(Z, sn * q.r * (q.f || 1))), nn = norm(add(add(mul(X, cs * (q.f || 1)), mul(Z, sn)), mul(T, -dr))); p.push(...add(q.c, e)); n.push(...nn); const dorsal = smooth(-.55, .35, sn); w.push(q.bone, q.mix || 0, q.fur * (o.palm ? lerp(.12, 1, dorsal) : 1), o.tone(q, dorsal)); f.push(...(o.piv || [0, 0, 0]), q.curl || 0); u.push(k / seg * TAU * q.r, q.s); } }); for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < seg; k++) { const a = b + i * (seg + 1) + k; ix.push(a, a + 1, a + seg + 1, a + 1, a + seg + 2, a + seg + 1); } };
  // leg: shoulder to wrist, blending across the elbow, then the paw
  const L = []; const N = 26, tot = UPPER + FORE + HAND * .62; for (let i = 0; i <= N; i++) {
    const y = i / N * tot, e = UPPER, wr = UPPER + FORE; let r = y < e ? lerp(.0098, .0068, y / e) : lerp(.0066, .0037, smooth(0, .8, (y - e) / FORE)); r *= SC * .95 * Math.sqrt(smooth(-.0005, .007, y)); r += .0011 * SC * Math.exp(-(((y - e - .008) / .012) ** 2)); let fl = 1; if (y > wr - .004) { const t = smooth(wr - .004, wr + HAND * .5, y); r = lerp(r, .0053 * SC, t); fl = lerp(1, .55, t); }
    const bone = y < e ? 0 : y < wr ? 1 : 2, m = bone == 0 ? smooth(e - .009, e + .009, y) : bone == 1 ? (y < e + .009 ? -(1 - smooth(e - .009, e + .009, y)) : smooth(wr - .005, wr + .005, y)) : -(1 - smooth(wr - .005, wr + .005, y));
    L.push({ c: [0, y, 0], r: Math.max(r, .0004), f: fl, bone, mix: m, fur: i ? lerp(.0042, .0010, smooth(0, .92, i / N)) : .0003, s: y });
  } L.push({ ...L[N], c: [0, tot + .0016, -.0002], r: .0012 * SC, fur: .0006, s: tot + .002 }); ring(L, 18, { palm: false, tone: (q, d) => lerp(0, 1, smooth(UPPER * .8, UPPER + FORE, q.s)) });
  // four fingers and claws
  const y0 = UPPER + FORE + HAND * .5; [[-.0043, .0105, -.26], [-.0015, .0132, -.07], [.0015, .0134, .06], [.0043, .0109, .25]].forEach(([x, l, sp]) => {
    x *= SC; l *= SC; const piv = [x, y0, 0], d = [Math.sin(sp), Math.cos(sp), 0], P = [], K = 7; for (let i = 0; i <= K; i++) { const t = i / K, hump = .0009 * SC * Math.sin(t * Math.PI) - .0012 * SC * t * t; P.push({ c: [x + d[0] * l * t, y0 + d[1] * l * t, hump], r: SC * (lerp(.00138, .00108, t) + .00024 * Math.exp(-(((t - .52) / .16) ** 2)) + (i == K ? -.0004 : 0)), bone: 2, fur: lerp(.0011, .0004, t), s: y0 + l * t, curl: smooth(0, .3, t) * .55 + smooth(.4, .75, t) * .6 }); } ring(P, 8, { palm: true, piv, tone: () => 1 + .001 });
    const C = [], tip = P[K].c, M = 6; for (let i = 0; i <= M; i++) { const t = i / M, a = t * 1.05, R = .0052 * SC; C.push({ c: [tip[0] + d[0] * (Math.sin(a) * R - .0006), tip[1] + d[1] * (Math.sin(a) * R - .0006), tip[2] + .0004 - (1 - Math.cos(a)) * R], r: SC * lerp(.00082, .00006, Math.pow(t, .85)), bone: 2, fur: 0, s: 0, curl: 1.15 }); } ring(C, 6, { piv, tone: () => 3 });
  });
  return { p, n, w, f, u, ix };
}
function chestGeometry() { // a furry ellipsoid behind and below the chin
  const p = [], n = [], w = [], f = [], u = [], ix = [], A = 22, B = 14; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const t = j / B * Math.PI, a = i / A * TAU, d = [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)]; p.push(d[0] * .0205, d[1] * .036, d[2] * .0215); const m = norm([d[0] / .0205, d[1] / .036, d[2] / .0215]); n.push(...m); w.push(3, 0, .0078, 4 + smooth(.55, .95, Math.abs(m[0]))); f.push(0, 0, 0, 0); u.push(a * .02, t * .036); }
  for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) { const o = j * (A + 1) + i; ix.push(o, o + 1, o + A + 1, o + 1, o + A + 2, o + A + 1); } return { p, n, w, f, u, ix };
}

const FUR_VS = COMMON + /* glsl */`
in vec3 position; in vec3 normal; in vec4 aW; in vec4 aF; in vec2 aS; uniform mat4 uBone[4]; uniform float uCurl, uShells, uMirror; out vec3 vP; out vec3 vN; out vec3 vD; out vec2 vS; out vec3 vT; flat out float vL;
void main(){
  float l = float(gl_InstanceID)/(uShells - 1.); vec3 p = position, n = normal; p.x *= uMirror; n.x *= uMirror;
  if (aF.w > 0.){ vec3 pv = aF.xyz; pv.x *= uMirror; float a = -(uCurl + .16)*aF.w, c = cos(a), s = sin(a); p -= pv; p = vec3(p.x*(1. + .22*max(-uCurl, 0.)), c*p.y - s*p.z, s*p.y + c*p.z) + pv; n = vec3(n.x, c*n.y - s*n.z, s*n.y + c*n.z); }
  vec3 comb = aW.x > 2.5 ? vec3(0., -1., 0.) : vec3(0., 1., 0.); vec3 off = (n*l + comb*l*l*1.05)*aW.z; p += off; n = normalize(n - comb*.35*l);
  int b = int(aW.x + .5); mat4 A = uBone[b]; vec4 P = A*vec4(p, 1.); vec3 N = mat3(A)*n, D = mat3(A)*normalize(normal*vec3(uMirror,1.,1.)*.5 + comb*(.5 + l));
  if (aW.y != 0.){ mat4 B = uBone[aW.y > 0. ? b + 1 : b - 1]; float k = abs(aW.y); P = mix(P, B*vec4(p, 1.), k); N = mix(N, mat3(B)*n, k); D = mix(D, mat3(B)*comb, k); }
  if (aW.z < .00002 && gl_InstanceID > 0) P.xyz = vec3(0./1.);   // bare claws need no shells
  vP = P.xyz; vN = normalize(N); vD = normalize(D); vS = aS; vT = vec3(aW.w, aW.z, aF.w); vL = l; gl_Position = uVP*vec4(P.xyz, 1.); gl_Position.z -= .0075;
}`;
const FUR_FS = COMMON + '#define NOBODY\n' + LIGHT + /* glsl */`
in vec3 vP; in vec3 vN; in vec3 vD; in vec2 vS; in vec3 vT; flat in float vL; out vec4 o; uniform float uShells;
vec3 h32(vec2 p){ vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz)*q.zyx); }
void main(){
  float tone = vT.x, fl = vT.y, claw = step(2.5, tone)*step(tone, 3.5); vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN), al; float rough = .7, sp = .35, ao = 1.;
  if (claw > .5){ if (vL > 0.) discard; al = mix(vec3(.05,.036,.027), vec3(.16,.12,.09), .35); rough = .28; sp = 1.; }
  else {
    float cell = mix(.00042, .0006, smoothstep(.002, .007, fl)); vec2 u = vS/cell; u.x += sin(u.y*.13)*.7; vec2 c = floor(u); vec3 r = h32(c), r2 = h32(floor(vS/.0031) + 7.); vec2 q = fract(u) - .5 - (r.xy - .5)*.5; float hair = .45 + .55*r.z;
    if (vL > 0.){ float w = (1. - vL/hair)*.62; if (vL > hair || length(q) > w) discard; }
    // agouti hair: smoky root, rust shaft, paler tip; darker toward the toes; cream on the chest
    vec3 root = vec3(.030,.018,.012), rust = mix(vec3(.235,.098,.038), vec3(.165,.070,.031), r.x), tip = vec3(.40,.215,.105), toe = vec3(.088,.052,.034);
    float t = clamp(tone, 0., 1.); if (tone > 3.5){ float cr = 1. - clamp(tone - 4., 0., 1.); rust = mix(rust, vec3(.62,.56,.46), cr); tip = mix(tip, vec3(.82,.78,.70), cr); root = mix(root, vec3(.20,.17,.14), cr); t = 0.; }
    al = mix(root, rust, smoothstep(.0, .42, vL)); al = mix(al, tip, smoothstep(.5, 1., vL)*(.35 + .65*r.y)); al = mix(al, toe*(.7 + .8*r.z), smoothstep(.45, 1., t)*.72); al *= 1.12 + .48*r2.x; if (r.y > .93) al *= .4;
    if (fl < .0005) al = vec3(.075,.045,.034); ao = mix(.34, 1., smoothstep(0., .8, vL + step(fl, .0012)*.5));
    N = normalize(N + (r - .5)*.5*step(.0009, fl));
  }
  Surf s; s.P = vP; s.V = V; s.N = N; s.albedo = al; s.trans = vec3(0.); s.rough = rough; s.ao = ao; s.spec = sp*claw; vec4 k = shade(s, rnd1()); k.rgb += al*giAt(vP, N)*ao*.7;
  if (claw < .5){ vec3 D = normalize(vD), H = normalize(uSun + V); float dh = dot(D, H), nl = max(dot(normalize(vN), uSun)*.7 + .3, 0.); float sh = sunAt(vP, normalize(vN), .37); k.rgb += uSunCol*sh*nl*(vec3(.55,.42,.30)*.055*pow(max(1. - dh*dh, 0.), 26.) + al*.045)*smoothstep(.2, .9, vL); float rim = pow(1. - max(dot(normalize(vN), V), 0.), 3.); k.rgb += (giAt(vP, -V)*.10 + uSunCol*sh*pow(max(dot(-V, uSun), 0.), 3.)*.02)*rim*vL*mix(vec3(.9,.6,.35), vec3(1.), step(3.5, tone)); }
  o = vec4(k.rgb, 2. + k.a);   // alpha above 2 marks moving things for the temporal filter
}`;

export class Paws {
  constructor(R, field, shells) {
    this.R = R; this.f = field; this.on = true; const V = () => new THREE.Vector4();
    const mk = (g, mirror, bones, curl) => { const G = new THREE.InstancedBufferGeometry(); G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.p), 3)); G.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.n), 3)); G.setAttribute('aW', new THREE.BufferAttribute(new Float32Array(g.w), 4)); G.setAttribute('aF', new THREE.BufferAttribute(new Float32Array(g.f), 4)); G.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(g.u), 2)); G.setIndex(g.ix); G.instanceCount = shells; const m = new THREE.Mesh(G, R.mat(FUR_VS, FUR_FS, { side: 2, u: { uBone: { value: bones }, uCurl: curl, uShells: { value: shells }, uMirror: { value: mirror } } })); m.frustumCulled = false; m.matrixAutoUpdate = false; R.scene.add(m); return m; };
    const M = () => [0, 1, 2, 3].map(() => new THREE.Matrix4()), arm = armGeometry();
    this.arms = [-1, 1].map((s) => { const bones = M(), curl = { value: .2 }; return { s, bones, curl, mesh: mk(arm, s, bones, curl), st: 'plant', p: null, n: [0, 1, 0], from: null, t: 0, d: [0, 0, 1] }; });
    this.chestB = M(); this.chest = mk(chestGeometry(), 1, this.chestB, { value: 0 }); this.body = Array.from({ length: 11 }, V); R.u.uBody.value = this.body; this.tail = null; this.idle = 0; this.fwd = null;
  }
  show(on) { this.on = on; for (const a of this.arms) a.mesh.visible = on; this.chest.visible = on; }
  ground(p, k = 4) { const n = [0, 0, 0]; for (let i = 0; i < k; i++) { const s = this.f.sd(...p); this.f.grad(...p, .006, n); p = mad(p, n, -clamp(s, -.05, .05)); } return { p, n }; }
  update(dt, P) {
    const G = P.g8, O = P.eye, N = P.n, F = P.fwd, S = norm(cross(F, N)), foot = P.p, moving = P.speed > .12 && !P.air, vel = moving ? norm(P.v) : F, along = dot(vel, F);
    // body frame trails the head's turns a little
    const spots = { bound: [.098, .0175], climb: [.110, .0225], walk: [.090, .0090] }[G.mode], offs = G.mode == 'walk' ? .5 : G.mode == 'climb' ? .16 : .07, stance = G.mode == 'walk' ? .56 : G.mode == 'climb' ? .42 : .27;
    this.arms.forEach((a, i) => {
      const sh = add(mad(mad(O, N, -.0455 - G.arc * .15 - (P.air ? .016 : 0)), F, P.air ? .012 : -.013), mul(S, a.s * (P.air ? .021 : .0145))), rest = (ahead, w = 1) => mad(mad(foot, vel, ahead * (moving ? 1 : 1)), S, a.s * spots[1] * w);
      let tp, tn = N, td = F, curl = .16; const reach = UPPER + FORE - .002;
      if (P.air) { // stretched out toward the landing, toes spread
        const go = P.goal ? norm(sub(P.goal.p, O)) : norm(P.v), near = P.goal ? smooth(.55, .12, len(sub(P.goal.p, O))) : 0, k = smooth(0, .16, P.airT), dir = norm(add(mix(F, go, .35), mul(N, -.20 + .10 * near))); tp = mad(mad(sh, dir, lerp(.055, reach * .96, k)), S, a.s * lerp(.004, .012, k)); a.st = 'air'; a.p = null; td = norm(mix(dir, N, .22)); tn = norm(sub(N, mul(td, dot(N, td)))); curl = lerp(.1, -.55, k); a.w = tp;
      } else {
        if (a.st == 'air') { const g = this.ground(rest(spots[0] * .9)); a.st = 'plant'; a.p = g.p; a.n = g.n; a.t = 0; a.d = F; }
        if (!a.p) { const g = this.ground(rest(.05)); a.p = g.p; a.n = g.n; a.d = F; a.st = 'plant'; }
        if (moving) {
          let f = G.phi - (i ? offs : 0); f -= Math.floor(f);
          if (f < stance) { if (a.st != 'plant') { const g = this.ground(rest(spots[0])); a.st = 'plant'; a.p = g.p; a.n = g.n; a.d = vel; } if (len(sub(a.p, sh)) > reach * 1.36) a.st = 'swing', a.from = null; }
          else a.st = 'swing';
          if (a.st == 'swing') { const u = clamp((f - stance) / (1 - stance), 0, 1), lift = G.mode == 'bound' ? .034 : G.mode == 'climb' ? .017 : .011; if (!a.from || a.st0 != 'swing') a.from = sub(a.w || a.p, O);
            const g = this.ground(rest(spots[0] + (1 - u) * .02), 2), ext = add(mad(mad(sh, vel, G.mode == 'bound' ? .112 : .092), N, G.mode == 'bound' ? -.008 : -.024), mul(S, a.s * .004)), tuck = add(mad(mad(sh, vel, .022), N, -.044), mul(S, a.s * .003)), A = add(a.from, O);
            const e = u < .42 ? mix(A, tuck, smooth(0, .42, u)) : mix(tuck, ext, smooth(.42, .82, u)); tp = mix(mad(e, N, 0), mad(g.p, g.n, .004), smooth(.74, 1, u)); if (G.mode != 'bound') tp = mad(mix(A, g.p, smooth(0, 1, u)), N, lift * Math.sin(u * Math.PI)); const lead = smooth(.4, .85, u); td = norm(mad(mix(norm(mad(N, vel, .3)), vel, .5 + .5 * lead), N, u < .45 ? -.7 : .16 * (1 - smooth(.85, 1, u)))); tn = norm(sub(mix(N, vel, u < .45 ? .35 : -.12), mul(td, dot(mix(N, vel, u < .45 ? .35 : -.12), td)))); curl = u < .45 ? .75 : lerp(.3, -.35, lead); if (u > .97) a.p = null; if (a.p === null && u <= .97) a.p = tp; }
        } else { // standing: shuffle a paw when the body has turned or shifted away from it
          a.from = null; const g0 = rest(.070 + (i ? .006 : 0)); if (a.st == 'swing') { a.st = 'step'; a.t = .5; a.b = this.ground(g0); a.from2 = a.w || a.p || a.b.p; }
          if (a.st == 'plant' && len(sub(a.p, g0)) > .021 && this.arms[1 - i].st != 'step') { a.st = 'step'; a.t = 0; a.from2 = a.p; }
          if (a.st == 'step') { a.t += dt / .13; a.b = this.ground(g0, 3); const t = Math.min(1, a.t); tp = mad(mix(a.from2, a.b.p, smooth(0, 1, t)), N, .012 * Math.sin(t * Math.PI)); a.d = F; curl = .1 - .2 * Math.sin(t * Math.PI); if (t >= 1) { a.st = 'plant'; a.p = a.b.p; a.n = a.b.n; } }
        }
        if (a.st == 'plant' && a.p) { tp = a.p; tn = a.n; td = norm(sub(a.d, mul(tn, dot(a.d, tn)))); td = norm(mad(td, cross(td, tn), a.s * .14)); curl = lerp(.30, .16, smooth(.01, .06, P.r)) + .1 * smooth(.6, .2, Math.abs(tn[1])); }
      }
      a.st0 = a.st; if (!tp) tp = a.w || rest(.05);
      if (a.w && a.st != 'plant' && this.O) a.w = add(a.w, sub(O, this.O));
      // smooth hand-overs
      const e = 1 - Math.exp(-dt * 46); a.w = a.w && !P.air ? mix(a.w, tp, a.st == 'plant' ? 1 - Math.exp(-dt * 70) : e) : a.w ? mix(a.w, tp, 1 - Math.exp(-dt * 24)) : tp; if (len(sub(a.w, tp)) > .2) a.w = tp; a.wn = a.wn ? norm(mix(a.wn, tn, 1 - Math.exp(-dt * 30))) : tn; a.wd = a.wd ? norm(mix(a.wd, td, 1 - Math.exp(-dt * 30))) : td; a.curl.value += (curl - a.curl.value) * (1 - Math.exp(-dt * 26));
      this.solve(a, sh, S, F, N);
    });
    this.O = O.slice();
    // chest
    const Y = norm(add(mul(F, 1), mul(N, .32))), Z = norm(sub(mul(N, 1), mul(Y, dot(N, Y)))), X = cross(Y, Z), c = add(mad(O, N, -.057), mul(F, -.053)); this.chestB[3].set(X[0], Y[0], Z[0], c[0], X[1], Y[1], Z[1], c[1], X[2], Y[2], Z[2], c[2], 0, 0, 0, 1); for (let i = 0; i < 3; i++) this.chestB[i].copy(this.chestB[3]);
    // silhouette for our own shadow: head, ears, body, and a tail that lags behind
    const base = mad(mad(foot, N, .035 + G.arc * .6), F, -.105); this.tl ??= N.slice(); this.tl = norm(mix(this.tl, norm(add(mul(N, P.air ? .25 : .9), mul(vel, P.air ? -1.2 : -.55 * Math.min(1, P.speed / 2)))), 1 - Math.exp(-dt * 5))); const T = this.tl, B = this.body, set = (i, p, r) => B[i].set(p[0], p[1], p[2], r); set(0, mad(O, F, -.012), .0165); set(1, add(mad(mad(O, F, -.02), N, .0205), mul(S, .0095)), .0058); set(2, add(mad(mad(O, F, -.02), N, .0205), mul(S, -.0095)), .0058); set(3, add(mad(mad(O, F, -.022), N, .031), mul(S, .0115)), .0032); set(4, add(mad(mad(O, F, -.022), N, .031), mul(S, -.0115)), .0032); set(5, mad(mad(O, F, -.05), N, -.042), .025); set(6, base, .029); set(7, add(base, add(mul(T, .035), mul(F, -.028))), .019); set(8, add(base, add(mul(T, .075), mul(F, -.036))), .022); set(9, add(base, add(mul(T, .115), mul(F, -.026))), .022); set(10, add(base, add(mul(T, .145), mul(F, -.004))), .015);
  }
  solve(a, sh, S, F, N) {
    // wrist sits behind and above the fingertips; two-bone reach with the elbow tucked back
    const w = mad(mad(a.w, a.wd, -.0125 * SC), a.wn, .0068 * SC); let D = sub(w, sh), L = len(D), max = UPPER + FORE - .0008, k = 1; if (L > max) { sh = mad(sh, norm(D), Math.min(L - max, .014)); D = sub(w, sh); k = clamp(len(D) / max, 1, 1.26); L = Math.min(len(D), max * k); } L = Math.max(L, .02); D = norm(D); const U = UPPER * k, Fo = FORE * k;
    const pole = norm(add(add(mul(F, -1), mul(S, a.s * .55)), mul(N, -.05))), q = norm(sub(pole, mul(D, dot(pole, D)))), ca = clamp((U * U + L * L - Fo * Fo) / (2 * U * L), -1, 1), el = add(sh, add(mul(D, U * ca), mul(q, U * Math.sqrt(1 - ca * ca))));
    const wr = mad(sh, D, L), put = (m, o, Y, up, rest, k = 1) => { Y = norm(Y); const X = norm(cross(Y, up)), Z = cross(X, Y); Y = mul(Y, k); m.set(X[0], Y[0], Z[0], o[0] - Y[0] * rest, X[1], Y[1], Z[1], o[1] - Y[1] * rest, X[2], Y[2], Z[2], o[2] - Y[2] * rest, 0, 0, 0, 1); };
    const up1 = norm(sub(mul(q, -1), [0, 0, 0])); put(a.bones[0], sh, sub(el, sh), up1, 0, k); put(a.bones[1], el, sub(wr, el), norm(mix(up1, a.wn, .6)), UPPER, k); put(a.bones[2], wr, a.wd, a.wn, UPPER + FORE); a.bones[3].copy(a.bones[2]);
  }
}
