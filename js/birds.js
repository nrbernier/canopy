// Woodland birds: one sculpted body shared by seven species, each with its own plumage, build and habits.
import * as THREE from '../lib/three.module.min.js';
import { COMMON, LIGHT } from './glsl.js';
import { WATER } from './field.js';
import { SUN } from './render.js';
import { v3, clamp, lerp, smooth, rng, quatFromBasis } from './math.js';
const { add, sub, mul, mad, dot, cross, len, norm, mix, rot } = v3, TAU = Math.PI * 2, UP = [0, 1, 0];

// ---- shape. +Z points from tail to bill, +Y is the back. Body length without tail is about 1. --------------------
// attribute aP: part (0 body, 1 wing, 2 tail, 3 bill, 4 eye, 5 leg), and two part coordinates, side
function birdGeometry() {
  const p = [], n = [], a = [], ix = [], v = (P, N, A) => { p.push(...P); n.push(...N); a.push(...A); return p.length / 3 - 1; };
  const grid = (b, w, h) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = b + j * (w + 1) + i; ix.push(o, o + 1, o + w + 1, o + 1, o + w + 2, o + w + 1); } };
  // body profile: [s, half-width, half-height, centre height]
  const K = [[0, .030, .022, .055], [.05, .062, .048, .040], [.13, .115, .098, .020], [.24, .165, .152, -.002], [.36, .195, .188, -.018], [.48, .205, .205, -.022], [.58, .196, .200, -.012], [.66, .176, .182, .008], [.73, .158, .164, .030], [.79, .150, .156, .046], [.85, .146, .152, .056], [.90, .132, .138, .058], [.945, .102, .106, .050], [.98, .058, .062, .040], [1, .026, .030, .034]];
  const prof = (s) => { let i = 0; while (i < K.length - 2 && s > K[i + 1][0]) i++; const A = K[Math.max(0, i - 1)], B = K[i], C = K[i + 1], D = K[Math.min(K.length - 1, i + 2)], t = (s - B[0]) / (C[0] - B[0]); return [1, 2, 3].map(k => .5 * (2 * B[k] + (C[k] - A[k]) * t + (2 * A[k] - 5 * B[k] + 4 * C[k] - D[k]) * t * t + (3 * B[k] - A[k] - 3 * C[k] + D[k]) * t * t * t)); };
  const Z = (s) => -.44 + s, W = 26, H = 40; { const b = p.length / 3; for (let j = 0; j <= H; j++) { const s = j / H, [w, h, c] = prof(s), [w2, h2, c2] = prof(Math.min(1, s + .01)), [w0, h0, c0] = prof(Math.max(0, s - .01)); for (let i = 0; i <= W; i++) { const t = i / W * TAU, x = Math.sin(t), y = Math.cos(t), ds = Math.min(1, s + .01) - Math.max(0, s - .01); const nn = norm([x * h, y * w, -((w2 - w0) * x * x * h + ((h2 - h0) * y + (c2 - c0)) * y * w) / ds]); v([x * w, c + y * h, Z(s)], nn, [0, s, t / TAU, 0]); } } grid(b, W, H); }
  for (const g of [1, 2, 3]) for (const sd of [-1, 1]) { // wing: span coordinate u, chord coordinate c; stored folded against the flank. Three of each: a beating wing is drawn at three instants of the same exposure
    const b = p.length / 3, U = 16, C = 7; for (let j = 0; j <= U; j++) for (let i = 0; i <= C; i++) { const u = j / U, c = i / C, z = lerp(.235, -.70, Math.pow(u, .92)), s = clamp(z + .44, .02, 1), [w, h, cc] = prof(s), wd = lerp(1.05, .55, u) * smooth(-.02, .14, u + .05), th = lerp(.78, .78 + wd, c) + .18 * u, r = 1.035 + .006 * (1 - c) - .015 * u, out = z < -.42 ? 1 : 0; const y = cc + Math.cos(th) * h * r + out * lerp(.03, .0, c), x = Math.sin(th) * w * r * (1 - .15 * out) + .012; const nn = norm([Math.sin(th) * .9, Math.cos(th) * .7, -.05]); v([sd * x, y, z], [sd * nn[0], nn[1], nn[2]], [1, u, c, sd * g]); } grid(b, C, U); }
  { const b = p.length / 3, A = 8, B = 10; for (let j = 0; j <= A; j++) for (let i = 0; i <= B; i++) { const t = j / A, e = i / B * 2 - 1; v([e * .05, .05, -.40 - t * .42], [0, 1, 0], [2, t, e, 0]); } grid(b, B, A); }
  for (const lo of [0, 1]) { const b = p.length / 3, S = 10, L = 5; for (let j = 0; j <= L; j++) for (let i = 0; i <= S; i++) { const t = j / L, q = i / S * Math.PI, r = Math.pow(1 - t, .8), x = Math.cos(q), y = Math.sin(q) * (lo ? -1 : 1); v([x * .034 * r, y * .036 * r * (lo ? .7 : 1) - .010 * t * t, t], norm([x, y, .5]), [3, t, lo, 0]); } grid(b, S, L); }
  for (const sd of [-1, 1]) { const b = p.length / 3, S = 12, L = 8; for (let j = 0; j <= L; j++) for (let i = 0; i <= S; i++) { const t = j / L * Math.PI, q = i / S * TAU, d = [Math.cos(t), Math.sin(t) * Math.cos(q), Math.sin(t) * Math.sin(q)]; v([sd * (.1225 + d[0] * .017), .078 + d[1] * .0265, .425 + d[2] * .0265], [sd * d[0], d[1], d[2]], [4, 0, 0, sd]); } grid(b, S, L); }
  for (const sd of [-1, 1]) { // shank and four toes
    const tube = (A, B, r0, r1) => { const b = p.length / 3, d = norm(sub(B, A)), X = norm(cross(d, [.2, .3, 1])), Y = cross(d, X); for (const [q, r] of [[A, r0], [B, r1]]) for (let i = 0; i <= 6; i++) { const t = i / 6 * TAU, e = add(mul(X, Math.cos(t)), mul(Y, Math.sin(t))); v(add(q, mul(e, r)), e, [5, 0, 0, sd]); } grid(b, 6, 1); };
    const top = [sd * .075, -.15, .02], ft = [sd * .085, -.345, .035]; tube(top, ft, .022, .0115); for (const [x, z, l] of [[-.055, .11, 1], [0, .135, 1], [.055, .11, 1], [0, -.10, 1]]) { const m = add(ft, [x * .6, .008, z * .6]), e = add(ft, [x, -.028, z]); tube(ft, m, .0115, .010); tube(m, e, .010, .003); }
  }
  return { p, n, a, ix };
}

// species: 0 robin, 1 great tit, 2 blackbird, 3 nuthatch, 4 great spotted woodpecker, 5 chaffinch, 6 red kite
const TABLE = /* glsl */`
const vec4 BUILD[7] = vec4[7](vec4(.085, .75, .95, .0), vec4(.080, 1.05, .93, .06), vec4(.205, 1.0, 1.22, .0), vec4(.165, .95, .55, .0), vec4(.185, 1.25, .92, .1), vec4(.095, 1.35, 1.10, .16), vec4(.105, 1.3, 1.45, .42)); // bill length, bill girth, tail, fork
const vec2 WING[7] = vec2[7](vec2(1.08, .42), vec2(1.22, .42), vec2(1.05, .43), vec2(1.22, .45), vec2(1.12, .47), vec2(1.26, .40), vec2(2.15, .60)); // span and chord, from measured wingspans: 21, 24, 36, 25, 37, 27 cm
`;
const BIRD_VS = COMMON + TABLE + /* glsl */`
in vec3 position; in vec3 normal; in vec4 aP; in vec4 iPos; in vec4 iQ; in vec4 iA; in vec4 iB; in vec4 iC; in vec4 iD;
// iA: species + fluffed-up feathers, head yaw, head pitch, wings open; iB: beat phase, legs, gape, seed; iC: beat size, mean lift, sweep, phase step between exposures; iD: tail fan, tail lift, legs swung forward, head tilt
out vec3 vP; out vec3 vN; out vec3 vL; out vec4 vA; flat out vec4 vI; out vec3 vF;
vec3 turnX(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x, c*p.y - s*p.z, s*p.y + c*p.z); }
// One wing at one instant. Down: spread and leading edge low. Up: the wrist folds and the hand slips back, as in all small birds.
void wing(float ph, float sd, float u, float c, vec2 W, out vec3 P, out vec3 N, out vec3 F){
  float amp = iC.x, down = max(sin(ph), 0.), up = max(-sin(ph), 0.), beat = clamp(amp*1.35 - .12, 0., 1.), fold = pow(up, .7)*.9*beat, phi = iC.y + amp*cos(ph), tw = (.45*down - .28*up)*beat, lag = sin(ph)*.30*beat, fwd = .22*(1. - cos(ph))*.5*beat;
  float a1 = -.20 + iC.z*.4 - fwd + fold*.62, a2 = -.02 + iC.z - fwd*1.2 + fold*1.45; vec3 L = vec3(sd, 0., 0.), B = vec3(0., 0., -1.), U = vec3(0., 1., 0.);
  vec3 d1 = cos(phi)*(L*cos(a1) + B*sin(a1)) + U*sin(phi), d2 = cos(phi + lag)*(L*cos(a2) + B*sin(a2)) + U*sin(phi + lag), c1 = B*cos(a1) - L*sin(a1), c2 = B*cos(a2) - L*sin(a2), n1 = normalize(cross(d1, c1))*sd, n2 = normalize(cross(d2, c2))*sd;
  c1 = c1*cos(tw) + n1*sin(tw); c2 = c2*cos(tw*1.6) + n2*sin(tw*1.6); float k = smoothstep(.30, .58, u), ch = W.y*mix(1., .30, smoothstep(.42, 1., u))*(1. - .15*smoothstep(0., .25, .25 - u)); vec3 cd = normalize(mix(c1, c2, k)), nn = normalize(mix(n1, n2, k));
  P = vec3(sd*.11, .085, .26) + d1*min(u, .42)*W.x*(1. - .30*fold) + d2*max(u - .42, 0.)*W.x + cd*(c*ch - .06*sin(clamp(u*2., 0., 1.)*3.14)*W.x) + nn*.045*sin(min(c*1.6, 1.)*3.1)*ch; N = normalize(nn - cd*.12); F = cd; }
void main(){
  int sp = int(iA.x); vec4 B = BUILD[sp]; vec3 p = position, n = normal, f = vec3(0.,0.,1.); float part = aP.x, open = iA.w, fluff = fract(iA.x), ghost = 0.;
  if (part < .5){ if (iB.z > 0.) p.xy *= 1. + .05*iB.z*smoothstep(.62,.72,aP.y)*smoothstep(.9,.8,aP.y)*sin(uTime*40.); p.xy *= 1. + .012*sin(uTime*7. + iB.w*6.)*(1.-open) + .22*fluff*smoothstep(.0,.2,aP.y)*smoothstep(.80,.66,aP.y); if (sp == 6) p.xy *= .70; float hd = smoothstep(.70,.80,aP.y); p.xy = mix(p.xy, vec2(p.x*.93, (p.y - .056)*.93 + .056), hd); }
  else if (part < 1.5){ // wing: folded shell or spread aerofoil
    float sd = sign(aP.w); ghost = abs(aP.w) - 1.; vec3 q, m, g; wing(iB.x + (ghost - 1.)*iC.w, sd, aP.y, aP.z, WING[sp], q, m, g); float k = smoothstep(0., 1., open); p.xy *= 1. + .16*fluff; p = mix(p, q, k); n = normalize(mix(n, m, k)); f = normalize(mix(vec3(0.,0.,-1.), g, k)); if (ghost > .5 && open < .5) p = vec3(0.); if (sp == 3 || sp == 6) p.z = mix(p.z*(.96), p.z, k); }
  else if (part < 2.5){ // tail: folded to the width of two feathers, or fanned
    float t = aP.y, e = aP.z, L = .43*B.z*(1. - B.w*(1. - abs(e))), a = e*iD.x; p = vec3(e*.05 + sin(a)*t*L + e*.016*t, .012*(1. - e*e) - (sp == 4 ? .05*t*t : 0.) - abs(e)*.012*t, -cos(a)*t*L); n = normalize(vec3(e*.25, 1., 0.)); f = vec3(sin(a), 0., -cos(a)); p = turnX(p, iD.y); n = turnX(n, iD.y); f = turnX(f, iD.y); p += vec3(0., .052, -.385); }
  else if (part < 3.5){ p.xy *= B.y; if (sp == 2) p.x *= .8; if (sp == 6) p.y -= .05*aP.y*aP.y; p.y += (aP.z > .5 ? -1. : .35)*iB.z*.30*aP.y*B.x; p = vec3(p.x, p.y + .040, .545 + p.z*B.x); }
  else if (part > 4.5){ if (iB.y < .01) p = vec3(position.x*.6, -.12, 0.); else p.y = mix(-.15, p.y, iB.y); if (sp == 3 || sp == 4) p.y = max(p.y, -.26); p = turnX(p - vec3(0., -.13, .02), -iD.z) + vec3(0., -.13, .02); n = turnX(n, -iD.z); }
  // the head turns on its neck; everything ahead of the shoulders follows
  float w = part < .5 ? smoothstep(.60, .80, aP.y) : (part > 2.5 && part < 4.5) ? 1. : 0.;
  if (w > 0.){ float hy = iA.y*w, hp = iA.z*w, hr = iD.w*w; vec3 pv = vec3(0., .02, .245), q = p - pv; float cy = cos(hy), sy = sin(hy), cp = cos(hp), s2 = sin(hp), cr = cos(hr), sr = sin(hr); q.xy = mat2(cr, sr, -sr, cr)*q.xy; n.xy = mat2(cr, sr, -sr, cr)*n.xy; q.yz = mat2(cp, s2, -s2, cp)*q.yz; n.yz = mat2(cp, s2, -s2, cp)*n.yz; q.xz = mat2(cy, -sy, sy, cy)*q.xz; n.xz = mat2(cy, -sy, sy, cy)*n.xz; p = q + pv; }
  vL = position; vA = vec4(aP.xyz, ghost); vI = vec4(float(sp), iB.w, open, iB.z); vP = iPos.xyz + rotq(iQ, p)*iPos.w; vN = rotq(iQ, n); vF = rotq(iQ, f); gl_Position = uVP*vec4(vP, 1.);
}`;
const BIRD_FS = COMMON + LIGHT + /* glsl */`
in vec3 vP; in vec3 vN; in vec3 vL; in vec4 vA; flat in vec4 vI; in vec3 vF; out vec4 o;
float S(float a, float b, float x){ return smoothstep(a, b, x); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
// overlapping contour feathers: returns tone, edge
vec2 scales(vec2 u){ vec2 c = floor(u); c.x += .5*mod(c.y, 2.); float best = 9., id = 0.; for (int j = 0; j <= 1; j++) for (int i = -1; i <= 1; i++){ float ry = floor(u.y) + float(j); vec2 k = vec2(floor(u.x - .5*mod(ry, 2.)) + float(i) + .5 + .5*mod(ry, 2.), ry); vec2 d = u - k; d.y *= .62; float l = length(d); if (d.y > -.1 && l < best){ best = l; id = h21(k); } } return vec2(id, S(.35, .62, best)); }
void main(){
  int sp = int(vI.x + .5); float part = floor(vA.x + .5); vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN); bool under = part > .5 && part < 2.5 && dot(N, V) < 0.; if (under) N = -N; vec3 al = vec3(.1); float rough = .72, sp2 = .25, trn = 0., fine = S(6., 1.2, dist);
  vec3 q = vL; float ax = abs(q.x), s = vA.y;
  if (part < .5){
    float bel = S(.03, -.09, q.y - (s > .7 ? .02 : 0.)), back = 1. - bel, head = S(.70, .74, s); vec3 bk, by; float eyeD = length(vec2(q.y - .078, q.z - .425));
    if (sp == 0){ bk = vec3(.128,.096,.056); by = vec3(.50,.47,.40); float f = S(.52, .60, s)*S(.125, .075, q.y - .02*S(.8,.95,s))*S(.74 , .70, s*.0 + ax*3.2 + (s < .72 ? (q.y + .10)*2.2 : 0.)); al = mix(bk, by, bel*S(.62,.50,s)); al = mix(al, vec3(.30,.31,.31), S(.50,.56,s)*S(.2,.1,abs(q.y - .02))*(1. - f)*.7); al = mix(al, vec3(.60,.185,.030), f); if (s > .86) al = mix(al, vec3(.58,.18,.03), S(.135, .11, q.y)*.95); }
    else if (sp == 1){ bk = vec3(.120,.145,.052); by = vec3(.62,.52,.075); al = mix(bk, by, bel); float st = S(.050, .030, ax - .012*S(.5,.7,s))*bel*S(.08,.2,s); al = mix(al, vec3(.012,.014,.020), st); vec3 cap = vec3(.012,.015,.026); al = mix(al, vec3(.55,.55,.42), S(.70,.73,s)*S(.78,.745,s)*S(.10,.13,q.y)*.5); al = mix(al, cap, S(.735, .755, s)); float ck = length(vec2((q.y - .030)*1.15, q.z - .355)); al = mix(al, vec3(.80,.80,.78), S(.088, .074, ck)*S(.06,.08,ax)); al = mix(al, cap, S(.70,.73,s)*S(-.03,-.06,q.y)*S(.10,.02,ax*.6)); }
    else if (sp == 2){ al = mix(vec3(.013,.013,.014), vec3(.020,.018,.017), bel); al = mix(al, vec3(.62,.25,.018), S(.036,.031,eyeD)*S(.05,.1,ax)); rough = .55; sp2 = .5; }
    else if (sp == 3){ bk = vec3(.125,.172,.235); by = vec3(.62,.44,.25); al = mix(bk, by, bel); al = mix(al, vec3(.40,.135,.045), bel*S(.42,.22,s)*S(.05,.12,ax)); al = mix(al, vec3(.78,.76,.70), S(.76,.80,s)*S(.055,.02,q.y)); float ln = abs(q.y - (.078 - (.425 - q.z)*.16)); al = mix(al, vec3(.012), S(.026,.018,ln)*S(.64,.70,s)*S(.05,.08,ax)); }
    else if (sp == 4){ bk = vec3(.014,.014,.018); by = vec3(.64,.58,.46); al = mix(bk, by, bel*S(.1,.2,s)); al = mix(al, vec3(.55,.022,.018), S(.24,.15,s)*S(.05,-.0,q.y)); float hd = S(.74,.77,s); al = mix(al, mix(vec3(.70,.66,.56), bk, S(.115,.135,q.y)), hd); al = mix(al, bk, S(.024,.016,abs(q.y - (.0 + (.40 - q.z)*.25)))*S(.62,.68,s)*S(.96,.93,s)*S(.04,.07,ax)); al = mix(al, vec3(.52,.02,.018), S(.70,.73,s)*S(.80,.77,s)*S(.115,.14,q.y)); }
    else if (sp == 5){ bk = vec3(.150,.078,.045); by = vec3(.50,.235,.150); al = mix(bk, by, bel); al = mix(al, vec3(.70,.64,.58), bel*S(.36,.2,s)); al = mix(al, vec3(.145,.18,.06), back*S(.22,.12,s)); al = mix(al, mix(vec3(.46,.205,.125), vec3(.20,.255,.34), S(.085,.115,q.y + (s < .8 ? .035 : 0.))), S(.70,.75,s)); al = mix(al, vec3(.02), S(.965,.985,s)*S(.05,.07,q.y)); }
    else { al = mix(vec3(.17,.085,.045), vec3(.34,.135,.055), bel); al = mix(al, vec3(.50,.47,.42), S(.72,.80,s)); al *= .75 + .4*S(.3,.7,texture(tNoise, vL*vec3(9.,3.,2.)).r); }
    // feather texture, finer on the head
    vec2 sc = scales(vec2(vA.z*mix(64., 44., head), -q.z*mix(30., 52., head) + 40.)); float br = texture(tNoise, vec3(vA.z*9., q.z*1.1 + q.y*.6, .3)).r*.6 + texture(tNoise, vec3(vA.z*21., q.z*2.3, .7)).g*.4, ro = texture(tNoise, vec3(vA.z*3.2, q.z*3.1, .5)).b; al *= mix(1., (.70 + .62*br)*(.86 + .28*ro)*mix(.97, 1.03, sc.x), fine); N = normalize(N + vec3(br - .5, 0., ro - .5)*.38*fine);
    al *= mix(.55, 1., S(.030, .046, eyeD) + S(.09,.05,ax)); // soft shadow round the eye
  } else if (part < 1.5){
    if (vI.z > .5 && floor(rnd1()*3.) != floor(vA.w + .5)) discard;   // each exposure covers a third of the pixels: together, the blur of a beating wing
    float u = vA.y, c = vA.z, open = vI.z, outer = S(.40,.52,u), nf = mix(9., 10., outer), pf = mix(c*4. + u*3., c*7., outer); // rows of coverts, then long flight feathers
    float shaft = fract(outer > .5 ? c*6.5 + u*1.4 : u*15. + c*1.5), cov = S(.52,.44,c)*(1. - outer*.55), tipcut = open*S(.42,1.,u)*.55; if (open > .5 && c > .86 + .14*sin(shaft*3.14) - (u > .55 ? (1.-shaft)*.32*S(.55,.9,u) : 0.)) discard;
    vec3 fl = vec3(.055,.045,.035), cv = vec3(.12,.095,.06), ed = vec3(.20,.16,.10); float bar = 0.;
    if (sp == 0){ fl = vec3(.075,.058,.036); cv = vec3(.118,.088,.052); ed = vec3(.15,.115,.068); }
    else if (sp == 1){ fl = vec3(.035,.042,.055); cv = vec3(.115,.16,.21); ed = vec3(.22,.29,.34); bar = S(.42,.45,c)*S(.52,.49,c)*S(.55,.4,u); }
    else if (sp == 2){ fl = vec3(.016,.015,.014); cv = vec3(.013); ed = vec3(.025); sp2 = .5; rough = .5; }
    else if (sp == 3){ fl = vec3(.045,.055,.07); cv = vec3(.120,.165,.225); ed = vec3(.14,.18,.23); }
    else if (sp == 4){ fl = vec3(.014,.014,.017); cv = vec3(.014,.014,.018); ed = fl; bar = max(S(.10,.14,c)*S(.52,.46,c)*S(.36,.30,u), S(.5,.62,sin(u*46.)*.5 + .5)*S(.55,.62,c)*S(.3,.4,shaft)); }
    else if (sp == 5){ fl = vec3(.022,.020,.020); cv = vec3(.045,.04,.04); ed = vec3(.30,.27,.12); bar = max(S(.06,.10,c)*S(.30,.24,c)*S(.36,.28,u), S(.44,.47,c)*S(.55,.52,c)*S(.6,.45,u)*.9); }
    else { fl = mix(vec3(.10,.055,.035), vec3(.02), S(.62,.80,u)); cv = vec3(.24,.105,.05); ed = vec3(.14,.075,.04); if (under) bar = S(.52,.60,u)*S(.80,.70,u)*S(.30,.42,c)*.9; }
    al = mix(fl, cv, cov); float e = S(.40,.50,abs(shaft - .5)); al = mix(al, ed, e*(1. - cov)*.65*mix(1., fine, .5)); al *= mix(1., .72 + .5*shaft, fine*(1. - cov)); if (cov > .3){ vec2 sc = scales(vec2(u*20., -c*13. + 20.)); al *= mix(1., mix(.9,1.06,sc.x)*mix(1.,.86,sc.y)*(.75 + .5*texture(tNoise, vec3(c*4.5, u*1.7, .2)).r), fine); } al = mix(al, vec3(.80,.79,.74), bar); if (under){ al = mix(al, vec3(dot(al, vec3(.33)))*1.6 + .03, sp == 6 ? .25 : .45); } trn = open*.55; if (open < .5) al *= mix(.55, 1., S(0., .10, 1. - c) );
  } else if (part < 2.5){
    float t = vA.y, e = vA.z, fe = fract((e*.5 + .5)*5.999), sd = S(.42,.5,abs(fe - .5)); if (t > .985 - .05*abs(fe - .5)*2.) discard; vec3 b = sp == 0 ? vec3(.12,.075,.042) : sp == 1 ? vec3(.10,.14,.185) : sp == 2 ? vec3(.012) : sp == 3 ? mix(vec3(.12,.165,.225), vec3(.02), S(.3,.5,abs(e))) : sp == 4 ? vec3(.014) : sp == 5 ? vec3(.030,.028,.03) : vec3(.36,.15,.06); al = b*(.8 + .35*fe)*mix(1., .7, sd*fine); if (sp == 1 || sp == 5) al = mix(al, vec3(.75), S(.80,.86,abs(e))*(sp == 5 ? 1. : .7)); if (sp == 3) al = mix(al, vec3(.7), S(.62,.7,abs(e))*S(.55,.65,t)*S(.9,.8,t)); if (sp == 4) al = mix(al, vec3(.7), S(.62,.7,abs(e))*step(.5, fract(t*4.))); if (under) al = al*1.1 + .015; trn = .35;
  } else if (part < 3.5){ al = sp == 2 ? vec3(.68,.30,.022) : sp == 5 ? vec3(.17,.20,.25) : sp == 6 ? mix(vec3(.62,.42,.05), vec3(.03), S(.45,.7,vA.y)) : vec3(.030,.028,.030); rough = .34; sp2 = .9; }
  else if (part < 4.5){ al = sp == 6 ? mix(vec3(.02), vec3(.55,.42,.14), S(.012,.015,length(vec2(q.y - .078, q.z - .425)))) : vec3(.010,.006,.004); rough = .09; sp2 = 1.; }
  else { al = sp == 2 ? vec3(.10,.065,.04) : sp == 1 || sp == 4 ? vec3(.12,.13,.15) : vec3(.19,.115,.085); rough = .55; al *= .8 + .4*step(.5, fract(vL.y*46.)); }
  Surf u; u.P = vP; u.V = V; u.N = N; u.albedo = al; u.trans = al*trn; u.rough = rough; u.ao = part > .5 && part < 1.5 ? 1. : mix(.72, 1., S(-.7, .3, N.y)); u.spec = sp2; vec4 k = shade(u, rnd1());
  if (part > 3.5 && part < 4.5){ vec3 R = reflect(-V, N); k.rgb += vec3(1.)*S(.80,.93,dot(R, normalize(vec3(uSun.x, uSun.y + .7, uSun.z))))*dot(giAt(vP + vec3(0.,.5,0.), vec3(0.,1.,0.)), vec3(.33))*1.6; } // a spark of sky in the eye
  o = vec4(k.rgb, 2. + k.a);
}`;

// ---- habits ---------------------------------------------------------------------------------------------------------
// Numbers come from field studies where there are any. Escape distances: Morelli et al. (People and Nature) for walking
// people (robin 6.2 m, great tit 5.7, blackbird 5.9, nuthatch 5.5, chaffinch 7, woodpecker 11.1), cut here to about a
// third, and further for the bold robin, because a squirrel is small and a neighbour. That cut is a guess. Take-off near 2.8 m/s, nearly all of it from the
// legs (great tits; finches). Chaffinches beat about 18 times a second between closed-wing bounds (Pennycuick).
//   flee: distance at which it leaves; alarm calls and staring begin at 1.55 times that
//   hz, up, rest: beats per second, seconds of flapping, seconds of closed-wing bound; pace: cruising speed among trees
const KIND = [
  { name: 'robin', voice: 'robin', size: .088, lean: .72, low: [.05, 3.2], near: [2.8, 8], ground: .3, flee: 1.5, hz: 18, up: .36, rest: .14, pace: 6 },
  { name: 'great tit', voice: 'greattit', size: .090, lean: .55, low: [1.5, 16], near: [3.2, 13], ground: 0, flee: 1.8, hz: 20, up: .30, rest: .17, pace: 6.2, flock: true },
  { name: 'blackbird', voice: 'blackbird', size: .158, lean: .42, low: [.05, 12], near: [4.2, 15], ground: .5, flee: 2.4, hz: 11, up: .8, rest: .08, pace: 7.6 },
  { name: 'nuthatch', voice: 'nuthatch', size: .094, lean: 0, low: [2, 16], near: [3.4, 13], cling: true, flee: 1.9, hz: 17, up: .30, rest: .2, pace: 6.4 },
  { name: 'woodpecker', voice: 'drum', size: .150, lean: 0, low: [4, 15], near: [6.3, 20], cling: true, flee: 3.8, hz: 12, up: .40, rest: .42, pace: 7.4 },
  { name: 'chaffinch', voice: 'chaffinch', size: .096, lean: .55, low: [.05, 14], near: [4.2, 15], ground: .3, flee: 2.4, hz: 18.2, up: .38, rest: .22, pace: 7 },
  { name: 'kite', size: .40, kite: true },
];
const CAST = [0, 0, 1, 1, 1, 2, 2, 3, 4, 5, 5, 6], ALERT = 1.55, CELL = 4, NONE = [0, 0, 0];
const ease = (dt, k) => 1 - Math.exp(-dt * k), flat = (v) => norm([v[0], 0, v[2]]), upright = (n) => norm(sub(UP, mul(n, n[1])));

export class Birds {
  constructor(R, F, field, S) {
    this.f = field; this.S = S; this.R = R; this.F = F; const r = this.rnd = rng(4242), n = CAST.length, g = birdGeometry(), G = new THREE.InstancedBufferGeometry(); this.stats = { fled: 0, flights: 0 };
    const set = (k, a, w) => G.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), w)); set('position', g.p, 3); set('normal', g.n, 3); set('aP', g.a, 4); G.setIndex(g.ix);
    this.at = {}; for (const k of ['iPos', 'iQ', 'iA', 'iB', 'iC', 'iD']) { const a = this.at[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); } G.instanceCount = n;
    this.mesh = new THREE.Mesh(G, R.mat(BIRD_VS, BIRD_FS, { side: 2 })); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; R.scene.add(this.mesh);
    this.places(F);
    this.b = CAST.map((k, i) => { const K = KIND[k]; return { k, K, i, seed: r(), st: 'perch', t: r() * 5, stay: 6 + r() * 20, p: [0, 20, 0], c: [0, 20, 0], v: [0, 0, 1], q: [0, 0, 0, 1], X: [1, 0, 0], Y: UP, Z: [0, 0, 1], scale: K.size * r.r(.95, 1.05), hy: 0, hp: 0, hr: 0, hyT: 0, hpT: 0, hrT: 0, look: 0, next: r.r(.5, 3), act: null, actT: 0, open: 0, ph: r() * 9, amp: 0, lift: 0, sweep: 0, fan: .05, tail: 0, tailK: 0, leg: 1, legF: 0, gape: 0, fluff: 0, crouch: 0, lean: K.lean, wary: 1, dist: 99, close: 0, hop: 1 }; });
    this.b[0].first = true; this.ready = false;
  }

  // Another hour or season: they have moved on meanwhile. At night they roost out of sight; bare twigs hide them less.
  season(M) {
    const Y = M.year, s = M.light.sunHeight; this.night = s < -7; this.mesh.visible = !this.night; this.grounded = s < 6; this.damp = 0; this.thick = this.R.kinds.map(k => { const l = Y.leaf[k.name]; return l ? .10 + .9 * l.keep * l.size : k.name == 'fern' ? Y.fern.size * Y.fern.keep : 1; }); this.ready = false; this.alone = 0; for (const b of this.b) b.sight = -99;
  }
  // The hour moves on and the weather turns: the kite wants warm air and a clear sky, the others go to roost when it is dark.
  hour(M) { const s = M.light.sunHeight, W = M.weather, was = this.night; this.night = s < -7; this.mesh.visible = !this.night; this.grounded = s < 6 || W.cover > .6 || W.veil > .3; this.damp = Math.max(W.rain, W.flakes * .6); if (was && !this.night) { this.ready = false; for (const b of this.b) b.sight = -99; } }
  // ---- places to go: slim, fairly level branches to stand on, trunks to cling to, both sorted into squares of the map
  places(F) {
    const seats = this.seats = new Map(), trunks = this.trunks = new Map(), key = (p) => Math.floor(p[0] / CELL) + ',' + Math.floor(p[2] / CELL), put = (M, p, v) => { const k = key(p); if (!M.has(k)) M.set(k, []); M.get(k).push(v); };
    const take = (b, X) => {
      const P = b.pts, s = X ? X.s : 1, go = (p) => X ? X.fwd(p) : p, step = X ? 4 : 2;
      if (b.level == 0) for (let i = 6; i < P.length - 4; i += 5) { if (P[i][3] * s > .07) { const p = go(P[i]); put(trunks, p, [p, norm(sub(go(P[i + 1]), p)), P[i][3] * s]); } }
      if (b.level == 1 || b.level == 2) for (let i = 1; i < P.length - 1; i += step) { const r = P[i][3] * s; if (r < .004 || r > .036) continue; const p = go(P[i]), d = norm(sub(go(P[i + 1]), go(P[i - 1]))); if (Math.abs(d[1]) < .5) put(seats, p, [p, d, r, b.level == 1 && F.trees[b.tree].key == 'perch']); }
    };
    const by = new Map(); for (const b of F.branches) { const t = F.trees[b.tree]; if (!b.solid || !t || t.key == 'sticks') continue; take(b, null); if (!by.has(b.tree)) by.set(b.tree, []); by.get(b.tree).push(b); }
    // the backs of the fallen trunks, where a robin or a blackbird likes to stand and look about
    for (const b of F.branches) if (b.level == 0 && ['log', 'pier'].includes(F.trees[b.tree].key)) for (let i = 2; i < b.pts.length - 2; i++) { const q = b.pts[i], y = q[1] + .8, h = this.f.ray([q[0], y, q[2]], [0, -1, 0], 1.2); if (h > 0 && y - h > WATER + .28) put(seats, q, [q, norm(sub(b.pts[i + 1], b.pts[i - 1])), y - h - q[1]]); }
    for (const c of F.copies) if (c.s > .5) for (const b of by.get(c.proto)) take(b, c);
  }
  near(M, c, r0, r1, dir, wide) { const r = this.rnd, a = dir ? Math.atan2(dir[2], dir[0]) + (r() - .5) * wide : r() * TAU, l = r.r(r0, r1), L = M.get(Math.floor((c[0] + Math.cos(a) * l) / CELL) + ',' + Math.floor((c[2] + Math.sin(a) * l) / CELL)); return L ? L[r.i(L.length)] : null; }
  onGround(x, z) { const f = this.f; if (f.inland(x, z) < 1) return null; const y = f.ground(x, z); if (y < WATER + .12 || f.wood(x, y + .08, z) < .1) return null; const n = [0, 0, 0]; f.grad(x, y, z, .05, n); const a = this.rnd() * TAU; return { p: [x, y + .012, z], n, d: [Math.cos(a), 0, Math.sin(a)], r: 9, ground: true }; }
  onTrunk(L) { if (!L) return null; const [c, d, R] = L, a = this.rnd() * TAU, o = norm(cross(d, [Math.cos(a), .1, Math.sin(a)])), q = this.f.ray(mad(c, o, R + .35), mul(o, -1), .7); if (q < 0) return null; const p = mad(c, o, R + .35 - q), n = [0, 0, 0]; if (p[1] < Math.max(this.f.ground(p[0], p[2]), WATER) + .25) return null; this.f.grad(...p, .02, n); return { p, n, d, r: R, axis: c, cling: true }; }
  pliant(p) { this.f.wood(...p); return this.f.flexNear(); }   // how much the wind moves this perch
  onBranch(L) { if (!L) return null; const [c, d, R] = L, u = upright(d); return { p: mad(c, u, R), n: u, d, r: R }; }

  // How many leafy twigs and ferns stand between two points; wood in the way counts for many, and so does skimming the
  // forest floor, where clover, sedge and curled leaves stand higher than a bird.
  veil(a, b) {
    const D = sub(b, a), l = len(D), d = mul(D, 1 / l), T = this.R.tw, k = this.R.clumps; if (this.f.ray(a, d, l - .3, .15) >= 0) return 99; let n = 0; for (let k = 4; k < 20; k++) { const p = mad(a, D, k / 20); if (p[1] - this.f.ground(p[0], p[2]) < .10) n += .5; }
    for (const c of k) { const x = c.c[0] - a[0], y = c.c[1] - a[1], z = c.c[2] - a[2], t = clamp(x * d[0] + y * d[1] + z * d[2], 0, l); if (Math.hypot(x - d[0] * t, y - d[1] * t, z - d[2] * t) > c.R) continue; for (let i = c.s; i < c.s + c.n; i++) { const o = i * 12, r = T[o + 3] * .42, X = T[o] - a[0], Y = T[o + 1] - a[1], Z = T[o + 2] - a[2], u = X * d[0] + Y * d[1] + Z * d[2]; if (u > -r && u < l && Math.hypot(X - d[0] * u, Y - d[1] * u, Z - d[2] * u) < r) n += this.thick ? this.thick[c.kind] : 1; } }
    return n;
  }
  // The first robin sits where it will be seen: a few steps ahead, in the open, in the sun if there is any.
  debut(P) {
    const r = this.rnd, e = P.eye, h = flat(P.d || P.fwd), L = []; for (const M of this.seats.values()) for (const q of M) if (len(sub(q[0], e)) < 4.4) { const s = this.onBranch(q); s.best = q[3]; L.push(s); } for (let i = 0; i < 160; i++) { const a = Math.atan2(h[2], h[0]) + r.g() * .3, l = r.r(2.4, 3.5), s = this.onGround(e[0] + Math.cos(a) * l, e[2] + Math.sin(a) * l); if (s) { s.d = norm([-h[2], 0, h[0]]); L.push(s); } }
    let best = null, bs = -1e9; for (const s of L) { const D = sub(s.p, e), d = len(D), front = dot(flat(D), h); if (d < 2.4 || d > 4 || front < .9 || D[1] > 1.4) continue; const top = add(s.p, [0, .05, 0]), q = front * 6 - d * .5 + (s.ground ? 0 : 3) + (s.best ? 20 + D[1] * 12 : 0) - this.veil(e, top) * 3; if (q < bs) continue; const lit = q - Math.min(4, this.veil(top, mad(top, SUN, 26))) * 2; if (lit > bs) { bs = lit; best = s; } }
    return best;
  }
  // How tall it stands in the picture (as a share of the height), if it is in there with nothing much in front of it.
  seen(p, size, V, most = .5) {
    const D = sub(p, V.p), z = dot(D, V.f), t = Math.tan(V.fov / 2), asp = this.R.outW / this.R.outH, s = norm(cross(V.f, V.up)); const h = size * .85 / (z * t); if (z < .3 || h < .012 || Math.abs(dot(D, s)) > z * t * asp * .92 || Math.abs(dot(D, cross(s, V.f))) > z * t * .92) return 0;
    return this.veil(V.p, p) <= most ? h : 0;
  }
  // A wood full of birds can look empty when they are all small, brown and behind leaves. One bird is checked every few frames; after some
  // fifteen seconds without a clear view of any, one comes over to a perch in the open, as near as its kind ever dares.
  company(dt, P) {
    const L = this.b, V = P.view; this.alone = (this.alone || 0) + dt; this.look = (this.look || 0) + dt; if (this.look < .1 || !V) return; this.look = 0;
    const b = L[this.turn = ((this.turn || 0) + 1) % L.length]; const h = !b.K.kite && b.st == 'perch' && b.dist < 11 ? this.seen(b.c, b.scale, V) : 0; if (h) b.sight = this.time; if (h * Math.tan(V.fov / 2) > .025) { this.alone = 0; this.patience = this.rnd.r(9, 24); }
    if (this.alone < (this.patience || 12) || P.speed > 3.2 || P.air || P.swim) return; let best = null, m = 1e9;
    for (const o of L) if (!o.K.kite && o.st == 'perch' && o.t > 1.5 && o !== this.lately && !(o.fright > 0) && o.wary < 1.12) { const q = o.dist + (o.K.near[0] > 5 ? 8 : 0) + this.rnd() * 9; if (q < m) { m = q; best = o; } }
    if (best && this.leave(best, P, 'show')) { this.lately = best; best.guest = true; this.alone = -4; } else this.alone -= 1.2;   // no way through just now: try again shortly, with another
  }
  // Is there a bird to look at, somewhere near the middle of the view?
  watched(V) { return !this.night && this.b.some(b => { if (!(this.time - b.sight < 2.6) || b.st != 'perch') return false; const D = sub(b.c, V.p); return dot(D, V.f) > len(D) * .93; }); }
  // Choose somewhere to go and a way of getting there. Fleeing, that is away from the squirrel; otherwise it stays in the
  // squirrel's surroundings, but never within the distance at which it would be uneasy.
  pick(b, P, mode) {
    const r = this.rnd, K = b.K, f = this.f, e = P.eye, flee = mode == 'flee', L = [], away = flat(sub(b.c, e)), safe = K.flee * ALERT * b.wary + .4, lead = b.follow;
    for (let i = 0; i < (flee ? 40 : mode == 'show' ? 110 : 60); i++) {
      const show = mode == 'show', wide = show ? 1.5 : i < 24 ? 1.7 : 2.9, from = flee ? b.c : lead && !show ? lead : e, [r0, r1] = flee ? [6, 15] : show ? [safe, safe + 2.6] : lead ? [.8, 3.5] : K.near, dir = flee ? away : show ? P.d || P.fwd : null; let s;
      if (mode == 'ground' || (!flee && !lead && r() < (show ? K.ground * .5 : K.ground))) { const a = show ? Math.atan2((P.d || P.fwd)[2], (P.d || P.fwd)[0]) + (r() - .5) * 1.3 : r() * TAU, l = mode == 'ground' ? r.r(1.4, 3.8) : r.r(r0, r1), c = mode == 'ground' ? b.c : e; s = this.onGround(c[0] + Math.cos(a) * l, c[2] + Math.sin(a) * l); }
      else s = K.cling ? this.onTrunk(this.near(this.trunks, from, r0, r1, dir, wide)) : this.onBranch(this.near(this.seats, from, r0, r1, dir, wide));
      if (!s) continue; const D = sub(s.p, e), l = len(D), h = s.p[1] - f.ground(s.p[0], s.p[2]); if (l < safe || this.b.some(o => o !== b && len(sub(o.to?.p || o.p, s.p)) < .45)) continue;
      let q = r() * 3; if (h < K.low[0] - .05 || h > K.low[1]) q -= 3; if (show && !this.framed(s.p, P.view)) continue; if (show) q += 5 - Math.abs(l - safe - .5) * 2.2; q += flee ? Math.min(l, 15) * .22 + 1.5 * dot(norm(sub(s.p, b.c)), away) : dot(norm(D), P.d || P.fwd) * 1.2 - (show ? 0 : Math.abs(l - lerp(K.near[0], K.near[1], .35)) * .3); L.push([q, s]);
    }
    L.sort((x, y) => y[0] - x[0]); if (mode == 'show') { const T = []; for (const x of L.slice(0, 28)) { const v = this.veil(e, add(x[1].p, [0, b.scale * .5, 0])); if (v < 2) T.push([x[0] - v * 5, x[1]]); if (T.length > 7) break; } T.sort((x, y) => y[0] - x[0]); L.splice(0, L.length, ...T); } else if (!flee && mode != 'ground') { const T = L.slice(0, 5); for (const x of T) x[0] += 4 - Math.min(4, this.veil(e, x[1].p));   // where it can be seen, if there is a choice
      T.sort((x, y) => y[0] - x[0]); L.splice(0, T.length, ...T); }
    for (const [, s] of L.slice(0, flee ? 9 : 6)) { const w = this.plan(b, s, P, mode); if (w) return w; }
    // hemmed in by twigs: brush past the thin ones; and if even that fails, go, whatever is in the way
    if (flee && b.st == 'perch') for (let i = 0; i < 90; i++) { const push = i < 35 ? 1 : i < 70 ? 2 : 3, a = Math.atan2(away[2], away[0]) + r.g() * (1 + push * .4), l = r.r(3, 13), x = b.c[0] + Math.cos(a) * l, z = b.c[2] + Math.sin(a) * l, s = i % 3 == 2 ? this.onGround(x, z) : K.cling ? this.onTrunk(this.near(this.trunks, b.c, 2, 18)) : this.onBranch(this.near(this.seats, b.c, 2, 18)), w = s && len(sub(s.p, e)) > K.flee * 1.3 && this.plan(b, s, P, mode, push); if (w) return w; }
    return null;
  }
  framed(p, V) { const D = sub(p, V.p), z = dot(D, V.f), t = Math.tan(V.fov / 2) * .8, s = norm(cross(V.f, V.up)); return z > 0 && Math.abs(dot(D, s)) < z * t * this.R.outW / this.R.outH && Math.abs(dot(D, cross(s, V.f))) < z * t; }
  // A flight path: out along the push of the legs, in from a little below so that the last climb takes off the speed.
  plan(b, s, P, mode, push = 0) {
    const r = this.rnd, f = this.f, A = b.c, N = s.cling ? s.n : UP, B = mad(s.p, N, this.stand(b, s) * b.scale), D = sub(B, A), L = len(D); if (L < .5) return null; const h = flat(D), e = P.eye, d0 = len(sub(A, e)), moving = b.st == 'fly', flee = mode == 'flee';
    const steep = flee ? lerp(1.15, .55, smooth(1.5, 5, d0)) : r.r(.35, .8), dodge = flee && !moving && b.close > 2 ? (r() < .5 ? .55 : -.55) : 0,   // the nearer the threat the steeper the climb; a fast one is also sidestepped
      side = [-h[2], 0, h[0]], guard = Math.min(2.1, d0 - .02);
    for (let i = 0; i < 9; i++) {
      const j = i < 3 && dodge ? dodge : i ? r.g() * (.25 + i * .12) : 0, out = moving ? norm(b.v) : norm([h[0] * Math.cos(steep + i * .05) + side[0] * j, Math.sin(steep + i * .05), h[2] * Math.cos(steep + i * .05) + side[2] * j]);
      const inn = s.cling ? norm(add(mul(s.n, -.75), [0, .75, 0])) : norm([h[0] + side[0] * -j, s.ground ? -.32 : .42, h[2] + side[2] * -j]), a = clamp(L * .36, .2, moving ? 3.6 : 2.4), c = clamp(L * .33, .2, 1.7), C = [A, mad(A, out, a), add(mad(B, inn, -c), [0, r.r(-.1, .25) * Math.min(1, L * .2) * i * .5, 0]), B];
      let ok = true, S = 0, q = A, bend = null; for (let k = 1; k <= 30; k++) { const t = k / 30, p = this.curve(C, t); const D = sub(p, q), step = len(D), dir = mul(D, 1 / (step || 1)); if (moving && bend && k < 18 && Math.acos(clamp(dot(bend, dir), -1, 1)) / step * b.sp * b.sp > 60) { ok = false; break; } bend = dir; S += step; q = p; const l = len(sub(p, e)); if (l < guard - .001) { ok = false; break; } if (k > 2 && k < 28 && ((f.wood(...p) < (push ? .04 : .10) && push < 3 && (!push || f.near.r > (push > 1 ? .035 : .012))) || p[1] < Math.max(f.ground(p[0], p[2]) + .12, WATER + .2))) { ok = false; break; } }
      if (ok) return { s, C, L: S };
    }
    return null;
  }
  curve(C, t) { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [0, 1, 2].map(i => a * C[0][i] + b * C[1][i] + c * C[2][i] + d * C[3][i]); }
  // how fast the curve runs at t, to move along it at a chosen speed
  rate(C, t) { const u = 1 - t, a = 3 * u * u, b = 6 * u * t, c = 3 * t * t; return Math.hypot(...[0, 1, 2].map(i => a * (C[1][i] - C[0][i]) + b * (C[2][i] - C[1][i]) + c * (C[3][i] - C[2][i]))); }
  stand(b, s) { return s.cling ? .205 : .335; }

  // ---- taking off -------------------------------------------------------------------------------------------------
  leave(b, P, mode) {
    const w = this.pick(b, P, mode); b.follow = null; if (!w) { if (mode == 'flee') { b.retry = .12; } else b.stay = b.t + 2; return false; }
    b.st = 'crouch'; b.t = 0; b.way = w; b.to = w.s; b.flee = mode == 'flee'; b.T = b.flee ? .045 : this.rnd.r(.08, .13); b.act = null;
    if (b.flee) { this.stats.fled++; b.wary = 1.35; b.guest = false; b.alert = 0; this.S.alarm?.(b.k, b.c, b.dist); }
    // company: what one great tit does the others soon do too, and fright is catching
    for (const o of this.b) if (o !== b && o.st == 'perch' && !o.K.kite) { const l = len(sub(o.c, b.c)); if (b.flee && l < 5 && this.rnd() < .75) o.fright = this.rnd.r(.08, .5); else if (!b.flee && b.K.flock && o.k == b.k && l < 14 && !mode) { o.stay = o.t + this.rnd.r(.4, 2.2); o.follow = w.s.p; } }
    return true;
  }
  launch(b) { const w = b.way; b.st = 'fly'; b.t = 0; this.set(b); b.sp = b.flee ? 3.6 : 2.75; b.v = norm(sub(w.C[1], w.C[0])); b.ph = 0; this.stats.flights++; this.S.flutter?.(b.c, b.k == 2 || b.k == 4 ? 1.4 : 1, b.dist); }
  set(b) { b.s = b.u = b.up = b.cycle = b.wave = b.arc = 0; b.shy = NONE; }
  settle(b) {
    const s = b.at = b.to; b.to = b.way = null; b.st = 'perch'; b.t = 0; b.p = s.p; b.stay = this.rnd.r(...(b.k == 1 ? [4, 13] : s.ground ? [7, 24] : [9, 34])); if (b.guest) { b.guest = false; b.stay = this.rnd.r(12, 26); } b.act = null; b.next = this.rnd.r(.5, 1.4); b.hop = 1; b.hang = false; b.hk = 0; b.N = s.cling ? s.n : UP; b.dip = 1; b.shuffle = .28;
    if (s.cling) { b.dir = 1; b.face = upright(s.n); } else if (s.ground) b.face = flat(b.v); else { const f = flat(cross(s.d, UP)); b.side = dot(f, b.v) > 0 ? 1 : -1; }
    b.lean = Math.asin(clamp(b.Z[1], -1, 1)); if (b.k == 2) b.tailK = .9;
  }

  // ---- every frame ------------------------------------------------------------------------------------------------
  update(dt, P, time, sway) {
    if (this.night) return; const e = this.eye = P.eye, r = this.rnd; this.time = time; this.now = this.S.ctx?.currentTime || 0;
    if (!this.ready) { this.ready = true; for (const b of this.b) { if (b.K.kite) continue; b.c = e; b.v = [0, 0, 1]; b.st = 'none'; let s = null; for (let i = 0; i < 600 && !s; i++) { const [r0, q] = b.K.near, r1 = q * (1 + (i / 80 | 0) * .7); s = b.K.cling ? this.onTrunk(this.near(this.trunks, e, r0, r1)) : this.onBranch(this.near(this.seats, e, r0, r1)); if (s && len(sub(s.p, e)) < b.K.flee * ALERT + .4) s = null; } if (b.first) s = this.debut(P) || s; for (const L of this.seats.values()) { if (s) break; s = this.onBranch(L[0]); } b.to = s; b.p = s.p; b.c = mad(s.p, s.cling ? s.n : UP, this.stand(b, s) * b.scale); b.dist = len(sub(b.c, e)); this.settle(b); b.t = 2 + r() * 4; b.dip = 0; b.shuffle = 0; b.lean = b.K.lean; if (b.first) { b.stay = 45; if (s.ground) b.face = s.d; } } this.bind(); }
    const goal = P.goal ? P.goal.p : null;
    for (const b of this.b) {
      b.t += dt * (b.st == 'perch' && this.damp > 0 && !b.flee ? 1 - .6 * this.damp : 1); if (b.K.kite) { this.soar(b, dt, time); if (this.grounded) this.at.iPos.array[b.i * 4 + 3] = 0; continue; }
      const d = len(sub(b.c, e)); b.close += (clamp((b.dist - d) / dt, -9, 18) - b.close) * ease(dt, 14); b.dist = d; b.wary = Math.max(1, b.wary - dt * .009); if (b.retry > 0) b.retry -= dt;
      if (b.voice) { b.voice.at = b.c; b.singing = b.voice.until > this.now && b.st == 'perch'; b.gape += ((b.singing && b.k != 4 ? .5 + .5 * Math.sin(time * 23) : 0) - b.gape) * ease(dt, 30); }
      if (b.st == 'perch') this.perched(b, P, dt, sway, goal); if (b.st == 'crouch') this.crouched(b, dt, sway); if (b.st == 'fly') this.flying(b, P, dt);
    }
    this.company(dt, P); for (const k in this.at) this.at[k].needsUpdate = true;
  }

  // Is it time to go? Too near; or coming on so fast that it would be here within a second; or a leap aimed this way.
  scared(b, P, goal) {
    const fl = b.K.flee * b.wary, d = b.dist; if (b.fright > 0) { b.fright -= this.dt; if (b.fright <= 0) { b.fright = 0; return true; } } if (b.t < .12) return d < 1.3;
    return d < fl || (b.close > 1.2 && d / b.close < 1.05 && d < fl * 2.4) || (goal && len(sub(goal, b.c)) < Math.max(2.4, fl) && d < 11);
  }
  perched(b, P, dt, sway, goal) {
    const r = this.rnd, s = b.at, K = b.K, e = P.eye; this.dt = dt;
    if (!(b.retry > 0) && this.scared(b, P, goal) && this.leave(b, P, 'flee')) return;
    if (b.t > b.stay && !b.singing && !b.act && !(b.alert > 0)) { const m = b.plan; b.plan = null; if (this.leave(b, P, m)) return; }
    // uneasy: drop everything, stand tall, watch with one eye and then the other; sometimes that is enough and it calms down
    const uneasy = b.dist < K.flee * ALERT * b.wary; if (uneasy && !(b.alert > 0)) { b.alert = r.r(2.5, 5); b.act = null; b.eyeSide = r() < .5 ? 1 : -1; b.look = 0; b.next = r.r(.15, .5); if (r() < .5 && b.dist < 9 && (b.said || 0) < this.time) { b.said = this.time + 7; this.S.alarm?.(b.k, b.c, b.dist * 1.6); } } if (b.alert > 0) { b.alert -= dt * (uneasy ? .35 : 1); }
    const alert = b.alert > 0;
    this.gaze(b, dt, alert); this.busy(b, P, dt, alert); this.pose(b, dt, sway, alert);
  }
  // Heads move in quick jerks and are dead still in between.
  gaze(b, dt, alert) {
    const r = this.rnd; b.look -= dt; if (b.look > 0) return; b.look = r() < .35 ? r.r(.12, .28) : r.r(.3, alert ? .9 : 1.7); b.hrT = r() < .2 ? r.g() * .35 : 0;
    if (alert) { if (r() < .4) b.eyeSide = -b.eyeSide; const o = norm(sub(this.eye, b.c)); b.hyT = clamp(Math.atan2(dot(o, b.X), dot(o, b.Z)) + b.eyeSide * 1.05, -2, 2); b.hpT = clamp(o[1] * .5, -.3, .4); if (r() < .3) b.tailK = .5; }
    else { b.hyT = r.r(-1.25, 1.25); b.hpT = r.r(-.28, .3); if (r() < .12) b.tailK = .35; }
  }
  // Something to do: every species has its own way of spending a minute.
  busy(b, P, dt, alert) {
    const r = this.rnd, s = b.at, K = b.K; if (b.act) { b.actT -= dt; if (b.actT <= 0) { if (b.act == 'preen' && r() < .6 && b.more-- > 0) { b.actT = r.r(.5, 1.4); b.preen = [r() < .5 ? -1 : 1, r.r(1.2, 2.2), r.r(.3, 1.1)]; } else b.act = null; } }
    b.next -= dt; if (b.next > 0 || b.act || b.hop < 1 || b.t < .5) return;
    if (alert) { // clingers slip round to the far side of the trunk; the rest may sidle off
      if (s.cling) { const o = norm(sub(this.eye, b.c)); if (dot(o, s.n) > -.25) { const u = upright(s.n), sd = cross(u, s.n), w = dot(o, sd) > 0 ? -1 : 1; this.step(b, add(mul(sd, w * r.r(.05, .085)), mul(u, r.r(-.01, .03)))); b.next = r.r(.10, .22); return; } }
      else if (r() < .5 && !s.ground) { const o = sub(b.c, this.eye), w = dot(o, s.d) > 0 ? 1 : -1; this.step(b, mul(s.d, w * r.r(.05, .12))); } b.next = r.r(.4, 1.5); return;
    }
    const q = r(), go = (a, t) => { b.act = a; b.actT = b.act0 = t; }; if (b.singing) { b.next = .5; return; }
    if (s.cling) {
      const u = upright(s.n), sd = cross(s.n, u);
      if (b.k == 4) { if (q < .52) { this.step(b, add(mul(u, r.r(.04, .075)), mul(sd, r.g() * .02))); b.next = r.r(.22, .6); if (r() < .3) b.next += r.r(.6, 2); } else if (q < .86) { go('peck', r.r(.5, 1.6)); b.next = r.r(.3, 1.2); } else { go('look', r.r(.8, 2)); b.next = .3; } }
      else { if (r() < .16) b.dir = r() < .7 ? -1 : 1; if (q < .6) { this.step(b, add(mul(u, r.r(.03, .08) * b.dir), mul(sd, r.g() * .04))); b.next = r.r(.12, .45); if (r() < .3) b.next += r.r(.5, 1.8); } else if (q < .8) { go('peck', r.r(.4, 1.2)); b.next = r.r(.2, .8); } else { go('look', r.r(.6, 1.8)); b.next = .2; } }
    } else if (s.ground) {
      if (b.k == 2) { // run, stop, listen with the head tilted; then a stab, or leaves tossed aside
        if (b.runs > 0) { b.runs--; this.step(b, mul(b.face, r.r(.10, .14)), .085); b.next = .012; if (!b.runs) { go('listen', r.r(.8, 2)); b.next = 0; } } else if (b.heard) { b.heard = false; if (q < .38) go('tug', r.r(.7, 1.5)); else if (q < .72) go('toss', r.r(.5, 1.1)); b.next = r.r(.2, .9); } else { b.heard = true; b.runs = 3 + r.i(5); b.face = this.clear(b, norm(rot(b.face, UP, r.g() * 1.1)), .7); b.next = 0; }
      } else if (b.k == 5) { // finches walk, nodding with each short step
        if (b.runs > 0) { b.runs--; this.step(b, mul(b.face, r.r(.022, .034)), .10); b.next = .015; b.nod = 1; } else if (q < .6) { go('peck', r.r(.35, .9)); b.next = r.r(.05, .5); } else { b.runs = 3 + r.i(7); b.face = this.clear(b, norm(rot(b.face, UP, r.g() * .9)), .3); b.next = 0; }
      } else if (q < .45) { b.face = this.clear(b, norm(rot(b.face, UP, r.g() * .9)), .3); this.step(b, mul(b.face, r.r(.07, .16))); b.next = r.r(.12, .9); } else if (q < .75) { go('peck', r.r(.3, .5)); b.next = r.r(.3, 1.2); } else { b.bob = 1; b.next = r.r(.6, 1.8); }
    } else if (b.hang) { if (q < .6) { go('peck', r.r(.5, 1.6)); b.next = r.r(.1, .4); } else { b.hang = false; b.next = r.r(.5, 1.4); b.hop = 0; b.a0 = b.a1 = b.p; } }
    else {
      const quick = b.k == 1 ? .5 : 1; if (q < .34) { this.step(b, mul(s.d, (r() < .5 ? -1 : 1) * r.r(.05, .16))); if (r() < .35) b.side = -b.side; } else if (q < .46) go('bill', r.r(.7, 1.2)); else if (q < .60 && b.t > 3) { go('preen', r.r(.6, 1.4)); b.more = 2 + r.i(4); b.preen = [r() < .5 ? -1 : 1, r.r(1.2, 2.2), r.r(.3, 1.1)]; } else if (q < .66) go('rouse', 1.1);
      else if (b.k == 1 && s.r < .012 && q < .84) { b.hang = true; b.hop = 0; b.a0 = b.a1 = b.p; } else if (b.k == 0 && q < .80) b.bob = 1; else if (b.k == 0 && s.p[1] - this.f.ground(s.p[0], s.p[2]) < 3 && b.t > 2) { b.plan = 'ground'; b.stay = b.t; } else go('look', r.r(.5, 1.5)); b.next = r.r(.7, 3.6) * quick;
    }
  }
  clear(b, f, l) { for (let i = 0; i < 6; i++) { const q = mad(b.p, f, l), y = this.f.ground(q[0], q[2]); if (y > WATER + .1 && this.f.wood(q[0], y + .06, q[2]) > .08 && len(sub(q, this.eye)) > b.K.flee * 1.2) return f; f = norm(rot(f, UP, 1.1)); } return f; }
  // one hop, step or hitch, ending exactly on the bark or the ground
  step(b, v, T = .11) {
    const s = b.at, f = this.f, n = [0, 0, 0]; let q = add(b.p, v); if (s.ground) { q[1] = f.ground(q[0], q[2]) + .012; if (f.wood(q[0], q[1] + .05, q[2]) < .05 || q[1] < WATER + .08) { b.runs = 0; return; } }
    else { for (let i = 0; i < 4; i++) { const g = f.wood(...q); if (g > .12) return; f.grad(...q, s.cling ? .02 : .008, n); q = mad(q, n, -g); } if (!s.cling && n[1] < .5) return; if (s.cling && Math.abs(n[1]) > .75) { b.dir = -b.dir; return; } if (s.cling) s.n = norm(mix(s.n, n, .8)); }
    b.a0 = b.p; b.a1 = q; b.hop = 0; b.hopT = T;
  }
  pose(b, dt, sway, alert) {
    const s = b.at, K = b.K, T = this.time, a = b.act, u = a ? 1 - b.actT / b.act0 : 0; let base = b.p, lift = 0;
    if (b.hop < 1) { b.hop = Math.min(1, b.hop + dt / (b.hopT || .11)); base = b.p = mix(b.a0, b.a1, b.hop); lift = Math.sin(b.hop * Math.PI) * (s.cling ? .006 : (b.hopT || .11) < .1 ? .006 : b.k == 5 && s.ground ? .003 : .018); }
    const w = s.ground || s.cling ? NONE : sway(b.p, s.flex ??= this.pliant(s.p)); b.dip = Math.max(0, (b.dip || 0) - dt * 5); b.shuffle = Math.max(0, (b.shuffle || 0) - dt); b.bob = Math.max(0, (b.bob || 0) - dt * 4.5); b.nod = Math.max(0, (b.nod || 0) - dt * 9); b.tailK = Math.max(0, b.tailK - dt * (b.k == 2 ? .9 : 3.6));
    // what the activity does to the body: pitch down, head yaw, pitch and tilt, feathers
    let down = 0, hy = b.hyT, hp = b.hpT, hr = b.hrT, fl = 0, roll = 0, quick = 38;
    if (a == 'peck') { const k = b.k == 4 ? Math.max(0, Math.sin(b.actT * 47)) * (Math.sin(b.actT * 5) > -.3 ? 1 : 0) : s.cling || b.hang ? Math.max(0, Math.sin(b.actT * 24)) : Math.sin(Math.min(1, u * 1.15) * Math.PI); down = s.ground ? k : 0; hy = 0; hp = s.cling ? .45 * k - .1 : b.hang ? .7 * k - .2 : .35 * k; hr = 0; quick = 70; }
    else if (a == 'listen') { hy = b.eyeSide = b.eyeSide || 1; hy *= .35; hp = .35; hr = .55 * b.eyeSide; down = .18; }
    else if (a == 'tug') { const k = Math.sin(b.actT * 11); down = .85 - .30 * Math.max(0, k); hy = 0; hp = .4; quick = 60; }
    else if (a == 'toss') { down = .7; const k = Math.sin(b.actT * 17); hy = 1.0 * Math.sign(k) * Math.abs(k); hp = .3; quick = 60; }
    else if (a == 'bill') { down = s.ground ? .3 : .62; hy = .9 * Math.sin(b.actT * 19); hp = .55; hr = .5 * Math.sin(b.actT * 19); quick = 60; }
    else if (a == 'preen') { const [sd, y, p] = b.preen; hy = sd * y; hp = p + .10 * Math.sin(b.actT * 46) * (Math.sin(b.actT * 7) > -.2 ? 1 : 0); hr = sd * .5; fl = .5; quick = 22; }
    else if (a == 'rouse') { fl = .95 * smooth(0, .35, u) * smooth(1, .8, u); roll = u > .4 && u < .8 ? .20 * Math.sin(b.actT * 88) : 0; hr = roll * 1.5; }
    else if (a == 'look') { hp -= .1; }
    if (alert) fl = 0; b.fluff += (fl + (alert ? 0 : .06) - b.fluff) * ease(dt, 9); b.crouch += (0 - b.crouch) * ease(dt, 14);
    let X, Y, Z, N = UP, stand = this.stand(b, s) * (1 - .22 * Math.sin(b.dip * Math.PI) - .18 * (b.bob > 0 ? Math.sin(b.bob * Math.PI) : 0));
    b.hk = clamp((b.hk || 0) + (b.hang ? dt : -dt) / .17, 0, 1);   // tits swing under a twig and back up again
    if (s.cling || b.hk > 0) { N = b.hk > 0 ? rot(s.n, s.d, Math.PI * smooth(0, 1, b.hk) * b.side) : s.n; const f = b.hk > 0 ? mul(s.d, b.side) : mul(upright(s.n), b.dir || 1); Z = norm(sub(f, mul(N, dot(f, N)))); X = norm(cross(N, Z)); if (s.cling) Z = norm(mad(Z, N, b.k == 4 ? .17 : .10)); Y = cross(Z, X); if (s.cling) {   // propped on the tail, chest held off the bark
        hp += b.dir < 0 ? -.75 : -.30; hy *= .75; } }
    else {
      const f = s.ground ? b.face : flat(cross(s.d, UP)).map(x => x * b.side), want = K.lean * (s.ground ? .72 : 1) + (alert ? .20 : 0) + (b.singing ? .12 : 0) - down * (s.ground ? 1.0 : .9) - (b.bob > 0 ? .45 * Math.sin(b.bob * Math.PI) : 0) - .05 * b.tailK; b.lean += (want - b.lean) * ease(dt, a == 'tug' || a == 'peck' ? 26 : 13); const g = norm(sub(f, mul(s.ground ? s.n : UP, dot(f, s.ground ? s.n : UP)))); Z = norm(add(mul(g, Math.cos(b.lean)), mul(UP, Math.sin(b.lean)))); X = norm(cross(s.ground ? s.n : UP, Z)); Y = cross(Z, X); hp += Math.max(b.lean, -.2) * .92 + (b.nod > 0 ? .16 * Math.sin(b.nod * Math.PI) : 0); if (alert) stand *= 1.06;
    }
    if (roll) { X = norm(rot(X, Z, roll)); Y = cross(Z, X); }
    const k = ease(dt, quick); b.hy += (hy - b.hy) * k; b.hp += (hp - b.hp) * k; b.hr += (hr - b.hr) * k; if (b.singing && b.k == 4) b.hp += Math.max(0, Math.sin(T * 118)) * .25;
    // folding the wings, and the little shrug that puts them in place
    const shrug = b.shuffle > 0 && b.shuffle < .16 ? .16 : b.tailK > .45 && b.k == 0 ? .10 : 0; b.open += (shrug - b.open) * ease(dt, 24); b.amp *= Math.exp(-dt * 20); b.lift += (.1 - b.lift) * ease(dt, 10); b.leg += (1 - b.leg) * ease(dt, 22); b.legF *= Math.exp(-dt * 14); b.sweep *= Math.exp(-dt * 12);
    b.fan += ((b.k == 4 ? .16 : .045) + (a == 'rouse' ? .3 : 0) + b.tailK * .12 - b.fan) * ease(dt, 12); b.tail += ((b.k == 4 && s.cling ? -.20 : 0) + b.tailK * (b.k == 2 ? .55 : .6) - (b.k == 5 ? .05 : 0) - b.tail) * ease(dt, 30);
    b.N = N; b.c = add(mad(base, N, stand * b.scale + lift), w); this.write(b, X, Y, Z, dt, 22);
  }
  // Legs bend, the body leans into the way out.
  crouched(b, dt, sway) {
    const s = b.at, k = clamp(b.t / b.T, 0, 1), out = norm(sub(b.way.C[1], b.way.C[0])), N = b.N; b.crouch = Math.sin(k * 1.9); const h = s.cling ? out : norm([out[0], out[1] * .8, out[2]]), Z = norm(mix(b.Z, h, ease(dt, 26))), X = norm(cross(s.cling ? s.n : UP, Z)), Y = cross(Z, X), kk = ease(dt, 40);
    b.hy += (0 - b.hy) * kk; b.hp += (.35 - b.hp) * kk; b.hr *= 1 - kk; b.open += (k > .55 ? 1 : 0) * dt * 16; b.open = Math.min(1, b.open); b.lift += (1.0 - b.lift) * ease(dt, 30); b.leg = 1 - .4 * b.crouch; b.fluff *= 1 - kk; const w = s.ground || s.cling ? NONE : sway(b.p, s.flex ??= this.pliant(s.p));
    b.c = add(add(b.p, w), mul(N, this.stand(b, s) * b.scale * (1 - .28 * b.crouch))); this.write(b, X, Y, Z, dt, 40); if (b.t >= b.T) { b.way.C[0] = b.c; this.launch(b); }
  }
  flying(b, P, dt) {
    const K = b.K, r = this.rnd; let w = b.way; const e = P.eye;
    // the place it was heading for is no longer a good idea
    if (w.L - b.s > 1.2 && b.t > .25 && !(b.retry > 0) && len(sub(P.goal ? P.goal.p : e, b.to.p)) < K.flee * 1.25) { b.retry = .15; const n = this.pick(b, P, 'flee'); if (n) { w = b.way = n; b.to = n.s; this.set(b); } }
    const rem = w.L - b.s, pace = K.pace * (b.flee ? 1.2 : 1), dec = 7.5, vt = Math.min(pace, Math.sqrt(1.25 * 1.25 + 2 * dec * Math.max(0, rem - .04))); b.sp += clamp(vt - b.sp, -dec * 1.5 * dt, (b.flee ? 11 : 5) * dt); b.s += b.sp * dt; for (let i = 0; i < 3; i++) b.u = Math.min(1, b.u + b.sp * dt / 3 / Math.max(.05, this.rate(w.C, b.u))); const last = b.c;
    let p = this.curve(w.C, b.u);
    // bounding: beats, then wings shut and a ballistic arc, the two joined without a kink
    const small = K.rest > .1; b.cycle += dt; if (!b.up || b.cycle > b.up + b.rest) { b.cycle = b.up ? 0 : b.cycle; b.up = K.up * r.r(.75, 1.3); b.rest = K.rest * r.r(.75, 1.25); b.arc = smooth(.35, .8, b.t) * smooth(1.3, 2.6, rem); } const bound = b.arc > .5 && b.cycle > b.up && rem > 1, g = 9.8, q = b.cycle, hop = q < b.up ? -g * b.rest / 2 * q * (1 - q / b.up) : g / 2 * (q - b.up) * (b.rest - (q - b.up)); b.wave = lerp(b.wave, hop * b.arc, ease(dt, 30));
    p = add(p, [0, b.wave * .8 * smooth(.1, 1.3, rem) * smooth(0, 1, b.s), 0]);
    { const o = sub(p, e), l = len(o), k = clamp((2.1 - l) / 1.3, 0, 1) * smooth(.1, 1, rem); b.shy = mix(b.shy || NONE, mul(o, k * .9 / (l || 1)), ease(dt, 5)); p = add(p, b.shy); }   // swerves if we turn up beside its path
    const v = mul(sub(p, last), 1 / dt), l = len(v), dir = l > .05 ? mul(v, 1 / l) : b.v, was = b.v; b.v = norm(mix(b.v, dir, ease(dt, 22))); b.c = p;
    // attitude: steep out of the legs' push, level in cruise, reared up with tail and wings as brakes at the end
    const start = smooth(.42, .05, b.t), flare = smooth(b.to.cling ? 1.0 : .8, .10, rem) * (b.to.ground ? .75 : 1), h = flat(b.v), climb = Math.asin(clamp(b.v[1], -1, 1)), pitch = clamp(climb * .75 + .10 + start * .42 + flare * 1.05, -.6, 1.45), turn = cross(was, b.v)[1] / Math.max(dt, .001) * l / g; b.bank = lerp(b.bank || 0, clamp(turn, -1, 1), ease(dt, 10)); let hz = K.hz * (1 + .12 * start + .08 * flare);
    let Z = norm(add(mul(h, Math.cos(pitch)), mul(UP, Math.sin(pitch)))), X = norm(cross(UP, h)); if (b.to.cling && flare > 0) { const u = upright(b.to.n), t = flare * flare; Z = norm(mix(Z, u, t)); X = norm(cross(mix(UP, b.to.n, t), Z)); } X = norm(rot(X, Z, b.bank)); X = norm(sub(X, mul(Z, dot(X, Z)))); const Y = cross(Z, X);
    b.ph += dt * hz * TAU; b.open += ((bound ? 0 : 1) - b.open) * ease(dt, bound ? 34 : 60); b.amp += ((bound ? 0 : .72 + .42 * Math.max(start, flare)) - b.amp) * ease(dt, 30); b.lift += (.14 + .12 * flare - b.lift) * ease(dt, 16); b.sweep += (.05 - .28 * flare - b.sweep) * ease(dt, 16); b.fan += (.16 + .5 * Math.max(flare, start * .6) - b.fan) * ease(dt, 18); b.tail += (-.42 * flare + .05 - b.tail) * ease(dt, 16);
    b.leg += ((b.t < .09 || rem < .75 ? 1 : 0) - b.leg) * ease(dt, 18); b.legF += ((rem < .75 ? .95 : b.t < .12 ? -.7 : -.3) - b.legF) * ease(dt, 18); const k = ease(dt, 14); b.hy += (0 - b.hy) * k; b.hr += (-b.bank * .8 - b.hr) * k; b.hp += (pitch * .85 - b.hp) * k; b.gape *= 1 - k; b.fluff *= 1 - k; this.write(b, X, Y, Z, dt, 26);
    if (b.u >= .9995) { b.up = 0; this.settle(b); }
  }
  // The red kite: long level circles far above the crowns, tail steering, hardly ever a wingbeat.
  soar(b, dt, time) {
    const a = time * .115 + b.seed * 6, R = 42 + 9 * Math.sin(time * .021), c = [8 * Math.sin(time * .013), 0, 8 * Math.cos(time * .017)]; b.c = [c[0] + Math.cos(a) * R, 58 + 5 * Math.sin(time * .05), c[2] + Math.sin(a) * R]; const Z = norm([-Math.sin(a), .02, Math.cos(a)]); let Y = norm(add(UP, [-Math.cos(a) * .32, 0, -Math.sin(a) * .32])); const X = norm(cross(Y, Z)); Y = cross(Z, X);
    b.open = 1; const beat = smooth(.86, .97, Math.sin(time * .31 + b.seed)); b.ph = time * 9; b.amp = beat * .42; b.lift = .10 + .03 * Math.sin(time * .7); b.sweep = .06; b.leg = 0; b.fan = .34 + .08 * Math.sin(time * .5); b.tail = 0; b.hy = .3 * Math.sin(time * .4); b.hp = .25; this.write(b, X, Y, Z, dt, 60);
  }
  write(b, X, Y, Z, dt, k) {
    const q = quatFromBasis(X, Y, Z), i = b.i * 4, A = this.at; if (dot(q, b.q) + q[3] * b.q[3] < 0) for (let j = 0; j < 4; j++) q[j] = -q[j]; const e = ease(dt, k); b.q = b.q.map((x, j) => lerp(x, q[j], e)); const l = Math.hypot(...b.q) || 1; b.q = b.q.map(x => x / l); b.X = X; b.Y = Y; b.Z = Z;
    A.iPos.array.set([b.c[0], b.c[1], b.c[2], b.scale], i); A.iQ.array.set(b.q, i); A.iA.array.set([b.k + clamp(b.fluff, 0, .98), b.hy, b.hp, b.open], i); A.iB.array.set([b.ph % TAU, b.leg, b.gape, b.seed], i); A.iC.array.set([b.amp, b.lift, b.sweep, b.amp > .05 ? Math.min(.55, (b.K.hz || 1.4) * TAU * .0055) : 0], i); A.iD.array.set([b.fan, b.tail, b.legF, b.hr], i);
  }
  bind() { const V = this.S.birds, free = this.b.slice(); if (!V?.length) return; for (const v of V) { const i = free.findIndex(b => b.K.voice == v.k); if (i >= 0) { const b = free.splice(i, 1)[0]; b.voice = v; v.body = b; v.at = b.c; v.until = 0; } } this.bound = true; }
}
