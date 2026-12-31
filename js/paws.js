// The squirrel's own front legs, chest and shoulders, seen from its eyes. Paws are planted on the real surface and stay
// there while the body passes over them, each digit bent until it touches; fur is drawn as shells of fine strands.
// Bone lengths are those of a real animal: humerus 43 mm and radius 41 mm in the grey squirrel (Thorington),
// scaled to the smaller red squirrel. Nothing is ever stretched; the legs grow out of a solid, furry chest.
import * as THREE from '../lib/three.module.min.js';
import { COMMON, LIGHT } from './glsl.js';
import { v3, clamp, lerp, smooth, rng } from './math.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, rot } = v3, TAU = Math.PI * 2;
const UPPER = .037, FORE = .036, MM = .00104, LIMB = UPPER + FORE, SLIDE = .013;                              // metres; the hand is modelled in millimetres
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

export { torso, JOINT, UPPER, FORE, MM, PAD, DIGITS };

// Attributes: aW = bone (0 socket in the chest, 1 upper, 2 fore, 3 hand), blend to the neighbour bone, fur length, kind (0 fur, 1 claw, 2 chest);  aF = digit, joints passed, pale underside, toe darkness
const bag = () => ({ p: [], n: [], w: [], f: [], ix: [] });
function armGeometry(fine) {
  const g = bag(), wr = UPPER + FORE, under = (n) => smooth(.10, .62, -n[2] * .42 - n[0] * .82), seg = fine ? 26 : 18, join = wr - 9.5 * MM, N = fine ? 40 : 26;
  // shoulder to just above the wrist
  for (let i = 0; i <= N; i++) { const y = i / N * join, t = y / join; let r = y < UPPER ? lerp(.0088, .0062, smooth(0, 1, y / UPPER)) * Math.sqrt(smooth(-.0002, .007, y)) : lerp(.0060, (3.35 - (18 - 9.5) / 18.5 * .8 + .02) * MM, smooth(0, 1, (y - UPPER) / (join - UPPER))); const e = Math.exp(-(((y - UPPER - .003) / .010) ** 2)), bone = y < UPPER ? 1 : 2, m = bone == 2 ? -(1 - smooth(-.012, .012, y - UPPER)) : y < .016 ? smooth(.016, 0, y) * -1 : smooth(-.012, .012, y - UPPER);
    for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, c = Math.cos(a), s = Math.sin(a), n = [c, 0, s], q = r + e * .0016; g.p.push(c * q, y, s * q); g.n.push(...n); g.w.push(bone, m, lerp(.0048, .0019, smooth(.25, 1, t)) * smooth(-.001, .006, y), 0); g.f.push(0, 0, under(n) * smooth(.12, .4, t), 0); } }
  for (let i = 0; i < N; i++) for (let k = 0; k < seg; k++) { const a = i * (seg + 1) + k; g.ix.push(a, a + seg + 1, a + 1, a + 1, a + seg + 1, a + seg + 2); }
  // wrist, palm and digits
  const M = nets(hand, [-8.5, -10.6, -5], [8.5, 25, 4], fine ? .46 : .62), base = g.p.length / 3;
  M.pos.forEach((p, i) => { const n = M.nor[i], y = p[1]; let best = 1e9, id = 0; DIGITS.forEach((D, k) => { const v = sub(p, D.o), t = clamp(dot(v, D.d), 0, D.L), e = len(sub(v, mul(D.d, t))); if (e < best) { best = e; id = k; } }); const D = DIGITS[id], s = dot(sub(p, D.o), D.d), W = smooth(-1.5, 1.7, s) + smooth(-1.2, 1.2, s - J2 * D.L) + smooth(-1, 1, s - J3 * D.L), u = under(n);
    const bare = smooth(-.25, -.6, n[2]) * smooth(-1.5, .8, y), len0 = y < 1 ? lerp(1.9, 1.2, smooth(-9.5, 1, y)) : lerp(1.15, .56, smooth(1, 8, y)) - .28 * smooth(0, .8 * D.L, s), m = y < 0 ? smooth(-5, 5, y) : -(1 - smooth(-5, 5, y));
    g.p.push(p[0] * MM, wr + y * MM, p[2] * MM); g.n.push(...n); g.w.push(y < 0 ? 2 : 3, Math.abs(y) > 5 ? 0 : m, lerp(len0, .05, bare) * MM, 0); g.f.push(id, W, bare > .5 ? 2 : u * smooth(6, -2, y), smooth(-2, 9, y) * .55 + smooth(1, 9, s) * .45); });
  for (const i of M.ix) g.ix.push(base + i);
  // claws: long, thin, hooked
  DIGITS.forEach((D, id) => { const K = 9, Q = 8, b = g.p.length / 3, R = 5.9; for (let i = 0; i <= K; i++) { const t = i / K, a = t * 1.28 - .24, fw = Math.sin(a) * R, dn = (1 - Math.cos(a)) * R, h = lerp(.80, .04, Math.pow(t, .85)), w = lerp(.46, .035, Math.pow(t, .9)), c = [D.o[0] + D.d[0] * (D.L * .99 + fw), D.o[1] + D.d[1] * (D.L * .99 + fw), D.o[2] + .42 - dn], T = [D.d[0] * Math.cos(a), D.d[1] * Math.cos(a), -Math.sin(a)], X = [D.d[1], -D.d[0], 0], Z = cross(X, T); for (let k = 0; k <= Q; k++) { const g0 = k / Q * TAU, cs = Math.cos(g0), sn = Math.sin(g0), e = add(mul(X, cs * w), mul(Z, sn * h)), p = add(c, e), n = norm(add(mul(X, cs / w), mul(Z, sn / h))); g.p.push(p[0] * MM, wr + p[1] * MM, p[2] * MM); g.n.push(...n); g.w.push(3, 0, 0, 1); g.f.push(id, 3, t, 0); } } for (let i = 0; i < K; i++) for (let k = 0; k < Q; k++) { const a = b + i * (Q + 1) + k; g.ix.push(a, a + 1, a + Q + 1, a + 1, a + Q + 2, a + Q + 1); } });
  return g;
}
// Chest, shoulders and flanks, in millimetres from the eye: x right, y forward, z up. Its back is open, far behind the view.
const JOINT = [16.5, -27, -40];
function torso(p) { const q = [Math.abs(p[0]), p[1], p[2]]; let d = capsule(q, [0, -46, -46], [0, -130, -44], 20.5, 25); d = smin(d, len(sub(q, [0, -29, -44])) - 16.5, 14); d = smin(d, len(mul(sub(q, [15.5, -29.5, -39.5]), 1)) - 11.9, 10); return smin(d, capsule(q, [16, -29, -42], [17.5, -45, -57], 9.8, 9), 9); }
function torsoGeometry(fine) {
  const g = bag(), M = nets(torso, [-36, -114, -80], [36, -6, -14], fine ? 2.1 : 2.9); M.pos.forEach((p, i) => { const n = M.nor[i], x = Math.abs(p[0]); g.p.push(p[0] / 1e3, p[1] / 1e3, p[2] / 1e3); g.n.push(...n); g.w.push(0, 0, .0052, 2); g.f.push(0, 0, (1 - smooth(10, 16.5, x + p[2] * .06 + 2.6)) * smooth(-22, -34, p[2]), 0); }); g.ix = M.ix; return g;
}

// The coat: a tile of a few thousand single hairs, each lying over the ones before it and rising from root to tip.
// red = shade of the hair, green = height, blue = which side of the hair faces us, alpha = a second random shade
const TILE = .0165;
function coat(n = 512) {
  const D = new Uint8Array(n * n * 4), Z = new Float32Array(n * n), R = rng(41), px = n / (TILE * 1e3), put = (x, y, z, a, b, c) => { const i = ((y % n + n) % n) * n + ((x % n + n) % n); if (z <= Z[i]) return; Z[i] = z; D[i * 4] = a; D[i * 4 + 1] = clamp(z, 0, 1) * 255; D[i * 4 + 2] = b; D[i * 4 + 3] = c; };
  for (let k = 0; k < 3600; k++) { const x0 = R() * n, y0 = R() * n, L = (3.4 + 3 * R()) * px, w0 = (.085 + .065 * R()) * px, tilt = (R() - .5) * .26, bend = (R() - .5) * .30, top = .72 + .28 * R(), shade = 40 + 200 * R(), other = 255 * R();
    for (let s = 0; s < L; s++) { const t = s / L, c = x0 + L * (tilt * t + bend * t * t), w = w0 * Math.min(1, (1 - t) * 3.2) + .45; for (let q = Math.ceil(c - w); q <= c + w; q++) { const e = (q - c) / w; put(q, Math.round(y0 + s), top * Math.pow(t, .7) * (1 - .30 * e * e), shade, 127 + 120 * e, other); } } }
  const t = new THREE.DataTexture(D, n, n, THREE.RGBAFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const FUR_VS = COMMON + /* glsl */`
in vec3 position; in vec3 normal; in vec4 aW; in vec4 aF; uniform mat4 uBone[4]; uniform vec4 uKnuckle[4], uAxis[4], uBend[4]; uniform float uShells, uMirror;
out vec3 vP; out vec3 vN; out vec3 vD; out vec3 vB; out vec3 vBN; out vec4 vT; flat out float vL;
void turn(inout vec3 p, inout vec3 n, inout vec3 d, vec3 o, vec3 ax, float a){ float c = cos(a), s = sin(a); p -= o; p = p*c + cross(ax, p)*s + ax*dot(ax, p)*(1. - c) + o; n = n*c + cross(ax, n)*s + ax*dot(ax, n)*(1. - c); d = d*c + cross(ax, d)*s + ax*dot(ax, d)*(1. - c); }
void main(){
  float l = 1. - float(gl_InstanceID)/(uShells - 1.);   // outermost first, so that covered hairs are never shaded
  vec3 p = position, n = normal, comb = vec3(0., 1., 0.) + (textureLod(tNoise, position*vec3(38., 17., 38.), 0.).rgb - .5)*vec3(1.3, .2, 1.3)*smoothstep(.0009, .0024, aW.z);   // hair lies toward the paw, in loose tufts
  vB = position; vBN = normal; if (aW.w > 1.5) comb = normalize(vec3((comb.x - .0)*.6, -.33, -.94 + comb.z*.4));
  comb = normalize(comb - n*dot(comb, n)*.85); float ragged = .55 + 1.05*textureLod(tNoise, position*vec3(83., 41., 83.) + .2, 0.).b; p += (n*l*.88 + comb*l*l*.75)*aW.z*ragged; n = normalize(n - comb*.3*l); vec3 d = normalize(comb*(.6 + l) + normal*.45*(1. - l*.6));
  if (aF.y > 0.){ int i = int(aF.x + .5); vec4 k = uKnuckle[i], b = uBend[i]; vec3 ax = uAxis[i].xyz, dir = vec3(ax.y, -ax.x, 0.); float w = aF.y;   // three joints per digit, the tip first
    turn(p, n, d, k.xyz + dir*k.w*${J3}, ax, b.z*clamp(w - 2., 0., 1.)); turn(p, n, d, k.xyz + dir*k.w*${J2}, ax, b.y*clamp(w - 1., 0., 1.)); turn(p, n, d, k.xyz, ax, b.x*min(w, 1.)); turn(p, n, d, k.xyz, vec3(0., 0., -1.), b.w*uAxis[i].w*min(w, 1.)); }
  p.x *= uMirror; n.x *= uMirror; d.x *= uMirror;
  int b = int(aW.x + .5); mat4 A = uBone[b]; vec4 P = A*vec4(p, 1.); vec3 N = mat3(A)*n, D = mat3(A)*d;
  if (aW.y != 0.){ mat4 B = uBone[aW.y > 0. ? b + 1 : b - 1]; float k = abs(aW.y); P = mix(P, B*vec4(p, 1.), k); N = mix(N, mat3(B)*n, k); D = mix(D, mat3(B)*d, k); }
  if (aW.z == 0. && l > .001) P.xyz = vec3(0.);   // bare claws need no shells
  vP = P.xyz; vN = normalize(N); vD = normalize(D); vT = vec4(aW.w, aW.z, aF.z, aF.w); vL = l; gl_Position = uVP*vec4(P.xyz, 1.);
  float w = gl_Position.w, k = clamp((w - .022)*.45, 0., .026); gl_Position.z -= .032*k/max(w - k, .012);   // bark ridges stand higher than the surface that is climbed: the paw lies on them
}`;
const FUR_FS = COMMON + '#define NOBODY\n' + LIGHT + /* glsl */`
in vec3 vP; in vec3 vN; in vec3 vD; in vec3 vB; in vec3 vBN; in vec4 vT; flat in float vL; out vec4 o; uniform float uShells, uGone; uniform sampler2D tCoat;
void main(){
  if (uGone > 0. && ign(gl_FragCoord.xy + 5.588238*mod(uFrame, 64.)) < uGone) discard;
  float kind = vT.x, fl = vT.y, pale = clamp(vT.z, 0., 1.); vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN), al; float rough = .72, sp = 0., ao = 1., coatK = .5; bool claw = kind > .5 && kind < 1.5;
  if (claw){ if (vL > 0.) discard; al = mix(vec3(.040,.027,.021), vec3(.27,.19,.125), vT.z*vT.z*.85); rough = .27; sp = 1.; }
  else {
    vec3 Ng = normalize(vN), n = normalize(vBN), g = vB + (texture(tNoise, vB*15.).rgb - .5)*vec3(.0060, .0030, .0060);
    if (kind > 1.5){ mat3 m = mat3(1.,0.,0., 0.,.327,.945, 0.,.945,-.327); g = m*g; n = m*n; }   // y along the lie of the hair
    vec4 A = texture(tCoat, g.xy/${TILE}), B = texture(tCoat, g.zy/${TILE} + .37), h = abs(n.z) + (A.g - .5)*.3 > abs(n.x) + (B.g - .5)*.3 ? A : B;   // laid on from above and from the side, meeting hair over hair
    float shorty = 1. - smoothstep(.0007, .0014, fl); if (vL > h.g*1.04) discard;
    float patchy = texture(tNoise, vB*vec3(19., 8., 19.) + .3).g; vec3 dark = vec3(.085,.030,.013), warm = mix(vec3(.155,.057,.024), vec3(.228,.090,.036), h.a), tip = vec3(.345,.165,.072), toe = vec3(.098,.047,.028);
    dark = mix(dark, toe*.6, vT.w*.9); warm = mix(warm, toe*1.25, vT.w*.85); tip = mix(tip, toe*1.9, vT.w*.8);
    dark = mix(dark, vec3(.30,.24,.175), pale); warm = mix(warm, vec3(.585,.51,.405), pale); tip = mix(tip, vec3(.76,.70,.60), pale);
    al = mix(dark, warm, smoothstep(.02, .42, h.g)); al = mix(al, tip, smoothstep(.62, 1., h.g)*(.10 + .60*h.r)); al *= mix(.70 + .55*h.r, .84 + .28*h.r, pale)*mix(.62 + .72*patchy, .85 + .28*patchy, pale);
    ao = mix(.45, 1., smoothstep(.0, .62, h.g)); coatK = h.g;
    if (vT.z > 1.5){ if (vL > 0.) discard; al = vec3(.185,.105,.082)*(.8 + .3*h.r); ao = .9; rough = .6; }   // bare pads
    N = normalize(N + cross(normalize(vD), Ng)*(h.b*2. - 1.)*.55*(1. - .4*shorty));
  }
  Surf s; s.P = vP; s.V = V; s.N = N; s.albedo = al; s.trans = vec3(0.); s.rough = rough; s.ao = ao; s.spec = sp; vec4 k = shade(s, rnd1()); k.rgb += al*giAt(vP, N)*ao*.55;
  if (!claw){ vec3 D = normalize(vD), Ng = normalize(vN), H = normalize(uSun + V); float dh = dot(D, H), nl = max(dot(Ng, uSun)*.75 + .25, 0.), sh = sunAt(vP, Ng, .37), sheen = pow(max(1. - dh*dh, 0.), 34.), wide = pow(max(1. - dh*dh, 0.), 7.); k.rgb += uSunCol*sh*nl*(vec3(.8,.66,.5)*.030*sheen + al*(.05 + .10*wide))*(.45 + 1.*coatK); float rim = pow(1. - max(dot(Ng, V), 0.), 3.); k.rgb += (giAt(vP, -V)*.12 + uSunCol*sh*pow(max(dot(-V, uSun), 0.), 3.)*.03)*rim*vL*mix(vec3(.95,.58,.32), vec3(1.), pale); }
  o = vec4(k.rgb, 2. + k.a);   // alpha above 2 marks moving things for the temporal filter
}`;

export class Paws {
  constructor(R, field, shells, F) {
    this.R = R; this.f = field; this.F = F; this.on = true; this.gone = { value: 0 }; const V = () => new THREE.Vector4(), attr = (g, k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n));
    const knuckle = { value: DIGITS.map(D => new THREE.Vector4(D.o[0] * MM, UPPER + FORE + D.o[1] * MM, D.o[2] * MM, D.L * MM)) }, axis = { value: DIGITS.map(D => new THREE.Vector4(...D.ax, D.sp / .29)) };
    const skin = { value: coat() }, mk = (g, mirror, bones, bend, layers = shells) => { const G = new THREE.InstancedBufferGeometry(); attr(G, 'position', g.p, 3); attr(G, 'normal', g.n, 3); attr(G, 'aW', g.w, 4); attr(G, 'aF', g.f, 4); G.setIndex(g.ix); G.instanceCount = layers; const m = new THREE.Mesh(G, R.mat(FUR_VS, FUR_FS, { side: 2, u: { uBone: { value: bones }, uBend: { value: bend }, uKnuckle: knuckle, uAxis: axis, uShells: { value: layers }, tCoat: skin, uGone: this.gone, uMirror: { value: mirror }} })); m.frustumCulled = false; m.matrixAutoUpdate = false; R.scene.add(m); return m; };
    const M = () => [0, 1, 2, 3].map(() => new THREE.Matrix4()), arm = armGeometry(shells > 10);
    // Only what is in the picture is drawn, not twenty coats of fur below its edge. A paw is a bead of spheres from shoulder to finger tips.
    R.own = (P) => { const see = (c, r) => { for (let i = 0; i < 16; i += 4) if (P[i] * c[0] + P[i + 1] * c[1] + P[i + 2] * c[2] + P[i + 3] < -r) return false; return true; }, on = this.on && this.gone.value < 1;
      for (const a of this.arms) a.mesh.visible = on && !!a.sh && (see(a.wr, .052) || [0, .33, .67, 1].some(t => see(mix(a.sh, a.el, t), .027) || see(mix(a.el, a.wr, t), .024))); const e = this.chestB[0].elements; this.chest.visible = on && see([e[12], e[13], e[14]], .125); };
    this.arms = [-1, 1].map((s) => { const bones = M(), bend = DIGITS.map(() => new THREE.Vector4(0, .3, .3, 0)); return { s, bones, bend, touch: [0, 0, 0, 0], turn: 0, mesh: mk(arm, s, bones, bend), st: 'plant', p: null, n: [0, 1, 0], from: null, t: 0, d: [0, 0, 1] }; });
    this.chestB = M(); this.chest = mk(torsoGeometry(shells > 10), 1, this.chestB, DIGITS.map(V), Math.ceil(shells * .65));
    this.body = Array.from({ length: 11 }, V); R.u.uBody.value = this.body; this.sleeve = Array.from({ length: 4 }, V); R.u.uSleeve.value = this.sleeve;
  }
  show(on) { this.on = on; for (const a of this.arms) a.mesh.visible = on; this.chest.visible = on; }
  // How far what you see stands out from the surface that is climbed: a paw rests on the ridges of bark, not in the cracks.
  bark(b, r) { const m = this.R.u.uMat.value[this.F.branches[b].mat], c = TAU * r, lv = clamp(Math.log2(c / m.x), 0, 6); return .25 * m.y * c / Math.pow(2, Math.round(lv)) + .002 * Math.min(1, r * 9); }
  lump(p) { return (this.R.noiseAt(p[0] * 2.7, p[1] * 2.7, p[2] * 2.7, 1) - .5) * .05 * (1 - .65 * this.R.u.uSnow.value); }
  relief(p) { const n = this.f.near; return n.branch >= 0 ? this.bark(n.branch, n.r) : this.lump(p); }
  ground(p, k = 4) { const n = [0, 0, 0]; for (let i = 0; i < k; i++) { const s = this.f.sd(...p); this.f.grad(...p, .006, n); p = mad(p, n, -clamp(s, -.05, .05)); } this.f.sd(...p); return { p: mad(p, n, this.relief(p)), n }; }
  // A foothold is given up when the shoulder has moved too far from it, or the body has turned over it.
  lost(a, sh, S, F, N, C) { const w = this.wrist(a.p, a.d, a.n), v = sub(w, C); return len(sub(w, sh)) > LIMB * .985 + SLIDE || dot(v, N) > -.030 || dot(v, S) * a.s < -.012 || dot(v, S) * a.s > .052; }
  update(dt, P) {
    // Branches give way to wind and weight. All that follows is worked out on the wood at rest; at the end everything moves along with the bark.
    const G = P.g8, W = this.W = P.sway, O = sub(P.eye, P.swayed), N = P.n, F = P.fwd, S = norm(cross(F, N)), moving = G.go && P.speed > .02 && !P.air, dir = moving ? norm(P.v) : F, va = dot(dir, F), vs = dot(dir, S), vel = add(mul(F, va), mul(S, vs * .35)), aim = norm(add(F, mul(S, vs * .45)));
    const foot = mad(O, N, -dot(sub(O, P.p), N));   // the spot right under the eye; at speed the eye trails the feet a little
    if (this.foot && len(sub(foot, this.foot)) > .6) for (const a of this.arms) { a.p = a.w = a.wb = a.from = null; a.st = 'plant'; } this.foot = foot.slice();   // carried elsewhere: start afresh
    const spots = { bound: [.051, .0160], climb: [.052, .0205], walk: [.047, .0085] }[G.mode], offs = G.mode == 'walk' ? .5 : G.mode == 'climb' ? .16 : .07, stance = G.mode == 'walk' ? .56 : G.mode == 'climb' ? .42 : .27, steep = smooth(.75, .3, Math.abs(N[1])), grip = lerp(.24, .52, Math.max(steep, smooth(.05, .012, P.r)));
    // the chest hangs from the head; it is pushed up when the body crouches on landing
    this.ease = 1 - Math.exp(-dt * 26); const low = clamp(.079 + (P.raise || 0) - dot(sub(O, foot), N), 0, .018) * (P.air ? 0 : 1); this.low = lerp(this.low || 0, low, 1 - Math.exp(-dt * 30)); const C = mad(O, N, this.low * .4), toB = (v) => [dot(v, S), dot(v, F), dot(v, N)], fromB = (b) => add(add(mul(S, b[0]), mul(F, b[1])), mul(N, b[2]));   // to and from the body's own axes
    // A paw is only set down anew when the body has gone somewhere since it was planted. If the best foothold there is lies out of reach, trying again would not help.
    const away = (a, far) => { const h = a.home; return !h || len(sub(toB(sub(a.p, O)), h)) > far || dot(h.N, N) < .97 || dot(h.F, F) < .85; }, settle = (a) => { a.home = toB(sub(a.p, O)); a.home.N = N.slice(); a.home.F = F.slice(); };
    // On slender wood each paw keeps to the branch the body is on, however near another one is, and to the side it can lie on; it rather takes a shorter step.
    const thin = P.branch >= 0 && P.r < .034, hold = (q, n) => { const g = this.ground(q, n); if (!thin) return g; for (const k of [1, .7, .4]) { const h = k == 1 ? g : this.ground(mix(foot, q, k), n); if (this.f.near.branch == P.branch && dot(h.n, N) > .15) return h; } return this.ground(mad(foot, F, .015), n); };
    this.arms.forEach((a, i) => {
      const sh = add(mad(mad(C, N, JOINT[2] / 1e3), F, JOINT[1] / 1e3), mul(S, a.s * JOINT[0] / 1e3)), rest = (ahead) => mad(mad(foot, vel, ahead), S, a.s * Math.min(spots[1], thin ? P.r * .8 + .002 : 1));
      if (a.wb && a.w && a.st != 'plant') { a.w = add(O, fromB(a.wb)); a.wn = fromB(a.nb); a.wd = fromB(a.db); }   // a lifted paw turns with the body
      const held = () => a.wb ? a.wb.slice() : toB(sub(a.w || a.p || rest(.027), O)), reset = () => { a.st = 'step'; a.t = 0; a.from2 = held(); }, stepTo = (goal, T, lift) => { a.t += dt / T; const g = hold(goal, 3), t = Math.min(1, a.t); tp = mad(mix(add(O, fromB(a.from2)), g.p, smooth(0, 1, t)), N, lift * Math.sin(t * Math.PI)); a.d = moving ? aim : F; B = [.25 * Math.sin(t * Math.PI), .3, .3, .05]; if (t >= 1) { a.st = 'plant'; a.p = g.p; a.n = g.n; settle(a); } };
      let tp, tn = N, td = F, tilt = .20, B = null;   // where the pads go, the surface there, the way the digits point, how far the heel is raised, and the bend of the digits when they touch nothing
      if (P.swim) { // dog paddle: reach forward near the surface, pull down and back
        const c = (P.stroke + i * .5) * TAU, r = Math.cos(c), l = Math.sin(c); tp = mad(mad(mad(sh, F, .040 + .017 * r), N, -.034 + (l > 0 ? .007 : .016) * l), S, a.s * .004); a.st = 'air'; a.p = null; td = norm(mad(F, N, -.35 - .3 * l)); tn = norm(sub(N, mul(td, dot(N, td)))); tilt = .05; B = [-.1, .15, .12, .2];
      } else if (P.air) { // stretched out toward the landing, digits spread
        const go = P.goal ? norm(sub(P.goal.p, O)) : norm(P.v), near = P.goal ? smooth(.55, .12, len(sub(P.goal.p, O))) : 0, k = smooth(0, .16, P.airT), dir = norm(add(mix(F, go, .35), mul(N, -.10 + .10 * near))); tp = mad(mad(sh, dir, lerp(.045, LIMB + SLIDE + .004, k)), S, a.s * -.002 * k); a.st = 'air'; a.p = null; td = norm(mix(dir, N, .20)); tn = norm(sub(N, mul(td, dot(N, td)))); tilt = lerp(.2, -.12, near); B = [lerp(.1, -.34, k), lerp(.35, .20, k), .22, lerp(.1, .24 + .1 * near, k)];
      } else {
        if (a.st == 'air') { const g = hold(rest(spots[0] * .9)); a.st = 'plant'; a.p = g.p; a.n = g.n; a.t = 0; a.d = F; a.soft = .10; settle(a); }
        if (!a.p) { const g = hold(rest(.027)); a.p = g.p; a.n = g.n; a.d = F; a.st = 'plant'; settle(a); }
        if (moving) {
          let f = G.phi - (i ? offs : 0); f -= Math.floor(f);
          if (f < stance) {
            if (a.st == 'swing' && !a.skip) { const g = hold(rest(spots[0])); if (a.w && len(sub(a.w, g.p)) > .034) reset(); else { a.st = 'plant'; a.p = g.p; a.n = g.n; a.d = aim; settle(a); } }
            if (a.st == 'plant' && away(a, .012) && this.lost(a, sh, S, F, N, C)) { if (f > stance * .5) { a.st = 'swing'; a.skip = true; a.from = null; } else reset(); }
          } else { a.skip = false; if (a.st != 'step') a.st = 'swing'; }
          if (a.st == 'step') stepTo(rest(spots[0] * .8), .06, .010);
          if (a.st == 'swing') { const u = clamp((f - stance) / (1 - stance), 0, 1), lift = G.mode == 'climb' ? .017 : .011; if (!a.from || a.st0 != 'swing') a.from = held();
            const g = hold(rest(spots[0] + (1 - u) * .012), 2), bound = G.mode == 'bound', ext = add(mad(mad(sh, vel, bound ? .088 : .078), N, bound ? -.001 : -.018), mul(S, a.s * -.001)), tuck = add(mad(mad(sh, vel, .018), N, -.038), mul(S, a.s * -.001)), A = add(O, fromB(a.from));
            const e = u < .42 ? mix(A, tuck, smooth(0, .42, u)) : mix(tuck, ext, smooth(.42, .82, u)); tp = mix(e, mad(g.p, g.n, .003), smooth(.74, 1, u)); if (!bound) tp = mad(mix(A, g.p, smooth(0, 1, u)), N, lift * Math.sin(u * Math.PI)); const lead = smooth(.4, .85, u); td = norm(mad(mix(norm(mad(N, aim, .3)), aim, .5 + .5 * lead), N, u < .45 ? -.7 : .16 * (1 - smooth(.85, 1, u)))); const nn = mix(N, aim, u < .45 ? .35 : -.12); tn = norm(sub(nn, mul(td, dot(nn, td)))); B = u < .45 ? [.42, .62, .40, -.06] : [lerp(.3, -.30, lead), lerp(.5, .24, lead), .22, .24 * lead]; if (u > .97) a.p = null; else if (!a.p) a.p = tp; }
        } else { // standing: shuffle a paw when the body has turned or shifted away from it
          a.from = null; const g0 = rest(.027 + (i ? .005 : -.001)); if (a.st == 'swing') { reset(); a.t = .4; }
          if (a.st == 'plant' && (away(a, .024) && this.arms[1 - i].st != 'step' || away(a, .008) && this.lost(a, sh, S, F, N, C))) reset();
          if (a.st == 'step') stepTo(g0, .13, .012);
        }
        if (a.st == 'plant' && a.p) { tp = a.p; tn = a.n; td = norm(sub(a.d, mul(tn, dot(a.d, tn)))); td = norm(mad(td, cross(td, tn), a.s * .13)); tilt = lerp(.16, .30, steep); B = null; }
      }
      a.st0 = a.st; if (!tp) tp = a.w || rest(.027);
      // smooth hand-overs
      a.w = a.w ? mix(a.w, tp, 1 - Math.exp(-dt * (P.air ? 24 : (a.soft = (a.soft || 0) - dt) > 0 ? 32 : a.st == 'plant' ? 150 : 46))) : tp; if (len(sub(a.w, tp)) > .2) a.w = tp; const e = 1 - Math.exp(-dt * 30); a.wn = a.wn ? norm(mix(a.wn, tn, e)) : tn; a.wd = a.wd ? norm(mix(a.wd, td, e)) : td; a.tilt = a.tilt === undefined ? tilt : lerp(a.tilt, tilt, e); a.wb = toB(sub(a.w, O)); a.nb = toB(a.wn); a.db = toB(a.wd);
      this.solve(a, sh, S, F, N, C);
      // digits: when planted, bend each one until its tip rests on the surface (two looked at per frame)
      if (!B) for (let k = 0; k < 2; k++) { const d = a.turn = (a.turn + 1) & 3, q = this.tip(a, d), err = this.f.sd(...q) - this.relief(q) - .0008; a.touch[d] = clamp(a.touch[d] + clamp(err / .0125, -.3, .3) * .8, -.75, .8); }
      a.bend.forEach((b, k) => { const q = 1 - Math.exp(-dt * 26), c = B || [a.touch[k], grip * (k == 0 || k == 3 ? 1.1 : 1), grip * 1.15, lerp(.10, .22, steep)]; b.set(lerp(b.x, c[0], q), lerp(b.y, c[1], q), lerp(b.z, c[2], q), lerp(b.w, c[3], q)); if (B) a.touch[k] = b.x; });
    });
    // Looking back or far down past itself, the animal would see its own breast from inside its head: there the body dissolves from the picture. Its shadow stays.
    { const flat = smooth(.45, .8, N[1]), L = P.view.f, f = dot(L, F), n = dot(L, N), past = smooth(.15, -.12, f), below = Math.acos(clamp(-.60 * f - .80 * n, -1, 1)), back = Math.acos(clamp(-.93 * f - .36 * n, -1, 1)), g = this.gone.value = Math.max(smooth(lerp(1.28, .98, flat), lerp(1.12, .84, flat), below), smooth(lerp(1.42, 1.9, past), lerp(1.28, 1.7, past), back)); for (const m of [this.chest, ...this.arms.map(a => a.mesh)]) m.visible = this.on && g < 1; }
    const c = this.chestB[0]; c.set(S[0], F[0], N[0], C[0], S[1], F[1], N[1], C[1], S[2], F[2], N[2], C[2], 0, 0, 0, 1); 
    // silhouette for our own shadow: head, ears, body, and a tail that lags behind
    const base = mad(mad(foot, N, .035 + G.arc * .6), F, -.105); this.tl ??= N.slice(); this.tl = norm(mix(this.tl, norm(add(mul(N, P.air ? .25 : .9), mul(dir, P.air ? -1.2 : -.55 * Math.min(1, P.speed / 2)))), 1 - Math.exp(-dt * 5))); const T = this.tl, B = this.body, set = (i, p, r) => B[i].set(p[0], p[1], p[2], r); set(0, mad(O, F, -.012), .0165); set(1, add(mad(mad(O, F, -.02), N, .0205), mul(S, .0095)), .0058); set(2, add(mad(mad(O, F, -.02), N, .0205), mul(S, -.0095)), .0058); set(3, add(mad(mad(O, F, -.022), N, .031), mul(S, .0115)), .0032); set(4, add(mad(mad(O, F, -.022), N, .031), mul(S, -.0115)), .0032); set(5, mad(mad(O, F, -.05), N, -.042), .025); set(6, base, .029); set(7, add(base, add(mul(T, .035), mul(F, -.028))), .019); set(8, add(base, add(mul(T, .075), mul(F, -.036))), .022); set(9, add(base, add(mul(T, .115), mul(F, -.026))), .022); set(10, add(base, add(mul(T, .145), mul(F, -.004))), .015);
    const go = (m) => { const e = m.elements; e[12] += W[0]; e[13] += W[1]; e[14] += W[2]; }; for (const a of this.arms) { a.bones.forEach(go); for (const k of ['sh', 'el', 'wr']) a[k] = add(a[k], W); } go(c); for (const v of [...B, ...this.sleeve]) { v.x += W[0]; v.y += W[1]; v.z += W[2]; }
  }
  // Where the tip of a digit is, with its present bend: the same joints as in the shader.
  tip(a, i) {
    const D = DIGITS[i], b = a.bend[i], at = (t) => [D.o[0] + D.d[0] * D.L * t, D.o[1] + D.d[1] * D.L * t, D.o[2]], turn = (p, o, ax, q) => add(o, rot(sub(p, o), ax, q)); let p = at(.92); p[2] -= .9; p = turn(p, at(J3), D.ax, b.z); p = turn(p, at(J2), D.ax, b.y); p = turn(p, D.o, D.ax, a.touch[i]); p = turn(p, D.o, [0, 0, -1], b.w * D.sp / .29);
    const m = a.bones[3].elements, x = p[0] * MM * a.s, y = UPPER + FORE + p[1] * MM, z = p[2] * MM; return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
  }
  wrist(p, d, n) { return mad(mad(p, d, -PAD[1] * MM), n, -PAD[2] * MM); }
  solve(a, sh, S, F, N, C) {
    // The hand sits with its pads on the target. If it is out of reach the shoulder blade slides a little, as it does in life;
    // beyond that the paw simply does not get there.
    const Yh = norm(mad(mul(a.wd, Math.cos(a.tilt)), a.wn, -Math.sin(a.tilt))), Zh = norm(sub(a.wn, mul(Yh, dot(a.wn, Yh)))); const J = sh, v0 = sub(this.wrist(a.w, Yh, Zh), C), x = clamp(dot(v0, S) * a.s, -.002, .045), y = clamp(dot(v0, F), -.11, .075), z = Math.min(dot(v0, N), -.040);
    let w = add(add(mad(C, S, x * a.s), mul(F, y)), mul(N, z)), V = sub(w, sh), L = len(V); const D = norm(V), max = LIMB * .985;
    if (L > max) { sh = mad(sh, D, Math.min(L - max, SLIDE)); L = Math.min(len(sub(w, sh)), max); w = mad(sh, D, L); } else if (L < .022) { L = .022; sh = mad(w, D, -L); }
    // the elbow points back when the leg is upright, down when it reaches forward, up when it trails
    const pole = norm(add(add(mul(F, -1), mul(S, a.s * .22)), mul(N, -1.1 * dot(D, F)))), b0 = [dot(pole, S), dot(pole, F), dot(pole, N)]; a.pole = a.pole ? norm(mix(a.pole, b0, this.ease)) : b0; const pl = add(add(mul(S, a.pole[0]), mul(F, a.pole[1])), mul(N, a.pole[2])), q = norm(sub(pl, mul(D, dot(pl, D)))), ca = clamp((UPPER * UPPER + L * L - FORE * FORE) / (2 * UPPER * L), -1, 1), el = add(sh, add(mul(D, UPPER * ca), mul(q, UPPER * Math.sqrt(1 - ca * ca))));
    const put = (m, o, Y, up, rest) => { Y = norm(Y); const X = norm(cross(Y, up)), Z = cross(X, Y); m.set(X[0], Y[0], Z[0], o[0] - Y[0] * rest, X[1], Y[1], Z[1], o[1] - Y[1] * rest, X[2], Y[2], Z[2], o[2] - Y[2] * rest, 0, 0, 0, 1); };
    const up1 = mul(q, -1); put(a.bones[0], J, sub(el, sh), up1, 0); put(a.bones[1], sh, sub(el, sh), up1, 0); put(a.bones[2], el, sub(w, el), norm(mix(up1, a.wn, .6)), UPPER); put(a.bones[3], w, Yh, Zh, LIMB);
    const i = a.s < 0 ? 0 : 2, set = (n, p, r) => this.sleeve[n].set(p[0], p[1], p[2], this.on ? r : 0); set(i, el, .0072); set(i + 1, mad(w, Yh, .006), .0050); a.sh = sh; a.el = el; a.wr = w;
  }
}
