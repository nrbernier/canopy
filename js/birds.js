// Woodland birds: one sculpted body shared by seven species, each with its own plumage, build and habits.
import * as THREE from '../lib/three.module.min.js';
import { COMMON, LIGHT } from './glsl.js';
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
  for (const sd of [-1, 1]) { // wing: span coordinate u, chord coordinate c; stored folded against the flank
    const b = p.length / 3, U = 16, C = 7; for (let j = 0; j <= U; j++) for (let i = 0; i <= C; i++) { const u = j / U, c = i / C, z = lerp(.235, -.70, Math.pow(u, .92)), s = clamp(z + .44, .02, 1), [w, h, cc] = prof(s), wd = lerp(1.05, .55, u) * smooth(-.02, .14, u + .05), th = lerp(.78, .78 + wd, c) + .18 * u, r = 1.035 + .006 * (1 - c) - .015 * u, out = z < -.42 ? 1 : 0; const y = cc + Math.cos(th) * h * r + out * lerp(.03, .0, c), x = Math.sin(th) * w * r * (1 - .15 * out) + .012; const nn = norm([Math.sin(th) * .9, Math.cos(th) * .7, -.05]); v([sd * x, y, z], [sd * nn[0], nn[1], nn[2]], [1, u, c, sd]); } grid(b, C, U); }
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
const vec2 WING[7] = vec2[7](vec2(.98, .40), vec2(.98, .40), vec2(1.05, .42), vec2(1.02, .43), vec2(1.10, .46), vec2(1.05, .38), vec2(2.15, .60)); // span, chord
`;
const BIRD_VS = COMMON + TABLE + /* glsl */`
in vec3 position; in vec3 normal; in vec4 aP; in vec4 iPos; in vec4 iQ; in vec4 iA; in vec4 iB; // iA: species, head yaw, head pitch, wings open; iB: flap, legs, gape, seed
out vec3 vP; out vec3 vN; out vec3 vL; out vec4 vA; flat out vec4 vI; out vec3 vF;
void main(){
  int sp = int(iA.x); vec4 B = BUILD[sp]; vec3 p = position, n = normal, f = vec3(0.,0.,1.); float part = aP.x, open = iA.w;
  if (part < .5){ if (iB.z > 0.) p.xy *= 1. + .05*iB.z*smoothstep(.62,.72,aP.y)*smoothstep(.9,.8,aP.y)*sin(uTime*40.); p.xy *= 1. + .012*sin(uTime*7. + iB.w*6.)*(1.-open); if (sp == 6) p.xy *= .70; float hd = smoothstep(.70,.80,aP.y); p.xy = mix(p.xy, vec2(p.x*.93, (p.y - .056)*.93 + .056), hd); }
  else if (part < 1.5){ // wing: folded shell or spread aerofoil
    float u = aP.y, c = aP.z, sd = aP.w; vec2 W = WING[sp]; float ch = W.y*mix(1., .30, smoothstep(.42, 1., u))*(1. - .15*smoothstep(.0,.25,.25-u)), sweep = -.10*u*u*W.x + .055*sin(u*3.1); float fold = 1. - open;
    float ang = iB.x*(.55 + .45*u) + .10, tw = (iB.x)*.0; vec3 q = vec3(u*W.x, .045*sin(min(c*1.6, 1.)*3.1)*ch, sweep - c*ch + .12); q.z += .07*sin(clamp(u*2.,0.,1.)*3.14)*W.x; float ca = cos(ang), sa = sin(ang); vec3 s = vec3(sd*(.11 + q.x*ca - q.y*sa), .085 + q.x*sa + q.y*ca, q.z + .14); s.z -= abs(iB.x)*u*.06;
    vec3 ns = normalize(vec3(-sa*sd, ca, .15)); float k = smoothstep(0., 1., open); p = mix(p, s, k); n = normalize(mix(n, ns, k)); f = normalize(mix(vec3(0.,0.,-1.), vec3(sd*u, 0., -1.), k)); if (sp == 3 || sp == 6) p.z = mix(p.z*(.96), p.z, k); }
  else if (part < 2.5){ float t = aP.y, e = aP.z, sprd = .55 + open*1.5 + (sp == 4 ? .4 : 0.), L = .43*B.z*(1. - B.w*(1. - abs(e))); p = vec3(e*mix(.05, .072*sprd + .02, t), .052 + .012*(1. - e*e) - (sp == 4 ? .05*t*t : 0.) - abs(e)*.012*t, -.385 - t*L); n = normalize(vec3(e*.25, 1., 0.)); f = vec3(e*.2, 0., -1.); }
  else if (part < 3.5){ p.xy *= B.y; if (sp == 2) p.x *= .8; if (sp == 6) p.y -= .05*aP.y*aP.y; p.y += (aP.z > .5 ? -1. : .35)*iB.z*.30*aP.y*B.x; p = vec3(p.x, p.y + .040, .545 + p.z*B.x); }
  else if (part > 4.5){ if (iB.y < .01) p = vec3(position.x*.6, -.12, 0.); else { p.y = mix(-.15, p.y, iB.y); } p.y += .0; if (sp == 3 || sp == 4) p.y = max(p.y, -.26); }
  // the head turns on its neck; everything ahead of the shoulders follows
  float w = part < .5 ? smoothstep(.60, .80, aP.y) : (part > 2.5 && part < 4.5) ? 1. : 0.;
  if (w > 0.){ float hy = iA.y*w, hp = iA.z*w; vec3 pv = vec3(0., .02, .245), q = p - pv; float cy = cos(hy), sy = sin(hy), cp = cos(hp), s2 = sin(hp); q.yz = mat2(cp, s2, -s2, cp)*q.yz; n.yz = mat2(cp, s2, -s2, cp)*n.yz; q.xz = mat2(cy, -sy, sy, cy)*q.xz; n.xz = mat2(cy, -sy, sy, cy)*n.xz; p = q + pv; }
  vL = position; vA = aP; vI = vec4(iA.x, iB.w, open, iB.z); vP = iPos.xyz + rotq(iQ, p)*iPos.w; vN = rotq(iQ, n); vF = rotq(iQ, f); gl_Position = uVP*vec4(vP, 1.);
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
const KIND = [
  { name: 'robin', voice: 'robin', size: .088, lean: .72, low: [.05, 3.2], near: [2.2, 8], ground: .35, calm: .55 },
  { name: 'great tit', voice: 'greattit', size: .090, lean: .55, low: [1.5, 16], near: [4, 15], ground: 0, calm: .9 },
  { name: 'blackbird', voice: 'blackbird', size: .158, lean: .42, low: [.05, 12], near: [5, 18], ground: .45, calm: 1.15 },
  { name: 'nuthatch', voice: 'nuthatch', size: .094, lean: 0, low: [2, 16], near: [4, 15], cling: true, calm: 1 },
  { name: 'woodpecker', voice: 'drum', size: .150, lean: 0, low: [4, 15], near: [6, 22], cling: true, calm: 1.35 },
  { name: 'chaffinch', voice: 'chaffinch', size: .096, lean: .55, low: [.05, 14], near: [4, 16], ground: .2, calm: .95 },
  { name: 'kite', size: .40, kite: true },
];
const CAST = [0, 0, 1, 1, 1, 2, 2, 3, 4, 5, 5, 6];

export class Birds {
  constructor(R, F, field, S) {
    this.f = field; this.S = S; this.R = R; const r = this.rnd = rng(4242), n = CAST.length, g = birdGeometry(), G = new THREE.InstancedBufferGeometry(); this.stats = { fled: 0 };
    G.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.p), 3)); G.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.n), 3)); G.setAttribute('aP', new THREE.BufferAttribute(new Float32Array(g.a), 4)); G.setIndex(g.ix); this.at = {}; for (const k of ['iPos', 'iQ', 'iA', 'iB']) { const a = this.at[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); G.setAttribute(k, a); } G.instanceCount = n;
    this.mesh = new THREE.Mesh(G, R.mat(BIRD_VS, BIRD_FS, { side: 2 })); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; R.scene.add(this.mesh);
    // places to sit: slim, fairly level branches; and trunks to cling to
    this.perches = []; this.trunks = []; for (const b of F.branches) { if (!b.solid || !F.trees[b.tree] || F.trees[b.tree].key == 'sticks') continue; const P = b.pts; if (b.level == 0) { for (let i = 6; i < P.length - 4; i += 5) if (P[i][3] > .07) this.trunks.push([P[i], norm(sub(P[i + 1], P[i])), P[i][3]]); } if (b.level == 1 || b.level == 2) for (let i = 1; i < P.length - 1; i += 2) { const d = norm(sub(P[i + 1], P[i - 1])); if (P[i][3] > .004 && P[i][3] < .036 && Math.abs(d[1]) < .5 && Math.hypot(P[i][0], P[i][2]) < 30) this.perches.push([P[i], d, P[i][3]]); } }
    this.b = CAST.map((k, i) => { const K = KIND[k], b = { k, K, i, seed: r(), st: 'perch', t: r() * 5, stay: 6 + r() * 20, hy: 0, hp: 0, hyT: 0, hpT: 0, look: 0, hop: 0, hopN: 2 + r() * 4, q: [0, 0, 0, 1], p: [0, 20, 0], open: 0, flap: 0, leg: 1, gape: 0, ph: r() * 9, scale: K.size * r.r(.95, 1.05) }; return b; });
    this.b[0].debut = [-4.9, 9.6]; this.ready = false;
  }
  pick(b, P, away) { // choose somewhere to go: right height, right distance, clear air on the way
    const r = this.rnd, K = b.K, e = P.eye; let best = null, bs = -1e9; const g = this.f.ground(e[0], e[2]);
    for (let i = 0; i < 46; i++) {
      let s; if (K.cling) { const [c, d, R] = this.trunks[r.i(this.trunks.length)], a = r() * TAU, o = norm(cross(d, [Math.cos(a), .1, Math.sin(a)])), q = this.f.ray(mad(c, o, R + .35), mul(o, -1), .7); if (q < 0) continue; const p = mad(c, o, R + .35 - q), n = [0, 0, 0]; this.f.grad(...p, .02, n); s = { p, n: n.slice(), d, r: R, cling: true }; }
      else if (r() < K.ground && !away) { const a = r() * TAU, l = r.r(K.near[0], K.near[1]), x = e[0] + Math.cos(a) * l, z = e[2] + Math.sin(a) * l; if (Math.hypot(x, z) > 27) continue; const y = this.f.ground(x, z); if (this.f.wood(x, y + .08, z) < .1) continue; const n = [0, 0, 0]; this.f.grad(x, y, z, .05, n); s = { p: [x, y + .012, z], n: n.slice(), d: [Math.cos(a * 3), 0, Math.sin(a * 3)], r: 9, ground: true }; }
      else { const [c, d, R] = this.perches[r.i(this.perches.length)], u = norm(sub(UP, mul(d, d[1]))); s = { p: mad(c, u, R), n: u, d, r: R, seg: [c, d] }; }
      const D = sub(s.p, e), l = len(D), h = s.p[1] - this.f.ground(s.p[0], s.p[2]); let q = -Math.abs(l - lerp(K.near[0], K.near[1], .45)) * .35 + r() * 3; if (l < K.near[0] || l > K.near[1] * 1.5) q -= 5; if (h < K.low[0] - .05 || h > K.low[1]) q -= 3; const f = dot(norm(D), P.fwd); q += f * .9; if (away) { q -= dot(norm(D), norm(sub(b.p, e))) < .1 ? 3 : 0; q += Math.min(l, 14) * .25; }
      if (this.b.some(o => o !== b && len(sub(o.to?.p || o.p, s.p)) < .5)) q -= 6; if (q > bs) { bs = q; best = s; }
    } return best;
  }
  sit(b, s) { b.at = s; b.st = 'perch'; b.t = 0; b.stay = this.rnd.r(s.ground ? 7 : 9, b.k == 1 ? 18 : 38); b.p = s.p; b.dir = s.cling ? (b.k == 3 && this.rnd() < .65 ? -1 : 1) : this.rnd() < .5 ? 1 : -1; if (!s.cling && !s.ground && s.r > .008) b.side = this.rnd() < .5 ? 1 : -1; b.face = s.ground ? s.d : null; }
  fly(b, s) {
    if (!s) return; const A = b.p, B = s.p, d = len(sub(B, A)), r = this.rnd; for (let i = 0; i < 7; i++) { const m = add(mix(A, B, .5), [r.g() * d * .16, d * r.r(.05, .22) + .25 + i * .25, r.g() * d * .16]); let ok = true; for (let k = 1; k < 9 && ok; k++) { const t = k / 9, q = this.curve(A, m, B, t); if (this.f.wood(...q) < .09 || q[1] < this.f.ground(q[0], q[2]) + .1) ok = false; } b.m = m; if (ok) break; }
    b.from = A; b.to = s; b.st = 'fly'; b.t = 0; b.T = Math.max(.5, d / (b.k == 2 ? 6.4 : 5.2) + .35); b.v = norm(sub(b.m, A)); b.burst = 0; this.S.flutter?.(A, b.k == 2 || b.k == 4 ? 1.4 : 1, len(sub(A, this.eye)));
  }
  curve(A, m, B, t) { const u = 1 - t; return [0, 1, 2].map(i => u * u * A[i] + 2 * u * t * m[i] + t * t * B[i]); }
  update(dt, P, time, sway) {
    const r = this.rnd, e = this.eye = P.eye, now = this.S.ctx?.currentTime || 0; if (!this.ready) { this.ready = true; for (const b of this.b) { if (b.K.kite) continue; let s = this.pick(b, P); if (b.debut) { const [x, z] = b.debut, y = this.f.ground(x, z); s = { p: [x, y + .012, z], n: [0, 1, 0], d: norm([-.5, 0, .8]), r: 9, ground: true }; } if (s) this.sit(b, s); b.t = r() * 4; if (b.debut) b.stay = 26; } this.bind(); }
    for (const b of this.b) {
      const K = b.K; b.t += dt; let X, Y, Z;
      if (K.kite) { // the red kite: long level circles far above the crowns, tail steering
        const a = time * .115 + b.seed * 6, R = 42 + 9 * Math.sin(time * .021), c = [8 * Math.sin(time * .013), 0, 8 * Math.cos(time * .017)]; b.p = [c[0] + Math.cos(a) * R, 58 + 5 * Math.sin(time * .05), c[2] + Math.sin(a) * R]; Z = norm([-Math.sin(a), .02, Math.cos(a)]); Y = norm(add(UP, [-Math.cos(a) * .32, 0, -Math.sin(a) * .32])); X = norm(cross(Y, Z)); Y = cross(Z, X); b.open = 1; const beat = smooth(.86, .97, Math.sin(time * .31 + b.seed)); b.flap = .10 + .03 * Math.sin(time * .7) + beat * .5 * Math.sin(time * 9); b.leg = 0; b.hy = .3 * Math.sin(time * .4); b.hp = .25; this.write(b, X, Y, Z, dt, 1); continue; }
      const d = len(sub(b.p, e)), alarm = K.calm * (1.15 + 1.35 * Math.min(P.speed, 4) + (P.air ? 2.2 : 0));
      if (b.voice) { b.voice.at = b.p; const singing = b.voice.until > now && b.st == 'perch'; b.gape += ((singing && b.k != 4 ? .5 + .5 * Math.sin(time * 23) : 0) - b.gape) * (1 - Math.exp(-dt * 30)); b.singing = singing; }
      if (b.st == 'perch') {
        const s = b.at; if (!s) continue; if (d < alarm && b.t > .5) { this.stats.fled++; this.S.alarm?.(b.k, b.p, d); this.fly(b, this.pick(b, P, true)); } else if (b.t > b.stay && !b.singing) this.fly(b, this.pick(b, P));
        // glances: quick, then still
        b.look -= dt; if (b.look < 0) { b.look = r() < .3 ? r.r(.12, .3) : r.r(.5, 2.4); const n = d < 4.5 && r() < .5; b.hyT = r.r(-1.3, 1.3); b.hpT = r.r(-.25, .35); b.watch = n; if (r() < .18) b.tail = 1; } b.tail = Math.max(0, (b.tail || 0) - dt * 4);
        const fx = 1 - Math.exp(-dt * 26);
        // hops along the branch, hitches up the trunk, pecks on the ground
        b.hopN -= dt; if (b.hopN < 0 && !b.singing) { b.hopN = s.ground ? r.r(.25, 2.2) : s.cling ? r.r(.5, 2.6) : r.r(1.6, 7); b.hop = 1; b.a0 = b.p; const L = (s.ground ? r.r(.05, .16) : s.cling ? r.r(.04, .09) : r.r(.05, .16)); let q;
          if (s.ground) { b.face = norm(rot(b.face || s.d, UP, r.g() * .8)); q = mad(b.p, b.face, L); q[1] = this.f.ground(q[0], q[2]) + .012; if (this.f.wood(q[0], q[1] + .05, q[2]) < .08) { q = b.p; b.face = mul(b.face, -1); } b.peck = r() < .45 ? 1 : 0; }
          else if (s.cling) { const up = norm(sub(UP, mul(s.n, s.n[1]))), sd = cross(s.n, up); q = mad(mad(b.p, up, L * b.dir), sd, r.g() * .03); const n = [0, 0, 0]; for (let i = 0; i < 3; i++) { const g = this.f.sd(...q); this.f.grad(...q, .02, n); q = mad(q, n, -g); } s.n = n.slice(); b.peck = r() < (b.k == 4 ? .6 : .35) ? 1 : 0; }
          else { if (r() < .4) b.dir = -b.dir; q = mad(b.p, s.d, L * b.dir); if (this.f.wood(...q) > .02) q = b.p; else { const n = [0, 0, 0]; for (let i = 0; i < 3; i++) { const g = this.f.wood(...q); this.f.grad(...q, .008, n); q = mad(q, n, -g); } if (n[1] < .5) q = b.p; } } b.a1 = q; }
        let base = b.p, lift = 0; if (b.hop > 0) { b.hop = Math.max(0, b.hop - dt / .13); const t = 1 - b.hop; base = b.p = mix(b.a0, b.a1, t); lift = Math.sin(t * Math.PI) * (s.cling ? .008 : .022); }
        const w = s.ground || s.cling ? [0, 0, 0] : sway(b.p, s.r < .012 ? .8 : .35), pk = b.peck > 0 ? (b.peck -= dt / (b.k == 4 ? .5 : .42), b.k == 4 ? Math.max(0, Math.sin(b.peck * 25)) * .7 : Math.sin(clamp(b.peck, 0, 1) * Math.PI)) : b.singing && b.k == 4 ? Math.max(0, Math.sin(time * 118)) * .6 : 0;
        let hyT = b.hyT, hpT = b.hpT;
        if (s.cling) { const up = norm(sub(UP, mul(s.n, s.n[1]))); Z = mul(up, b.dir); Y = s.n; X = norm(cross(Y, Z)); Y = cross(Z, X); hpT = b.k == 3 ? -.95 * (1 - pk) + .55 * pk : -.35 + pk * .75; hyT *= .7; b.stand = b.k == 4 ? .24 : .25; }
        else { const f = s.ground ? b.face : norm(cross(s.d, s.n)).map(x => x * (b.side || 1)), lean = K.lean * (s.ground ? .72 : 1) - (s.ground ? pk * .95 : 0) + (b.singing ? .12 : 0) - (b.tail || 0) * .15; const F0 = norm(sub(f, mul(s.n, dot(f, s.n)))); Z = norm(add(mul(F0, Math.cos(lean)), mul(UP, Math.sin(lean)))); X = norm(cross(s.ground ? s.n : UP, Z)); Y = cross(Z, X); hpT = lean * .92 + b.hpT * .6 + pk * .5; if (b.watch) { const o = norm(sub(e, b.p)), lx = dot(o, X), lz = dot(o, F0); hyT = clamp(Math.atan2(lx, lz) + (r.i(2) ? 0 : 0) + .9 * Math.sign(b.seed - .5), -1.7, 1.7); } b.stand = .335; }
        b.hy += (hyT - b.hy) * fx; b.hp += (hpT - b.hp) * (pk > 0 ? 1 - Math.exp(-dt * 60) : fx); b.open += (0 - b.open) * (1 - Math.exp(-dt * 14)); b.flap *= Math.exp(-dt * 12); b.leg += (1 - b.leg) * (1 - Math.exp(-dt * 20)); b.X = X; b.Y = Y; b.Z = Z;
        const o = add(mad(base, s.cling ? s.n : UP, b.stand * b.scale + lift), w); this.write(b, X, Y, Z, dt, s.cling ? .25 : .2, o);
      } else {
        const t0 = clamp(b.t / b.T, 0, 1), t = t0 < .12 ? t0 * t0 / .24 + t0 * .0 : t0 > .86 ? 1 - Math.pow((1 - t0) / .14, 1.6) * .14 + 0 : lerp(.06, .86, (t0 - .12) / .74), p = this.curve(b.from, b.m, b.to.p, t), p2 = this.curve(b.from, b.m, b.to.p, Math.min(1, t + .02)); let v = sub(p2, p); v = len(v) > 1e-5 ? norm(v) : b.v; const turn = cross(b.v, v)[1]; b.v = norm(mix(b.v, v, 1 - Math.exp(-dt * 14)));
        // small birds bound: a burst of beats, then a closed-wing glide
        b.burst += dt; const small = b.k != 2, cyc = b.burst % .62, glide = small && t0 > .15 && t0 < .8 && cyc > .40, flare = smooth(.80, .97, t0), hz = b.k == 2 || b.k == 4 ? 10 : 17; b.ph += dt * hz * TAU; b.open += ((glide ? .18 : 1) - b.open) * (1 - Math.exp(-dt * 26)); b.flap = glide ? b.flap * .8 : .18 + Math.sin(b.ph) * (.95 + flare * .15); b.leg += ((t0 < .1 || t0 > .82 ? 1 : 0) - b.leg) * (1 - Math.exp(-dt * 16));
        const bob = small ? (glide ? -.03 : .02) * Math.sin(cyc / .62 * TAU) : 0; b.p = add(p, [0, bob + b.stand * b.scale * (1 - flare * 0), 0]); const pitch = -.05 + flare * .95 + (t0 < .1 ? .5 * (1 - t0 * 10) : 0), h = norm([b.v[0], b.v[1] * .7, b.v[2]]); let F0 = h; const sd = norm(cross(UP, F0)); Z = norm(rot(F0, sd, -pitch)); X = norm(rot(sd, F0, clamp(turn * 18, -.7, .7))); X = norm(sub(X, mul(Z, dot(X, Z)))); Y = cross(Z, X); b.hy *= Math.exp(-dt * 10); b.hp += (pitch * .8 - b.hp) * (1 - Math.exp(-dt * 12)); b.gape = b.gape * Math.exp(-dt * 10);
        if (b.Z) { const q = 1 - Math.exp(-dt * 16); Z = norm(mix(b.Z, Z, q)); X = norm(sub(mix(b.X, X, q), mul(Z, dot(mix(b.X, X, q), Z)))); Y = cross(Z, X); } b.X = X; b.Y = Y; b.Z = Z; const pp = b.p; this.write(b, X, Y, Z, dt, 1, pp); b.p = p; if (t0 >= 1) { this.sit(b, b.to); b.to = null; b.hop = 0; b.a1 = b.p; }
      }
    }
    for (const k in this.at) this.at[k].needsUpdate = true;
  }
  write(b, X, Y, Z, dt, k, o = b.p) { const q = quatFromBasis(X, Y, Z), i = b.i * 4, A = this.at; if (dot(q, b.q) < 0) for (let j = 0; j < 4; j++) q[j] = -q[j]; const e = 1 - Math.exp(-dt * 30); b.q = b.q.map((x, j) => lerp(x, q[j], b.K.kite ? 1 : e)); const l = Math.hypot(...b.q) || 1; A.iPos.array.set([o[0], o[1], o[2], b.scale], i); A.iQ.array.set(b.q.map(x => x / l), i); A.iA.array.set([b.k, b.hy, b.hp, b.open], i); A.iB.array.set([b.flap, b.leg, b.gape, b.seed], i); }
  bind() { const V = this.S.birds, free = this.b.slice(); if (!V?.length) return; for (const v of V) { const i = free.findIndex(b => b.K.voice == v.k); if (i >= 0) { const b = free.splice(i, 1)[0]; b.voice = v; v.body = b; v.at = b.p; v.until = 0; } } this.bound = true; }
}
