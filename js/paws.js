// The squirrel's own front legs, seen from its eyes. Paws are planted on the real surface and stay there while
// the body passes over them, each digit bent until it touches; fur is drawn as shells of fine strands.
// The shoulders are never in view: whatever the pose, they are slid out of the picture before drawing (see `hide`).
import * as THREE from '../lib/three.module.min.js';
import { COMMON, LIGHT } from './glsl.js';
import { v3, clamp, lerp, smooth } from './math.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, rot } = v3, TAU = Math.PI * 2;
const UPPER = .046, FORE = .050, MM = .00112;                              // metres; the hand is modelled in millimetres
// Digits: knuckle position, splay, length. Index 0 is the inner one. Joints at 44 % and 76 % of the length.
const DIGITS = [[-3.7, 7.7, -.15, -.31, 10.4], [-1.3, 9.4, .40, -.095, 13.2], [1.25, 9.5, .40, .075, 13.6], [3.6, 8.0, -.15, .285, 11.2]].map(([x, y, z, sp, L]) => ({ o: [x, y, z], sp, L, d: [Math.sin(sp), Math.cos(sp), 0], ax: [-Math.cos(sp), Math.sin(sp), 0] }));
const J2 = .44, J3 = .76, PAD = [0, 6.4, -3.0];

// ---- the hand is one smooth volume, turned into a mesh when the game starts -------------------------------------------
const capsule = (p, a, b, ra, rb) => { const e = sub(b, a), v = sub(p, a), h = clamp(dot(v, e) / dot(e, e), 0, 1); return len(sub(v, mul(e, h))) - lerp(ra, rb, h); };
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
function digit(p, D) { const at = (t, z = 0) => [D.o[0] + D.d[0] * D.L * t, D.o[1] + D.d[1] * D.L * t, D.o[2] + z]; let f = capsule(p, at(-.05), at(J2, .1), 1.27, 1.06); f = smin(f, capsule(p, at(J2, .1), at(J3), 1.04, .90), .5); f = smin(f, capsule(p, at(J3), at(.98, -.1), .90, .74), .5); f = smin(f, len(sub(p, at(J2, .34))) - 1.05, .7); f = smin(f, len(sub(p, at(J3, .22))) - .88, .6); return smin(f, capsule(p, at(.80, -.5), at(.93, -.45), .82, .74), .6); }
function hand(p) {
  let d = capsule(p, [0, -18, 0], [0, .5, 0], 3.35, 2.55); for (const D of DIGITS) d = smin(d, capsule(p, [D.o[0] * .36, .6, .15], D.o, 1.9, 1.42), 1.5);
  d = smin(d, capsule(p, [-1.5, 6.5, -1.5], [1.4, 6.7, -1.5], 1.45, 1.45), 1.3); d = smin(d, capsule(p, [-1.1, 1.5, -1.5], [1.1, 1.3, -1.5], 1.25, 1.25), 1.2); d = smin(d, len(sub(p, [-3.1, 2.9, -.9])) - .95, 1.1);
  let f = 1e9; for (const D of DIGITS) f = smin(f, digit(p, D), .32); return smin(d, f, .9);
}
function nets(f, lo, hi, h) { // surface nets, then two Newton steps onto the true surface
  const n = lo.map((l, k) => Math.ceil((hi[k] - l) / h) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), id = new Int32Array(nx * ny * nz).fill(-1), at = (i, j, k) => i + nx * (j + ny * k), pos = [], nor = [], ix = [];
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[at(i, j, k)] = f([lo[0] + i * h, lo[1] + j * h, lo[2] + k * h]);
  const grad = (p) => { const e = .12; return norm([0, 1, 2].map(a => { const q = p.slice(), r = p.slice(); q[a] += e; r[a] -= e; return f(q) - f(r); })); };
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, s = [0, 0, 0]; for (let e = 0; e < 12; e++) { const a = e >> 2, u = e & 1, v = e >> 1 & 1, A = [i, j, k]; A[(a + 1) % 3] += u; A[(a + 2) % 3] += v; const B = A.slice(); B[a]++; const x = V[at(...A)], y = V[at(...B)]; if (x < 0 != y < 0) { const t = x / (x - y); s = add(s, A.map((q, m) => q + (m == a ? t : 0))); c++; } }
    if (!c) continue; let p = s.map((q, m) => lo[m] + q / c * h), g; for (let it = 0; it < 2; it++) { g = grad(p); p = mad(p, g, -f(p)); } id[at(i, j, k)] = pos.length; pos.push(p); nor.push(grad(p));
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) for (let a = 0; a < 3; a++) { const A = [i, j, k], b = (a + 1) % 3, c = (a + 2) % 3; if (!A[b] || !A[c]) continue; const B = A.slice(); B[a]++; const x = V[at(...A)] < 0, y = V[at(...B)] < 0; if (x == y) continue; const q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const C = A.slice(); C[b] -= u; C[c] -= v; return id[at(...C)]; }); if (q.some(v => v < 0)) continue; if (x) q.reverse(); ix.push(q[0], q[2], q[1], q[0], q[3], q[2]); }
  return { pos, nor, ix };
}

// Attributes: aW = bone, blend to the neighbour bone, fur length, kind (0 fur, 1 claw);  aF = digit, joints passed, pale underside, toe darkness
const bag = () => ({ p: [], n: [], w: [], f: [], ix: [] });
function armGeometry(fine) {
  const g = bag(), wr = UPPER + FORE, under = (n) => smooth(.10, .62, -n[2] * .72 - n[0] * .62), seg = fine ? 26 : 18, join = wr - 9.5 * MM, N = fine ? 40 : 26;
  // shoulder to just above the wrist
  for (let i = 0; i <= N; i++) { const y = i / N * join, t = y / join; let r = y < UPPER ? lerp(.0062, .0056, smooth(0, 1, y / UPPER)) : lerp(.0056, (3.35 - (18 - 9.5) / 18.5 * .8 + .02) * MM, smooth(0, 1, (y - UPPER) / (join - UPPER))); const e = Math.exp(-(((y - UPPER - .003) / .010) ** 2)), bone = y < UPPER ? 0 : 1, m = bone ? -(1 - smooth(-.015, .015, y - UPPER)) : smooth(-.015, .015, y - UPPER);
    for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, c = Math.cos(a), s = Math.sin(a), n = [c, 0, s], q = r + e * .0016; g.p.push(c * q, y, s * q); g.n.push(...n); g.w.push(bone, m, lerp(.0036, .0017, smooth(.2, 1, t)), 0); g.f.push(0, 0, under(n) * smooth(.25, .5, t), 0); } }
  for (let i = 0; i < N; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k; g.ix.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2); }
  // wrist, palm and digits
  const M = nets(hand, [-8.5, -10.6, -5], [8.5, 25, 4], fine ? .46 : .62), base = g.p.length / 3;
  M.pos.forEach((p, i) => { const n = M.nor[i], y = p[1]; let best = 1e9, id = 0; DIGITS.forEach((D, k) => { const v = sub(p, D.o), t = clamp(dot(v, D.d), 0, D.L), e = len(sub(v, mul(D.d, t))); if (e < best) { best = e; id = k; } }); const D = DIGITS[id], s = dot(sub(p, D.o), D.d), W = smooth(-1.5, 1.7, s) + smooth(-1.2, 1.2, s - J2 * D.L) + smooth(-1, 1, s - J3 * D.L), u = under(n);
    const bare = smooth(-.25, -.6, n[2]) * smooth(-1.5, .8, y), len0 = y < 1 ? lerp(1.7, 1.15, smooth(-9.5, 1, y)) : lerp(1.15, .56, smooth(1, 8, y)) - .28 * smooth(0, .8 * D.L, s), m = y < 0 ? smooth(-5, 5, y) : -(1 - smooth(-5, 5, y));
    g.p.push(p[0] * MM, wr + y * MM, p[2] * MM); g.n.push(...n); g.w.push(y < 0 ? 1 : 2, Math.abs(y) > 5 ? 0 : m, lerp(len0, .05, bare) * MM, 0); g.f.push(id, W, bare > .5 ? 2 : u * smooth(6, -2, y), smooth(-2, 9, y) * .55 + smooth(1, 9, s) * .45); });
  for (const i of M.ix) g.ix.push(base + i);
  // claws: long, thin, hooked
  DIGITS.forEach((D, id) => { const K = 9, Q = 8, b = g.p.length / 3, R = 5.9; for (let i = 0; i <= K; i++) { const t = i / K, a = t * 1.28 - .24, fw = Math.sin(a) * R, dn = (1 - Math.cos(a)) * R, h = lerp(.80, .04, Math.pow(t, .85)), w = lerp(.46, .035, Math.pow(t, .9)), c = [D.o[0] + D.d[0] * (D.L * .99 + fw), D.o[1] + D.d[1] * (D.L * .99 + fw), D.o[2] + .42 - dn], T = [D.d[0] * Math.cos(a), D.d[1] * Math.cos(a), -Math.sin(a)], X = [D.d[1], -D.d[0], 0], Z = cross(X, T); for (let k = 0; k <= Q; k++) { const g0 = k / Q * TAU, cs = Math.cos(g0), sn = Math.sin(g0), e = add(mul(X, cs * w), mul(Z, sn * h)), p = add(c, e), n = norm(add(mul(X, cs / w), mul(Z, sn / h))); g.p.push(p[0] * MM, wr + p[1] * MM, p[2] * MM); g.n.push(...n); g.w.push(2, 0, 0, 1); g.f.push(id, 3, t, 0); } } for (let i = 0; i < K; i++) for (let k = 0; k < Q; k++) { const a = b + i * (Q + 1) + k; g.ix.push(a, a + 1, a + Q + 1, a + 1, a + Q + 2, a + Q + 1); } });
  return g;
}
const FUR_VS = COMMON + /* glsl */`
in vec3 position; in vec3 normal; in vec4 aW; in vec4 aF; uniform mat4 uBone[3]; uniform vec4 uKnuckle[4], uAxis[4], uBend[4]; uniform float uShells, uMirror, uStretch;
out vec3 vP; out vec3 vN; out vec3 vD; out vec3 vB; out vec3 vBN; out vec4 vT; flat out float vL;
void turn(inout vec3 p, inout vec3 n, inout vec3 d, vec3 o, vec3 ax, float a){ float c = cos(a), s = sin(a); p -= o; p = p*c + cross(ax, p)*s + ax*dot(ax, p)*(1. - c) + o; n = n*c + cross(ax, n)*s + ax*dot(ax, n)*(1. - c); d = d*c + cross(ax, d)*s + ax*dot(ax, d)*(1. - c); }
void main(){
  float l = float(gl_InstanceID)/(uShells - 1.); vec3 p = position, n = normal, comb = vec3(0., 1., 0.) + (textureLod(tNoise, position*vec3(38., 17., 38.), 0.).rgb - .5)*vec3(1.3, .2, 1.3)*smoothstep(.0009, .0024, aW.z);   // hair lies toward the paw, in loose tufts
  vB = position; if (aW.w < .5 && vB.y < ${UPPER}) vB.y = ${UPPER} + (vB.y - ${UPPER})*uStretch; vBN = normal;
  comb = normalize(comb - n*dot(comb, n)*.85); vec3 lay = (n*l*(1. - .28*l) + comb*l*l*1.35)*aW.z; if (aW.x < .5) lay.y /= uStretch; p += lay; n = normalize(n - comb*.3*l); vec3 d = normalize(comb*(.6 + l) + normal*.45*(1. - l*.6));
  if (aF.y > 0.){ int i = int(aF.x + .5); vec4 k = uKnuckle[i], b = uBend[i]; vec3 ax = uAxis[i].xyz, dir = vec3(ax.y, -ax.x, 0.); float w = aF.y;   // three joints per digit, the tip first
    turn(p, n, d, k.xyz + dir*k.w*${J3}, ax, b.z*clamp(w - 2., 0., 1.)); turn(p, n, d, k.xyz + dir*k.w*${J2}, ax, b.y*clamp(w - 1., 0., 1.)); turn(p, n, d, k.xyz, ax, b.x*min(w, 1.)); turn(p, n, d, k.xyz, vec3(0., 0., -1.), b.w*uAxis[i].w*min(w, 1.)); }
  p.x *= uMirror; n.x *= uMirror; d.x *= uMirror;
  int b = int(aW.x + .5); mat4 A = uBone[b]; vec4 P = A*vec4(p, 1.); vec3 N = mat3(A)*n, D = mat3(A)*d;
  if (aW.y != 0.){ mat4 B = uBone[aW.y > 0. ? b + 1 : b - 1]; float k = abs(aW.y); P = mix(P, B*vec4(p, 1.), k); N = mix(N, mat3(B)*n, k); D = mix(D, mat3(B)*d, k); }
  if (aW.z == 0. && gl_InstanceID > 0) P.xyz = vec3(0.);   // bare claws need no shells
  vP = P.xyz; vN = normalize(N); vD = normalize(D); vT = vec4(aW.w, aW.z, aF.z, aF.w); vL = l; gl_Position = uVP*vec4(P.xyz, 1.);
  float w = gl_Position.w, k = clamp((w - .022)*.45, 0., .026); gl_Position.z -= .032*k/max(w - k, .012);   // bark ridges stand higher than the surface that is climbed: the paw lies on them
}`;
const FUR_FS = COMMON + '#define NOBODY\n' + LIGHT + /* glsl */`
in vec3 vP; in vec3 vN; in vec3 vD; in vec3 vB; in vec3 vBN; in vec4 vT; flat in float vL; out vec4 o; uniform float uShells;
vec3 h33(vec3 p){ p = fract(p*vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx)*p.zyx); }
void main(){
  float kind = vT.x, fl = vT.y, pale = clamp(vT.z, 0., 1.); vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN), al; float rough = .72, sp = 0., ao = 1.; bool claw = kind > .5 && kind < 1.5;
  if (claw){ if (vL > 0.) discard; al = mix(vec3(.040,.027,.021), vec3(.27,.19,.125), vT.z*vT.z*.85); rough = .27; sp = 1.; }
  else {
    // each hair owns a small cell on the skin; cells grow with distance so that hairs never shimmer
    vec3 cs = mix(vec3(.00027,.00066,.00027), vec3(.00040,.0011,.00040), smoothstep(.0007,.003,fl)); float lod = max(log2(length(fwidth(vB))*1.05/cs.x), 0.), far = smoothstep(.1, 1.5, lod); cs *= exp2(ceil(min(lod, 1.)));
    vec3 u = vB/cs + 40.; u.y += fract(sin(dot(floor(u.xz), vec2(12.9898, 78.233)))*43758.5453); u.xz += .37*sin(floor(u.y)*vec2(2.4, 3.7)); vec3 c = floor(u), r = h33(c + 3.), r2 = h33(c.zxy + 17.), n = normalize(vBN), q = (fract(u) - .5 - (r - .5)*.6)*cs; q -= n*dot(q, n); q.y *= .40; float hair = .5 + .5*r2.x, d = length(q)/cs.x;
    if (vL > 0. && (vL > hair || d > (1. - vL/hair)*.62 + .05)) discard;
    float streak = texture(tNoise, vB*vec3(47., 9., 47.)).r, patchy = texture(tNoise, vB*vec3(13., 6., 13.) + .3).g;
    float shorty = 1. - smoothstep(.0007, .0014, fl); vec3 root = vec3(.052,.032,.022), shaft = mix(vec3(.275,.103,.038), vec3(.20,.076,.030), r2.y), tip = vec3(.43,.215,.095), toe = vec3(.115,.055,.033);
    shaft = mix(shaft, toe, vT.w*.88); tip = mix(tip, toe*1.9, vT.w*.85); root = mix(root, toe*.45, vT.w*.6);
    shaft = mix(shaft, vec3(.58,.50,.39), pale); tip = mix(tip, vec3(.80,.74,.63), pale); root = mix(root, vec3(.22,.175,.135), pale);
    al = mix(root, shaft, smoothstep(0., .42, vL + .25*shorty + .30*far)); al = mix(al, tip, smoothstep(.40, 1., vL)*(.25 + .40*r2.z)*(1. - .5*far)); al *= .66 + .38*streak + .50*patchy; al *= mix(r.y > .9 ? .72 : r.y < .1 ? 1.18 : 1., 1., far);
    ao = mix(mix(.45, .74, far), 1., smoothstep(0., .75, vL + .45*shorty));
    if (vT.z > 1.5){ if (vL > 0.) discard; al = vec3(.185,.105,.082)*(.8 + .5*streak); ao = .9; rough = .6; }   // bare pads
    N = normalize(N + (r - .5)*.30*(1. - far) + (streak - .5)*vec3(.3,.2,.3));
  }
  Surf s; s.P = vP; s.V = V; s.N = N; s.albedo = al; s.trans = vec3(0.); s.rough = rough; s.ao = ao; s.spec = sp; vec4 k = shade(s, rnd1()); k.rgb += al*giAt(vP, N)*ao*.55;
  if (!claw){ vec3 D = normalize(vD), Ng = normalize(vN), H = normalize(uSun + V); float dh = dot(D, H), nl = max(dot(Ng, uSun)*.75 + .25, 0.), sh = sunAt(vP, Ng, .37), sheen = pow(max(1. - dh*dh, 0.), 34.), wide = pow(max(1. - dh*dh, 0.), 7.); k.rgb += uSunCol*sh*nl*(vec3(.8,.66,.5)*.030*sheen + al*(.05 + .10*wide))*smoothstep(.1, .9, vL + .4*(1. - smoothstep(.0007, .0014, fl))); float rim = pow(1. - max(dot(Ng, V), 0.), 3.); k.rgb += (giAt(vP, -V)*.12 + uSunCol*sh*pow(max(dot(-V, uSun), 0.), 3.)*.03)*rim*vL*mix(vec3(.95,.58,.32), vec3(1.), pale); }
  o = vec4(k.rgb, 2. + k.a);   // alpha above 2 marks moving things for the temporal filter
}`;

export class Paws {
  constructor(R, field, shells, F) {
    this.R = R; this.f = field; this.F = F; this.on = true; const V = () => new THREE.Vector4(), attr = (g, k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n));
    const knuckle = { value: DIGITS.map(D => new THREE.Vector4(D.o[0] * MM, UPPER + FORE + D.o[1] * MM, D.o[2] * MM, D.L * MM)) }, axis = { value: DIGITS.map(D => new THREE.Vector4(...D.ax, D.sp / .29)) };
    const mk = (g, mirror, bones, bend, stretch = { value: 1 }) => { const G = new THREE.InstancedBufferGeometry(); attr(G, 'position', g.p, 3); attr(G, 'normal', g.n, 3); attr(G, 'aW', g.w, 4); attr(G, 'aF', g.f, 4); G.setIndex(g.ix); G.instanceCount = shells; const m = new THREE.Mesh(G, R.mat(FUR_VS, FUR_FS, { side: 2, u: { uBone: { value: bones }, uBend: { value: bend }, uKnuckle: knuckle, uAxis: axis, uShells: { value: shells }, uMirror: { value: mirror }, uStretch: stretch } })); m.frustumCulled = false; m.matrixAutoUpdate = false; R.scene.add(m); return m; };
    const M = () => [0, 1, 2].map(() => new THREE.Matrix4()), arm = armGeometry(shells > 10);
    this.arms = [-1, 1].map((s) => { const bones = M(), bend = DIGITS.map(() => new THREE.Vector4(0, .3, .3, 0)), stretch = { value: 1 }; return { s, bones, bend, stretch, touch: [0, 0, 0, 0], turn: 0, mesh: mk(arm, s, bones, bend, stretch), st: 'plant', p: null, n: [0, 1, 0], from: null, t: 0, d: [0, 0, 1] }; });
     this.body = Array.from({ length: 11 }, V); R.u.uBody.value = this.body; this.sleeve = Array.from({ length: 4 }, V); R.u.uSleeve.value = this.sleeve;
  }
  show(on) { this.on = on; for (const a of this.arms) a.mesh.visible = on; }
  // How far what you see stands out from the surface that is climbed: a paw rests on the ridges of bark, not in the cracks.
  bark(b, r) { const m = this.R.u.uMat.value[this.F.branches[b].mat], c = TAU * r, lv = clamp(Math.log2(c / m.x), 0, 6); return .25 * m.y * c / Math.pow(2, Math.round(lv)) + .002 * Math.min(1, r * 9); }
  relief(p) { const n = this.f.near; return n.branch >= 0 ? this.bark(n.branch, n.r) : (this.R.noiseAt(p[0] * 2.7, p[1] * 2.7, p[2] * 2.7, 1) - .5) * .05; }
  ground(p, k = 4) { const n = [0, 0, 0]; for (let i = 0; i < k; i++) { const s = this.f.sd(...p); this.f.grad(...p, .006, n); p = mad(p, n, -clamp(s, -.05, .05)); } this.f.sd(...p); return { p: mad(p, n, this.relief(p)), n }; }
  // The picture's four edges as planes through the eye, and the way the body lies in the picture ("back").
  frame(P, S) {
    const v = P.view, f = norm(v.f), r = norm(cross(f, v.up)), u = cross(r, f), ty = Math.tan(v.fov / 2), tx = ty * this.R.outW / this.R.outH, back = mul(norm(cross(S, f)), -1);
    this.cam = { o: v.p, f, r, u, edges: [[dot(back, r), r, 1, tx], [-dot(back, r), r, -1, tx], [dot(back, u), u, 1, ty], [-dot(back, u), u, -1, ty]], back };
  }
  // Slide a ball of radius R backwards along the body until it is entirely outside the picture.
  hide(p, R) {
    const C = this.cam, v = sub(p, C.o), z = dot(v, C.f); let best = Infinity; for (const [speed, ax, sg, t] of C.edges) { const need = R * Math.hypot(1, t) + t * z - sg * dot(v, ax); if (need <= 0) return p; if (speed > .15) best = Math.min(best, need / speed); }
    return mad(p, C.back, best);
  }
  // Keep a joint far enough ahead of the eye that the picture never cuts into the leg.
  clear(p, d) { const z = dot(sub(p, this.cam.o), this.cam.f); return z < d ? mad(p, this.cam.f, d - z) : p; }
  update(dt, P) {
    const G = P.g8, O = P.eye, N = P.n, F = P.fwd, S = norm(cross(F, N)), foot = P.p, moving = P.speed > .12 && !P.air, vel = moving ? norm(P.v) : F, reach = UPPER + FORE - .004; this.frame(P, S);
    if (this.foot && len(sub(foot, this.foot)) > .6) for (const a of this.arms) { a.p = a.w = a.from = null; a.st = 'plant'; } this.foot = foot.slice();   // carried elsewhere: start afresh
    const spots = { bound: [.098, .0165], climb: [.110, .0220], walk: [.090, .0085] }[G.mode], offs = G.mode == 'walk' ? .5 : G.mode == 'climb' ? .16 : .07, stance = G.mode == 'walk' ? .56 : G.mode == 'climb' ? .42 : .27, steep = smooth(.75, .3, Math.abs(N[1])), grip = lerp(.24, .52, Math.max(steep, smooth(.05, .012, P.r)));
    this.arms.forEach((a, i) => {
      const sh = add(mad(mad(O, N, -.055 - G.arc * .15 - (P.air ? .012 : 0)), F, P.air ? .004 : -.016), mul(S, a.s * (P.air ? .019 : .0145))), rest = (ahead) => mad(mad(foot, vel, ahead), S, a.s * spots[1]);
      let tp, tn = N, td = F, tilt = .20, B = null;   // where the pads go, the surface there, the way the digits point, how far the heel is raised, and the bend of the digits when they touch nothing
      if (P.air) { // stretched out toward the landing, digits spread
        const go = P.goal ? norm(sub(P.goal.p, O)) : norm(P.v), near = P.goal ? smooth(.55, .12, len(sub(P.goal.p, O))) : 0, k = smooth(0, .16, P.airT), dir = norm(add(mix(F, go, .35), mul(N, -.20 + .10 * near))); tp = mad(mad(sh, dir, lerp(.055, reach * .96, k)), S, a.s * lerp(.002, .003, k)); a.st = 'air'; a.p = null; td = norm(mix(dir, N, .20)); tn = norm(sub(N, mul(td, dot(N, td)))); tilt = lerp(.2, -.12, near); B = [lerp(.1, -.34, k), lerp(.35, .20, k), .22, lerp(.1, .24 + .1 * near, k)];
      } else {
        if (a.st == 'air') { const g = this.ground(rest(spots[0] * .9)); a.st = 'plant'; a.p = g.p; a.n = g.n; a.t = 0; a.d = F; }
        if (!a.p) { const g = this.ground(rest(.07)); a.p = g.p; a.n = g.n; a.d = F; a.st = 'plant'; }
        if (moving) {
          let f = G.phi - (i ? offs : 0); f -= Math.floor(f);
          if (f < stance) { if (a.st != 'plant') { const g = this.ground(rest(spots[0])); a.st = 'plant'; a.p = g.p; a.n = g.n; a.d = vel; } if (len(sub(a.p, sh)) > reach * 1.36) a.st = 'swing', a.from = null; }
          else a.st = 'swing';
          if (a.st == 'swing') { const u = clamp((f - stance) / (1 - stance), 0, 1), lift = G.mode == 'climb' ? .017 : .011; if (!a.from || a.st0 != 'swing') a.from = sub(a.w || a.p, O);
            const g = this.ground(rest(spots[0] + (1 - u) * .02), 2), bound = G.mode == 'bound', ext = add(mad(mad(sh, vel, bound ? .112 : .092), N, bound ? -.008 : -.024), mul(S, a.s * .003)), tuck = add(mad(mad(sh, vel, .022), N, -.044), mul(S, a.s * .002)), A = add(a.from, O);
            const e = u < .42 ? mix(A, tuck, smooth(0, .42, u)) : mix(tuck, ext, smooth(.42, .82, u)); tp = mix(e, mad(g.p, g.n, .003), smooth(.74, 1, u)); if (!bound) tp = mad(mix(A, g.p, smooth(0, 1, u)), N, lift * Math.sin(u * Math.PI)); const lead = smooth(.4, .85, u); td = norm(mad(mix(norm(mad(N, vel, .3)), vel, .5 + .5 * lead), N, u < .45 ? -.7 : .16 * (1 - smooth(.85, 1, u)))); const nn = mix(N, vel, u < .45 ? .35 : -.12); tn = norm(sub(nn, mul(td, dot(nn, td)))); B = u < .45 ? [.42, .62, .40, -.06] : [lerp(.3, -.30, lead), lerp(.5, .24, lead), .22, .24 * lead]; if (u > .97) a.p = null; else if (!a.p) a.p = tp; }
        } else { // standing: shuffle a paw when the body has turned or shifted away from it
          a.from = null; const g0 = rest(.070 + (i ? .006 : 0)); if (a.st == 'swing') { a.st = 'step'; a.t = .5; a.b = this.ground(g0); a.from2 = a.w || a.p || a.b.p; }
          if (a.st == 'plant' && len(sub(a.p, g0)) > .021 && this.arms[1 - i].st != 'step') { a.st = 'step'; a.t = 0; a.from2 = a.p; }
          if (a.st == 'step') { a.t += dt / .13; a.b = this.ground(g0, 3); const t = Math.min(1, a.t); tp = mad(mix(a.from2, a.b.p, smooth(0, 1, t)), N, .012 * Math.sin(t * Math.PI)); a.d = F; B = [.25 * Math.sin(t * Math.PI), .3, .3, .05]; if (t >= 1) { a.st = 'plant'; a.p = a.b.p; a.n = a.b.n; } }
        }
        if (a.st == 'plant' && a.p) { tp = a.p; tn = a.n; td = norm(sub(a.d, mul(tn, dot(a.d, tn)))); td = norm(mad(td, cross(td, tn), a.s * .13)); tilt = lerp(.16, .30, steep); B = null; }
      }
      a.st0 = a.st; if (!tp) tp = a.w || rest(.07);
      if (a.w && a.st != 'plant' && this.O) a.w = add(a.w, sub(O, this.O));
      // smooth hand-overs
      a.w = a.w ? mix(a.w, tp, 1 - Math.exp(-dt * (P.air ? 24 : a.st == 'plant' ? 70 : 46))) : tp; if (len(sub(a.w, tp)) > .2) a.w = tp; const e = 1 - Math.exp(-dt * 30); a.wn = a.wn ? norm(mix(a.wn, tn, e)) : tn; a.wd = a.wd ? norm(mix(a.wd, td, e)) : td; a.tilt = a.tilt === undefined ? tilt : lerp(a.tilt, tilt, e);
      this.solve(a, sh, S, F, N);
      // digits: when planted, bend each one until its tip rests on the surface (two looked at per frame)
      if (!B) for (let k = 0; k < 2; k++) { const d = a.turn = (a.turn + 1) & 3, q = this.tip(a, d), err = this.f.sd(...q) - this.relief(q) - .0008; a.touch[d] = clamp(a.touch[d] + clamp(err / .0125, -.3, .3) * .8, -.75, .8); }
      a.bend.forEach((b, k) => { const q = 1 - Math.exp(-dt * 26), c = B || [a.touch[k], grip * (k == 0 || k == 3 ? 1.1 : 1), grip * 1.15, lerp(.10, .22, steep)]; b.set(lerp(b.x, c[0], q), lerp(b.y, c[1], q), lerp(b.z, c[2], q), lerp(b.w, c[3], q)); if (B) a.touch[k] = b.x; });
    });
    this.O = O.slice();
    // silhouette for our own shadow: head, ears, body, and a tail that lags behind
    const base = mad(mad(foot, N, .035 + G.arc * .6), F, -.105); this.tl ??= N.slice(); this.tl = norm(mix(this.tl, norm(add(mul(N, P.air ? .25 : .9), mul(vel, P.air ? -1.2 : -.55 * Math.min(1, P.speed / 2)))), 1 - Math.exp(-dt * 5))); const T = this.tl, B = this.body, set = (i, p, r) => B[i].set(p[0], p[1], p[2], r); set(0, mad(O, F, -.012), .0165); set(1, add(mad(mad(O, F, -.02), N, .0205), mul(S, .0095)), .0058); set(2, add(mad(mad(O, F, -.02), N, .0205), mul(S, -.0095)), .0058); set(3, add(mad(mad(O, F, -.022), N, .031), mul(S, .0115)), .0032); set(4, add(mad(mad(O, F, -.022), N, .031), mul(S, -.0115)), .0032); set(5, mad(mad(O, F, -.05), N, -.042), .025); set(6, base, .029); set(7, add(base, add(mul(T, .035), mul(F, -.028))), .019); set(8, add(base, add(mul(T, .075), mul(F, -.036))), .022); set(9, add(base, add(mul(T, .115), mul(F, -.026))), .022); set(10, add(base, add(mul(T, .145), mul(F, -.004))), .015);
  }
  // Where the tip of a digit is, with its present bend: the same joints as in the shader.
  tip(a, i) {
    const D = DIGITS[i], b = a.bend[i], at = (t) => [D.o[0] + D.d[0] * D.L * t, D.o[1] + D.d[1] * D.L * t, D.o[2]], turn = (p, o, ax, q) => add(o, rot(sub(p, o), ax, q)); let p = at(.92); p[2] -= .9; p = turn(p, at(J3), D.ax, b.z); p = turn(p, at(J2), D.ax, b.y); p = turn(p, D.o, D.ax, a.touch[i]); p = turn(p, D.o, [0, 0, -1], b.w * D.sp / .29);
    const m = a.bones[2].elements, x = p[0] * MM * a.s, y = UPPER + FORE + p[1] * MM, z = p[2] * MM; return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
  }
  solve(a, sh, S, F, N) {
    // The hand sits with its pads on the target; the forearm always keeps its length. The upper arm takes up the rest, and
    // its far end is slid out of the picture, so the place where it would join the body can never be seen.
    const Yh = norm(mad(mul(a.wd, Math.cos(a.tilt)), a.wn, -Math.sin(a.tilt))), Zh = norm(sub(a.wn, mul(Yh, dot(a.wn, Yh)))), w = this.clear(mad(mad(a.w, Yh, -PAD[1] * MM), Zh, -PAD[2] * MM), .034);
    const V = sub(w, sh), D = norm(V), L = clamp(len(V), .02, (UPPER + FORE) * .965), s0 = mad(w, D, -L), pole = norm(add(add(mul(F, -1), mul(S, a.s * .62)), mul(N, .05))), q = norm(sub(pole, mul(D, dot(pole, D)))), ca = clamp((UPPER * UPPER + L * L - FORE * FORE) / (2 * UPPER * L), -1, 1); let el = add(s0, add(mul(D, UPPER * ca), mul(q, UPPER * Math.sqrt(1 - ca * ca)))); for (let i = 0; i < 3; i++) el = mad(w, norm(sub(this.clear(el, .038), w)), FORE);
    // never fold the elbow into a sharp crease; `hide` always has the last word
    let s1 = this.hide(this.clear(sh, .038), .0185); const A = norm(sub(el, w)); for (let i = 0; i < 2; i++) { const U = sub(s1, el), l = Math.max(len(U), .03), c = dot(U, A) / l; if (c < .45) { const B = norm(sub(U, mul(A, c * l))); s1 = this.hide(this.clear(add(el, add(mul(A, .45 * l), mul(B, .893 * l))), .038), .0185); } }
    const U = sub(s1, el), k = a.stretch.value = Math.max(len(U), .008) / UPPER;
    const put = (m, o, Y, up, rest, k = 1) => { Y = norm(Y); const X = norm(cross(Y, up)), Z = cross(X, Y); Y = mul(Y, k); m.set(X[0], Y[0], Z[0], o[0] - Y[0] * rest, X[1], Y[1], Z[1], o[1] - Y[1] * rest, X[2], Y[2], Z[2], o[2] - Y[2] * rest, 0, 0, 0, 1); };
    const up1 = mul(q, -1); put(a.bones[0], el, mul(U, -1), up1, UPPER, k); put(a.bones[1], el, sub(w, el), norm(mix(up1, a.wn, .6)), UPPER); put(a.bones[2], w, Yh, Zh, UPPER + FORE); 
    const i = a.s < 0 ? 0 : 2, set = (n, p, r) => this.sleeve[n].set(p[0], p[1], p[2], this.on ? r : 0); set(i, el, .0072); set(i + 1, mad(w, Yh, .006), .0050);
  }
}
