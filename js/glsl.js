// Shader library. Every material shares one lighting model: filtered sun, baked sky and bounce light, leaf translucency.
export const COMMON = /* glsl */`
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D;
#define PI 3.14159265
uniform float uTime; uniform float uFrame; uniform vec3 uCam; uniform mat4 uVP; uniform vec3 uSun; uniform vec3 uSunCol;
uniform sampler2D tShadow, tShadowB; uniform mat4 uShM, uShMB; uniform float uShMix; uniform vec4 uShP; // the shadows on show and those being faded in; texel, metres across, metres deep, taps
uniform sampler3D tGI0, tGI1, tNoise; uniform vec3 uGIo, uGIs; uniform sampler2D tGround; uniform vec4 uGround; // size, -, -, -
uniform float uGust; uniform vec4 uShake, uStand; uniform float uBias; uniform vec3 uFill; uniform float uWater, uPhK;
uniform float uSnow, uBare; uniform vec4 uWet; // weather: wetness, rain, falling snow, closed cloud
uniform vec4 uAir, uLeafy[18], uFlora; // season: snow; (mist by the water, warmth, cold, fog); per kind of leaf: size, share still on the tree, turn of colour, freshness; (herbs, spring flowers, litter, golden floor)
float stand(vec3 p){ return .5 + .5*sin(p.x*.31 + 1.7)*sin(p.z*.27 + .6); }   // no two trees are equally far on
vec3 rotq(vec4 q, vec3 v){ return v + 2.*cross(q.xyz, cross(q.xyz, v) + q.w*v); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
vec4 groundAt(vec2 xz){ return texture(tGround, xz/uGround.x + .5); }   // height, normal.x, normal.z, moisture
vec3 wind(vec3 P, float flex){
  float t = uTime, g = uGust*(.5 + .5*sin(dot(P.xz, vec2(.11,.07)) - t*.5) );
  vec3 a = vec3(sin(t*1.1 + P.x*.35 + P.y*.2), .5*sin(t*1.6 + P.z*.5 + P.x*.3), cos(t*.9 + P.z*.35 + P.y*.15));
  vec3 b = vec3(sin(t*2.6 + P.z*1.3), .8*sin(t*3. + P.x*1.1 + P.z), cos(t*2.2 + P.x*1.2));
  vec3 d = (vec3(.35,0.,.18) + a*.6 + b*.22)*(g + .12)*flex*flex*.075;
  vec3 q = P - uShake.xyz; d.y += uShake.w*flex*exp(-dot(q,q)*.7);
  return d;
}
`;

export const LIGHT = /* glsl */`
float rnd1(){ return ign(gl_FragCoord.xy + 5.588238*mod(uFrame, 64.)); }
vec3 giAt(vec3 P, vec3 N){ vec3 q = (P - uGIo)*uGIs; vec4 a = texture(tGI0, q), b = texture(tGI1, q); return a.rgb*max(.08, 1. + dot(b.xyz, N)); }
vec2 disc(float i, float n, float r){ float a = i*2.399963 + r*6.2831853, d = sqrt((i + .5)/n); return vec2(cos(a), sin(a))*d; }
// Sun through the leaves: the farther the leaf that casts it, the softer the shadow, as with the real solar disc.
float sunAt(vec3 P, vec3 N, float r){
  if (uSunCol.g < .004) return 0.;
  vec3 W = P + N*.012 + uSun*.012;
  W.xz += (vec2(sin(uTime*.9 + P.z*1.7 + P.x*.6), cos(uTime*.75 + P.x*1.5)) + .5*vec2(sin(uTime*2.1 + P.x*3.), cos(uTime*1.8 + P.z*3.3)))*.028*(uGust + .25);
  vec3 s = (uShM*vec4(W, 1.)).xyz, sB = uShMix > 0. ? (uShMB*vec4(W, 1.)).xyz : s; if (s.x < 0. || s.y < 0. || s.x > 1. || s.y > 1. || s.z > 1.) return 1.;
  float m = 1./uShP.y, bz = uBias/uShP.z, ab = 0., nb = 0., g = fract(r*5.31 + .17);   // while the sun moves on, each sample looks into one of the two maps, in proportion
  for (int i = 0; i < 5; i++){ bool b = fract(float(i)*.618034 + g) < uShMix; vec3 q = b ? sB : s; vec2 u = q.xy + disc(float(i), 5., r)*.13*m; float d = b ? textureLod(tShadowB, u, 0.).r : textureLod(tShadow, u, 0.).r; if (d < q.z - bz){ ab += q.z - bz - d; nb += 1.; } }
  if (nb < .5) return 1.;
  float w = clamp(ab/nb*uShP.z*.0062, .008, .2)*m, l = 0., n = uShP.w; float rr = fract(r*7.13 + .37);
  for (float i = 0.; i < n; i++){ bool b = fract(i*.618034 + g) < uShMix; vec3 q = b ? sB : s; vec2 u = q.xy + disc(i, n, rr)*w; l += step(q.z - bz, b ? textureLod(tShadowB, u, 0.).r : textureLod(tShadow, u, 0.).r); }
  return l/n;
}
#ifdef NOBODY
float bodyShade(vec3 P){ return 1.; }
float pawShade(vec3 P){ return 1.; }
#else
uniform vec4 uBody[11], uSleeve[4]; uniform float uBodyOn;
// our forearms: a soft shadow from the sun, and less light where a paw rests
float sleeve(vec3 P, vec4 a, vec4 b){ vec3 e = b.xyz - a.xyz, w = a.xyz - P; float de = dot(uSun, e), dw = dot(uSun, w), s = clamp((dw*de - dot(w, e))/max(dot(e, e) - de*de, 1e-9), 0., 1.); vec3 c = w + e*s; float t = dot(c, uSun), r = mix(a.w, b.w, s), pn = .0012 + max(t, 0.)*.03; return t < 0. ? 1. : smoothstep(r - pn, r + pn, length(c - uSun*t)); }
float pawShade(vec3 P){ vec3 q = P - uCam; if (uBodyOn < .5 || dot(q, q) > .07) return 1.; vec3 a = P - uSleeve[1].xyz, b = P - uSleeve[3].xyz; return (1. - .62*step(.0001, uSleeve[1].w)*exp(-dot(a, a)/.00011))*(1. - .62*step(.0001, uSleeve[3].w)*exp(-dot(b, b)/.00011)); }
float bodyShade(vec3 P){ vec3 q = P - uCam; if (uBodyOn < .5 || dot(q, q) > 2.6) return 1.; float b = 1.; for (int i = 0; i < 11; i++){ vec3 k = uBody[i].xyz - P; float t = dot(k, uSun); if (t > 0.){ float r = uBody[i].w, d2 = dot(k, k) - t*t, pn = t*.03 + .0015; b *= smoothstep(max(r*.86 - pn, 0.)*max(r*.86 - pn, 0.), (r*1.1 + pn)*(r*1.1 + pn), d2); } } if (dot(q, q) < .14 && uSleeve[0].w > 0.) b *= sleeve(P, uSleeve[0], uSleeve[1])*sleeve(P, uSleeve[2], uSleeve[3]); return mix(.15, 1., b); }   // fur edges and bright ground around us keep it from going black
#endif
struct Surf { vec3 P, N, V, albedo, trans; float rough, ao, spec; };
// returns colour; alpha = share of ambient light, used later to apply screen-space occlusion only where it belongs
vec4 shade(Surf s, float r){
  float nl = dot(s.N, uSun), sh = 0.; vec3 amb = giAt(s.P + s.N*.85, s.N)*s.albedo*s.ao, sun = vec3(0.);
  float tr = max(-nl, 0.)*step(.0001, s.trans.g), any = max(nl, 0.) + tr;
  if (any > .001){ sh = sunAt(s.P, s.N, r); if (sh > 0.) sh *= bodyShade(s.P); }
  sun += s.albedo/PI*max(nl, 0.);
  if (s.trans.g > 0.){ sun += s.trans/PI*(tr*.95 + max(nl,0.)*.05); amb += giAt(s.P - s.N*.5, -s.N)*s.trans*s.ao; }
  vec3 H = normalize(uSun + s.V); float a = s.rough*s.rough, nh = max(dot(s.N,H),0.), nv = max(dot(s.N,s.V),.02), vh = max(dot(s.V,H),0.);
  float d = nh*nh*(a*a - 1.) + 1., D = a*a/(PI*d*d), k = (s.rough + 1.)*(s.rough + 1.)*.125, G = .25/((nv*(1.-k)+k)*(max(nl,0.)*(1.-k)+k)), F = .04 + .96*pow(1. - vh, 5.);
  sun += vec3(D*G*F*s.spec)*max(nl, 0.);
  vec3 R = reflect(-s.V, s.N); float fr = .04 + .5*pow(1. - nv, 5.)*(1. - s.rough*.8); amb += giAt(s.P + s.N*.5, R)*fr*s.spec*s.ao*1.2;
  float pw = pawShade(s.P); amb *= pw; sun *= uSunCol*sh*mix(1., s.ao, .35)*mix(1., pw, .6);
  vec3 c = sun + amb; float la = dot(amb, vec3(.3,.6,.1)), l = dot(c, vec3(.3,.6,.1)); return vec4(c, clamp(la/(l + 1e-5), 0., 1.));
}
vec3 lin(vec3 c){ return c*c*(c*.305306 + .682171)*1.0 + c*.012523; }
#define SNOW vec3(.80,.83,.88)
float snowOn(vec3 P, vec3 N){ if (uSnow < .01) return 0.; float n = texture(tNoise, P*1.7).g*.55 + texture(tNoise, P*6.1).r*.45; return smoothstep(0., .24, (N.y - .40 - (1. - uSnow)*.75)*1.3 + (n - .5)*.75); }
float wetOn(vec3 P, float up){ return uWet.x < .01 ? 0. : uWet.x*smoothstep(-.95, .35, up + (texture(tNoise, P*.8).b - .5)*1.7); }   // undersides and the lee stay dry in patches
`;

const FETCH = /* glsl */`
vec4 T2(sampler2D t, int i){ return texelFetch(t, ivec2(i & 2047, i >> 11), 0); }
vec3 oct(vec2 e){ vec3 v = vec3(e.x, 1. - abs(e.x) - abs(e.y), e.y); if (v.y < 0.) v.xz = (1. - abs(e.yx))*vec2(e.x >= 0. ? 1. : -1., e.y >= 0. ? 1. : -1.); return normalize(v); }
// Trees that repeat another tree: where the original stands and the scale, where this one stands, and how it is turned.
uniform sampler2D tInst; uniform float uWho; vec4 iA, iB, iQ;
int whose(float f){ int a = int(f), k = (a >> 17) + int(uWho + .5); iA = texelFetch(tInst, ivec2(0, k), 0); iB = texelFetch(tInst, ivec2(1, k), 0); iQ = texelFetch(tInst, ivec2(2, k), 0); return a & 131071; }
vec3 placeP(vec3 p){ return rotq(iQ, (p - iA.xyz)*iA.w) + iB.xyz; }
vec3 placeN(vec3 p){ return rotq(iQ, p); }
`;
const MATFN = /* glsl */`
uniform vec4 uMat[12]; // tile size (m), relief (fraction of tile), roughness, normal strength
uniform sampler2DArray tMatC, tMatD;
float mossMask(vec3 P, vec3 N, float amount, float h){
  float n = texture(tNoise, P*vec3(.11,.09,.11)).r*.75 + texture(tNoise, P*.43).g*.35 + texture(tNoise, P*1.9).b*.16;
  float up = N.y*.42 + dot(N.xz, vec2(-.16,-.2)), low = .5*exp(-max(P.y - .6, 0.)*.42);
  return smoothstep(-.05, .22, amount*1.15 + up + low + (n - .63)*2.1 - .62 - (h - .5)*.16);
}`;

const SURF = /* glsl */`
uniform sampler2D tPos, tNor, tChunk; uniform float uRelief, uVMip;
struct Bark { vec3 P, N, du, dv; vec2 uv; float r, flex, mat, sd, moss, stretch; vec3 tint; float level; };
Bark surf(float idx, vec2 g){
  int id = whose(idx), ci = id*4; ivec2 cc = ivec2(ci & 1023, ci >> 10); vec4 c0 = texelFetch(tChunk, cc, 0), c1 = texelFetch(tChunk, cc + ivec2(1,0), 0), c2 = texelFetch(tChunk, cc + ivec2(2,0), 0), c3 = texelFetch(tChunk, cc + ivec2(3,0), 0);
  float N = c0.y, fu = c1.x + g.x*c1.y, fv = c0.z + g.y*c0.w;
  float iu = min(floor(fu + 1e-4), c1.x + c1.y - 1.), iv = min(floor(fv + 1e-4), c0.z + c0.w - 1.), x = clamp(fu - iu, 0., 1.), y = clamp(fv - iv, 0., 1.);
  int b = int(c0.x), n = int(N), u0 = int(iu) % n, u1 = (int(iu) + 1) % n, v0 = int(iv)*n, v1 = v0 + n;
  vec4 A = T2(tPos, b+v0+u0), B = T2(tPos, b+v0+u1), C = T2(tPos, b+v1+u0), D = T2(tPos, b+v1+u1);
  vec4 a = T2(tNor, b+v0+u0), bb = T2(tNor, b+v0+u1), c = T2(tNor, b+v1+u0), d = T2(tNor, b+v1+u1);
  vec3 na = oct(a.xy), nb = oct(bb.xy), nc = oct(c.xy), nd = oct(d.xy); vec4 w = vec4((1.-x)*(1.-y), x*(1.-y), (1.-x)*y, x*y);
  vec3 P = A.xyz*w.x + B.xyz*w.y + C.xyz*w.z + D.xyz*w.w, nn = normalize(na*w.x + nb*w.y + nc*w.z + nd*w.w + 1e-6);
  // curved patches instead of flat facets
  vec3 q = (P - dot(P - A.xyz, na)*na)*w.x + (P - dot(P - B.xyz, nb)*nb)*w.y + (P - dot(P - C.xyz, nc)*nc)*w.z + (P - dot(P - D.xyz, nd)*nd)*w.w; P = mix(P, q, .7);
  vec3 du = mix(B.xyz - A.xyz, D.xyz - C.xyz, y), dv = mix(C.xyz - A.xyz, D.xyz - B.xyz, x); Bark o;
  o.r = mix(A.w, C.w, y); o.flex = mix(a.z, c.z, y); o.uv = vec2((iu + x)/N, -mix(a.w, c.w, y)); o.mat = c1.w; o.sd = c1.z*7.; o.moss = c2.w; o.tint = c2.rgb; o.level = c3.z;
  float circ = 6.2832*o.r; o.stretch = max(length(du)*N/circ, length(dv)/(max(c.w - a.w, 1e-4)*circ));
  o.r *= iA.w; o.P = placeP(P); o.N = placeN(nn); o.du = placeN(du); o.dv = placeN(dv); return o;
}
// bark relief: displacement along the normal, fading with distance
float relief(Bark s, float dist, out float ms){
  vec4 m = uMat[int(s.mat)]; float lv = clamp(log2(6.2832*s.r/m.x), 0., 6.), l0 = floor(lv), f = smoothstep(.35, .65, lv - l0), k = exp2(l0), tile = 6.2832*s.r/exp2(l0 + step(.5, f)), mip = uVMip + max(0., log2(dist*1.6));
  float h = mix(textureLod(tMatD, vec3(s.uv*k + s.sd, s.mat), mip).b, textureLod(tMatD, vec3(s.uv*k*2. + s.sd, s.mat), mip).b, f), g = s.P.y - groundAt(s.P.xz).x;
  ms = mossMask(s.P, s.N, s.moss, h); float rel = (h - .55)*m.y*tile/max(1., s.stretch*s.stretch*.8), mh = textureLod(tNoise, s.P*7.3, 0.).g*.6 + textureLod(tNoise, s.P*19., 0.).r*.4;
  rel = mix(rel, rel*.35 + ms*(.004 + .016*mh)*min(1., s.r*9.), ms); return rel*smoothstep(-.02, .1, g);
}`;
export const WOOD_VS = COMMON + FETCH + MATFN + SURF + /* glsl */`
in vec2 position; in float aIdx;
out vec3 vP; out vec3 vR; out vec3 vN; out vec3 vT; out vec3 vB; out vec4 vU; out vec4 vTint; flat out vec4 vM;
void main(){
  Bark s = surf(aIdx, position); vec3 P = s.P, nn = s.N;
#ifndef SHADOW
  float dist = distance(P, uCam), fade = uRelief > 0. ? smoothstep(uRelief, uRelief*.45, dist) : 0.; if (fade > 0.){ float ms; P += nn*relief(s, dist, ms)*fade; }
  if (uSnow > .01) P.y += uSnow*.018*smoothstep(.35, .95, nn.y)*smoothstep(.001, .05, s.r)*(.4 + texture(tNoise, s.P*3.1).g)*smoothstep(.2, 1.1, dist);   // trodden flat where we are
#endif
  vR = P; P += wind(P, s.flex);   // vR: where this bit of bark is at rest; moss, lichen and snow are painted there, or they would slide about when the branch sways
  vP = P; vN = nn; vT = normalize(s.du - nn*dot(nn, s.du) + 1e-7); vB = normalize(s.dv - nn*dot(nn, s.dv) + 1e-7); vU = vec4(s.uv, s.r, s.sd); vTint = vec4(s.tint, s.stretch); vM = vec4(s.mat, s.moss, s.level, 0.);
  gl_Position = uVP*vec4(P, 1.);
}`;
// Moss cushions: little blades planted on whatever bark is near the camera
export const TUFT_VS = COMMON + FETCH + MATFN + SURF + /* glsl */`
uniform vec4 uHoles[4], uHoleD[4];
in vec4 position; in vec3 aBlade; in float aIdx; out vec3 vP; out vec3 vN; out vec3 vUV; flat out vec4 vI;
void main(){
  Bark s = surf(aIdx, position.xy); float dist = distance(s.P, uCam), ms, rel = relief(s, dist, ms), k = smoothstep(.45, .8, ms)*smoothstep(uRelief*.42, uRelief*.2, dist)*smoothstep(.02, .06, s.r); vec3 P = s.P + s.N*rel;
  for (int i = 0; i < 4; i++) k *= smoothstep(1., 1.25, length((P - uHoles[i].xyz)*vec3(1., uHoleD[i].w, 1.))/uHoles[i].w);   // no moss inside the hollows
  k *= 1. - .95*uSnow*smoothstep(.1, .5, s.N.y);
  if (k < .05){ gl_Position = vec4(2., 2., 2., 1.); vP = P; vN = s.N; vUV = vec3(0.); vI = vec4(0.); return; }
  vec3 T = normalize(s.du), B = cross(s.N, T); float a = position.z*6.2832 + aBlade.z*2.1, sz = (.0035 + .0065*position.w)*k*(.6 + .8*textureLod(tNoise, P*7.3, 0.).g); vec3 o = T*cos(a) + B*sin(a), sd = cross(s.N, o);
  P += (o*aBlade.y*.65 + sd*aBlade.x*.10*(1. - aBlade.y*.85) + s.N*(aBlade.y*(1. - aBlade.y*.22) - .1))*sz; P += wind(P, s.flex);
  vP = P; vN = normalize(s.N + o*.6*aBlade.y); vUV = vec3(aBlade.x, aBlade.y, -3.); vI = vec4(position.w, fract(position.z*7.), 17., position.z); gl_Position = uVP*vec4(P, 1.);
}`;
// Everything small on the forest floor is planted by the GPU on a grid that follows the camera
export const SCATTER_VS = COMMON + /* glsl */`
in vec3 position; in vec3 normal; in vec3 aUV; in vec4 aPiv; in float aIdx; uniform vec4 uGrid; // cells per side, cell size, reach, kind
uniform vec4 uRect[12]; uniform vec4 uKindI; out vec3 vP; out vec3 vN; out vec3 vUV; flat out vec4 vI;
vec4 h42(vec2 p){ vec4 q = fract(vec4(p.xyxy)*vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw)*q.zywx); }
void main(){
  int n = int(uGrid.x), id = int(aIdx + .5); vec2 c = floor(uCam.xz/uGrid.y) + vec2(id % n, id / n) - uGrid.x*.5; vec4 h = h42(c + uGrid.w*37.), h2 = h42(c*1.7 + 91. + uGrid.w*13.); vec2 xz = (c + h.xy)*uGrid.y; float d = distance(xz, uCam.xz), kind = uGrid.w;
  vec4 g = groundAt(xz); vec3 q = vec3(xz.x, 0., xz.y); float n1 = texture(tNoise, q*.61).g, wet = texture(tNoise, q*.27).b, m = smoothstep(.02, .3, n1 - .53 + (wet - .45)*.7), patchy = texture(tNoise, q*.37 + kind*.21).a, keep, s;
  if (kind < 1.5){ keep = mix(1., .3, m)*(.55 + .7*patchy); s = mix(.055, .115, h2.x); } else if (kind < 2.5){ keep = smoothstep(.5, .66, patchy)*(.35 + m); s = mix(.10, .3, h2.x*h2.x); } else if (kind < 3.5){ keep = smoothstep(.53, .6, patchy)*.9; s = mix(.045, .085, h2.x); } else { keep = m*1.1; s = mix(.010, .024, h2.x); }
  if (kind > 4.5){ keep = smoothstep(.44, .60, texture(tNoise, q*.085 + .37).r*.75 + n1*.25)*uFlora.y*.85; s = mix(.085, .15, h2.x); } else if (kind > 2.5 && kind < 3.5) keep *= uFlora.x; else if (kind < 1.5) keep *= uFlora.z;
  keep *= 1. - uSnow*(kind < 1.5 ? .93 : kind < 2.5 ? .55 : .97);
  float up0 = g.x - uWater; if (up0 < .9){ if (kind < 1.5){ if (up0 < 0.) keep *= .07; } else if (kind < 2.5){ float b = smoothstep(.9, .3, up0); keep = mix(keep, .8, b); s *= 1. + b*.9; if (up0 < -.05) keep = 0.; } else if (up0 < .03) keep = 0.; }   // sedge on the banks; a few leaves afloat
  s *= smoothstep(uGrid.z, uGrid.z*.75, d); if (h.z > keep || s < .002){ gl_Position = vec4(2., 2., 2., 1.); vP = q; vN = q; vUV = q; vI = vec4(0.); return; }
  vec3 N = normalize(vec3(g.y, 1., g.z)); float a = h.w*6.2832, tl = kind < 1.5 ? .55 : .15; vec3 up = normalize(N + vec3(h2.y - .5, 0., h2.z - .5)*tl*2.), x = normalize(cross(up, vec3(sin(a), 0., cos(a)))), z = cross(x, up);
  vec3 p = position; float cu = kind < 1.5 ? (h2.w - .3)*1.5 : 0.; p.y += cu*(p.x*p.x*1.6 + (p.z - .5)*(p.z - .5)*.8); vec3 P = vec3(xz.x, g.x + (kind < 1.5 ? .004 + .016*h2.y : -.004), xz.y) + (x*p.x + up*p.y + z*p.z)*s;
  if (up0 < 0. && kind < 1.5){ N = vec3(0., 1., 0.); P = vec3(xz.x, uWater + .004, xz.y) + (vec3(cos(a), 0., sin(a))*p.x + vec3(-sin(a), 0., cos(a))*p.z)*s; up = N; x = vec3(cos(a), 0., sin(a)); z = cross(x, up); }
  else P.y += (textureLod(tNoise, vec3(xz.x, g.x, xz.y)*2.7, 0.).g - .5)*.05*smoothstep(2.1, 1.3, d)*(1. - .65*uSnow);
  if (up0 > 0.) P.y += uSnow*.014*smoothstep(.2, 1.1, d);
  if (kind > 1.5) P += vec3(sin(uTime*1.7 + xz.x*3. + p.y*2.), 0., cos(uTime*1.4 + xz.y*3.))*p.y*p.y*s*.10*(uGust + .15);
  vec3 e = P - uCam; float dc = length(e); if (kind > 1.5) P += e/(dc + 1e-4)*max(0., .12 - dc)*.9;
  vP = P; vN = normalize(x*normal.x + up*normal.y + z*normal.z); vUV = aUV; if (kind < 1.5){ vec4 r = uRect[int(h2.y*11.99)]; vUV = vec3(r.x + aUV.x*r.z, r.y + (1. - aUV.y)*r.w, uKindI.x); } vI = vec4(h2.z, h2.w, uKindI.y, h.x); gl_Position = uVP*vec4(P, 1.);
}`;

export const WOOD_FS = COMMON + LIGHT + MATFN + /* glsl */`
uniform vec4 uHoles[4], uHoleD[4];
in vec3 vP; in vec3 vR; in vec3 vN; in vec3 vT; in vec3 vB; in vec4 vU; in vec4 vTint; flat in vec4 vM; out vec4 o;
void main(){
  vec3 V = uCam - vP; float dist = length(V); V /= dist; vec4 m = uMat[int(vM.x)]; float mat = vM.x;
  float lv = clamp(log2(6.2832*vU.z/m.x), 0., 6.), l0 = floor(lv), f = smoothstep(.35, .65, lv - l0), k = exp2(l0);
  vec2 dx = dFdx(vU.xy)*k*.7, dy = dFdy(vU.xy)*k*.7, uv = vU.xy*k + vU.w; vec3 al, d;
  if (f < 1.){ al = textureGrad(tMatC, vec3(uv, mat), dx, dy).rgb; d = textureGrad(tMatD, vec3(uv, mat), dx, dy).rgb; }
  if (f > 0.){ vec2 u2 = vU.xy*k*2. + vU.w; vec3 a2 = textureGrad(tMatC, vec3(u2, mat), dx*2., dy*2.).rgb, d2 = textureGrad(tMatD, vec3(u2, mat), dx*2., dy*2.).rgb; al = f < 1. ? mix(al, a2, f) : a2; d = f < 1. ? mix(d, d2, f) : d2; }
  vec3 aP = abs(normalize(vN)), pX = dFdx(vP), pY = dFdy(vP); float st = smoothstep(1.35, 1.8, vTint.w);
  if (st > 0.){ vec2 q = aP.y > .75 ? vR.xz : aP.x > aP.z ? vec2(vR.z, -vR.y) : vec2(vR.x, -vR.y), qx = aP.y > .75 ? pX.xz : aP.x > aP.z ? vec2(pX.z, -pX.y) : vec2(pX.x, -pX.y), qy = aP.y > .75 ? pY.xz : aP.x > aP.z ? vec2(pY.z, -pY.y) : vec2(pY.x, -pY.y); float t = 1.5/m.x; al = mix(al, textureGrad(tMatC, vec3(q*t, mat), qx*t, qy*t).rgb, st); d = mix(d, textureGrad(tMatD, vec3(q*t, mat), qx*t, qy*t).rgb, st); }
  float near = smoothstep(1.3, .35, dist); if (near > 0.){ vec2 u3 = (f > .5 ? vU.xy*k*2. : vU.xy*k)*4.7 + .37; vec2 gx = dx*4.7*(1. + step(.5, f)), gy = dy*4.7*(1. + step(.5, f)); vec3 dd = textureGrad(tMatD, vec3(u3, mat), gx, gy).rgb; float cd = dot(textureGrad(tMatC, vec3(u3, mat), gx, gy).rgb, vec3(.33)); float fp = length(pX) + length(pY), w1 = smoothstep(.0055, .0015, fp), w2 = smoothstep(.0026, .0007, fp); vec4 g1 = texture(tNoise, vR*27.), g2 = texture(tNoise, vR*61.); float gr = (g1.r - .5)*w1 + (g2.g - .5)*w2; al *= mix(1., (.78 + .46*cd)*(1. + .7*gr), near); d.xy += ((dd.xy - .5)*.3 + (g1.ba - .5)*.22*w1 + (g2.ba - .5)*.18*w2)*near; d.b = clamp(d.b + (dd.b - .5)*.22*near, 0., 1.); }
  al = lin(al)*vTint.rgb; float h = d.b, big = texture(tNoise, vR*.35).a; al *= .72 + .56*big;
  vec3 N0 = normalize(vN), nt = vec3((d.xy*2. - 1.)*m.w, 1.); float rough = m.z, ao = mix(.42, 1., smoothstep(0., .62, h)), g = vR.y - groundAt(vR.xz).x;
  float ms = mossMask(vR, N0, vM.y, h);
  // crustose lichen in pale discs on the drier bark
  float li = texture(tNoise, vR*2.1).g*.6 + texture(tNoise, vR*6.7).r*.4; li = smoothstep(.66, .7, li + big*.12)*(1. - ms)*.5*smoothstep(.0,.35,vM.y)*step(vM.x, 5.5)*(vM.x > 2.5 && vM.x < 3.5 ? .35 : 1.); al = mix(al, vec3(.27,.31,.22)*(.7 + .5*h), li);
  if (ms > .003){
    vec3 an = abs(N0); vec2 mu = an.y > .62 ? vR.xz : an.x > an.z ? vR.zy : vR.xy; mu *= 2.7; vec3 gx = dFdx(vP)*2., gy = dFdy(vP)*2.; vec2 g1 = vec2(length(gx.xz) + abs(gx.y), 0.), g2 = vec2(0., length(gy.xz) + abs(gy.y));
    vec3 mc = lin(textureGrad(tMatC, vec3(mu, 9.), g1, g2).rgb); vec3 md = textureGrad(tMatD, vec3(mu, 9.), g1, g2).rgb;
    float fz = mix(.5, texture(tNoise, vR*19.).r, smoothstep(.012, .003, length(pX) + length(pY))); mc = mix(mc, vec3(.075,.115,.018), .62)*mix(vec3(.62,.75,.55), vec3(1.5,1.35,1.), texture(tNoise, vR*.9).b)*(.55 + .8*fz);
    float fuzz = pow(1. - max(dot(N0, V), 0.), 3.); mc *= 1. + fuzz*1.1;
    al = mix(al, mc, ms); nt = mix(nt, vec3((md.xy*2. - 1.)*.6, 1.), ms); rough = mix(rough, .97, ms); ao = mix(ao, mix(.62, 1., md.b), ms);
  }
  float sn = snowOn(vR, normalize(N0 + vec3(0., (h - .5)*.5, 0.))); if (sn > 0.){ al = mix(al, SNOW, sn); nt = mix(nt, vec3((texture(tNoise, vR*14.).rg - .5)*.5, 1.), sn); rough = mix(rough, .82, sn); ao = mix(ao, 1., sn); }
  float wt = wetOn(vR, N0.y)*(1. - sn); if (wt > 0.){ al *= mix(1., mix(.46, .74, ms), wt); rough = mix(rough, mix(.30, .6, ms), wt); }   // wet bark: darker, and it shines
  // hollows: bare rotten wood, darker the deeper it goes
  if (dist < 26.) for (int i = 0; i < 4; i++){ vec3 q = (vR - uHoles[i].xyz)*vec3(1., uHoleD[i].w, 1.); float l = length(q)/uHoles[i].w; if (l < 1.25){ float dp = -dot(q, uHoleD[i].xyz)/uHoles[i].w, k = smoothstep(1.12, .99, l)*smoothstep(-.02, .5, dp + (h - .5)*.18); al = mix(al, vec3(.115,.078,.048)*(.4 + .95*h), k); ao *= mix(1., .24, k*smoothstep(.0, .9, dp)); ms *= 1. - k; rough = mix(rough, .95, k); } }
  // soil and litter creep up where wood meets ground
  float gm = smoothstep(.13, .0, g + (h - .5)*.09 + (texture(tNoise, vR*3.).r - .5)*.12); if (gm > 0.){ vec3 lt = lin(texture(tMatC, vec3(vR.xz*.55, 10.)).rgb)*1.1; al = mix(al, lt, gm*.85); rough = mix(rough, .95, gm); }
  ao *= mix(.55, 1., smoothstep(-.05, .35, g));
  nt.xy *= mix(.42, 1., smoothstep(0., .5, abs(dot(N0, uSun))));   // raking light: ridges shade each other, so the pattern softens instead of breaking up into black and white
  Surf s; s.P = vP; s.V = V; s.N = normalize(normalize(vT)*nt.x + normalize(vB)*nt.y + N0*nt.z); s.albedo = al; s.trans = vec3(0.); s.rough = rough; s.ao = ao; s.spec = mix(mix(.75, .22, smoothstep(.6, .85, m.z)), .9, wt)*(1. - ms*.7);   // dry bark hardly shines
  if (!gl_FrontFacing){ o = vec4(al*giAt(vP + N0*.85, N0)*.55, 1.); return; }
  o = shade(s, rnd1());
}`;

// How large a leaf is today: swelling out of its bud in spring, gone once it has fallen. Oaks, beeches and hornbeams keep some
// dead ones through the winter, low down and on some trees only.
const GROWN = /* glsl */`
float grown(int kd, vec3 base, float ph, float tw){ vec4 L = uLeafy[kd]; if (L.x > .999 && L.y > .999) return 1.; float tn = stand(base), r = fract(ph*13.7 + tw*7.3), k = L.y; if (kd == 10) return fract(tw*7.3 + .2) < k ? L.x : 0.;
  k = k < .2 ? k*5.*smoothstep(.42, .72, tn)*smoothstep(15., 5., base.y) : clamp(k + (tn - .5)*1.5*min(k, 1. - k), 0., 1.); return r < k ? L.x*(1. + (fract(r*17.) - .5)*.7*(1. - L.x)) : 0.; }
`;
export const LEAF_VS = COMMON + FETCH + GROWN + /* glsl */`
in vec3 position; in vec3 normal; in vec3 aUV; in vec4 aPiv; in float aIdx; uniform sampler2D tTwig; uniform float uGrow, uFarK;
out vec3 vP; out vec3 vN; out vec3 vUV; flat out vec4 vI;
#ifdef CARD
out vec3 vX; out vec3 vY; out vec3 vZ;
#endif
void main(){
  int i = whose(aIdx)*3; vec4 A = T2(tTwig, i), q = T2(tTwig, i + 1), c = T2(tTwig, i + 2);
  vec3 base = placeP(A.xyz), p = position, n = normal; int kd = int(c.z + .5); float grow = uGrow, sc = A.w*iA.w; if (iB.w > .5 && uWho < .5){ float k = smoothstep(8., 15., distance(uCam.xz, iB.xz)); grow *= mix(1., .92, k)/sqrt(mix(1., uFarK, k)); } sc *= kd < 7 ? mix(grow, 1. + (grow - 1.)*.22, uBare) : grow;   // thinned with distance, so the leaves left over grow
#ifndef SHADOW
  float ph = aPiv.w*6.2832 + c.w*40., amp = uGust*(.5 + .5*sin(dot(base.xz, vec2(.11,.07)) - uTime*.5)) + .1, near = exp(-dot(base - uShake.xyz, base - uShake.xyz)*1.2);
  float fl = sin(uTime*(4.2 + 3.*aPiv.w) + ph)*.6 + sin(uTime*1.9 + ph*1.7) + near*abs(uShake.w)*26.*sin(uTime*19. + ph);
#ifndef CARD
  if (uWet.y > .02){ float t = uTime*.8 + c.w*17. + aPiv.w*5.3, k = floor(t), h = fract(sin(k*91.7 + c.w*43. + aPiv.w*77.)*4375.5); t = fract(t); fl += step(h, uWet.y*.5)*exp(-t*7.)*sin(t*46.)*4./(amp + .3); }   // a drop strikes: the leaf nods and springs back
#endif
  p += n*length(p - aPiv.xyz)*fl*.11*amp;
#endif
  if (kd == 13) sc *= uLeafy[13].x;
#ifndef CARD
  if (aUV.z >= 0. && (kd < 7 || kd == 10)) p = aPiv.xyz + (p - aPiv.xyz)*grown(kd, base, aPiv.w, c.w);
#endif
  vec3 w = placeN(rotq(q, p))*sc; base += wind(base, c.x); vec3 P = base + w;
  vN = placeN(rotq(q, n));
#ifndef SHADOW
  vec3 e = P - uCam; float dc = length(e); e -= uStand.xyz*min(0., dot(e, uStand.xyz))*uStand.w; P += e/(dc + 1e-4)*max(0., .2 - dc)*.8*smoothstep(.0, .12, length(w));   // leaves part around the squirrel: sideways, never into the bark, and still attached
#endif
#ifdef CARD
  vX = placeN(rotq(q, vec3(1,0,0))); vY = placeN(rotq(q, vec3(0,1,0))); vZ = placeN(rotq(q, vec3(0,0,1)));
#endif
  if (aUV.z > -5.5 && aUV.z < -4.5 && c.y > .3) P = base;   // not every lily is in flower
  vP = P; vUV = aUV; vI = vec4(c.y, c.w, c.z, aPiv.w); gl_Position = uVP*vec4(P, 1.);
}`;

// Autumn: green gives way to the first colour of the species and that to the last, leaf by leaf, one tree ahead of the other.
const TURN = `uniform vec4 uTurnA[18], uTurnB[18]; // first and last colour; mean brightness of the scanned leaf
vec3 turned(vec3 green, float lum, int kd, float r1, float r2, float tn){ float T = uLeafy[kd].z; if (T < .002) return green; float q = clamp(lum/uTurnA[kd].w, .35, 1.8), t = clamp(T*1.95 - .42*r1 - .22*r2 - .31*tn + (q - 1.)*.10*step(T, .98), 0., 1.); vec3 c = mix(green, uTurnA[kd].rgb*q, smoothstep(.0, .5, t)); return mix(c, uTurnB[kd].rgb*q, smoothstep(.62, 1., t)); }
`;
export const LEAF_FS = COMMON + LIGHT + /* glsl */`
in vec3 vP; in vec3 vN; in vec3 vUV; flat in vec4 vI; out vec4 o;
uniform sampler2DArray tLeafC, tLeafN; uniform vec4 uKind[18]; // tint rgb, translucency
${TURN}
#ifdef CARD
in vec3 vX; in vec3 vY; in vec3 vZ; uniform sampler2DArray tImpC, tImpN;
#endif
void main(){
  vec3 V = uCam - vP; float dist = length(V); V /= dist; float r = rnd1(); vec4 k = uKind[int(vI.z)]; vec3 al, N; float ao = 1., stem = 0., code = floor(-vUV.z + .5);   // below zero: no leaf picture, but stem, needle, moss, lily pad, petal, plume
#ifdef CARD
  vec4 c = texture(tImpC, vUV); vec2 px = fwidth(vUV.xy)*512.; float mip = max(0., .5*log2(max(dot(px,px), 1.)));
  float bare = vI.z < 6.5 ? uBare : 0.; if (c.a*(1. + mip*mix(.32, .10, bare)) < mix(.42, r*.7 + .12*(1. - bare) + .02*bare, smoothstep(.6, 2.5, mip))) discard;   // bare twigs thinner than a pixel become a haze, as they do to the eye
  vec4 nn = texture(tImpN, vUV); al = c.rgb/max(c.a, .05); al *= al; vec3 nl = nn.xyz*2./max(c.a,.05) - 1.; N = normalize(vX*nl.x + vY*nl.y + vZ*max(nl.z, .15)); ao = mix(.5, 1., clamp(nn.a/max(c.a,.05),0.,1.));
  if (nl.z < -.2) stem = 0.;
#else
  if (code > 6.5){ al = mix(vec3(.19,.095,.06), vec3(.30,.18,.11), vI.w); N = normalize(vN); }   // winter buds
  else if (code > 5.5){ al = mix(vec3(.10,.062,.045), vec3(.21,.155,.12), vI.w); N = normalize(vN); }
  else if (code > 4.5){ al = mix(vec3(.62,.56,.24), vec3(.80,.80,.78), smoothstep(.04, .3, vUV.y)); N = normalize(vN); }
  else if (code > 3.5){ float a = vUV.x*6.2832, vein = smoothstep(.93, 1., cos(a*11.))*(1. - vUV.y*.8); al = mix(vec3(.040,.082,.020), vec3(.075,.118,.030), texture(tNoise, vP*3.1).r + vein*.5); al = mix(al, vec3(.12,.055,.030), smoothstep(.86, 1., vUV.y)*.6 + .5*smoothstep(.72, .8, texture(tNoise, vP*7.).g)); N = normalize(vN); }
  else if (vUV.z < -2.5){ al = mix(vec3(.036,.060,.010), vec3(.15,.20,.04), vUV.y); N = normalize(vN); }
  else if (vUV.z < 0.){ stem = 1.; al = vUV.z < -1.5 ? vec3(.034,.062,.020)*(.7 + .6*vI.w) : vI.z > 11.5 && vI.z < 12.5 ? mix(vec3(.105,.135,.045), vec3(.20,.17,.075), vI.w) : vI.z > 15.5 && vI.z < 16.5 ? mix(vec3(.17,.20,.07), vec3(.22,.12,.07), vI.w) : vec3(.085,.062,.034); N = normalize(vN); if (vUV.z < -1.5) stem = 0.; }
  else {
    vec4 c = texture(tLeafC, vUV); vec2 px = fwidth(vUV.xy)*1024.; float mip = max(0., .5*log2(max(dot(px,px), 1.)));
    if (c.a*(1. + mip*.22) < mix(.5, r*.6 + .2, smoothstep(1., 4., mip))) discard;
    al = lin(c.rgb); N = normalize(vN); if (!gl_FrontFacing) N = -N;
  #ifdef LOD0
    vec3 p1 = dFdx(vP), p2 = dFdy(vP); vec2 u1 = dFdx(vUV.xy), u2 = dFdy(vUV.xy); vec3 T = normalize(p1*u2.y - p2*u1.y + 1e-9), B = normalize(p2*u1.x - p1*u2.x + 1e-9); float hs = sign(u1.x*u2.y - u2.x*u1.y);
    vec2 nm = texture(tLeafN, vUV).rg*2. - 1.; N = normalize(N + (T*nm.x*hs - B*nm.y*hs)*.75);
  #endif
  }
#endif
  if (dist < .11 && vI.z < 13.5 && r > smoothstep(.03, .11, dist)) discard;
  float up = dot(N, V); if (up < 0.) N = -N;
  float v1 = vI.x, v2 = fract(vI.w*7.7 + vI.y*3.1);
  vec3 tint = mix(vec3(.8,.9,.82), vec3(1.22,1.1,.9), v1)*mix(.82, 1.2, v2); int kd = int(vI.z + .5); float petal = step(4.5, code)*step(code, 5.5);
#ifdef CARD
  al *= kd < 7 ? tint*mix(vec3(1.), mix(vec3(.80,1.05,1.), vec3(1.2,.88,.8), fract(vI.x*5.3 + vI.y*2.1)*.55 + stand(vP)*.45), smoothstep(0., .3, uLeafy[kd].z)*step(uLeafy[kd].z, .99)) : k.rgb*tint;   // the colours of the season are in the picture already
#else
  if (stem + petal < .5){ float lm = dot(al, vec3(.3,.6,.1)); al *= k.rgb*tint; if (kd == 14) al *= mix(vec3(1.), mix(vec3(1.05,1.65,.95), vec3(1.08,.86,.75), smoothstep(.25, .75, fract(vI.w*9.1 + vI.y*3.))), uFlora.w); if ((vUV.z >= 0. && (kd < 7 || kd == 10)) || kd == 12 || kd == 15) al = turned(al, vUV.z >= 0. ? lm : uTurnA[kd].w*(.7 + .5*vI.w), kd, fract(vI.w*5.9 + vI.y*3.), vI.x, stand(vP))*mix(vec3(1.), tint, step(.002, uLeafy[kd].z)*.5); }
#endif
#ifndef CARD
  if (vI.z > 7.5 && vI.z < 8.5 && vUV.z >= 0.) al *= vec3(.62,.60,.70);   // scanned fir sprays, darkened to the green of spruce
#endif
  Surf s; s.P = vP; s.N = N; s.V = V; s.albedo = al; s.trans = stem > .5 || code > 6.5 ? vec3(0.) : petal > .5 ? al*.7 : al*mix(vec3(1.38,1.28,.52), vec3(1.25,1.08,.60), kd < 7 ? uLeafy[kd].z : 0.)*k.a;
#ifdef CARD
  if (kd < 7) s.trans *= uLeafy[kd].y;
#endif
  s.rough = code > 2.5 && code < 3.5 ? .95 : code > 3.5 && code < 4.5 ? .34 : .5; s.ao = ao; s.spec = code > 2.5 && code < 3.5 ? .08 : .75;
  float sn = snowOn(vP, N)*(kd == 14 ? .4 : 1.); if (sn > 0.){ s.albedo = mix(s.albedo, SNOW, sn); s.trans *= 1. - sn; s.rough = mix(s.rough, .82, sn); s.ao = mix(s.ao, 1., sn); s.spec *= 1. - sn*.6; }
  if (uWet.x > .01 && !(code > 2.5 && code < 3.5)){ float w = uWet.x*(1. - sn); s.albedo *= mix(1., kd == 14 ? .60 : .88, w); s.rough = mix(s.rough, .17, w*.75); s.spec = mix(s.spec, 1.1, w); }
  o = shade(s, r);
}`;

// Twigs seen from above, baked once into small pictures used at a distance
export const BAKE_VS = /* glsl */`precision highp float; in vec3 position; in vec3 normal; in vec3 aUV; in vec4 aPiv; uniform vec4 uBox, uLeafy[18]; uniform float uWhat, uFat; out vec3 vN; out vec3 vUV; out float vZ; out float vR;
void main(){ vN = normal; vUV = aUV; vR = aPiv.w; vec3 p = position; if (aUV.z >= 0. && uWhat < 6.5){ vec4 L = uLeafy[int(uWhat + .5)]; float r = fract(aPiv.w*13.7 + .31); p = aPiv.xyz + (p - aPiv.xyz)*((r < L.y && L.y > .2) || L.y > .999 ? L.x : 0.); } if (aUV.z < -6.5) p = aPiv.xyz; else if (aUV.z < -.5 && uWhat < 6.5) p += normal*uFat; vZ = p.z; gl_Position = vec4((p.x - uBox.x)/(uBox.y - uBox.x)*2. - 1., (p.y - uBox.z)/(uBox.w - uBox.z)*2. - 1., -p.z, 1.); }`;
export const BAKE_FS = /* glsl */`precision highp float; precision highp sampler2DArray; in vec3 vN; in vec3 vUV; in float vZ; in float vR; out vec4 o; uniform sampler2DArray tLeafC; uniform float uPass, uWhat; uniform vec4 uLeafy[18], uKind[18];
${TURN}
vec3 lin(vec3 c){ return c*c*(c*.305306 + .682171) + c*.012523; }
void main(){ vec3 al; if (vUV.z < 0.) al = vUV.z < -6.5 ? vec3(.16,.09,.055) : vUV.z < -5.5 ? mix(vec3(.10,.062,.045), vec3(.21,.155,.12), vR) : vUV.z < -1.5 ? vec3(.034,.078,.020)*(.7 + .6*vR) : vec3(.085,.062,.034); else { vec4 c = texture(tLeafC, vUV); if (c.a < .45) discard; al = lin(c.rgb); if (uWhat < 6.5){ int kd = int(uWhat + .5); al = turned(al*uKind[kd].rgb, dot(al, vec3(.3,.6,.1)), kd, fract(vR*5.9), .5, .5); } }
  vec3 n = normalize(vN); if (n.z < 0.) n = -n; o = uPass < .5 ? vec4(sqrt(al), 1.) : vec4(n*.5 + .5, clamp(.75 + vZ*1.6, 0., 1.)); }`;

export const CUT_FS = /* glsl */`precision highp float; precision highp sampler2DArray; in vec3 vUV; out vec4 o; uniform sampler2DArray tLeafC;
void main(){ if (vUV.z >= 0. && texture(tLeafC, vUV).a < .45) discard; o = vec4(1.); }`;
export const NONE_FS = /* glsl */`precision highp float; out vec4 o; void main(){ o = vec4(1.); }`;

export const GROUND_VS = COMMON + MATFN + /* glsl */`
in vec2 position; uniform vec4 uRing; // origin.xy, scale, relief fade radius
out vec3 vP; out vec3 vN;
void main(){
  vec2 xz = uRing.xy + position*uRing.z; vec4 g = groundAt(xz); vec3 P = vec3(xz.x, g.x, xz.y);
#ifndef SHADOW
  float fade = smoothstep(uRing.w, uRing.w*.6, distance(xz, uCam.xz));
  if (fade > 0.){ float mip = log2(max(distance(P, uCam)*3., 1.)), l = textureLod(tMatD, vec3(xz*.55, 10.), mip).b, s = textureLod(tMatD, vec3(xz*.48 + .3, 11.), mip).b; float n = texture(tNoise, P*vec3(.13,.1,.13)).r; P.y += ((mix(l, s, smoothstep(.45,.55,n)) - .5)*.045 + (textureLod(tNoise, P*2.7, 0.).g - .5)*.05)*fade*(1. - .65*uSnow); }
#endif
  P.y += uSnow*.014*smoothstep(0., .1, P.y - uWater)*smoothstep(.2, 1.1, distance(P, uCam));
  vP = P; vN = vec3(g.y, sqrt(max(0., 1. - g.y*g.y - g.z*g.z)), g.z); gl_Position = uVP*vec4(P, 1.);
}`;
export const GROUND_FS = COMMON + LIGHT + MATFN + /* glsl */`
in vec3 vP; in vec3 vN; out vec4 o;
void main(){
  vec3 V = uCam - vP; float dist = length(V); V /= dist; vec2 xz = vP.xz; vec3 q = vec3(xz.x, 0., xz.y);
  float n = texture(tNoise, q*.13).r, n2 = texture(tNoise, q*.61).g, wet = texture(tNoise, q*.27).b;
  vec2 u1 = xz*.55, u2 = mat2(.8,.6,-.6,.8)*xz*.48 + .3; vec3 c1 = texture(tMatC, vec3(u1, 10.)).rgb, d1 = texture(tMatD, vec3(u1, 10.)).rgb, c2 = texture(tMatC, vec3(u2, 11.)).rgb, d2 = texture(tMatD, vec3(u2, 11.)).rgb;
  float k = smoothstep(-.12, .12, (n - .5)*1.6 + (d2.b - d1.b)*.35); vec3 l2 = lin(c2); l2 = mix(vec3(dot(l2, vec3(.35,.5,.15))), l2, .5)*vec3(.62,.58,.52); vec3 al = mix(lin(c1)*vec3(.95,.98,.92), l2, k), nt = mix(d1, d2, k); float h = nt.b;
  float ms = smoothstep(.02, .3, n2 - .53 + (wet - .45)*.7 + (h - .5)*.12);
  vec3 mc = lin(texture(tMatC, vec3(xz*2.3, 9.)).rgb), md = texture(tMatD, vec3(xz*2.3, 9.)).rgb; mc = mix(mc, vec3(.07,.11,.018), .5)*(.6 + .8*texture(tNoise, vP*15.).r);
  float up0 = vP.y - uWater, wetb = smoothstep(.17 + .12*n2, .01, up0); ms *= 1. - smoothstep(.05, -.12, up0);
  al *= mix(vec3(1.), vec3(1.22,1.08,.80), uFlora.w); al = mix(al, mc, ms); nt = mix(nt, md, ms*.8); al *= .7 + .6*texture(tNoise, q*1.7).a;
  // spring: anemones beyond the ones that are planted leaf by leaf
  if (uFlora.y > .01){ float pa = smoothstep(.44, .60, texture(tNoise, q*.085 + .37).r*.75 + n2*.25)*uFlora.y*smoothstep(2.6, 4.2, dist)*smoothstep(.1, .3, up0); vec2 e = xz/.13, c = floor(e); vec3 h3 = fract(sin(vec3(dot(c, vec2(127.1,311.7)), dot(c, vec2(269.5,183.3)), dot(c, vec2(419.2,371.9))))*43758.5453); float w = smoothstep(.05, .35, length(fwidth(e))); al = mix(al, vec3(.055,.095,.022), pa*.55); al = mix(al, vec3(.78,.80,.78), pa*mix(smoothstep(.17, .11, length(e - c - .25 - .5*h3.xy))*step(h3.z, .62), .055, w)); }
  // wet at the waterline; below it silt gathers, and the light that gets down there ripples and turns brown
  al *= mix(1., .48, wetb); if (up0 < 0.){ float dp = -up0; al = mix(al, vec3(.085,.066,.040)*(.55 + .9*texture(tNoise, q*2.3).r), smoothstep(.02, .7, dp + (n2 - .5)*.5)*.85); float c1 = texture(tNoise, vec3(xz*.85 + uTime*.05, uTime*.11)).r, c2 = texture(tNoise, vec3(xz.yx*1.15 - uTime*.04, .5 - uTime*.09)).g, ca = pow(clamp(1. - abs(c1 - c2)*3.2, 0., 1.), 5.); al *= exp(-dp*vec3(.75,.5,.85))*mix(1., .62 + 1.9*ca, smoothstep(.0, .12, dp)*smoothstep(1.8, .3, dp)); }
  vec3 N0 = normalize(vN); vec2 t = (nt.xy*2. - 1.)*1.1; Surf s; s.P = vP; s.V = V; s.N = normalize(N0 + vec3(t.x, 0., -t.y)); s.albedo = al; s.trans = vec3(0.); s.rough = mix(.9, .42, wetb*step(0., up0)); s.ao = mix(.5, 1., smoothstep(.05, .6, nt.b)); s.spec = .6;
  if (uWet.x > .01){ float w = uWet.x*smoothstep(-.02, .02, up0)*mix(.7, 1., n2); s.albedo *= mix(1., mix(.52, .75, ms), w); s.rough = mix(s.rough, mix(.33, .7, ms), w); s.spec = mix(s.spec, .9, w*(1. - ms*.6)); al = s.albedo; }
  // snow: litter and moss still show through where it is thin; close by, single crystals catch the light
  if (uSnow > .01){ float sn = smoothstep(0., .22, uSnow*1.3 - .62 + (n2 - .5)*.95 + (n - .5)*.5 - (h - .5)*.55)*smoothstep(.02, .16, up0); vec3 nb = texture(tNoise, vP*5.).rgb*.6 + texture(tNoise, vP*17.).gbr*.4 - .5; s.albedo = mix(al, SNOW*(.93 + .14*texture(tNoise, vP*31.).a), sn); s.N = normalize(mix(s.N, N0 + vec3(nb.x, 0., nb.y)*.38, sn)); s.rough = mix(s.rough, .8, sn); s.ao = mix(s.ao, 1., sn); s.spec = mix(s.spec, .3, sn);
    if (dist < 5. && sn > .5){ vec2 c = floor(xz*420.), f = fract(sin(vec2(dot(c, vec2(127.1,311.7)), dot(c, vec2(269.5,183.3))))*43758.5453); if (f.x > .74){ vec3 H = normalize(uSun + V), cr = normalize(N0 + vec3(f.y - .5, 0., fract(f.y*57.) - .5)*1.7); float tw = smoothstep(.965, .995, dot(cr, H))*smoothstep(.42, .2, length(fract(xz*420.) - .5))*smoothstep(.0042, .0012, length(fwidth(xz)))*.8; s.N = normalize(mix(s.N, H, tw)); s.rough = mix(s.rough, .16, tw); s.spec = mix(s.spec, .8, tw); } } }
  o = shade(s, rnd1());
}`;

export const SCREEN_VS = /* glsl */`precision highp float; in vec2 position; out vec2 vUv; void main(){ vUv = position*.5 + .5; gl_Position = vec4(position, SKYZ, 1.); }`;
export const SKYFN = /* glsl */`
uniform highp sampler2D tSky; uniform vec3 uGlow;   // the sky of the hour, laid out by angle from the sun and height; computed in almanac.js
vec3 skyCol(vec3 d, vec3 sun){
  float mu = max(dot(d, sun), 0.), a = dot(normalize(d.xz + 1e-5), normalize(sun.xz + 1e-5)); vec3 c = texture(tSky, vec2((a*.5 + .5)*31. + .5, sqrt(asin(clamp(d.y, 0., 1.))*.63662)*23. + .5)/vec2(32., 24.)).rgb;
  return c + uGlow*(.35*pow(mu, 6.) + 1.1*pow(mu, 48.));
}`;
export const CLOUDS = /* glsl */`
uniform vec3 uCloud; uniform vec4 uSkyP; // stars, more or less cloud, night, moon
float cloud(vec3 d){ if (d.y < .02) return 0.; vec2 p = d.xz/(d.y + .12)*.9 + uTime*.0016; float f = texture(tNoise, vec3(p*.21, .3)).r*.55 + texture(tNoise, vec3(p*.47, .6)).g*.28 + texture(tNoise, vec3(p*1.1, .1)).b*.17 + texture(tNoise, vec3(p*2.6, .8)).r*.07; return smoothstep(.52, .78, f + uSkyP.y)*smoothstep(.02, .25, d.y)*.8; }
vec3 heaven(vec3 d){ return mix(skyCol(d, uSun), uCloud*(.75 + .5*pow(max(dot(d,uSun),0.), 4.)), cloud(d)); }`;
export const SKY_FS = COMMON + SKYFN + CLOUDS + /* glsl */`
in vec2 vUv; out vec4 o; uniform mat4 uIVP;
uniform vec3 uTrue; uniform vec4 uMoonD; // where the sun really stands; the moon, and how clearly it shows
vec4 h4(vec3 p){ vec4 q = fract(p.xyzx*vec4(.1031, .1030, .0973, .1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw)*q.zywx); }
vec3 stars(vec3 d, float px){ vec3 a = abs(d); float f = a.x > a.y && a.x > a.z ? 0. : a.y > a.z ? 1. : 2.; vec2 u = f < .5 ? d.yz/a.x : f < 1.5 ? d.xz/a.y : d.xy/a.z; f += 3.*step(0., f < .5 ? d.x : f < 1.5 ? d.y : d.z); vec3 s = vec3(0.);
  for (int l = 0; l < 2; l++){ float n = l == 0 ? 26. : 64.; vec2 q = u*n, c = floor(q); vec4 h = h4(vec3(c + 200., f*7. + float(l)*31. + 3.)); vec2 e = (q - c - .15 - .7*h.xy)/n; float m = l == 0 ? pow(h.z, 9.)*1.3 + .03 : pow(h.z, 5.)*.10 + .004, tw = 1. + .22*sin(uTime*(3. + 6.*h.x) + h.w*40.); s += mix(vec3(1.,.82,.62), vec3(.72,.85,1.2), h.w)*m*tw*exp(-dot(e, e)/(px*px)*1.6)*step(.45, fract(h.x*7.3)); }
  float band = exp(-pow(dot(d, vec3(.55,.42,-.72))*3.6, 2.)); s += vec3(.9,.95,1.1)*band*.011*smoothstep(.25, .75, texture(tNoise, d*1.1).r*.7 + texture(tNoise, d*3.1).g*.3); return s*smoothstep(0., .25, d.y); }
void main(){ vec4 a = uIVP*vec4(vUv*2. - 1., 1., 1.); vec3 d = normalize(a.xyz/a.w - uCam), c = heaven(d); float px = max(length(fwidth(d))*.62, .0005), veil = 1. - cloud(d), disc = 0.;
  if (uMoonD.w > .01){ vec3 x = normalize(cross(uMoonD.xyz, vec3(0.,1.,0.))), y = cross(x, uMoonD.xyz); vec2 m = vec2(dot(d, x), dot(d, y))/.0068; float r = length(m); disc = step(0., dot(d, uMoonD.xyz))*smoothstep(1.06, .92, r)*uMoonD.w; if (disc > 0.){ float sea = smoothstep(.42, .60, texture(tNoise, vec3(m*.16 + .3, .4)).r*.65 + texture(tNoise, vec3(m*.37 + .1, .7)).g*.35 - m.x*.06); c = mix(c, vec3(1.0,.95,.84)*mix(1.25, .62, sea)*sqrt(max(1. - r*r*.35, 0.)), disc*veil); } }
  c += uSunCol*24.*(1. - uSkyP.w)*smoothstep(.99988, .99996, dot(d, uTrue))*veil;
  if (uSkyP.x > .004) c += stars(d, px)*uSkyP.x*veil*(1. - disc); o = vec4(c, 0.); }`;

// ---- light baking -------------------------------------------------------------------------------------------------
export const SUNVOX_FS = /* glsl */`precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o; uniform sampler3D tVox; uniform vec3 uGIo, uGIs, uSun; uniform float uZ;
void main(){ vec3 p = vec3(vUv, uZ), st = uSun*uGIs*.8; float t = 0.; p += st*.5; for (int i = 0; i < 44; i++){ if (p.x<0.||p.y<0.||p.z<0.||p.x>1.||p.y>1.||p.z>1.) break; vec4 v = texture(tVox, p); t += (v.r*.5 + v.g*3.)*.8; p += st; } float T = exp(-t); o = vec4(T, T, T, 1.); }`;
export const FOLD_FS = /* glsl */`precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o; uniform sampler3D tA, tB; uniform vec3 uA, uB; uniform float uZ; void main(){ vec3 p = vec3(vUv, uZ); o = vec4(textureLod(tA, p, 0.).rgb*uA + textureLod(tB, p, 0.).rgb*uB, 1.); }`;
export const GI_FS = /* glsl */`precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o; uniform sampler3D tVox, tSunV, tPrev; uniform vec3 uGIo, uGIs, uSun, uSunCol; uniform float uZ, uOut, uBounce, uWater; uniform sampler2D tGround; uniform vec4 uGround; uniform vec3 uFloorA, uCrownA, uBank;` + SKYFN + /* glsl */`
void main(){
  vec3 q0 = vec3(vUv, uZ), P = q0/uGIs + uGIo; P.y = max(P.y, max(texture(tGround, P.xz/uGround.x + .5).r, uWater) + .12); vec3 c0 = vec3(0.), c1 = vec3(0.); const int ND = 40;
  for (int i = 0; i < ND; i++){
    float fi = float(i) + .5, y = 1. - 2.*fi/float(ND), r = sqrt(1. - y*y), a = fi*2.399963; vec3 d = vec3(cos(a)*r, y, sin(a)*r), L = vec3(0.); float T = 1., t = .35, ds = .7;
    for (int s = 0; s < 16; s++){
      vec3 w = P + d*t, q = (w - uGIo)*uGIs;
      if (q.y > 1. || q.x < 0. || q.z < 0. || q.x > 1. || q.z > 1.) break;   // out over the lake, or above the crowns
      if (w.y < 1.7){ float gr = texture(tGround, w.xz/uGround.x + .5).r;
        if (w.y < uWater && gr < uWater - .1){ L += T*(vec3(.010,.016,.010)*uSunCol*uSun.y + skyCol(normalize(vec3(d.x, .25, d.z)), uSun)*.09); T = 0.; break; }
        if (w.y < gr){ float sv = texture(tSunV, vec3(q.x, clamp(q.y, .05, 1.), q.z)).r; L += T*uFloorA*(uSunCol*sv*uSun.y/3.14159 + uBounce*texture(tPrev, q).rgb); T = 0.; break; } }
      vec4 v = texture(tVox, q);
      float k = 1. - exp(-(v.r*.5 + v.g*1.8)*ds), sv = texture(tSunV, q).r; vec3 al = mix(uCrownA, vec3(.11,.095,.075), v.g/(v.g + v.r*.2 + 1e-4));
      L += T*k*al*(uSunCol*sv*.32 + uBounce*texture(tPrev, q).rgb*1.6); T *= 1. - k; if (T < .02) break; t += ds; ds *= 1.2;
    }
    L += T*(d.y > 0. ? mix(uBank, skyCol(d, uSun), smoothstep(.06, .2, d.y)) : uBank*.44); c0 += L; c1 += d*dot(L, vec3(.3,.6,.1));
  }
  c0 /= float(ND); c1 /= float(ND); o = uOut < .5 ? vec4(c0, 1.) : vec4(2.*c1/max(dot(c0, vec3(.3,.6,.1)), 1e-4), 1.);
}`;

// ---- screen passes ------------------------------------------------------------------------------------------------
export const HALF_FS = COMMON + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D tDepth; uniform mat4 uIVP; uniform vec4 uRes; uniform vec2 uProj; uniform float uSteps, uAO;
vec3 wpos(vec2 uv){ float z = texture(tDepth, uv).r; vec4 a = uIVP*vec4(vec3(uv, z)*2. - 1., 1.); return a.xyz/a.w; }
void main(){
  vec2 uv0 = (floor(vUv*uRes.xy) + .5)*uRes.zw; vec3 P = wpos(uv0), D = P - uCam; float len = length(D); D /= len; float r = ign(gl_FragCoord.xy + 5.588238*mod(uFrame, 64.)), r2 = fract(r*13.7 + .23);
  // light shafts
  float L = min(len, 46.), acc = 0., n = uSunCol.g < .004 ? 0. : uSteps; float pt = 0.; bool late = fract(r*3.7 + .29) < uShMix;
  for (float i = 0.; i < n; i++){ float f = (i + r)/n; f *= f; float t = f*L, dt = t - pt; pt = t; vec3 w = uCam + D*t; vec3 s = late ? (uShMB*vec4(w, 1.)).xyz : (uShM*vec4(w, 1.)).xyz; float v = 1.; if (s.x > 0. && s.y > 0. && s.x < 1. && s.y < 1.) v = step(s.z - .0012, late ? textureLod(tShadowB, s.xy, 0.).r : textureLod(tShadow, s.xy, 0.).r);
    float den = (.5 + 1.1*smoothstep(.35, .75, texture(tNoise, w*vec3(.05,.08,.05) + vec3(uTime*.006, 0., uTime*.004)).r))*exp(-max(w.y - 2., 0.)*.045); acc += v*dt*den*exp(-t*.012); }
  float mu = dot(D, uSun), g = .62, ph = (1. - g*g)/pow(1. + g*g - 2.*g*mu, 1.5)*.0796; 
  // ambient occlusion in small and large radius
  float ao = 1.; if (len < 60. && uAO > 0.){ vec2 e = uRes.zw; vec3 a1 = wpos(uv0 + vec2(e.x,0.)) - P, a2 = P - wpos(uv0 - vec2(e.x,0.)), b1 = wpos(uv0 + vec2(0.,e.y)) - P, b2 = P - wpos(uv0 - vec2(0.,e.y)); vec3 N = normalize(cross(dot(a1,a1) < dot(a2,a2) ? a1 : a2, dot(b1,b1) < dot(b2,b2) ? b1 : b2));
    float rad = clamp(len*.16, .04, 1.1), px = rad*uProj.y/len*.5, oc = 0.; for (float i = 0.; i < uAO; i++){ float a = (i + r)*2.399963*1.0 + r2*6.2832, d = (i + .5)/uAO; vec2 u = uv0 + vec2(cos(a)*uProj.x/uProj.y, sin(a))*px*d; vec3 S = wpos(u) - P; float l2 = dot(S,S); oc += max(0., dot(S, N)/sqrt(l2 + 1e-6) - .12)*smoothstep(rad*rad*1.6, rad*rad*.2, l2); } ao = clamp(1. - oc*2.1/uAO, 0., 1.); }
  o = vec4(acc*ph, ao, len, 1.);
}`;
export const COMP_FS = COMMON + LIGHT + SKYFN + CLOUDS + /* glsl */`
in vec2 vUv; out vec4 o; uniform sampler2D tColor, tHalf, tDepth, tPano; uniform mat4 uIVP; uniform vec4 uRes; uniform vec2 uProj; uniform float uFog, uNight; uniform vec4 uRipple[6]; uniform vec2 uPanoV; uniform float uOpen;
float viewZ(float z){ return .013*2600./(2600. - z*(2600. - .013)); }
vec3 world(vec2 uv, float z){ vec4 a = uIVP*vec4(vec3(uv, z)*2. - 1., 1.); return a.xyz/a.w; }
vec3 haze(vec3 col, vec3 A, vec3 D, float d, float hg, float sky){
  float low = 0.; if (uAir.x > .0005){ float l = min(d, 400.), dy = D.y*l*.55; low = uAir.x*l*exp(-.55*max(A.y - uWater, 0.))*(abs(dy) < .002 ? 1. : (1. - exp(-max(dy, -18.)))/dy); if (low > .003) low *= .35 + 1.5*texture(tNoise, vec3((A.xz + D.xz*min(d*.6, 26.))*.03 + uTime*vec2(.004,.002), uTime*.006)).r; }   // pooled on the water
  float mist = 1. - exp(-(min(d, 60.)*uFog*hg + max(d - 60., 0.)*mix(.0011, .02, uAir.w*uAir.w)*(1. - sky) + low)); vec3 q = (A + D*min(d*.5, 14.) - uGIo)*uGIs, amb = texture(tGI0, clamp(q, 0., 1.)).rgb*.55, far = skyCol(normalize(vec3(D.x, max(D.y, .03), D.z)), uSun)*vec3(.62,.7,.74);
  return mix(col, mix(amb, far, smoothstep(45., 260., d)), mist*mix(1., mix(.35, .95, uAir.w), step(.5, sky)*smoothstep(.0, .1, D.y))); }
// Slope of the lake: a faint swell, small ripples where a breath of wind touches down, rings where something fell in.
vec2 slope(vec2 p, float foot, out float lost){
  float air = smoothstep(.40, .74, texture(tNoise, vec3(p*.017 + uTime*vec2(.011,.006), .3)).r)*(.25 + uGust), ph = texture(tNoise, vec3(p*.06, uTime*.02)).g*9.; vec2 s = vec2(0.); lost = 0.;
  for (float i = 0.; i < WAVES; i++){ float L = .19*pow(1.57*7./WAVES, i), k = 6.2832/L, a = .55 + sin(i*2.4 + 1.)*1.35 + (ph - 4.5)*.05, amp = (i < 3.5 ? .030*air + .0012 : .0065 + .009*air); vec2 d = vec2(cos(a), sin(a)); float see = smoothstep(L*.6, L*.18, foot), w2 = texture(tNoise, vec3(p*.21/L*.25 + i*.37, i*.13)).b*7.; s += d*cos(dot(p, d)*k - sqrt(9.8*k + 7.4e-5*k*k*k)*uTime + ph + w2)*amp*see; lost += amp*(1. - see); }
  if (uWet.y > .01){ lost += uWet.y*.012; for (int k = 0; k < 2; k++){ float cs = k == 0 ? .34 : .23; vec2 g = p/cs + float(k)*vec2(17.3, 9.1), c = floor(g); vec3 h = fract(sin(vec3(dot(c, vec2(127.1,311.7)), dot(c, vec2(269.5,183.3)), dot(c, vec2(419.2,371.9))) + float(k))*43758.5453); float t = uTime*1.25 + h.x, m = fract(t); vec2 j = fract(h.yz + floor(t)*vec2(.618,.382)); vec2 e = (g - c - .25 - .5*j)*cs; float r = length(e), w = r - m*.12; s += e/(r + .002)*sin(w*170.)*exp(-w*w*2600.)*(1. - m)*(1. - m)*.42*step(fract(h.x*7.7 + j.x), uWet.y*.85)*smoothstep(.075, .015, foot); } }   // rings where drops fall
  s += (texture(tNoise, vec3(p*.9 + uTime*vec2(.05,.03), uTime*.07)).rg - .5)*(.012 + .05*air)*smoothstep(.5, .1, foot);
  for (int i = 0; i < 6; i++){ vec4 q = uRipple[i]; float t = uTime - q.z; if (q.w > 0. && t < 7.){ vec2 e = p - q.xy; float r = length(e), c = r - t*.42, w = .05 + t*.045; s += e/(r + .01)*sin(c*mix(60., 30., clamp(t*.3, 0., 1.)))*exp(-c*c/(w*w))*q.w*exp(-t*.55)*smoothstep(.12, .03, foot); } }
  return s;
}
// The far bank and the sky, photographed once from the middle of the lake; the ray is bent to where it really meets the trees.
vec3 beyond(vec3 P, vec3 d){
  float a = dot(d.xz, d.xz) + 1e-6, b = dot(P.xz, d.xz), t = (-b + sqrt(max(b*b - a*(dot(P.xz, P.xz) - 12500.), 0.)))/a; vec3 h = vec3(P.x + d.x*t, d.y*t, P.z + d.z*t); float m = max(abs(h.x), abs(h.z)), v = h.y/m, face = abs(h.x) > abs(h.z) ? (h.x > 0. ? 0. : 2.) : (h.z > 0. ? 1. : 3.), u = face < .5 ? h.z : face < 1.5 ? -h.x : face < 2.5 ? -h.z : h.x;
  float y = (v - uPanoV.x)/(uPanoV.y - uPanoV.x); vec4 f = texture(tPano, vec2((face + clamp(u/m*.5 + .5, .002, .998))*.25, clamp(y, .004, .996))); f.rgb = haze(f.rgb, P, d, t*length(d), 1., 1. - smoothstep(.05, .35, f.a)); return y > .95 ? mix(f.rgb, heaven(d), smoothstep(.95, 1., y)) : f.rgb;
}
vec4 mirror(vec3 Q, vec3 R, float r){
  float st = .10 + .012*distance(Q, uCam), t = st*(.4 + r); for (float i = 0.; i < STEPS; i++){
    vec4 c = uVP*vec4(Q + R*t, 1.); vec2 u = c.xy/c.w*.5 + .5; if (c.w < .02 || u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) break; float z = textureLod(tDepth, u, 0.).r, e = c.w - viewZ(z);
    if (e > 0. && e < st*2. + .1 && z < .99999){ float a = t - st, b = t; for (int k = 0; k < 4; k++){ float m = (a + b)*.5; vec4 g = uVP*vec4(Q + R*m, 1.); vec2 w = g.xy/g.w*.5 + .5; if (g.w > viewZ(textureLod(tDepth, w, 0.).r)){ b = m; u = w; } else a = m; } vec2 f = smoothstep(vec2(0.), vec2(.07), u)*smoothstep(vec2(1.), vec2(.93), u); return vec4(haze(min(texture(tColor, u).rgb, vec3(60.)), Q, R, b, 1., 0.), f.x*f.y); }
    st *= GROWTH; t += st; }
  return vec4(0.); }
void main(){
  vec4 c = texture(tColor, vUv); float mov = step(1.5, c.a); c.a = mod(c.a, 2.); float z = texture(tDepth, vUv).r; vec3 P = world(vUv, z), D = P - uCam; float len = length(D); D /= len;
  // depth-aware upsample of the half-size buffer
  vec2 hs = vec2(textureSize(tHalf, 0)), p = vUv*hs - .5, b = floor(p), f = p - b; vec3 s = vec3(0.); float w = 0.;
  for (int i = 0; i < 4; i++){ ivec2 k = ivec2(i & 1, i >> 1); vec3 h = texelFetch(tHalf, clamp(ivec2(b) + k, ivec2(0), ivec2(hs) - 1), 0).rgb; float q = (k.x == 1 ? f.x : 1. - f.x)*(k.y == 1 ? f.y : 1. - f.y)/(.002 + abs(h.z - min(len, 900.))/min(len, 900.)); s += h*q; w += q; } s /= w;
  vec3 col = c.rgb*mix(1., s.y, c.a); float sky = step(.999999, z);
  // ---- the lake: found by intersecting the view ray with its surface, in front of whatever was drawn behind it
  float tw = D.y < -1e-5 && uCam.y > uWater ? (uWater - uCam.y)/D.y : 1e9;
  if (tw < len){
    float r = rnd1(), foot = tw*uRes.w*2./uProj.y/max(-D.y, .03), lost; vec3 Q = uCam + D*tw; vec2 sl = slope(Q.xz, foot, lost); vec3 N = normalize(vec3(-sl.x, 1., -sl.y)), up = vec3(0.,1.,0.);
    // the bed, bent and tinted by the water above it
    float dz = len - tw; vec4 g = uVP*vec4(Q - vec3(sl.x, 0., sl.y)*min(dz, 1.2)*.7, 1.); vec2 u1 = vUv + g.xy/g.w*.5 + .5 - ((uVP*vec4(Q, 1.)).xy/(uVP*vec4(Q, 1.)).w*.5 + .5); float z1 = texture(tDepth, u1).r; vec3 B = world(u1, z1); vec3 bed = c.rgb; if (B.y < uWater - .002){ bed = texture(tColor, u1).rgb; dz = distance(B, Q); }
    float sh = tw < 60. ? sunAt(Q, up, r) : 1.; vec3 a0 = giAt(Q + vec3(0., .5, 0.), up), T = exp(-dz*vec3(.70,.46,.80)), under = bed*T + vec3(.017,.024,.012)*(uSunCol*sh*uSun.y*.30 + a0)*(1. - T);
    // the mirror: what is on screen first, then the photographed far bank, dimmed where branches roof the water
    vec2 j = vec2(r, fract(r*7.31 + .4)) - .5; vec3 M = normalize(vec3(-sl.x + j.x*lost*.8, 1., -sl.y + j.y*lost*.8)), R = reflect(D, M); R.y = max(R.y, .004); R = normalize(R); vec4 m = mirror(Q, R, fract(r*3.7)); vec3 re = m.rgb;
    if (m.a < 1.){ vec3 G = giAt(Q + vec3(0., 1., 0.), R), far = beyond(Q, R); float open = smoothstep(.30, .85, dot(G, vec3(.3,.6,.1))/uOpen); re = mix(mix(min(G, far), far, open), re, m.a); }
    float F = .02 + .98*pow(1. - max(dot(N, -D), 0.), 5.); vec3 H = normalize(uSun - D); float rg = .0016 + lost*lost*1.5 + dot(sl, sl)*.02, nh = max(dot(N, H), 0.), dn = nh*nh*(rg - 1.) + 1.; vec3 spark = uSunCol*sh*min(rg/(PI*dn*dn), 90.)*(.02 + .98*pow(1. - max(dot(H, -D), 0.), 5.))*.25*uSun.y;
    float rim = smoothstep(0., .035, dz); col = mix(col, mix(under, re, F) + spark, rim); P = Q; len = tw; sky = 0.; mov = max(mov*.0, .22*rim); 
  }
  col = haze(col, uCam, D, min(len, 1400.), exp(-max(.5*(uCam.y + min(P.y, uCam.y + 60.)) - 6., 0.)*.07), sky) + uSunCol*vec3(1.,.93,.76)*s.x*.0115*mix(.42, 1., smoothstep(.08, .55, uSun.y))*(1. - .5*uNight);   // a low sun shines through more air: less of the glare is left
  o = vec4(min(col, vec3(400.)), 1. - mov);
}`;
export const TAA_FS = /* glsl */`precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D tCur, tHist, tDepth; uniform mat4 uIVP, uPVP; uniform vec4 uRes, uOut; uniform vec2 uJit; uniform float uReset, uWater; uniform vec3 uCam, uSway; uniform vec4 uShake;
vec3 toY(vec3 c){ c = c/(1. + max(c.r, max(c.g, c.b))); return vec3(dot(c, vec3(.25,.5,.25)), dot(c, vec3(.5,0.,-.5)), dot(c, vec3(-.25,.5,-.25))); }
vec3 toC(vec3 y){ vec3 c = vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); return c/max(1. - max(c.r, max(c.g, c.b)), .002); }
vec4 hist(vec2 uv){ // sharp bicubic history
  vec2 p = uv*uOut.xy, c = floor(p - .5) + .5, f = p - c, w0 = f*(-.5 + f*(1. - .5*f)), w1 = 1. + f*f*(-2.5 + 1.5*f), w2 = f*(.5 + f*(2. - 1.5*f)), w3 = f*f*(-.5 + .5*f), w12 = w1 + w2, t0 = (c - 1.)*uOut.zw, t3 = (c + 2.)*uOut.zw, t12 = (c + w2/w12)*uOut.zw;
  vec4 r = texture(tHist, vec2(t12.x, t0.y))*w12.x*w0.y + texture(tHist, vec2(t0.x, t12.y))*w0.x*w12.y + texture(tHist, t12)*w12.x*w12.y + texture(tHist, vec2(t3.x, t12.y))*w3.x*w12.y + texture(tHist, vec2(t12.x, t3.y))*w12.x*w3.y;
  return r/(w12.x*w0.y + w0.x*w12.y + w12.x*w12.y + w3.x*w12.y + w12.x*w3.y); }
void main(){
  vec2 rp = vUv*uRes.xy + uJit, c = floor(rp) ; ivec2 ic = ivec2(c); vec3 m1 = vec3(0.), m2 = vec3(0.), sum = vec3(0.), lo = vec3(9.), hi = vec3(-9.); vec2 fq = fract(rp), wa = .5*(1. - fq)*(1. - fq), wc = .5*fq*fq, wb = 1. - wa - wc; vec3 S[9], gx = vec3(0.), gy = vec3(0.);   // weights that fade smoothly from one sample to the next, so the limits below never jump at a pixel's border
  float ws = 0., zn = 1., best = 0., mv0 = 0.; ivec2 mx = ivec2(uRes.xy) - 1;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ ivec2 q = clamp(ic + ivec2(x,y), ivec2(0), mx); vec4 s4 = texelFetch(tCur, q, 0); vec3 s = toY(s4.rgb); mv0 = max(mv0, 1. - s4.a); vec2 d = (vec2(ic + ivec2(x,y)) + .5 - rp); float w = exp(-dot(d,d)*2.3); sum += s*w; ws += w; best = max(best, w); float bw = (x < 0 ? wa.x : x > 0 ? wc.x : wb.x)*(y < 0 ? wa.y : y > 0 ? wc.y : wb.y); m1 += s*bw; m2 += s*s*bw; lo = min(lo, s); hi = max(hi, s); S[(y + 1)*3 + x + 1] = s; gx += s*float(x); gy += s*float(y); zn = min(zn, texelFetch(tDepth, q, 0).r); }
  // the same samples gathered along the edge that runs through them: for places without a past, where single samples would show as steps
  vec3 cur = sum/ws; vec2 g = vec2(gx.x, gy.x); float gl = length(g), k = clamp(gl/(2.*(hi.x - lo.x) + .02), 0., 1.); g = gl > 1e-4 ? g/gl : vec2(1., 0.); vec3 sf = vec3(0.); float sw = 0.;
  for (int i = 0; i < 9; i++){ vec2 d = c + vec2(i % 3 - 1, i/3 - 1) + .5 - rp; float u = dot(d, g), v = d.x*g.y - d.y*g.x, w = max(0., 1. - u*u*mix(.42, .62, k) - v*v*mix(.42, .17, k)); w *= w; sf += S[i]*w; sw += w; } sf /= sw + 1e-5; vec3 sg = sqrt(max(m2 - m1*m1, 0.));
  vec4 a = uIVP*vec4(vec3(vUv, zn)*2. - 1., 1.); a.xyz /= a.w; if (a.y < uWater && uCam.y > uWater) a.xyz = uCam + (a.xyz - uCam)*(uCam.y - uWater)/(uCam.y - a.y);   // the lake moves as its surface, not as its bed
  a.xyz -= uSway*smoothstep(1.3, .25, distance(a.xyz, uShake.xyz));   // the branch we sit on has moved since the last frame, and we with it
  vec4 pr = uPVP*vec4(a.xyz, 1.); vec2 pu = pr.xy/pr.w*.5 + .5; float mv = length((pu - vUv)*uOut.xy);
  if (uReset > .5 || pu.x < 0. || pu.y < 0. || pu.x > 1. || pu.y > 1.){ o = vec4(toC(sf), 1.); return; }
  vec3 h = toY(max(hist(pu).rgb, 0.)); vec3 e = sg*mix(1.9, 1.15, clamp(mv*.12, 0., 1.)) + .002, mn = m1 - e, mxx = m1 + e; vec3 hc = clamp(h, mn, mxx);
  float lost = length(h - hc); cur = mix(cur, sf, smoothstep(.02, .16, max(lost, mv0*.2))); float al = mix(.055, .13, clamp(mv*.15, 0., 1.))*mix(.35, 1.5, clamp(best, 0., 1.)); al = clamp(al + .25*smoothstep(.0, .5, lost) + .5*smoothstep(.05, .26, lost), .02, .92); al = max(al, mv0*.38);
  o = vec4(max(toC(mix(hc, cur, al)), 0.), 1.);
}`;
export const DOWN_FS = /* glsl */`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 uPx; uniform float uFirst; void main(){ vec3 c = vec3(0.); float w = 0.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ vec3 s = texture(t, vUv + vec2(x,y)*uPx).rgb; float k = (x == 0 ? 2. : 1.)*(y == 0 ? 2. : 1.); if (uFirst > .5) k /= 1. + max(s.r, max(s.g, s.b))*.25; c += s*k; w += k; } o = vec4(c/w, 1.); }`;
export const UP_FS = /* glsl */`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t, tB; uniform vec2 uPx; uniform float uK; void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture(t, vUv + vec2(x,y)*uPx).rgb*(x == 0 ? 2. : 1.)*(y == 0 ? 2. : 1.)/16.; o = vec4(mix(texture(tB, vUv).rgb, c, uK), 1.); }`;
export const EXPO_FS = /* glsl */`precision highp float; in vec2 vUv; out vec4 o; uniform sampler2D t, tPrev; uniform float uDt, uReset; void main(){ float s = 0., w = 0.; for (int y = 0; y < 12; y++) for (int x = 0; x < 12; x++){ vec2 u = (vec2(x,y) + .5)/12.; float k = 1. - .75*length(u - .5); vec3 c = texture(t, u).rgb; s += log(min(dot(c, vec3(.25,.65,.1)), .9) + .006)*k; w += k; } float L = s/w, P = texture(tPrev, vec2(.5)).r; o = vec4(uReset > .5 ? L : mix(P, L, 1. - exp(-uDt*1.5)), 0., 0., 1.); }`;
export const FINAL_FS = /* glsl */`precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D t, tBloom, tExpo; uniform vec4 uRes; uniform float uFrame, uFade, uExp, uBlur, uNight, uDim;
vec3 agx(vec3 c){ // photographic tone curve (AgX, Troy Sobotka; polynomial fit by Benjamin Wrensch)
  c = mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104)*c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393)/16.5, 0., 1.); vec3 x2 = c*c, x4 = x2*x2; c = 15.5*x4*x2 - 40.14*x4*c + 31.96*x4 - 6.868*x2*c + .4298*x2 + .1191*c - .00232;
  float l = dot(c, vec3(.2126,.7152,.0722)); c = pow(max(c, 0.), vec3(1.12)); c = l + 1.13*(c - l);
  c = mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116)*c; return clamp(c, 0., 1.); }
void main(){
  vec2 px = uRes.zw; vec3 c = texture(t, vUv).rgb; vec3 n = texture(t, vUv + vec2(0.,px.y)).rgb, s = texture(t, vUv - vec2(0.,px.y)).rgb, e = texture(t, vUv + vec2(px.x,0.)).rgb, w = texture(t, vUv - vec2(px.x,0.)).rgb;
  vec3 mn = min(c, min(min(n,s),min(e,w))), mx = max(c, max(max(n,s),max(e,w))); vec3 am = sqrt(clamp(min(mn, 1. - min(mx/(1.+mx),vec3(1.)))/(mx + 1e-4), 0., 1.))*-.11; c = max((c + (n+s+e+w)*am)/(1. + 4.*am), 0.);
  c = mix(c, texture(tBloom, vUv).rgb, .075); float ev = clamp(texture(tExpo, vec2(.5)).r, -3.6 - .8*uDim, 2.6); c *= uExp*.30/exp(ev*.74);
  vec2 q = vUv - .5; c *= 1. - dot(q,q)*.62; if (uNight > 0.){ float l = dot(c, vec3(.2,.6,.2)); c = mix(c, l*vec3(.66,.92,1.42), uNight*mix(.55, .80, smoothstep(.75, .05, l))*(1. - .95*smoothstep(1.1, 3., max(c.r, c.g)))); }   // eyes in the dark: little colour, a little blue
  c = agx(c*vec3(1.03,1.,.965)); c = mix(c, c*c*(3. - 2.*c), .42);
  float g = fract(52.9829189*fract(dot(gl_FragCoord.xy + 7.13*mod(uFrame, 61.), vec2(.06711056,.00583715)))); c += (g - .5)*(1.6/255. + .012*(1. - dot(c, vec3(.33)))); o = vec4(c*uFade, 1.);
}`;

// ---- the forest beyond -------------------------------------------------------------------------------------------
// Each distant tree is a photograph of one of the near trees, taken at load from several sides under the real sun.
export const BILL_VS = COMMON + /* glsl */`
in vec2 position; in vec4 aPos; in vec4 aInf; uniform vec4 uDim[16]; uniform float uViews; uniform vec3 uPhD[LAYERS]; out vec3 vUV; out vec3 vP; out vec2 vR; flat out float vT; flat out vec3 vK;
void main(){ vec3 to = uCam - aPos.xyz; to.y = 0.; to = normalize(to); vec3 right = vec3(to.z, 0., -to.x); float a = atan(to.z, to.x)/6.2831853*uViews, v = floor(a + .5); v = mod(v + uViews, uViews);
  vec4 d = uDim[int(aInf.x)]; vec3 t3 = normalize(uCam - aPos.xyz - vec3(0., d.y*.5, 0.)), up = normalize(mix(vec3(0.,1.,0.), cross(t3, right), .22*step(0., t3.y))); vec3 P = aPos.xyz + (right*position.x*d.x + up*((position.y*.5 + .5)*d.y - .6))*aPos.w; P += vec3(sin(uTime*.7 + aInf.z*40.), 0., cos(uTime*.6 + aInf.z*31.))*.10*uGust*(position.y*.5 + .5);
  vUV = vec3(position*.5 + .5, aInf.x*uViews + v); vK = uPhD[int(vUV.z + .5)]; vP = P; vR = vec2(position.x*sign(aInf.y), position.y); vT = aInf.z; gl_Position = uVP*vec4(P, 1.); }`;
export const BILL_FS = COMMON + /* glsl */`
in vec3 vUV; in vec3 vP; in vec2 vR; flat in float vT; flat in vec3 vK; out vec4 o; uniform sampler2DArray tTrees;
void main(){ vec4 c = texture(tTrees, vUV); float mp = max(0., log2(fwidth(vUV.y)*float(textureSize(tTrees, 0).y))); if (c.a*(1.25 + mp*.7) < .38 + .2*ign(gl_FragCoord.xy + 5.588238*mod(uFrame, 64.))) discard; vec3 k = c.rgb/max(c.a, .02); k *= k*vK; k *= mix(vec3(.82,.92,.9), vec3(1.12,1.05,.92), vT); o = vec4(k, .4); }`;
const BANK = /* glsl */`
float bank(float a){ return 106. + 9.*sin(2.*a + .7) + 6.*sin(3.*a + 2.1) + 3.5*sin(7.*a); }   // the same line as farShore() in field.js
`;
export const FAR_VS = COMMON + BANK + /* glsl */`
in vec2 position; out vec3 vP; out float vE;
float crown(vec2 p){ return texture(tNoise, vec3(p*.017, .37)).r*9. + texture(tNoise, vec3(p*.0041, .71)).g*12.; }
void main(){ float a = position.x*6.2831853, r0 = bank(a), r = r0*pow(16., position.y); vec2 p = vec2(cos(a), sin(a))*r; float e = r - r0, hills = smoothstep(260., 1700., r)*(70. + 170.*texture(tNoise, vec3(cos(a)*.31 + .5, sin(a)*.31 + .5, .2)).b); vE = e; vP = vec3(p.x, position.y < .001 ? uWater - .4 : uWater + 1.2 + (7. + crown(p))*smoothstep(-1., 17., e) + hills, p.y); gl_Position = uVP*vec4(vP, 1.); }`;
export const FAR_FS = COMMON + BANK + /* glsl */`
in vec3 vP; in float vE; out vec4 o; uniform vec3 uAmb, uFarC[3], uReedC;   // light from the sky; three common crowns; reeds
vec2 h2(vec2 p){ p = fract(p*vec2(.1031,.1030)); p += dot(p, p.yx + 33.33); return fract((p.xx + p.yx)*p.xy); }
void main(){ float y0 = vP.y - uWater; if (vE < 9. && y0 < 7.){ float a = atan(vP.z, vP.x)*58., tr = texture(tNoise, vec3(a*.24, vP.y*.05, .4)).r*.6 + texture(tNoise, vec3(a*.7, vP.y*.12, .7)).g*.4, lf = texture(tNoise, vec3(a*.11, vP.y*.16, .2)).b*.6 + texture(tNoise, vec3(a*.4, vP.y*.5, .9)).a*.4; vec3 c = mix(vec3(.05,.052,.034), uFarC[1]*2.3, smoothstep(.35, .8, lf + vP.y*.02))*mix(.5, 1.2, smoothstep(.4,.62,tr));
    float bed = smoothstep(.34, .66, texture(tNoise, vec3(a*.045, .1, .8)).g*.75 + texture(tNoise, vec3(a*.16, .6, .3)).r*.25), reed = smoothstep(2.1*bed + .05, 1.2*bed - .35, y0 + (texture(tNoise, vec3(a*1.9, .3, .6)).r - .5)*1.3*bed); c = mix(c, uReedC*(.55 + .7*texture(tNoise, vec3(a*3.1, vP.y*.2, .1)).b), reed); c = mix(c, vec3(.8), uSnow*.45*smoothstep(.5, .7, lf)); o = vec4(c*uAmb*.8*(.4 + .6*smoothstep(-.1, .5, y0)), .5); return; }
  vec2 p = vP.xz/6.4, c = floor(p); float b = 9., b2 = 9.; vec2 bd = vec2(0.), bi = c; p += (texture(tNoise, vP*.09).rg - .5)*.9; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ vec2 q = c + vec2(x,y), d = q + .15 + .7*h2(q*17.3 + 5.) - p; float l = dot(d,d); if (l < b){ b2 = b; b = l; bd = d; bi = q; } else b2 = min(b2, l); }
  float k = sqrt(b), dist = length(vP - uCam), lod = smoothstep(700., 90., dist), n = texture(tNoise, vP*.42).r*.6 + texture(tNoise, vP*1.3).g*.4; vec3 N = normalize(vec3(-bd.x*1.7, .7, -bd.y*1.7) + (vec3(texture(tNoise, vP*.5).rgb) - .5)*2.2*lod); vec2 r = h2(bi*3.1 + 9.);
  vec3 al = (r.y > .82 ? vec3(.028,.050,.018)*(.7 + .6*r.x) : fract(r.y*9.7) < .45 ? mix(uFarC[0], uFarC[1], r.x) : mix(uFarC[1], uFarC[2], r.x))*mix(1., .35 + 1.3*n, lod); al = mix(al, vec3(.62,.65,.70), uSnow*(r.y > .82 ? .55 : .34)*smoothstep(.2, .6, N.y + (n - .5)*.8)); float sh = smoothstep(.0, .3, sqrt(b2) - k + (n - .5)*.35*lod)*smoothstep(.95, .3, k + (n - .5)*.4*lod), nl = max(dot(N, uSun), 0.);
  o = vec4(al*(uSunCol/3.14159*(nl*.9 + .1)*sh*1.4 + uAmb*(.22 + .78*sh)), .5); }`;

// Dust, pollen and dancing midges: visible only where the sun catches them
export const MOTE_VS = COMMON + /* glsl */`
in vec2 position; uniform vec2 uPx, uRes2; out vec2 vQ; out float vL; flat out float vK;
vec4 h4(float n){ return fract(sin(vec4(n, n + 71.3, n + 17.9, n + 133.7)*vec4(12.9898, 78.233, 37.719, 4.581))*43758.5453); }
void main(){ float id = float(gl_InstanceID); vec4 h = h4(id*1.37 + 2.), g = h4(id*2.11 + 9.); vec3 P; float sz, k = 0.;
  if (id < MIDGE && uAir.y < .4){ gl_Position = vec4(2., 2., 2., 1.); vQ = position; vL = vK = 0.; return; }   // midges only when it is warm
  if (id < MIDGE){ float s = floor(id/26.); vec4 c = h4(s*7.7 + 3.); vec3 C = vec3((c.x - .5)*34., 0., (c.y - .5)*34.); if (s > 2.5) C.xz = 36.*vec2(cos(c.x*6.28), sin(c.x*6.28)); C.y = max(groundAt(C.xz).x, uWater) + .7 + c.z*2.2; float t = uTime*(1.5 + h.x*2.2) + h.y*50.; C += vec3(sin(uTime*.23 + s), sin(uTime*.31 + s*2.)*.4, cos(uTime*.19 + s))*.35; P = C + vec3(sin(t*1.3 + h.z*9.)*.32 + sin(t*4.7)*.06, sin(t*1.9 + h.w*9.)*.42 + cos(t*6.1)*.05, cos(t*1.1 + g.x*9.)*.32 + sin(t*5.3)*.06); sz = .0022; k = 1.; }
  else { float B = id < MIDGE + 260. ? 3. : 13.; vec3 dr = vec3(uTime*.05, sin(uTime*.2 + h.w*6.)*.12 - uTime*(.012 + .11*uAir.z), uTime*.03)*(.5 + h.w) + vec3(sin(uTime*.4 + h.x*40.), sin(uTime*.3 + h.y*40.), cos(uTime*.35 + h.z*40.))*.16; P = uCam + (fract(h.xyz + dr/B - uCam/B) - .5)*B; sz = mix(.0006, .0018, g.x*g.x)*(1. + .7*uAir.z); if (B > 5.) sz *= 1.7; float e = length(P - uCam); k = 0.; sz *= smoothstep(B*.5, B*.36, e); }
  float d = distance(P, uCam); bool late = h.x < uShMix; vec3 s = late ? (uShMB*vec4(P, 1.)).xyz : (uShM*vec4(P, 1.)).xyz; vL = (s.x > 0. && s.y > 0. && s.x < 1. && s.y < 1.) ? step(s.z - .0004, late ? textureLod(tShadowB, s.xy, 0.).r : textureLod(tShadow, s.xy, 0.).r) : 0.; float mu = max(dot(normalize(P - uCam), uSun), 0.); vL *= .25 + 1.9*pow(mu, 5.); vL += k*.03; vL += vL*1.4*uAir.z + .035*uAir.z;   // on cold days, powder sifting down from the branches
  vec4 c = uVP*vec4(P, 1.); float px = sz/max(d, .05)*uPx.y, q = max(px, .85); vL *= min(1., px*px/(q*q)*1.6)*smoothstep(.06, .2, d); c.xy += position*q*2./uRes2*c.w; vQ = position; vK = k; gl_Position = c; }`;
export const MOTE_FS = COMMON + /* glsl */`in vec2 vQ; in float vL; flat in float vK; out vec4 o; void main(){ float a = exp(-dot(vQ, vQ)*2.6)*vL; if (a < .003) discard; o = vec4(uSunCol*vec3(1.,.92,.7)*a*.22, 0.); }`;
// A few leaves are always on their way down
export const FALL_VS = COMMON + /* glsl */`
in vec3 position; in vec3 normal; in vec3 aUV; in vec4 aPiv; uniform vec4 uRect[12]; uniform vec4 uKindI; out vec3 vP; out vec3 vN; out vec3 vUV; flat out vec4 vI;
vec4 h4(float n){ return fract(sin(vec4(n, n + 71.3, n + 17.9, n + 133.7)*vec4(12.9898, 78.233, 37.719, 4.581))*43758.5453); }
void main(){ float id = float(gl_InstanceID); vec4 h = h4(id*3.17 + 1.); float T = 26. + h.x*14., ph = uTime/T + h.y, n = floor(ph), f = fract(ph); vec4 g = h4(id*5.3 + n*17.); float t = f*T; vec2 c = (g.xy - .5)*34.; vec3 P = vec3(c.x + sin(t*1.1 + h.z*6.)*.55 + t*.06, 0., c.y + cos(t*.9 + h.w*6.)*.5); P.y = groundAt(P.xz).x + 17.*(1. - f) + sin(t*2.2)*.14;
  float a = t*(.6 + h.w) + h.z*6., b = sin(t*2.2 + 1.)*.8; vec3 x = vec3(cos(a), 0., -sin(a)), y = normalize(vec3(sin(b)*sin(a), cos(b), sin(b)*cos(a))), z = normalize(cross(x, y)); vec3 p = position; p.y += (p.x*p.x*1.4 + (p.z - .5)*(p.z - .5)*.9); P += (x*p.x + y*p.y + z*(p.z - .5))*(.05 + .035*g.z);
  vec4 r = uRect[int(g.w*11.99)]; vP = P; vN = normalize(x*normal.x + y*normal.y + z*normal.z); vUV = vec3(r.x + aUV.x*r.z, r.y + (1. - aUV.y)*r.w, uKindI.x); vI = vec4(g.z, g.w, uKindI.y, h.x); gl_Position = uVP*vec4(P, 1.); }`;

// Mushrooms and bracket fungi
export const PROP_VS = COMMON + /* glsl */`
in vec3 position; in vec3 normal; in vec3 aCol; in vec4 aP; in vec4 aN; out vec3 vP; out vec3 vN; out vec3 vC; out vec3 vL;
void main(){ vec3 n = normalize(aN.xyz), t = normalize(abs(n.y) > .9 ? cross(n, vec3(0., 0., 1.)) : cross(vec3(0., 1., 0.), n)), b = cross(n, t); mat3 M = BRACKET > 0 ? mat3(t, vec3(0., 1., 0.), normalize(vec3(n.x, 0., n.z) + 1e-5)) : mat3(t, n, b);
  float c = cos(aN.w), s = sin(aN.w); vec3 p = position, m = normal; if (BRACKET == 0){ p.xz = mat2(c, s, -s, c)*p.xz; m.xz = mat2(c, s, -s, c)*m.xz; p.xz += p.y*vec2(s, c)*.16; } float wob = 1. + .10*sin(atan(position.z, position.x)*3. + aN.w*5.) + .06*sin(atan(position.z, position.x)*7. + aN.w*9.); p.xz *= wob;
  vL = position; vP = aP.xyz + M*p*aP.w; vN = normalize(M*m); vC = aCol*(.8 + .4*fract(aN.w*3.7)); gl_Position = uVP*vec4(vP, 1.); }`;
export const PROP_FS = COMMON + LIGHT + /* glsl */`
in vec3 vP; in vec3 vN; in vec3 vC; in vec3 vL; out vec4 o;
void main(){ vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; float g = length(vL.xz), a = atan(vL.z, vL.x), n = texture(tNoise, vP*9.).r, n2 = texture(tNoise, vP*37.).g; vec3 al = vC*(.7 + .55*n)*(.86 + .3*n2);
  if (BRACKET > 0 && vN.y > .1) al *= mix(vec3(.55,.42,.32), vec3(1.25,1.18,1.05), smoothstep(-.35, .35, sin(g*19. + n*2.2)));       // growth rings
  if (vN.y < -.15) al *= BRACKET > 0 ? vec3(1.25,1.2,1.1) : vec3(.62 + .5*smoothstep(-.3, .3, sin(a*64.)));                       // gills
  al = mix(al, SNOW, snowOn(vP, N)); N = normalize(N + (texture(tNoise, vP*24.).rgb - .5)*.28); Surf s; s.P = vP; s.V = V; s.N = N; s.albedo = al; s.trans = al*vec3(.55,.34,.2)*(BRACKET > 0 ? .1 : .8); s.rough = BRACKET > 0 ? .85 : .38; s.ao = vN.y < -.15 ? .55 : 1.; s.spec = .8; o = shade(s, rnd1()); }`;

// Males of the small glow-worm (Lamprohiza splendidula): on still nights in June and July they drift a metre above the forest
// floor with their lamps on, a steady yellow-green, dimming only now and then.
export const GLOW_VS = COMMON + /* glsl */`
in vec2 position; uniform vec2 uPx, uRes2; out vec2 vQ; out float vL;
vec4 h4(float n){ return fract(sin(vec4(n, n + 71.3, n + 17.9, n + 133.7)*vec4(12.9898, 78.233, 37.719, 4.581))*43758.5453); }
void main(){ float id = float(gl_InstanceID); vec4 h = h4(id*3.71 + 5.), g = h4(id*1.93 + 11.); float t = uTime*(.10 + .08*h.w) + h.z*50.; const float B = 34.;
  vec2 c = (h.xy - .5)*B + vec2(sin(t) + .6*sin(t*2.3 + g.x*6.), cos(t*.83 + g.y*6.) + .6*sin(t*1.9))*2.4; c = uCam.xz + (fract((c - uCam.xz)/B + .5) - .5)*B; float y = groundAt(c).x; vec3 P = vec3(c.x, y + .45 + g.z*1.5 + .25*sin(t*3.1 + g.w*6.), c.y);
  float d = distance(P, uCam), on = smoothstep(-.75, -.45, sin(uTime*(.21 + .15*g.w) + h.x*40.))*smoothstep(B*.5, B*.4, distance(c, uCam.xz))*step(uWater + .1, y);
  vec4 q = uVP*vec4(P, 1.); float px = .0035/max(d, .1)*uPx.y, s = max(px, 1.5); vL = on*(min(1., px*px/(s*s)*1.5) + .55/(1. + d*.03))*smoothstep(.1, .4, d); vQ = position; q.xy += position*s*7./uRes2*q.w; gl_Position = q; }`;
export const GLOW_FS = COMMON + /* glsl */`in vec2 vQ; in float vL; out vec4 o; void main(){ float r = dot(vQ, vQ), a = (exp(-r*42.)*3.4 + exp(-r*7.)*.07*(1. - r*.5))*vL; if (a < .002) discard; o = vec4(vec3(.52,1.,.12)*a*1.5, 0.); }`;

// Rain: drops drawn as the short streaks an eye sees, fewer under the crowns, and the small burst where one lands. Snow: flakes
// that sink and drift. Both thin out where the volumes say that little of the sky is seen.
export const RAIN_VS = COMMON + /* glsl */`
in vec2 position; uniform vec2 uPx, uRes2; uniform float uN, uOpen; out vec2 vQ; out vec3 vC; flat out float vS; flat out float vA; flat out float vW;
vec4 h4(float n){ return fract(sin(vec4(n, n + 71.3, n + 17.9, n + 133.7)*vec4(12.9898, 78.233, 37.719, 4.581))*43758.5453); }
vec3 gi(vec3 P){ return textureLod(tGI0, clamp((P - uGIo)*uGIs, 0., 1.), 0.).rgb; }
void main(){
  float id = float(gl_InstanceID); vec4 h = h4(id*1.71 + 3.), g = h4(id*2.37 + 7.); vQ = position; vS = vA = vW = 0.; vC = vec3(0.); gl_Position = vec4(2., 2., 2., 1.); vec3 P, fw = vec3(uVP[0].w, uVP[1].w, uVP[2].w), C;   // the drops fill a box in front of the eyes
  if (uWet.z > uWet.y){
    float B = h.w < .5 ? 2.6 : 8., v = mix(.55, 1.05, g.x); vec3 dr = vec3(uTime*(.18 + .3*uGust), -uTime*v, uTime*.12) + vec3(sin(uTime*(.7 + g.y) + g.z*40.), 0., cos(uTime*(.6 + g.x) + g.w*40.))*.16; C = uCam + fw*B*.44; P = C + (fract(h.xyz + dr/B - C/B) - .5)*B; vec3 ed = abs(P - C)*2./B; float rim = smoothstep(1., .85, max(ed.x, max(ed.y, ed.z)));
    vec3 c = gi(P); float e = length(P - uCam), open = smoothstep(.06, .6, dot(c, vec3(.3,.6,.1))/uOpen); if (h.w*1.7 - floor(h.w*1.7) > mix(.25, 1., open)) return;
    float px = mix(.0035, .0085, g.w*g.w)/max(e, .05)*uPx.y, q = max(px, .9); vS = 2.; vW = q; vA = min(1., px/q*1.5)*smoothstep(.12, .35, e)*rim; vC = c*2.3 + uSunCol*.05; vec4 a = uVP*vec4(P, 1.); a.xy += position*q/uRes2*2.*a.w; gl_Position = a; return;
  }
  if (id < uN*.74){
    float B = h.w < .5 ? 3. : 9., v = mix(5.2, 7.4, g.x); vec3 lean = vec3(.10, 0., .06)*(uGust + .2), dr = (lean - vec3(0.,1.,0.))*uTime*v; C = uCam + fw*B*.44; P = C + (fract(h.xyz + dr/B - C/B) - .5)*B;
    vec3 c = gi(P); float e = length(P - uCam), open = smoothstep(.06, .7, dot(c, vec3(.3,.6,.1))/uOpen); if (g.y > uWet.y*mix(.16, 1., open)) return;
    vec3 ax = normalize(lean - vec3(0.,1.,0.)), sd = normalize(cross(ax, P - uCam)); float px = .0018/max(e, .1)*uPx.y, q = max(px, .62), L = v*.018; if (P.y < uWater + .05) return; vec4 a = uVP*vec4(P + ax*L*.5*position.y + sd*(q*e/uPx.y)*position.x, 1.); vS = 1.; vW = q; vA = min(1., px/q*1.4)*smoothstep(.15, .5, e); vC = c*1.8; gl_Position = a; return;
  }
  // where drops land around us
  float t = uTime*(1.9 + g.x) + h.x*9., n = floor(t), k = fract(t); vec4 w = h4(id*.73 + n*3.17); vec2 c = uCam.xz + (w.xy - .5)*7.; float y = groundAt(c).x; if (y < uWater + .01) return; P = vec3(c.x, y + .006 + .010*k*(1. - k)*4., c.y);
  vec3 b = gi(P + vec3(0., .5, 0.)); float open = smoothstep(.06, .7, dot(b, vec3(.3,.6,.1))/uOpen), e = length(P - uCam); if (w.z > uWet.y*mix(.25, 1., open) || k > .5) return;
  float px = mix(.004, .013, k*2.)/max(e, .05)*uPx.y; if (px < .8) return; vS = 3.; vW = px; vA = (1. - k*2.)*smoothstep(4., 2.5, e)*smoothstep(.05, .2, e); vC = b*1.7; vec4 a = uVP*vec4(P, 1.); a.xy += position*px/uRes2*2.*a.w; gl_Position = a; }`;
export const RAIN_FS = COMMON + /* glsl */`in vec2 vQ; in vec3 vC; flat in float vS; flat in float vA; flat in float vW; out vec4 o; void main(){ float r = length(vQ), a = vS < 1.5 ? exp(-vQ.x*vQ.x*1.2)*smoothstep(1., .6, abs(vQ.y)) : vS < 2.5 ? smoothstep(1., .5, r) : smoothstep(1., .8, r)*(.25 + .75*smoothstep(.45, .8, r)); a = mix(1., a, smoothstep(1.1, 2.6, vW)); if (a*vA < ign(gl_FragCoord.xy + 5.588238*mod(uFrame, 64.))*.7 + .06) discard; o = vec4(vC, 2.9); }`;   // solid or not at all, pixel by pixel; the frames blend it

// ---- footprints -------------------------------------------------------------------------------------------------------
export const TRACK_VS = COMMON + MATFN + /* glsl */`
in vec2 position; in vec4 aP; in vec4 aN; in vec4 aK; uniform float uFallen; out vec3 vP; out vec3 vR; out vec3 vN; out vec3 vT; out vec2 vQ; flat out vec3 vK;
void main(){
  float dist = distance(aP.xyz, uCam), deep = aK.y*(1. - smoothstep(0., 1., uFallen - aK.x))*smoothstep(.3, .75, uSnow); vK = vec3(mod(aK.z, 2.), deep, aK.z < 1.5 ? 1. : -1.);
  if (deep < .04 || dist > 34.){ gl_Position = vec4(2., 2., 2., 1.); vP = vR = aP.xyz; vN = aN.xyz; vT = vN; vQ = vec2(0.); return; }
  vec3 N = aN.xyz, T = vec3(sin(aP.w), 0., cos(aP.w)); T = normalize(T - N*dot(T, N)); vec3 B = cross(T, N), P = aP.xyz + (B*position.x + T*position.y)*.032;
  if (aN.w < .5){ // on the ground: every corner lies on the snow as it is drawn there
    vec4 g = groundAt(P.xz); P.y = g.x; float d2 = distance(P.xz, uCam.xz), fade = d2 < 2.2 ? smoothstep(2.1, 1.26, d2) : smoothstep(6., 3.6, d2), mip = log2(max(distance(P, uCam)*3., 1.)), l = textureLod(tMatD, vec3(P.xz*.55, 10.), mip).b, s = textureLod(tMatD, vec3(P.xz*.48 + .3, 11.), mip).b, n = texture(tNoise, P*vec3(.13,.1,.13)).r;
    vec3 q = P; P.y += ((mix(l, s, smoothstep(.45,.55,n)) - .5)*.045 + (textureLod(tNoise, q*2.7, 0.).g - .5)*.05)*fade*(1. - .65*uSnow) + uSnow*.014*smoothstep(.2, 1.1, distance(q, uCam)); N = normalize(vec3(g.y, 1., g.z)); vR = P; }
  else { float r = aN.w - 1.; P -= N*position.x*position.x*.0005/max(r, .05); vR = P; P.y += uSnow*.018*smoothstep(.35, .95, N.y)*(.4 + texture(tNoise, P*3.1).g)*smoothstep(.2, 1.1, dist); P += wind(P, aK.w); }
  P += N*.0015; vP = P; vN = N; vT = normalize(T - N*dot(T, N)); vQ = position; gl_Position = uVP*vec4(P, 1.); float w = gl_Position.w, k = min(.004 + w*.012, .06); gl_Position.z -= .032*k/max(w - k, .012);   // lies just above the snow it is pressed into
}`;
export const TRACK_FS = COMMON + LIGHT + /* glsl */`
in vec3 vP; in vec3 vR; in vec3 vN; in vec3 vT; in vec2 vQ; flat in vec3 vK; out vec4 o; uniform sampler2D tPrint;
float hollow(vec2 q, float lod){ if (max(abs(q.x), abs(q.y)) > .985) return 0.; return (textureLod(tPrint, vec2((q.x*vK.z*.5 + .5 + vK.x)*.5, q.y*.5 + .5), lod).r - .2)*1.25; }
void main(){
  vec3 V = uCam - vP; float dist = length(V); V /= dist; vec3 N0 = normalize(vN), T = normalize(vT - N0*dot(vT, N0)), B = cross(T, N0); float px = length(fwidth(vQ))*32., lod = clamp(log2(max(px, .5)), 0., 4.) + (1. - vK.y)*1.5, D = .40*vK.y;   // in half widths of the patch: 13 mm at most
  // look down into the hollow: walk along the line of sight until it meets the snow
  vec3 v = vec3(dot(V, B), dot(V, T), max(dot(V, N0), .30)); vec2 st = -v.xy/v.z*D, q = vQ; float h = hollow(q, lod), z = 0.; int n = dist < 1.6 ? 10 : 4; float dz = 1./float(n), j = rnd1();
  if (dist < 7.) for (int i = 0; i < n; i++){ float z1 = z + dz*(i == 0 ? .4 + .6*j : 1.); vec2 q1 = vQ + st*z1; float h1 = hollow(q1, lod); if (h1 <= z1){ float a = h - z, b = z1 - h1, t = a/max(a + b, 1e-4); q = mix(vQ + st*z, q1, clamp(t, 0., 1.)); z = mix(z, z1, clamp(t, 0., 1.)); break; } z = z1; h = h1; q = q1; }
  float e = .035 + .02*lod; h = hollow(q, lod); vec2 g = vec2(hollow(q + vec2(e, 0.), lod) - hollow(q - vec2(e, 0.), lod), hollow(q + vec2(0., e), lod) - hollow(q - vec2(0., e), lod))/(2.*e)*D;
  float seen = max(abs(h)*2.4, length(g)*3.); if (seen < .03 + .4*ign(gl_FragCoord.xy + 5.588238*mod(uFrame, 64.)) || max(abs(vQ.x), abs(vQ.y)) > .97) discard;
  float below = max(h, 0.), sn = smoothstep(1.1, .55, uSnow); vec3 nb = texture(tNoise, vR*5.).rgb*.6 + texture(tNoise, vR*17.).gbr*.4 - .5;
  Surf s; s.P = vP - N0*below*D*.032; s.V = V; s.N = normalize(N0 + B*g.x + T*g.y + vec3(nb.x, 0., nb.y)*.38); s.albedo = mix(SNOW*(.93 + .14*texture(tNoise, vR*31.).a), vec3(.075,.055,.038), sn*smoothstep(.55, .95, below)); s.trans = vec3(0.); s.rough = .8; s.spec = .3;
  // the walls keep part of the sky out, and a low sun does not reach the bottom
  s.ao = 1. - .62*smoothstep(0., 1., below)*min(1., vK.y*1.2); vec3 l = vec3(dot(uSun, B), dot(uSun, T), dot(uSun, N0)); float sh = 1.; if (l.z > .02 && dist < 9.){ vec2 sl = l.xy/max(l.z, .08)*D; float z0 = below; for (int i = 1; i <= 5; i++){ float t = float(i)*.2*(z0 + .12); sh = min(sh, 1. - smoothstep(.02, .16, (z0 - t) - hollow(q + sl*t, lod))); } }
  vec4 c = shade(s, rnd1()); vec3 lit = uSunCol*max(dot(s.N, uSun), 0.)*s.albedo/3.14159*sunAt(vP, N0, rnd1()); c.rgb = max(c.rgb - lit*(1. - sh), c.rgb*.25); o = c;
}`;
