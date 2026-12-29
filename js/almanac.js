// The forest's calendar and clock. For any day and hour: where the sun and the moon stand over 46.5° north, what colour the
// sky is, and how far each kind of tree, flower, bird and insect has got in its year. Pure numbers, nothing is drawn here.
import { clamp, lerp, smooth, v3 } from './math.js';
const { norm } = v3, RAD = Math.PI / 180, LAT = 46.5 * RAD, TAU = Math.PI * 2;

export const DAYS = { spring: 118, summer: 169, autumn: 296, winter: 15 };       // 28 April, 18 June, 23 October, 15 January
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'], LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const seasonOf = (d) => d < 79 || d >= 335 ? 'winter' : d < 152 ? 'spring' : d < 258 ? 'summer' : 'autumn';
export function dateOf(day) { let d = Math.round(day), m = 0; while (d > LEN[m]) d -= LEN[m++]; return [d, m]; }
export function today() { const t = new Date(), y = new Date(t.getFullYear(), 0, 0); return { day: Math.min(365, Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - y) / 864e5)), hour: t.getHours() + t.getMinutes() / 60 }; }

// ---- sky mechanics ---------------------------------------------------------------------------------------------------
// Clock time in western Switzerland to solar time: 34 minutes behind the zone, an hour more in summer, and the Earth's uneven pace.
const solar = (day, h) => { const b = TAU * (day - 81) / 365; return h - .565 - (day > 87 && day < 298 ? 1 : 0) + (9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b)) / 60; };
const tilt = (day) => 23.44 * RAD * Math.sin(TAU * (day - 80.5) / 365);
const place = (dec, H) => { const s = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(H), el = Math.asin(clamp(s, -1, 1)); return [el, Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(LAT) - Math.cos(dec) * Math.cos(H) * Math.sin(LAT))]; };   // height, bearing from north through east
export const sunAt = (day, h) => place(tilt(day), (solar(day, h) - 12) * 15 * RAD);
// the moon is always a day or two past full here: it rises soon after sunset, high in winter and low in summer, as full moons do
export const moonAt = (day, h) => place(-tilt(day) * .9 + 3 * RAD, (solar(day, h) - 12) * 15 * RAD + Math.PI - 14 * RAD);
export function sunTimes(day) { const f = (h) => sunAt(day, h)[0] + .83 * RAD, find = (a, b) => { for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if ((f(m) > 0) == (f(b) > 0)) b = m; else a = m; } return (a + b) / 2; }; return [find(2, 13), find(13.5, 23.6)]; }
// The clearing was composed for a sun at 53° in the morning; the compass is laid so that it still stands there.
const NORTH = (() => { let h = 9; while (sunAt(DAYS.summer, h)[0] < 53 * RAD) h += .01; return { hour: h, turn: Math.atan2(.46, .39) - sunAt(DAYS.summer, h)[1] }; })();
export const MORNING = Math.round(NORTH.hour * 6) / 6;
const dir = ([el, az], low = -9) => { const e = Math.max(el, low), a = az + NORTH.turn; return [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)]; };

// ---- the colour of the air ---------------------------------------------------------------------------------------------
// Light scattered once by air and haze and dimmed by ozone, plus an estimate of what is scattered again. Kilometres.
const RG = 6371, RT = 6451, BR = [5.8e-3, 13.5e-3, 33.1e-3], BM = 5e-3, BO = [.65e-3, 1.88e-3, .085e-3];
const hit = (y, m, R) => { const b = y * m, c = y * y - R * R, d = b * b - c; return d < 0 ? -1 : -b + Math.sqrt(d); };
const dens = (h) => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
function thru(y, m, n = 14) { // transmittance from radius y along a ray whose cosine with the zenith is m
  const g = hit(y, m, RG); if (m < 0 && y * y * (1 - m * m) < RG * RG) return [0, 0, 0]; const L = hit(y, m, RT), o = [0, 0, 0]; let p = 0; for (let i = 1; i <= n; i++) { const t = L * (i / n) ** 2, s = (t + p) / 2, dt = t - p; p = t; const h = Math.sqrt(y * y + s * s + 2 * y * s * m) - RG, d = dens(h); o[0] += d[0] * dt; o[1] += d[1] * dt; o[2] += d[2] * dt; } void g;
  return BR.map((b, i) => Math.exp(-(b * o[0] + BM * 1.1 * o[1] + BO[i] * o[2])));
}
function scatter(e, daz, sel) { // sky in the direction at height e, turned daz from the sun, for a sun at height sel
  const y0 = RG + .5, m = Math.sin(e), L = hit(y0, m, RT), sx = Math.cos(sel), sy = Math.sin(sel), vx = Math.cos(e) * Math.cos(daz), mu = vx * sx + m * sy, pr = .0597 * (1 + mu * mu), g = .7, pm = .7 * .1194 * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * Math.pow(1 + g * g - 2 * g * Math.min(mu, .9), 1.5));
  const out = [0, 0, 0], od = [0, 0, 0]; let p = 0; const n = 20;
  for (let i = 1; i <= n; i++) {
    const t = L * (i / n) ** 2, s = (t + p) / 2, dt = t - p; p = t; const px = vx * s, py = y0 + m * s, pz = Math.cos(e) * Math.sin(daz) * s, r = Math.hypot(px, py, pz), d = dens(r - RG); for (let k = 0; k < 3; k++) od[k] += d[k] * dt * .5;
    const T = thru(r, (px * sx + py * sy) / r, 8), T2 = thru(r, Math.max(.30, (px * sx + py * sy) / r + .35), 5), soft = smooth(-.2, .12, sy); for (let k = 0; k < 3; k++) { const v = Math.exp(-(BR[k] * od[0] + BM * 1.1 * od[1] + BO[k] * od[2])); out[k] += v * dt * (T[k] * (BR[k] * d[0] * pr + BM * d[1] * pm) + T2[k] * soft * (BR[k] * d[0] + BM * d[1]) * .085); } for (let k = 0; k < 3; k++) od[k] += d[k] * dt * .5;
  }
  return out;
}
// Small picture of the sky, across: from opposite the sun to under it; up: from horizon to zenith.
export const SW = 32, SH = 24;
export function skyRow(o, j, sel) { for (let i = 0; i < SW; i++) o.set(scatter(((j / (SH - 1)) ** 2) * Math.PI / 2 + .004, Math.acos(clamp(i / (SW - 1) * 2 - 1, -1, 1)), sel), (j * SW + i) * 3); }   // one row at a time, so that it can be spread over many frames
function skyMap(sel) { const o = new Float32Array(SW * SH * 3); for (let j = 0; j < SH; j++) skyRow(o, j, sel); return o; }
const LUM = (c) => c[0] * .3 + c[1] * .6 + c[2] * .1, meanOf = (m, j0 = 0, j1 = SH) => { const s = [0, 0, 0]; let w = 0; for (let j = j0; j < j1; j++) for (let i = 0; i < SW; i++) { const q = Math.cos(((j / (SH - 1)) ** 2) * Math.PI / 2) * (j + .5); w += q; for (let k = 0; k < 3; k++) s[k] += m[(j * SW + i) * 3 + k] * q; } return s.map(x => x / w); };
const rich = (m, k) => { for (let i = 0; i < m.length; i += 3) { const l = LUM([m[i], m[i + 1], m[i + 2]]); for (let c = 0; c < 3; c++) m[i + c] = Math.max(l * .06, l + (m[i + c] - l) * k); } return m; };
let ref = null; const base = () => { if (ref) return ref; const e = 53 * RAD, m = skyMap(e), a = meanOf(m, 6, 14), want = [1.62, 2.12, 2.75]; ref = { gain: a.map((x, k) => Math.pow(want[k] / x, .35) * Math.pow(LUM(want) / LUM(a), .65)), T: thru(RG + .5, Math.sin(e)), mean: 0 }; ref.mean = LUM(meanOf(compose(new Float32Array(m.length), 53))); return ref; };
// by day the clearing keeps the sky it was composed with; the lower the sun, the more the model speaks
function compose(sky, se) { const high = smooth(16, 46, se); if (high > 0) for (let j = 0; j < SH; j++) { const y = Math.pow(Math.sin(((j / (SH - 1)) ** 2) * Math.PI / 2), .42); for (let i = 0; i < SW; i++) for (let k = 0; k < 3; k++) { const o = (j * SW + i) * 3 + k; sky[o] = lerp(sky[o], 2.3 * lerp([1.05, 1.2, 1.35][k], [.20, .42, .92][k], y), high); } } return sky; }

// height of whatever lights the sky: the sun while its afterglow holds, then the moon
export const source = (day, hour) => { const s = sunAt(day, hour)[0]; return s / RAD < -5.5 ? Math.max(moonAt(day, hour)[0], -12 * RAD) : s; };
// Where the light comes from. Between the last sunlight and the first moonlight neither casts a shadow; there it changes hands.
// It never comes in lower than 6.5 degrees: below that the far bank would shut it out of the clearing altogether.
function aim(o, day, hour) {
  const S = sunAt(day, hour), M = moonAt(day, hour), se = S[0] / RAD, me = M[0] / RAD, moon = se < -2; return Object.assign(o, { sun: dir(moon ? M : S, 6.5 * RAD), true: dir(S, -.3), moonDir: dir(M, -.3), moonSeen: smooth(1, -5, se) * smooth(-2, 1, me), moon, sunHeight: se, moonHeight: me, lum: LUM(o.sunCol) });
}
export function lightAt(day, hour, map) {
  const S = sunAt(day, hour), M = moonAt(day, hour), se = S[0] / RAD, me = M[0] / RAD, B = base(), night = smooth(-5, -11, se), byMoon = se < -5.5;
  // while the sun is up or its afterglow holds, the sky is the sun's; later the moon takes over, a full moon being a very faint sun
  const src = byMoon ? Math.max(M[0], -12 * RAD) : S[0], raw = map || skyMap(src), sky = rich(raw.map((x, i) => x * B.gain[i % 3]), lerp(1.12, 1.5, smooth(20, -4, se))), T = thru(RG + .5, Math.sin(Math.max(src, .2 * RAD))), up = byMoon ? smooth(-1, 5, me) : smooth(-.9, 1.2, se);
  if (!byMoon) compose(sky, se);
  const mean = LUM(meanOf(sky)), rel = Math.max(mean / B.mean, 1e-7);
  // the eye widens as light fails: brightness is drawn on a compressed scale, one common factor for sun and sky
  // and from sunset to starlight it slides evenly down to what the moon will give
  const goal = byMoon ? .050 * lerp(.55, 1, smooth(2, 30, me)) * (1 + .75 * smooth(-10, -5.5, se)) : Math.exp(lerp(Math.log(Math.pow(rel, .52)), Math.log(.10), smooth(-.5, -5.6, se))), k = goal / rel, sun = [26, 22.6, 17.2].map((c, i) => c * T[i] / B.T[i] * up * k); for (let i = 0; i < sky.length; i++) sky[i] = sky[i] * k * (byMoon ? .62 : 1) + (byMoon || se < -3 ? [.010, .013, .022][i % 3] * lerp(0, .9, night) : 0);
  if (byMoon) { const l = LUM(sun); for (let i = 0; i < 3; i++) sun[i] = l * [.80, 1.02, 1.42][i]; } else {   // moonlight is a little warmer than daylight, but no one has ever seen it so
     const l = LUM(sun), w = .34 * smooth(9, 0, se); for (let i = 0; i < 3; i++) sun[i] = lerp(sun[i], l * [1.42, .90, .42][i], w); }   // the eye never sees the last light as red as it is
  const avg = meanOf(sky), hor = meanOf(sky, 0, 5);
  return aim({ sunCol: sun.map(c => Math.max(c, 1e-4)), sky, avg, hor, night, glow: sun.map((c, i) => c / 26 * (byMoon ? .5 : 1) * lerp(1.0, 1.7, smooth(20, 3, se)) * [1, .99, .94][i]), stars: smooth(-6, -13, se), bright: goal, dim: smooth(-1.5, -6.5, se) }, day, hour);
}
// The light between two moments that have been worked out already.
export function between(A, B, f, day, hour) { const o = {}; for (const k of ['sunCol', 'sky', 'avg', 'hor', 'glow']) { const b = B[k]; o[k] = A[k].map((x, i) => x + (b[i] - x) * f); } for (const k of ['night', 'stars', 'bright', 'dim']) o[k] = lerp(A[k], B[k], f); return aim(o, day, hour); }

// ---- the weather --------------------------------------------------------------------------------------------------------
// cover: how much of the sky is one grey layer; patchy: single clouds crossing the sun; veil: fog
export const WEATHER = {
  fair: { cover: 0, patchy: 0, veil: 0, rain: 0, flakes: 0, wind: 1 }, clouds: { cover: .10, patchy: 1, veil: 0, rain: 0, flakes: 0, wind: 1.15 }, grey: { cover: 1, patchy: 0, veil: .03, rain: 0, flakes: 0, wind: 1.05 },
  fog: { cover: .85, patchy: 0, veil: 1, rain: 0, flakes: 0, wind: .35 }, rain: { cover: 1, patchy: 0, veil: .10, rain: 1, flakes: 0, wind: 1.2 }, snow: { cover: 1, patchy: 0, veil: .20, rain: 0, flakes: 1, wind: .5 },
};
// What usually follows what, and how readily, by season (spring, summer, autumn, winter); minutes that a spell lasts
const AFTER = { fair: { clouds: [3, 3, 2, 2], fog: [0, 0, 1.5, 1] }, clouds: { fair: [2.5, 4, 1.6, 1.5], grey: [2, 1.4, 2, 2.5] }, grey: { rain: [2.6, 2.4, 2.4, 3], clouds: [1.6, 2, 1, 1], fog: [.2, 0, .8, .8] }, rain: { grey: [1, 1, 1, 1], clouds: [1, 1.6, .7, .4] }, fog: { fair: [1, 1, 1.4, 1], grey: [.6, .3, .8, 1] } };
const LASTS = { fair: [5, 10], clouds: [3, 6], grey: [2, 4], rain: [3.5, 7], fog: [4, 7] };
export const falls = (day) => yearAt(day).cold > .55 ? 'snow' : 'rain';
export function spellAfter(kind, day, r = Math.random) { const s = ['spring', 'summer', 'autumn', 'winter'].indexOf(seasonOf(day)), L = Object.entries(AFTER[kind == 'snow' ? 'rain' : kind]).map(([k, w]) => [k, w[s]]); let x = r() * L.reduce((a, b) => a + b[1], 0); for (const [k, w] of L) if ((x -= w) <= 0) return k; return 'fair'; }
export const spellTime = (kind, r = Math.random) => { const [a, b] = LASTS[kind == 'snow' ? 'rain' : kind]; return (a + (b - a) * r()) * 60; };
// Light under that weather. A closed layer hands on about the sky's own brightness, evenly and without a direction, brightest overhead.
export function weathered(L, W) {
  const fair = L.sunCol.map((x, i) => x * .100 + L.avg[i] * .65); if (!W || (W.cover < .001 && W.sun > .999)) return { ...L, cloudCol: fair };
  const g = W.cover, E = (LUM(L.avg) * .50 + LUM(L.sunCol) * Math.max(L.sun[1], .12) * .045) * lerp(1, .78, Math.max(W.rain, W.flakes * .5)), grey = [.93 * E, E, 1.12 * E], sky = new Float32Array(L.sky.length);
  for (let j = 0; j < SH; j++) { const v = (1 + 2 * Math.sin(((j / (SH - 1)) ** 2) * Math.PI / 2)) * .42; for (let i = 0; i < SW; i++) for (let k = 0; k < 3; k++) { const o = (j * SW + i) * 3 + k; sky[o] = lerp(L.sky[o], grey[k] * v, g); } }
  const sun = L.sunCol.map(x => Math.max(x * W.sun, 1e-4)), clear = W.sun * (1 - g) ** 2; return { ...L, sky, avg: meanOf(sky), hor: meanOf(sky, 0, 5), sunCol: sun, lum: LUM(sun), glow: L.glow.map(x => x * W.sun), stars: L.stars * (1 - g) ** 2, moonSeen: L.moonSeen * clear, cloudCol: fair.map((x, i) => lerp(x, grey[i] * 1.12, g)) };
}

// ---- the year -----------------------------------------------------------------------------------------------------------
const span = (d, a, b, c, e) => { const f = (x) => x < b ? smooth(a, b, x) : 1 - smooth(c, e, x); return a < 0 ? Math.max(f(d), f(d - 365)) : e > 365 ? Math.max(f(d), f(d + 365)) : f(d); };   // rises from a to b, falls from c to e; may cross New Year
// Days of the year: leaves unfold, colours turn, leaves fall (Swiss lowland averages, rounded); then the share of dead leaves
// held through the winter, and the two colours of autumn, first and last.
const TREE = {
  oak: { open: [111, 142], turn: [280, 326], fall: [298, 348], hold: .11, a: [.33, .215, .045], b: [.215, .105, .035] }, beech: { open: [105, 130], turn: [272, 312], fall: [286, 334], hold: .07, a: [.46, .275, .055], b: [.30, .125, .035] },
  birch: { open: [96, 122], turn: [258, 302], fall: [272, 320], hold: 0, a: [.56, .41, .05], b: [.42, .25, .05] }, maple: { open: [101, 126], turn: [260, 306], fall: [276, 320], hold: 0, a: [.62, .40, .045], b: [.56, .22, .035] },
  linden: { open: [103, 130], turn: [258, 304], fall: [274, 320], hold: 0, a: [.55, .43, .06], b: [.36, .24, .06] }, hornbeam: { open: [94, 120], turn: [264, 310], fall: [288, 340], hold: .13, a: [.52, .41, .05], b: [.33, .21, .05] },
  hazel: { open: [82, 112], turn: [264, 312], fall: [282, 326], hold: 0, a: [.44, .39, .06], b: [.30, .21, .06] },
};
export function yearAt(day) {
  const d = day, leaf = {}; let leafy = 0;
  for (const k in TREE) {
    const t = TREE[k], [o0, o1] = t.open, held = d < o0 || d >= t.fall[1], grow = smooth(o0 - 6, o1, d), size = held ? 1 : lerp(.16, 1, grow), turn = held ? 1 : clamp((d - t.turn[0]) / (t.turn[1] - t.turn[0]), 0, 1);
    const keep = held ? t.hold : lerp(1, t.hold, smooth(t.fall[0], t.fall[1], d)), fresh = held ? 0 : (1 - smooth(o1 - 4, o1 + 26, d)); leaf[k] = { size, keep, turn, fresh, held, a: t.a, b: t.b }; leafy += size * size * keep / 7;
  }
  const snow = span(d, 345, 357, 408, 424), cold = span(d, 310, 345, 420, 450);
  return { day, leaf, leafy, snow, cold,
    fern: { size: lerp(.0, 1, smooth(98, 150, d)) * (d < 330 ? 1 : 0) || .8, keep: d > 98 && d < 320 ? 1 : .35, turn: d < 98 ? 1 : smooth(268, 305, d) }, reed: d < 110 ? 1 : d < 150 ? 1 - smooth(110, 150, d) : smooth(262, 300, d), grass: d < 90 ? .75 : d < 125 ? .75 - .75 * smooth(90, 125, d) : .6 * smooth(270, 320, d),
    herbs: span(d, 82, 112, 285, 318), bloom: span(d, 74, 88, 122, 136), lily: span(d, 118, 135, 285, 305), fungi: span(d, 160, 166, 318, 332), litter: d > 300 ? 1 : lerp(1, .92, smooth(60, 160, d)), gold: span(d, 268, 296, 312, 345), falling: span(d, 262, 292, 320, 338),
    warm: span(d, 95, 130, 262, 290), glow: span(d, 156, 163, 196, 206) };
}
// How misty: dawn after a clear night, most of all in autumn, and a little at dusk.
export function airAt(y, L, W) { const e = L.sunHeight, dawnish = Math.exp(-(((e - 4) / 7) ** 2)), season = span(y.day, 235, 275, 325, 350); const c = W ? W.cover : 0; return { fog: (W ? W.veil * .040 + W.rain * .005 + W.flakes * .007 : 0) + .0068 * (1 + dawnish * lerp(.55, 1.5, season) + season * .35 + y.cold * .25 + L.night * .25), mist: (dawnish * lerp(.012, .05, season) + L.night * lerp(.006, .02, season)) * (1 - .7 * c) + (W ? W.veil * .02 + W.wet * W.sun * .012 : 0), cloud: lerp(0, .05, y.cold) * (1 - c) + c * .5 + (W ? W.patchy * .13 : 0) }; }

// Everything about one moment.
export const CALM = { ...WEATHER.fair, sun: 1, wet: 0 };
export function moment(day, hour, W = CALM) { const light = weathered(lightAt(day, hour), W), year = yearAt(day); return { day, hour, light, year, air: airAt(year, light, W), season: seasonOf(day), weather: W }; }
// Who sings now, and how often (1 = as usual): from Swiss song calendars, by date and by height of the sun. Most sing longest
// around sunrise, blackbird and robin also at dusk; the robin goes on through autumn and winter; the tawny owl calls most in autumn.
export function choir(day, hour, s) {
  const d = day, am = hour < 13 ? 1 : 0, up = smooth(-7.5, -4, s), low = up * (1 - smooth(4, 18, s)), full = smooth(-1.5, 4, s), dark = 1 - smooth(-10, -6, s), sp = (...a) => span(d, ...a);
  return {
    blackbird: sp(45, 70, 185, 208) * up * (.75 + 1.5 * low), robin: Math.max(sp(50, 80, 178, 192), d > 235 || d < 60 ? .62 : 0) * up * (.7 + 1.6 * low), wren: Math.max(.3, sp(60, 80, 190, 215)) * up * (.8 + 1.0 * low * am), chaffinch: sp(48, 68, 180, 195) * full * (.95 + .7 * low * am),
    greattit: Math.max(.16, sp(8, 35, 150, 178)) * full, chiffchaff: Math.max(sp(76, 88, 185, 205), .4 * sp(245, 255, 275, 290)) * full, pigeon: sp(60, 85, 240, 265) * full * (.8 + .6 * low), cuckoo: sp(106, 114, 170, 184) * full * (.9 + .6 * low), drum: sp(8, 40, 125, 145) * full, nuthatch: Math.max(.3, sp(8, 35, 130, 150)) * full,
    owl: Math.max(.45, sp(240, 265, 330, 352), .9 * sp(15, 40, 90, 110)) * dark, frog: sp(116, 135, 186, 202) * (dark + .5 * low * (1 - am)), cricket: sp(186, 212, 284, 304) * lerp(1, .55, smooth(8, 30, s)) * (s < -12 ? .6 : 1), bush: sp(190, 205, 255, 272) * (1 - smooth(-2, 6, s)),
  };
}
export function phrase(day, hour) {
  const [r, s] = sunTimes(day), e = sunAt(day, hour)[0] / RAD, noon = (r + s) / 2;
  return e < -7 ? 'Night' : hour < noon ? e < -.8 ? 'Before sunrise' : e < 7 ? 'Sunrise' : hour < noon - 1.2 ? 'Morning' : 'Midday' : e > 7 ? hour < noon + 1.2 ? 'Midday' : hour < s - 3 ? 'Afternoon' : 'Evening' : e > -.8 ? 'Sunset' : 'Dusk';
}
