// The renderer: streams the forest at the right detail, bakes light, and assembles each frame.
import * as THREE from '../lib/three.module.min.js';
import * as G from './glsl.js';
import { MATS, LEAVES, TWIGS } from './trees.js';
import { twigGeometry, sprayForCard, floorGeometry, fungi } from './foliage.js';
import { rng, v3, noise3, fbm2, clamp, lerp, smooth } from './math.js';
import { GN, GS, WATER, farShore } from './field.js';
import { moment, DAYS, MORNING, SW, SH } from './almanac.js';

const TAU = Math.PI * 2, U = (v) => ({ value: v });
export const SUN = v3.norm([.46, .80, -.39]);   // where the light comes from; follows the hour
const LUM = (c) => c[0] * .3 + c[1] * .6 + c[2] * .1, mix3 = (a, b, t) => a.map((x, i) => lerp(x, b[i], t)), by = (a, b) => a.map((x, i) => x * b[i]);
const SCAN = [.368, .243, .340, .254, .096, .166, .248];   // mean brightness of each scanned leaf
const REACH = 50, DEEP = 140;            // half-width and depth of the sun's view, in metres

export class Renderer {
  constructor(canvas, q) {
    this.q = q;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, stencil: false, alpha: false, powerPreference: 'high-performance' });
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.autoClear = false; r.sortObjects = false; r.info.autoReset = false; this.gl = r.getContext();
    if (!this.gl.getExtension('EXT_color_buffer_float') && !this.gl.getExtension('EXT_color_buffer_half_float')) throw new Error('This device cannot draw to high-range colour buffers.');
    this.cam = new THREE.Camera(); this.scene = new THREE.Scene(); this.shadowScene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = this.shadowScene.matrixWorldAutoUpdate = false;
    this.u = {
      uTime: U(0), uFrame: U(0), uCam: U(new THREE.Vector3()), uVP: U(new THREE.Matrix4()), uSun: U(new THREE.Vector3(...SUN)), uSunCol: U(new THREE.Vector3(1, .87, .66).multiplyScalar(26)),
      tShadow: U(null), uShM: U(new THREE.Matrix4()), tShadowB: U(null), uShMB: U(new THREE.Matrix4()), uShMix: U(0), uWet: U(new THREE.Vector4()), uMoonD: U(new THREE.Vector4()), uPhD: U(Array.from({ length: 14 * q.photo[2] }, () => new THREE.Vector3(6, 6, 6))), uShP: U(new THREE.Vector4(1 / q.shadow, REACH * 2, DEEP, q.taps)), uBias: U(.035),
      tGI0: U(null), tGI1: U(null), tNoise: U(null), uGIo: U(new THREE.Vector3()), uGIs: U(new THREE.Vector3()), tGround: U(null), uGround: U(new THREE.Vector4(GS, 0, 0, 0)),
      uGust: U(.5), uShake: U(new THREE.Vector4()), uSway: U(new THREE.Vector3()), uStand: U(new THREE.Vector4()), uFill: U(new THREE.Vector3()), tInst: U(null), uWho: U(0), uFarK: U(q.farLeaf), uWater: U(WATER), uRipple: U(Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -99, 0))), tPano: U(null), uPanoV: U(new THREE.Vector2(-.05, .8)), uOpen: U(1), uRelief: U(q.relief), uVMip: U(Math.max(0, Math.log2(620 / q.wood[0] / (950 / (q.texD || q.tex))))), uGrow: U(1),
      tMatC: U(null), tMatD: U(null), tLeafC: U(null), tLeafN: U(null), tImpC: U(null), tImpN: U(null), tPos: U(null), tNor: U(null), tChunk: U(null), tTwig: U(null),
      tSky: U(null), uGlow: U(new THREE.Vector3()), uCloud: U(new THREE.Vector3()), uSkyP: U(new THREE.Vector4()), uTrue: U(new THREE.Vector3()), uFloorA: U(new THREE.Vector3()), uCrownA: U(new THREE.Vector3()), uBank: U(new THREE.Vector3()), uAmb: U(new THREE.Vector3()), uReedC: U(new THREE.Vector3()), uFarC: U([0, 0, 0].map(() => new THREE.Vector3())),
      uPhK: U(6), uFog: U(.0068), uNight: U(0), uDim: U(0), uExp: U(1), uSnow: U(0), uBare: U(0), uAir: U(new THREE.Vector4()), uFlora: U(new THREE.Vector4()), uLeafy: U(Array.from({ length: 18 }, () => new THREE.Vector4(1, 1, 0, 0))), uTurnA: U(Array.from({ length: 18 }, () => new THREE.Vector4(.3, .2, .1, .1))), uTurnB: U(Array.from({ length: 18 }, () => new THREE.Vector4(.3, .2, .1, .1))),
      uMat: U([[.95, .038, .9, 1.4], [1.3, .006, .62, 1], [.75, .04, .85, 1.3], [.6, .03, .85, 1.2], [1.5, .007, .6, 1], [.7, .032, .9, 1.3], [1.1, .03, .9, 1.2], [.8, .008, .55, .9], [.9, .032, .85, 1.2], [.4, .02, .9, 1], [1, .02, .9, 1], [1, .02, .9, 1]].map(a => new THREE.Vector4(...a))),
      uKind: U([[.62, .66, .5, 1], [.8, .8, .66, 1.05], [.72, .74, .55, 1.05], [.72, .75, .6, 1], [1.05, 1.0, .9, 1], [1.25, 1.35, 1, .95], [.78, .8, .7, 1], [.62, .74, .6, .35], [.95, 1, 1, .18], [1.25, 1.2, 1.15, .22], [1.15, 1.25, .95, .85], [1.1, 1.25, .95, .7], [1.0, 1.12, .8, .8], [1, 1, 1, .4], [.95, .92, .9, .55], [.95, 1.1, .7, .9], [1.0, 1.05, .75, 1], [1, 1, 1, .5]].map(a => new THREE.Vector4(...a))),
      uBody: U(Array.from({ length: 11 }, () => new THREE.Vector4())), uBodyOn: U(0), uSleeve: U(Array.from({ length: 4 }, () => new THREE.Vector4())), uHoles: U([]), uHoleD: U([]), tDepth: U(null), uIVP: U(new THREE.Matrix4()), uPVP: U(new THREE.Matrix4()), uRes: U(new THREE.Vector4()), uOut: U(new THREE.Vector4()), uProj: U(new THREE.Vector2()), uJit: U(new THREE.Vector2()), uReset: U(1),
    };
    this.quad = new THREE.BufferGeometry(); this.quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 3, -1, -1, 3]), 2));
    this.fs = new THREE.Mesh(this.quad); this.fs.frustumCulled = false; this.fsScene = new THREE.Scene(); this.fsScene.add(this.fs);
    this.kind0 = this.u.uKind.value.map(k => k.toArray()); this.frame = 0; this.reset = 1; this.live = { ...q }; this.fine = 1; this.gate = 1; this.day = [1, 1, 1];
  }
  // ---- the hour and the season --------------------------------------------------------------------------------------
  // Every number that depends on them, from a moment of the almanac. What has to be drawn anew for it is made by dress().
  setMoment(M) { this.setLight(M); this.setYear(M); }
  // What follows the hour and the weather; cheap enough for many times a second.
  setLight(M) {
    const u = this.u, L = M.light, Y = M.year, A = M.air, W = M.weather, V = (k, a) => u[k].value.set(...a), R0 = this.ref ??= moment(DAYS.summer, MORNING).light; this.now = M;
    SUN.splice(0, 3, ...L.sun); V('uSun', L.sun); this.sunCol = L.sunCol; V('uSunCol', L.sunCol.map(x => x * this.gate)); V('uTrue', L.true); V('uMoonD', [...L.moonDir, L.moonSeen]); V('uGlow', L.glow);
    { const n = SW * SH, hf = THREE.DataUtils.toHalfFloat, t = u.tSky.value ??= this.skyTex(), d = t.image.data; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) d[i * 4 + k] = hf(L.sky[i * 3 + k]); t.needsUpdate = true; }
    const a = L.avg.map((x, i) => x / R0.avg[i]), s = L.sunCol.map((x, i) => x / R0.sunCol[i]), up = (.35 + .65 * L.sun[1]) / .87, day = this.day = a.map((x, i) => .55 * s[i] * up + .45 * x);   // light of the sky, of the sun, and both on a leaf, against the summer morning the clearing was composed for
    V('uAmb', by([1.5, 1.9, 2.2], a)); V('uCloud', L.cloudCol); V('uSkyP', [L.stars * .75, A.cloud, L.night, L.moon ? 1 : 0]); u.uFog.value = A.fog; u.uNight.value = L.night; u.uDim.value = L.dim; u.uExp.value = lerp(1, 1.85 - 1.15 * Y.snow, L.dim); V('uAir', [A.mist, Y.warm * (1 - L.night) * clamp(1 - W.rain * 3, 0, 1), Y.cold * (1 - .6 * W.flakes), W.veil]);
    V('uWet', [W.wet, W.rain, W.flakes, W.cover]); this.lightPhotos(); if (this.bankC) V('uBank', by(this.bankC, day));
    if (this.glow) { this.glow.geometry.instanceCount = Math.round(130 * Y.glow * smooth(.5, 1, L.night) * (1 - W.rain)); this.glow.visible = this.glow.geometry.instanceCount > 0; } if (this.rain) { const n = this.rain.geometry.instanceCount = Math.round(this.q.rain * Math.max(W.rain, W.flakes)); this.rain.visible = n > 4; this.rain.material.uniforms.uN.value = this.q.rain; }
  }
  skyTex() { const t = new THREE.DataTexture(new Uint16Array(SW * SH * 4).fill(15360), SW, SH, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; return t; }
  // The portraits of the far trees were taken in the light of their hour; until they are taken again they brighten and dim with it.
  lightPhotos() { const P = this.u.uPhD.value; if (this.phBase) this.phBase.forEach((b, i) => { if (b) P[i].set(...this.day.map((x, k) => b.K * clamp(x / b.day[k], .1, 10))); }); }
  // What follows the date.
  setYear(M) {
    const u = this.u, Y = M.year, V = (k, a) => u[k].value.set(...a);
    // the year
    u.uSnow.value = Y.snow; u.uBare.value = 1 - clamp(Y.leafy * 1.6, 0, 1); V('uFlora', [Y.herbs, Y.bloom, Y.litter, Y.gold]); const K = u.uKind.value, k0 = this.kind0, leafy = u.uLeafy.value, tA = u.uTurnA.value, tB = u.uTurnB.value, green = [.11, .155, .05]; let crown = [0, 0, 0], w = 0; const cast = (c, k) => { crown = crown.map((x, i) => x + c[i] * k); w += k; }; cast(green, .9);
    const far = (c, name) => { const l = Y.leaf[name], f = by(mix3(c, mix3(l.a, l.b, smooth(.45, 1, l.turn)).map(x => x * .40), smooth(.05, .75, l.turn)), mix3([1, 1, 1], [1.45, 1.38, 1.2], l.fresh)); return mix3([.098, .083, .070], f, clamp(l.size * l.size * l.keep * 1.1, 0, 1)); };
    TWIGS.slice(0, 7).forEach((n, k) => { const l = Y.leaf[n]; leafy[k].set(l.size, l.keep, l.turn, l.fresh); K[k].set(...by(k0[k].slice(0, 3), mix3([1, 1, 1], [1.34, 1.24, .74], l.fresh)), k0[k][3] * lerp(1, 1.12, l.fresh)); tA[k].set(...l.a, SCAN[k]); tB[k].set(...l.b, 0); cast(mix3(green, mix3(l.a, l.b, smooth(.5, 1, l.turn)).map(x => x * .5), smooth(.05, .7, l.turn)), l.size * l.size * l.keep); });
    leafy[10].set(Y.fern.size, Y.fern.keep, Y.fern.turn, 0); tA[10].set(.36, .27, .07, .087); tB[10].set(.19, .115, .05, 0); leafy[12].set(1, 1, Y.reed, 0); tA[12].set(.44, .37, .17, .112); tB[12].set(.46, .37, .22, 0); leafy[13].set(Y.lily, 1, 0, 0); leafy[15].set(1, 1, Y.grass, 0); tA[15].set(.28, .27, .09, .112); tB[15].set(.33, .27, .14, 0);
    K[14].set(...by(k0[14].slice(0, 3), mix3([1, 1, 1], [1.12, 1.06, .85], Y.gold)), k0[14][3]); V('uFloorA', mix3(by([.085, .062, .042], mix3([1, 1, 1], [1.4, 1.06, .7], Y.gold)), [.62, .65, .70], Y.snow * .85)); V('uCrownA', mix3(crown.map(x => x / w), [.6, .62, .66], Y.snow * .15)); V('uReedC', mix3([.40, .42, .17], [.52, .43, .24], Y.reed));
    const F = [far([.040, .075, .018], 'beech'), far([.085, .115, .026], 'linden'), far([.062, .095, .022], 'oak')]; F.forEach((c, i) => u.uFarC.value[i].set(...c)); const m = F[0].map((_, i) => (F[0][i] + F[1][i] + F[2][i]) / [.187, .285, .066][i]); this.bankC = by([.28, .36, .22], mix3([1, 1, 1], m, .6)).map(x => x * lerp(1, 1.5, Y.snow)); V('uBank', by(this.bankC, this.day));
    if (this.leaf) this.garb();
  }
  // Which parts are drawn at all: leaves, bare wood or buds of each twig; flowers, mushrooms, falling leaves, glow-worms.
  garb() {
    const Y = this.now.year; this.kinds.forEach((K, k) => { const l = Y.leaf[K.name]; if (!l) return; [0, 1].forEach(i => { const [a, b, c] = K.lods[i].parts, whole = l.size > .99 && l.keep > .99, s = l.keep > 0 ? 0 : a, e = i ? whole ? a : a + b : a + b + (l.keep < .5 ? c : 0); for (const g of i ? [this.leaf[1][k].geometry, ...this.cast[k].map(m => m.geometry)] : [this.leaf[0][k].geometry, K.geo[0]]) g.setDrawRange(s, e - s); }); });
    this.fall.geometry.instanceCount = Math.round(16 * smooth(130, 150, Y.day) * (Y.day < 330 ? 1 : 0) + (this.q.tex > 600 ? 74 : 44) * Y.falling); this.fall.visible = this.fall.geometry.instanceCount > 0; const m = this.props[1]; m.geometry.instanceCount = Math.round(m.total * Y.fungi); this.props.slice(1).forEach(x => { x.visible = x.geometry.instanceCount > 0; });
    for (const f of this.floor) f.on = f.kind == 5 ? Y.bloom > .02 : f.kind == 3 ? Y.herbs > .02 && Y.snow < .9 : true; this.fine = lerp(.32, 1, clamp(Y.leafy * 1.4, 0, 1));
  }
  // Another hour or season: new pictures of the twigs if they changed, then shadows, light and the far bank.
  async dress(M, rest) { const d = this.now?.day; this.setMoment(M); if (d !== M.day) this.bakeCards(); await rest(); await this.bakeLight(rest); await this.bakePhotos(rest); this.bakePano(); this.reset = 1; }
  mat(vs, fs, o = {}) { return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...this.u, ...(o.u || {}) }, defines: o.d || {}, side: o.side ?? THREE.FrontSide, depthTest: o.depth ?? true, depthWrite: o.write ?? o.depth ?? true, transparent: false }); }
  screen(fs, u = {}, d = {}) { return this.mat(G.SCREEN_VS, fs, { u, d: { SKYZ: '0.', ...d }, depth: false }); }
  pass(m, target, layer = 0) { this.fs.material = m; this.r.setRenderTarget(target, layer); this.r.render(this.fsScene, this.cam); }

  // ---- textures -----------------------------------------------------------------------------------------------------
  async loadTextures(progress) {
    const gl = this.gl, q = this.q; let done = 0; const total = (MATS.length + LEAVES.length) * 2;
    const get = async (n, size) => { const b = await (await fetch('tex/' + n)).blob(); const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; if (size != 1024) { o.resizeWidth = o.resizeHeight = size; o.resizeQuality = 'high'; } let im; try { im = await createImageBitmap(b, o); if (im.width != size) throw 0; } catch { const e = new Image(); e.src = URL.createObjectURL(b); await e.decode(); const v = document.createElement('canvas'); v.width = v.height = size; v.getContext('2d').drawImage(e, 0, 0, size, size); im = v; im.close = () => {}; } progress(++done / total); return im; };
    const arr = (size, n) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.log2(size) + 1, gl.RGBA8, size, size, n); return t; };
    const put = (t, l, im, size) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); if (im instanceof Uint8Array || im instanceof Uint8ClampedArray) gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(im.buffer)); else gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, im); };
    const fin = (t, clampTo) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); const p = (a, b) => gl.texParameteri(gl.TEXTURE_2D_ARRAY, a, b); p(gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); p(gl.TEXTURE_MAG_FILTER, gl.LINEAR); const w = clampTo ? gl.CLAMP_TO_EDGE : gl.REPEAT; p(gl.TEXTURE_WRAP_S, w); p(gl.TEXTURE_WRAP_T, w); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, q.aniso); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); return new THREE.ExternalTexture(t); };
    const S = q.tex, mc = arr(S, MATS.length), md = arr(q.texD || S, MATS.length), lc = arr(S, LEAVES.length), ln = arr(S / 2, LEAVES.length);
    const cv = document.createElement('canvas'), px = (im, s) => { cv.width = cv.height = s; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0, s, s); return c.getImageData(0, 0, s, s).data; };
    const jobs = []; MATS.forEach((m, i) => { jobs.push(async () => { const im = await get(`mat_${m}_c.jpg`, S); put(mc, i, im, S); im.close(); }, async () => { const im = await get(`mat_${m}_d.jpg`, q.texD || S); put(md, i, im, q.texD || S); im.close(); }); });
    LEAVES.forEach((m, i) => jobs.push(async () => { const [c, d] = await Promise.all([get(`leaf_${m}_c.jpg`, S), get(`leaf_${m}_d.jpg`, S)]); const a = px(c, S), b = px(d, S); for (let k = 0; k < a.length; k += 4) a[k + 3] = b[k + 2]; put(lc, i, a, S); put(ln, i, px(d, S / 2), S / 2); c.close(); d.close(); }));
    let k = 0; await Promise.all(Array.from({ length: 5 }, async () => { while (k < jobs.length) await jobs[k++](); }));
    this.u.tMatC.value = fin(mc); this.u.tMatD.value = fin(md); this.u.tLeafC.value = fin(lc, 1); this.u.tLeafN.value = fin(ln, 1); this.r.resetState();
    this.rects = await (await fetch('tex/leaves.json')).json();
    // tiling 3D noise, four independent channels
    const n = 64, D = new Uint8Array(n * n * n * 4), R = rng(3);
    for (let c = 0; c < 4; c++) { const f = [4, 8, 16][0], acc = new Float32Array(n * n * n); [[4, .55], [8, .28], [16, .17]].forEach(([f, a]) => { const g = new Float32Array(f * f * f); for (let i = 0; i < g.length; i++) g[i] = R(); const s = n / f; for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const h = (p) => { const i = Math.floor(p / s), t = p / s - i; return [i % f, (i + 1) % f, t * t * (3 - 2 * t)]; }; const [x0, x1, u] = h(x), [y0, y1, v] = h(y), [z0, z1, w] = h(z), q = (a, b, c) => g[(c * f + b) * f + a], l = lerp; acc[(z * n + y) * n + x] += a * l(l(l(q(x0, y0, z0), q(x1, y0, z0), u), l(q(x0, y1, z0), q(x1, y1, z0), u), v), l(l(q(x0, y0, z1), q(x1, y0, z1), u), l(q(x0, y1, z1), q(x1, y1, z1), u), v), w); } }); for (let i = 0; i < acc.length; i++) D[i * 4 + c] = clamp((acc[i] - .5) * 1.5 + .5, 0, 1) * 255; }
    const t = new THREE.Data3DTexture(D, n, n, n); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; this.u.tNoise.value = t;
    // the same noise on the CPU, filtered as the GPU does it
    this.noiseAt = (x, y, z, c) => { const q = [x, y, z].map(v => { const s = v * n - .5, i = Math.floor(s); return [((i % n) + n) % n, (((i + 1) % n) + n) % n, s - i]; }), [X, Y, Z] = q, g = (a, b, d) => D[((Z[d] * n + Y[b]) * n + X[a]) * 4 + c]; return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), X[2]), lerp(g(0, 1, 0), g(1, 1, 0), X[2]), Y[2]), lerp(lerp(g(0, 0, 1), g(1, 0, 1), X[2]), lerp(g(0, 1, 1), g(1, 1, 1), X[2]), Y[2]), Z[2]) / 255; };
  }
  dataTex(a, w, h) { const t = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.FloatType); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; }

  // ---- geometry -----------------------------------------------------------------------------------------------------
  build(F, field, W) {
    const u = this.u, q = this.q; this.F = F; this.field = field; this.W = W;
    u.tPos.value = this.dataTex(W.pos, W.w, W.h); u.tNor.value = this.dataTex(W.nor, W.w, W.h); u.tChunk.value = this.dataTex(W.tab, W.cw, W.ch);
    u.uHoles.value = F.hollows.slice(0, 4).map(h => new THREE.Vector4(...h[0], h[2])); u.uHoleD.value = F.hollows.slice(0, 4).map(h => new THREE.Vector4(...h[1], h[3]));
    // ground: height, slope, moisture
    const g = new Uint16Array(GN * GN * 4), hf = THREE.DataUtils.toHalfFloat, cell = GS / (GN - 1);
    for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const h = field.h, at = (a, b) => h[clamp(b, 0, GN - 1) * GN + clamp(a, 0, GN - 1)], dx = (at(i + 1, j) - at(i - 1, j)) / (2 * cell), dz = (at(i, j + 1) - at(i, j - 1)) / (2 * cell), l = Math.hypot(dx, 1, dz), o = (j * GN + i) * 4; g[o] = hf(at(i, j)); g[o + 1] = hf(-dx / l); g[o + 2] = hf(-dz / l); g[o + 3] = hf(1); }
    const gt = new THREE.DataTexture(g, GN, GN, THREE.RGBAFormat, THREE.HalfFloatType); gt.minFilter = gt.magFilter = THREE.LinearFilter; gt.needsUpdate = true; u.tGround.value = gt;
    // samples sit on the edges of the texture, so shrink the lookup by half a texel
    u.uGround.value.x = GS * GN / (GN - 1);

    // trees that repeat another: row 0 is the world itself
    { const I = new Float32Array((F.copies.length + 1) * 12); I.set([0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1]); F.copies.forEach((c, i) => I.set([...c.src, c.s, ...c.at, 1, ...c.q], (i + 1) * 12)); u.tInst.value = this.dataTex(I, 3, F.copies.length + 1); }

    // --- twigs, regrouped so each clump is contiguous and in random order (any prefix is an even thinning)
    const n = F.twigs.length, tw = new Float32Array(2048 * Math.ceil(n * 3 / 2048) * 4); let k = 0; const R = rng(8);
    this.clumps = F.clumps.filter(c => c.items.length).map(c => { for (let i = c.items.length - 1; i > 0; i--) { const j = R.i(i + 1); [c.items[i], c.items[j]] = [c.items[j], c.items[i]]; } const s = k; let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const id of c.items) { const t = F.twigs[id]; tw.set([t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8], t[9], t[10], R()], k * 12); for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], t[a] - t[3] * .5); hi[a] = Math.max(hi[a], t[a] + t[3] * .5); } k++; } return { s, n: k - s, kind: c.kind, tree: c.tree, c: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], R: v3.len(v3.sub(hi, lo)) / 2 + .2 }; });
    this.tw = tw; u.tTwig.value = this.dataTex(tw, 2048, tw.length / 8192);
    this.kinds = twigGeometry(this.rects);
    const attr = (geo, g) => { geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.p), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(g.n), 3)); geo.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(g.u), 3)); geo.setAttribute('aPiv', new THREE.BufferAttribute(new Float32Array(g.v), 4)); geo.setIndex(g.i); return geo; };
    const inst = (geo, count, dyn) => { const g = new THREE.InstancedBufferGeometry(); for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]); g.setIndex(geo.index); const at = new THREE.InstancedBufferAttribute(new Float32Array(count), 1); if (dyn) at.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aIdx', at); g.instanceCount = 0; return g; };
    this.kinds.forEach(K => { K.geo = K.lods.map(l => attr(new THREE.BufferGeometry(), l)); if (K.lods[0].parts) K.geo[0].setDrawRange(0, K.lods[0].parts[0] + K.lods[0].parts[1] + (this.now.year.leaf[K.name].keep < .5 ? K.lods[0].parts[2] : 0)); });
    this.spray = attr(new THREE.BufferGeometry(), sprayForCard(this.rects)); this.bakeCards();

    // --- wood patches
    const grid = (a, b) => { const p = [], ix = []; for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) p.push(i / a, j / b); for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const o = j * (a + 1) + i; ix.push(o, o + 1, o + a + 1, o + 1, o + a + 2, o + a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 2)); g.setIndex(ix); return g; };
    const L = q.wood, NC = W.chunks.length; this.patch = [grid(L[0], L[0]), grid(L[1], L[1]), grid(...q.woodMid), grid(5, 3)];
    const add = (scene, geo, mat, before) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; if (before) m.onBeforeRender = before; scene.add(m); return m; };
    // shadow casters in portions small enough for one frame each
    const slices = (ids, geo) => { const per = Math.max(1, Math.floor(180000 / geo.index.count)), L = []; for (let i = 0; i < ids.length; i += per) { const part = ids.slice(i, i + per), g = inst(geo, part.length); g.attributes.aIdx.array.set(part); g.instanceCount = part.length; L.push(g); } return L; };
    const wm = this.mat(G.WOOD_VS, G.WOOD_FS, { side: 2 }), wf = this.mat(G.WOOD_VS, G.WOOD_FS, { u: { uRelief: U(.0) } }), ws = this.mat(G.WOOD_VS, G.NONE_FS, { d: { SHADOW: 1 } });
    this.wood = this.patch.map((p, i) => add(this.scene, inst(p, [600, 4000, Math.round(NC * 1.35), Math.round(NC * 1.35)][i], true), i < 2 ? wm : wf));
    for (const [p, test] of [[2, c => c.r > .06], [3, c => c.r <= .06]]) { const ids = []; W.chunks.forEach((c, i) => { if (test(c)) ids.push(i); }); slices(ids, this.patch[p]).forEach(g => add(this.shadowScene, g, ws)); }
    this.wc = new Float32Array(NC * 6); W.chunks.forEach((c, i) => this.wc.set([...c.c, c.R, c.r, c.level], i * 6));

    // --- ground rings, finest under the camera
    const gm = (f) => this.mat(G.GROUND_VS, G.GROUND_FS, { u: { uRing: U(new THREE.Vector4(0, 0, 1, f)) } });
    const ring = (n, inner) => { const p = [], id = new Map(), ix = [], v = (x, y) => { const k = x * 4096 + y; if (!id.has(k)) { id.set(k, p.length / 2); p.push(x / n * 2 - 1, y / n * 2 - 1); } return id.get(k); }; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const a = Math.abs((x + .5) / n * 2 - 1), b = Math.abs((y + .5) / n * 2 - 1); if (Math.max(a, b) < inner) continue; const A = v(x, y), B = v(x + 1, y), C = v(x, y + 1), D = v(x + 1, y + 1); ix.push(A, C, B, B, C, D); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 2)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)); return g; };
    this.rings = [[2.4, 200, 0, 2.1], [12, 160, .185, 6], [48, 130, .235, .01], [420, 120, .1, .01]].map(([s, n, i, f]) => { const m = add(this.scene, ring(n, i), gm(f)); m.material.uniforms.uRing.value.z = s; m.step = s * 2 / n * 2; return m; });
    // --- leaves
    const lm = { 0: this.mat(G.LEAF_VS, G.LEAF_FS, { d: { LOD0: 1 }, side: 2 }), 1: this.mat(G.LEAF_VS, G.LEAF_FS, { side: 2 }), 2: this.mat(G.LEAF_VS, G.LEAF_FS, { d: { CARD: 1 }, side: 2 }) }, lsh = this.mat(G.LEAF_VS, G.CUT_FS, { d: { SHADOW: 1 }, side: 2 });
    const from = new Set(F.copies.map(c => c.proto)), shared = new Set(this.clumps.filter(c => from.has(c.tree)).map(c => c.kind)), counts = TWIGS.map((_, k) => this.clumps.reduce((s, c) => s + (c.kind == k ? c.n : 0), 0));
    this.leaf = [0, 1, 2].map(l => this.kinds.map((K, k) => K.geo[l] ? add(this.scene, inst(K.geo[l], l == 0 ? Math.min(counts[k], 1200) : counts[k] * (shared.has(k) ? 2 : 1), true), l == 2 && !K.card ? lm[1] : lm[l]) : null));
    this.cast = []; this.kinds.forEach((K, k) => { const ids = []; for (const c of this.clumps) if (c.kind == k) for (let j = 0; j < c.n; j++) ids.push(c.s + j); this.cast[k] = slices(ids, K.geo[1]).map(g => add(this.shadowScene, g, lsh)); });

    // --- the floor, and moss on the bark
    { const sr = this.rects.linden, fg = floorGeometry({ ...this.rects, sorrel: [sr[0], sr[2]] }), rect = this.rects.dead.map(r => new THREE.Vector4(...r.slice(0, 4)));
      this.floor = q.floor.map(([k, n, cell, kind, layer, tint]) => { const g = new THREE.InstancedBufferGeometry(), b = attr(new THREE.BufferGeometry(), fg[k]); for (const a in b.attributes) g.setAttribute(a, b.attributes[a]); g.setIndex(b.index); g.setAttribute('aIdx', new THREE.InstancedBufferAttribute(new Float32Array(n * n), 1).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; const m = add(this.scene, g, this.mat(G.SCATTER_VS, G.LEAF_FS, { side: 2, d: kind < 1.5 ? { LOD0: 1 } : {}, u: { uGrid: U(new THREE.Vector4(n, cell, n * cell * .48, kind)), uRect: U(rect), uKindI: U(new THREE.Vector4(layer, tint, 0, 0)) } })); m.reach = n * cell * .5; m.kind = kind; m.n = n; m.cell = cell; return m; });
      const T = q.tufts, R = rng(9), p = [], bl = [], ix = []; for (let i = 0; i < T; i++) { const u = R(), v = R(), a = R(), h = R(); for (let j = 0; j < 3; j++) { const o = p.length / 4; for (const [x, y] of [[-1, 0], [1, 0], [0, 1]]) { p.push(u, v, a, h); bl.push(x, y, j); } ix.push(o, o + 1, o + 2); } }
      const w0 = this.wood[0].geometry, tg = new THREE.InstancedBufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 4)); tg.setAttribute('aBlade', new THREE.BufferAttribute(new Float32Array(bl), 3)); tg.setAttribute('aIdx', w0.attributes.aIdx); tg.setIndex(ix); tg.instanceCount = 0; this.tufts = add(this.scene, tg, this.mat(G.TUFT_VS, G.LEAF_FS, { side: 2 })); }

    { const lf = attr(new THREE.BufferGeometry(), floorGeometry({ ...this.rects, sorrel: [this.rects.linden[0], this.rects.linden[2]] }).leaf), g = new THREE.InstancedBufferGeometry(); for (const a in lf.attributes) g.setAttribute(a, lf.attributes[a]); g.setIndex(lf.index); g.instanceCount = 16; this.fall = add(this.scene, g, this.mat(G.FALL_VS, G.LEAF_FS, { side: 2, u: { uRect: U(this.rects.dead.map(r => new THREE.Vector4(...r.slice(0, 4)))), uKindI: U(new THREE.Vector4(8, 14, 0, 0)) } })); }

    { const f = fungi(); this.props = [f.bracket, f.mushroom].map((m, k) => { const L = F.props.filter(p => p.kind == k), g = new THREE.InstancedBufferGeometry(), A = new Float32Array(L.length * 4), B = new Float32Array(L.length * 4); L.forEach((p, i) => { A.set([...p.p, p.s], i * 4); B.set([...p.n, p.a], i * 4); }); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(m.n), 3)); g.setAttribute('aCol', new THREE.BufferAttribute(new Float32Array(m.c), 3)); g.setAttribute('aP', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('aN', new THREE.InstancedBufferAttribute(B, 4)); g.setIndex(m.ix); g.instanceCount = L.length; const d = { d: { BRACKET: k == 0 ? 1 : 0 }, side: 2 }; const o = add(this.scene, g, this.mat(G.PROP_VS, G.PROP_FS, d)); o.total = L.length; add(this.shadowScene, g, this.mat(G.PROP_VS, G.NONE_FS, d)); return o; }); }

    // --- the outer belt: whole trees that repeat others. Far away each is one thinned mesh; near the squirrel cull() hands out their real parts.
    const FR = rng(77), find = (k) => F.trees.find(t => t.key == k), names = ['beech', 'oak', 'beech2', 'spruce', 'linden', 'horn', 'plane', 'pine', 'lichen', 'birch', 'hazel', 'spruce2', 'young0', 'young7'], protos = this.protos = names.map(find), mixK = [0, 0, 0, 2, 2, 2, 3, 3, 11, 11, 4, 4, 5, 1, 6, 7, 7, 8, 8, 9, 9, 12, 12, 13]; this.bills = [];
    const parts = new Map(); for (const id of new Set(F.copies.map(c => c.proto))) {
      const all = []; W.chunks.forEach((c, i) => { if (c.tree == id) all.push(i); }); const mk = (L) => { const g = inst(this.patch[3], L.length); g.attributes.aIdx.array.set(L); g.instanceCount = L.length; return g; }, cl = this.clumps.filter(c => c.tree == id);
      const leaves = (f) => { const by = new Map(); for (const c of cl) if (this.kinds[c.kind].card) { if (!by.has(c.kind)) by.set(c.kind, []); const m = Math.max(1, Math.round(c.n * f)); for (let j = 0; j < m; j++) by.get(c.kind).push(c.s + j); } return [...by].map(([kind, ids]) => { const g = inst(this.kinds[kind].geo[2], ids.length); g.attributes.aIdx.array.set(ids); g.instanceCount = ids.length; return g; }); };
      parts.set(id, { all, cl, far: mk(all.filter(i => W.chunks[i].r > q.farWood)), farLeaf: leaves(q.farLeaf), away: mk(all.filter(i => W.chunks[i].r > q.farWood * 1.9)), awayLeaf: leaves(q.farLeaf * .42), cast: mk(all.filter(i => W.chunks[i].r > .011)), castLeaf: leaves(1) });
    }
    const who = { uWho: U(0) }, fw = this.mat(G.WOOD_VS, G.WOOD_FS, { u: { ...who, uRelief: U(0) } }), fl = this.mat(G.LEAF_VS, G.LEAF_FS, { d: { CARD: 1 }, side: 2, u: { ...who, uGrow: U(1 / Math.sqrt(q.farLeaf) * .92) } }), fa = this.mat(G.LEAF_VS, G.LEAF_FS, { d: { CARD: 1 }, side: 2, u: { ...who, uGrow: U(1 / Math.sqrt(q.farLeaf * .42) * .85) } });
    const fsw = this.mat(G.WOOD_VS, G.NONE_FS, { d: { SHADOW: 1 }, u: who }), cut = G.CUT_FS.replace('tLeafC', 'tImpC').replace('texture(tLeafC', 'texture(tImpC'), fsl = this.mat(G.LEAF_VS, cut, { d: { SHADOW: 1 }, side: 2, u: who });
    this.copies = F.copies.map((X, k) => {
      const g = parts.get(X.proto), set = (r, s, cam, geo, m) => { m.uniforms.uWho.value = k + 1; m.uniformsNeedUpdate = true; }, h = X.top - X.at[1], N = g.all.length, wc = new Float32Array(N * 5), lc = new Float32Array(g.cl.length * 4);
      g.all.forEach((i, n) => { const c = W.chunks[i], p = X.fwd(c.c); wc.set([p[0], p[1], p[2], c.R * X.s + .02, c.r * X.s], n * 5); }); g.cl.forEach((c, n) => { const p = X.fwd(c.c); lc.set([p[0], p[1], p[2], c.R * X.s], n * 4); });
      const meshes = [add(this.scene, g.far, fw, set), ...g.farLeaf.map(l => add(this.scene, l, fl, set))], away = [add(this.scene, g.away, fw, set), ...g.awayLeaf.map(l => add(this.scene, l, fa, set))]; add(this.shadowScene, g.cast, fsw, set); g.castLeaf.forEach(l => add(this.shadowScene, l, fsl, set));
      return { X, id: (k + 1) * 131072, g, wc, lc, meshes, away, c: [X.mid[0], X.at[1] + h / 2, X.mid[1]], R: Math.hypot(h / 2, X.reach) + .8 };
    });
    // the far bank: photographs of the same trees, tall ones behind, bushes at the water's edge
    for (let i = 0; i < 1500; i++) { const a = FR() * TAU, front = i < 380, e = front ? .4 + FR() * 3 : 2 + 90 * Math.pow(FR(), 1.7), r = farShore(a) + e, bush = front && FR() < .72, pi = bush ? 10 : mixK[FR.i(mixK.length)]; this.bills.push({ t: protos[pi], pi, x: Math.cos(a) * r, z: Math.sin(a) * r, r, y: WATER + .15 + Math.min(2.5, e * .07) - (bush ? 0 : FR.r(0, 1.5)), rot: 0, s: bush ? FR.r(.8, 1.5) : front ? FR.r(.55, .85) : FR.r(.8, 1.15) }); }
    { // instanced photographs, farthest first so their edges settle against what stands behind
      const [tw, th, nv] = q.photo, B = this.bills.sort((a, b) => a.r - b.r), g = new THREE.InstancedBufferGeometry(), P = new Float32Array(B.length * 4), I = new Float32Array(B.length * 4); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2)); g.setIndex([0, 1, 2, 1, 3, 2]);
      B.forEach((c, i) => { P.set([c.x, c.y, c.z, c.s], i * 4); I.set([c.pi, FR() < .5 ? 1 : -1, FR(), 0], i * 4); }); g.setAttribute('aPos', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('aInf', new THREE.InstancedBufferAttribute(I, 4)); g.instanceCount = B.length;
      this.photos = new THREE.WebGLArrayRenderTarget(tw, th, protos.length * nv, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, format: THREE.RGBAFormat });
      this.dims = protos.map(t => { let w = 0, h = 0; for (const c of this.clumps) if (c.tree == t.id) { w = Math.max(w, Math.hypot(c.c[0] - t.base[0], c.c[2] - t.base[2]) + c.R + .25); h = Math.max(h, c.c[1] + c.R - t.base[1]); } return new THREE.Vector4(w, h + .6, 0, 0); }); while (this.dims.length < 16) this.dims.push(new THREE.Vector4());
      this.billMesh = add(this.scene, g, this.mat(G.BILL_VS, G.BILL_FS, { side: 2, u: { tTrees: U(this.photos.texture), uDim: U(this.dims), uViews: U(nv) }, d: { LAYERS: protos.length * nv } }));
      const p = [], ix = [], A = 180, C = 90; for (let j = 0; j <= C; j++) for (let i = 0; i <= A; i++) p.push(i / A, j / C); for (let j = 0; j < C; j++) for (let i = 0; i < A; i++) { const o = j * (A + 1) + i; ix.push(o, o + A + 1, o + 1, o + 1, o + A + 1, o + A + 2); } const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 2)); fg.setIndex(ix); this.farMesh = add(this.scene, fg, this.mat(G.FAR_VS, G.FAR_FS, { side: 2 }));
    }
    this.sky = add(this.scene, this.quad, this.mat(G.SCREEN_VS, G.SKY_FS, { d: { SKYZ: '1.' }, write: false })); this.sky.material.depthFunc = THREE.LessEqualDepth;
    { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), 2)); g.setIndex([0, 1, 2, 1, 3, 2]); g.instanceCount = q.motes; const m = this.mat(G.MOTE_VS, G.MOTE_FS, { d: { MIDGE: '130.' }, write: false, u: { uPx: U(new THREE.Vector2()), uRes2: U(new THREE.Vector2()) } }); m.blending = THREE.CustomBlending; m.blendSrc = m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor; m.transparent = true; this.motes = add(this.scene, g, m);
      const w = new THREE.InstancedBufferGeometry(); w.setAttribute('position', g.attributes.position); w.setIndex(g.index); const s = this.mat(G.GLOW_VS, G.GLOW_FS, { write: false }); s.uniforms.uPx = m.uniforms.uPx; s.uniforms.uRes2 = m.uniforms.uRes2; s.blending = THREE.CustomBlending; s.blendSrc = s.blendDst = s.blendDstAlpha = THREE.OneFactor; s.blendSrcAlpha = THREE.ZeroFactor; s.transparent = true; this.glow = add(this.scene, w, s);
      // rain and snow; the alpha of 2 marks what they cover as moving, so that no trail is left behind
      const f = new THREE.InstancedBufferGeometry(), t = this.mat(G.RAIN_VS, G.RAIN_FS, { write: false, side: 2, u: { uN: U(q.rain) } }); f.setAttribute('position', g.attributes.position); f.setIndex(g.index); t.uniforms.uPx = m.uniforms.uPx; t.uniforms.uRes2 = m.uniforms.uRes2; this.rain = add(this.scene, f, t); this.rain.visible = false; }
    this.garb();
  }

  bakeCards() {
    const B = this.cards ??= (() => {
      const S = 512, n = TWIGS.length, mk = () => { const t = new THREE.WebGLArrayRenderTarget(S, S, n, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, type: THREE.UnsignedByteType, format: THREE.RGBAFormat }); t.texture.anisotropy = 4; return t; }, { tLeafC, uLeafy, uKind, uTurnA, uTurnB } = this.u;
      const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: G.BAKE_VS, fragmentShader: G.BAKE_FS, uniforms: { tLeafC, uLeafy, uKind, uTurnA, uTurnB, uBox: U(new THREE.Vector4()), uPass: U(0), uWhat: U(0), uFat: U(0) }, side: 2 }), sc = new THREE.Scene(), me = new THREE.Mesh(this.quad, m); me.frustumCulled = false; sc.add(me); return { a: mk(), b: mk(), m, sc, me };
    })(), { a, b, m, sc, me } = B; this.r.setClearColor(0, 0);
    this.kinds.forEach((K, i) => { if (!K.card) return; me.geometry = K.name == 'spruce' ? this.spray : K.geo[K.name == 'pine' ? 1 : 0]; m.uniforms.uBox.value.set(...K.box); m.uniforms.uWhat.value = i; const l = this.now.year.leaf[K.name]; m.uniforms.uFat.value = l ? .0026 * (1 - l.keep * l.size) : 0;[a, b].forEach((t, p) => { m.uniforms.uPass.value = p; m.uniformsNeedUpdate = true; this.r.setRenderTarget(t, i); this.r.clear(); this.r.render(sc, this.cam); }); });
    this.r.setRenderTarget(null); this.u.tImpC.value = a.texture; this.u.tImpN.value = b.texture;
  }

  // ---- light --------------------------------------------------------------------------------------------------------
  // Everything here is done in steps, so that it can be made behind closed eyes in one go or, while time flows, a step at a time
  // between two frames (weave). Shadows live in two maps and bounced light in three pairs of volumes: one is shown, one is being
  // faded in, one is being made.
  async all(steps, rest) { let k = 0; for (const _ of steps) if (++k % 9 == 8) { this.gl.flush(); await rest(); } }
  async bakeLight(rest) {
    await this.all(this.castShadow(1), rest); this.handShadow(); this.fillVoxels(); await rest(); await this.all(this.gather(true), rest); this.probe(this.vol.W, true);
    const v = this.vol; v.F = v.T = v.W; v.W = (v.T + 1) % 3; this.mixG = 1; this.settle = 136; for (let i = 0; i < 136; i += 8) { this.fold(8); if (i % 32 == 24) await rest(); } this.r.setRenderTarget(null);
  }
  // The forest seen from the sun, or the moon, into the spare map.
  *castShadow() {
    const u = this.u, r = this.r, q = this.q, sh = this.shadows ??= { front: 0, list: [0, 1].map(() => { const t = new THREE.WebGLRenderTarget(q.shadow, q.shadow, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(q.shadow, q.shadow, THREE.UnsignedShortType) }); t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.NearestFilter; return { t, M: new THREE.Matrix4(), dir: null, moon: false }; }) };
    const B = sh.list[1 - sh.front], c = new THREE.Vector3(0, 9, 0), S = new THREE.Vector3(...SUN), eye = c.clone().addScaledVector(S, DEEP / 2), view = new THREE.Matrix4().lookAt(eye, c, new THREE.Vector3(0, 1, 0)).setPosition(eye).invert(), VP = new THREE.Matrix4().makeOrthographic(-REACH, REACH, REACH, -REACH, 0, DEEP).multiply(view); B.dir = SUN.slice(); B.moon = this.now.light.moon;
    const all = this.shadowScene.children, tri = (g) => Math.min(g.index.count, g.drawRange.count) / 3 * g.instanceCount, groups = [[]]; let sum = 0; for (const m of all) { const n = tri(m.geometry); if (sum + n > 66000 && sum) { groups.push([]); sum = 0; } groups.at(-1).push(m); sum += n; } this.casts = groups.length;
    for (let i = 0; i < groups.length; i++) {
      const save = [u.uVP.value, u.uTime.value, u.uGust.value, u.uShake.value.w], on = new Set(groups[i]); all.forEach(m => { m.visible = on.has(m); }); u.uVP.value = VP; u.uTime.value = 0; u.uGust.value = .5; u.uShake.value.w = 0;   // always the same lull in the wind
      r.setRenderTarget(B.t); if (!i) r.clear(); r.render(this.shadowScene, this.cam);[u.uVP.value, u.uTime.value, u.uGust.value, u.uShake.value.w] = save; yield;
    }
    B.M.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(VP); B.ready = true;
  }
  // the spare map takes over
  handShadow() { const sh = this.shadows, u = this.u; sh.front = 1 - sh.front; const A = sh.list[sh.front]; u.tShadow.value = u.tShadowB.value = A.t.depthTexture; u.uShM.value.copy(A.M); u.uShMix.value = 0; this.mixS = 1; this.fadeS = false; }
  // How dense leaves and wood are, on a coarse grid.
  fillVoxels() {
    const u = this.u, N = this.N = [68, 34, 68], size = this.sizeV = [100, 48, 100], org = this.org = [-50, -4, -50], cell = size.map((s, i) => s / N[i]), V = new Float32Array(N[0] * N[1] * N[2] * 2), vol = cell[0] * cell[1] * cell[2];
    const put = (x, y, z, k, a) => { const i = Math.floor((x - org[0]) / cell[0]), j = Math.floor((y - org[1]) / cell[1]), l = Math.floor((z - org[2]) / cell[2]); if (i >= 0 && j >= 0 && l >= 0 && i < N[0] && j < N[1] && l < N[2]) V[((l * N[1] + j) * N[0] + i) * 2 + k] += a / vol; };
    const Y = this.now.year, areas = this.kinds.map(k => { const l = Y.leaf[k.name]; return k.area * (l ? l.size * l.size * l.keep + .07 * (1 - l.keep) : k.name == 'fern' ? Y.fern.size ** 2 * Y.fern.keep : k.name == 'lily' ? Y.lily ** 2 : 1); }), tw = this.tw, W = this.W;
    const splat = (f, only) => { const k2 = only ? only.s * only.s : 1; for (const c of this.clumps) if (!only || c.tree == only.id) for (let j = 0; j < c.n; j++) { const o = (c.s + j) * 12, p = f([tw[o], tw[o + 1], tw[o + 2]]); put(p[0], p[1], p[2], 0, areas[tw[o + 10]] * tw[o + 3] * tw[o + 3] * k2); } for (const c of W.chunks) if (!only || c.tree == only.id) { const p = f(c.c); put(p[0], p[1], p[2], 1, Math.min(.5, c.r * c.R * (c.cols == c.N ? 2 : 1.2)) * k2); } };
    splat(p => p); for (const c of this.copies) splat(c.X.fwd, { id: c.X.proto, s: c.X.s });
    if (!this.vox) { const t = this.vox = new THREE.Data3DTexture(new Uint16Array(V.length), ...N); t.format = THREE.RGFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; }
    const D = this.vox.image.data, hf = THREE.DataUtils.toHalfFloat; for (let i = 0; i < V.length; i++) D[i] = hf(Math.min(V[i], 30)); this.vox.needsUpdate = true; u.uGIo.value.set(...org); u.uGIs.value.set(1 / size[0], 1 / size[1], 1 / size[2]);
  }
  // Sky and sun gathered through the voxel forest, with bounces. The first time from nothing; later from the last result, which is nearly right already.
  *gather(first) {
    const N = this.N, u = this.u, v = this.vol ??= (() => {
      const mk = () => new THREE.WebGL3DRenderTarget(...N, { depthBuffer: false, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), own = { uSun: U(new THREE.Vector3()), uSunCol: U(new THREE.Vector3()), tSky: U(this.skyTex()), uGlow: U(new THREE.Vector3()), uBank: U(new THREE.Vector3()) };
      const sv = mk(), b = mk(), P = [0, 1, 2].map(() => ({ a: mk(), d: mk(), day: [1, 1, 1], open: 1 })), D = [mk(), mk()]; u.tGI0.value = D[0].texture; u.tGI1.value = D[1].texture;
      return { sv, b, P, D, F: 0, T: 0, W: 0, own, ms: this.screen(G.SUNVOX_FS, { tVox: U(this.vox), uZ: U(0), uSun: own.uSun }), mg: this.screen(G.GI_FS, { ...own, tVox: U(this.vox), tSunV: U(sv.texture), tPrev: U(null), uZ: U(0), uOut: U(0), uBounce: U(0) }), mm: this.screen(G.FOLD_FS, { tA: U(null), tB: U(null), uA: U(new THREE.Vector3()), uB: U(new THREE.Vector3()), uZ: U(0) }) };
    })(), o = v.own, out = v.P[v.W];
    // the light of this moment, held still until the work is done
    for (const k of ['uSun', 'uGlow', 'uBank']) o[k].value.copy(u[k].value); o.uSunCol.value.set(...this.sunCol); o.tSky.value.image.data.set(u.tSky.value.image.data); o.tSky.value.needsUpdate = true; const day = this.day.slice(), L = this.now.light, share = L.lum / (L.lum + 12 * LUM(L.avg));
    const pass = (m, t) => { const self = this; return (function* () { for (let z = 0; z < N[2]; z++) { m.uniforms.uZ.value = (z + .5) / N[2]; m.uniformsNeedUpdate = true; self.pass(m, t, z); yield; } })(); }, g = v.mg.uniforms;
    yield* pass(v.ms, v.sv); g.uOut.value = 0;
    if (first) { g.uBounce.value = 0; g.tPrev.value = out.a.texture; yield* pass(v.mg, v.b); g.uBounce.value = 1; g.tPrev.value = v.b.texture; yield* pass(v.mg, out.a); g.tPrev.value = out.a.texture; yield* pass(v.mg, v.b); }
    else { const was = v.P[v.T]; g.tPrev.value = was.a.texture; g.uBounce.value = clamp(LUM(day) / LUM(was.day), .2, 5); yield* pass(v.mg, v.b); g.uBounce.value = 1; }
    g.tPrev.value = v.b.texture; g.uOut.value = 0; yield* pass(v.mg, out.a); g.uOut.value = 1; g.tPrev.value = v.b.texture; yield* pass(v.mg, out.d); out.day = day; out.share = share; out.dir = L.sun.slice(); out.moon = L.moon;
  }
  // A few slices of the volumes on show: the old light and the new, each scaled to the brightness of this very moment.
  fold(n) {
    const v = this.vol, N = this.N[2], A = v.P[v.F], B = v.P[v.T], t = this.mixG, m = v.mm.uniforms, k = (p, w) => p.day.map((x, i) => w * clamp(this.day[i] / Math.max(x, 1e-6), .05, 20)), a = k(A, v.F == v.T ? 0 : 1 - t), b = k(B, v.F == v.T ? 1 : t);
    for (; n > 0; n--) { const i = this.z = ((this.z ?? -1) + 1) % (2 * N), d = i >= N ? 1 : 0; m.tA.value = (d ? A.d : A.a).texture; m.tB.value = (d ? B.d : B.a).texture; if (d) { const w = LUM(b) * LUM(B.day) / Math.max(1e-6, LUM(a) * LUM(A.day) + LUM(b) * LUM(B.day)); m.uA.value.setScalar(1 - w); m.uB.value.setScalar(w); } else { m.uA.value.set(...a); m.uB.value.set(...b); } m.uZ.value = (i % N + .5) / N; v.mm.uniformsNeedUpdate = true; this.pass(v.mm, v.D[d], i % N); }
    this.u.uOpen.value = Math.max(1e-4, LUM(a) * A.open + LUM(b) * B.open);
  }
  // how bright it is over open water, to judge how much of the sky any other spot sees; read back without waiting for it
  probe(k, now) {
    const p = this.vol.P[k], N = this.N, cell = this.sizeV.map((s, i) => s / N[i]), cl = (v, n) => clamp(Math.floor(v), 0, n - 1), at = [47, WATER + 1, 0].map((x, i) => cl((x - this.org[i]) / cell[i], N[i])), gl = this.gl, o = new Float32Array(4), take = () => { const l = LUM(o); if (l > 1e-4 && l < 50) p.open = l; };
    this.r.setRenderTarget(p.a, at[2]); if (now) { gl.readPixels(at[0], at[1], 1, 1, gl.RGBA, gl.FLOAT, o); take(); return; }
    p.open = this.vol.P[this.vol.T].open * LUM(this.day) / LUM(this.vol.P[this.vol.T].day); const b = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b); gl.bufferData(gl.PIXEL_PACK_BUFFER, 16, gl.STREAM_READ); gl.readPixels(at[0], at[1], 1, 1, gl.RGBA, gl.FLOAT, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); this.asked = { f, b, o, take };
  }
  answer() { const q = this.asked, gl = this.gl; if (!q) return; const s = gl.clientWaitSync(q.f, 0, 0); if (s == gl.TIMEOUT_EXPIRED) return; if (s != gl.WAIT_FAILED) { gl.bindBuffer(gl.PIXEL_PACK_BUFFER, q.b); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, q.o); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); q.take(); } gl.deleteSync(q.f); gl.deleteBuffer(q.b); this.asked = null; }

  // ---- while time flows -----------------------------------------------------------------------------------------------
  // Has the light moved away from what the shadows and volumes were made for?
  stale() {
    const p = this.vol.P[this.vol.T], L = this.now.light, sh = this.shadows.list[this.shadows.front]; if (L.moon !== sh.moon && L.lum > .01) return true; const cos = v3.dot(sh.dir, L.sun), share = L.lum / (L.lum + 12 * LUM(L.avg));
    return cos < (share > .02 ? .99996 : .985) || Math.abs(Math.log(LUM(this.day) / LUM(p.day))) > .05 || Math.abs(share - p.share) > .02;
  }
  get load() { return (this.casts || 40) + 68 * 4 + this.protos.length * this.q.photo[2] + 4; }   // steps in a round
  *weave() {
    while (this.mixS < 1 || this.mixG < 1) yield; const v = this.vol, sh = this.shadows, u = this.u;
    yield* this.castShadow(); const B = sh.list[1 - sh.front]; u.tShadowB.value = B.t.depthTexture; u.uShMB.value.copy(B.M); this.mixS = 0; this.fadeS = true;
    yield* this.gather(false); this.probe(v.W); v.F = v.T; v.T = v.W; v.W = 3 - v.F - v.T; if (v.F == v.T) v.W = (v.T + 1) % 3; this.mixG = 0;
    while (this.mixS < 1) yield; yield* this.portraits(); for (let i = 0; i < 4; i++) { this.bakePano(i); yield; }
  }
  // Called every frame: fades go on, the volumes on show follow, and moonlight waits until there are shadows for it.
  blend(dt, T) {
    const u = this.u, L = this.now.light, sh = this.shadows; this.answer(); const front = sh.list[sh.front], back = sh.list[1 - sh.front];
    if (this.fadeS) { this.mixS = Math.min(1, this.mixS + dt / T); const s = smooth(0, 1, this.mixS); u.uShMix.value = front.moon === back.moon ? s : back.moon === L.moon ? 1 : 0; if (this.mixS >= 1) this.handShadow(); }
    const ok = front.moon === L.moon || (this.fadeS && back.moon === L.moon) || L.lum < .002; this.gate += ((ok ? 1 : 0) - this.gate) * (1 - Math.exp(-dt * (ok ? .5 : 9))); if (this.gate > .998) this.gate = 1; u.uSunCol.value.set(...this.sunCol.map(x => x * this.gate));
    if (this.mixG < 1) { this.mixG = Math.min(1, this.mixG + dt / T); this.settle = 136; } const d = LUM(this.day); if (Math.abs(d / (this.folded || 1) - 1) > .004) { this.settle = 136; this.folded = d; } if (this.settle > 0) { this.fold(5); this.settle -= 5; }
  }

  // Portraits of the near trees for the distance, lit by the finished light.
  async bakePhotos(rest) { await this.all(this.portraits(), rest); this.r.setRenderTarget(null); }
  *portraits() {
    const [tw, th, nv] = this.q.photo, u = this.u, W = this.W;
    const { sc, wood, leaf, ids } = this.studio ??= (() => {
      const sc = new THREE.Scene(), nc = Math.max(...this.protos.map(t => W.chunks.filter(c => c.tree == t.id).length)), cap = Math.max(...this.protos.map(t => this.clumps.reduce((s, c) => s + (c.tree == t.id ? c.n : 0), 0)));
      const mk = (geo, n, mat) => { const g = new THREE.InstancedBufferGeometry(); for (const a in geo.attributes) g.setAttribute(a, geo.attributes[a]); g.setIndex(geo.index); g.setAttribute('aIdx', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; sc.add(m); return m; };
      const enc = (f) => f.replace(/o = shade\(s, (.*)\);\s*}$/, 'o = shade(s, $1); o = vec4(sqrt(min(o.rgb/uPhK, vec3(1.))), 1.); }'), ids = this.protos.map(t => { const a = [], b = []; let kind = 0; W.chunks.forEach((c, k) => { if (c.tree == t.id && c.r > .006) a.push(k); }); for (const c of this.clumps) if (c.tree == t.id && this.kinds[c.kind].card) { kind = c.kind; for (let j = 0; j < c.n; j++) b.push(c.s + j); } return { a, b, kind }; });
      return { sc, ids, wood: mk(this.patch[3], nc, this.mat(G.WOOD_VS, enc(G.WOOD_FS), { u: { uRelief: U(0) } })), leaf: mk(this.kinds[0].geo[2], cap, this.mat(G.LEAF_VS, enc(G.LEAF_FS), { side: 2, d: { CARD: 1 } })) };
    })(); this.phBase ??= Array(this.protos.length * nv).fill(null);
    for (let i = 0; i < this.protos.length; i++) { const t = this.protos[i], I = ids[i];
      wood.geometry.attributes.aIdx.array.set(I.a); wood.geometry.instanceCount = I.a.length; wood.geometry.attributes.aIdx.needsUpdate = true; leaf.geometry.attributes.aIdx.array.set(I.b); const kg = this.kinds[I.kind].geo[2]; for (const a in kg.attributes) leaf.geometry.setAttribute(a, kg.attributes[a]); leaf.geometry.setIndex(kg.index); leaf.geometry.instanceCount = I.b.length; leaf.geometry.attributes.aIdx.needsUpdate = true;
      const d = this.dims[i]; for (let v = 0; v < nv; v++) {
        const a = v / nv * TAU, dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), mid = new THREE.Vector3(t.base[0], t.base[1] - .7 + d.y / 2, t.base[2]), eye = mid.clone().addScaledVector(dir, 40), view = new THREE.Matrix4().lookAt(eye, mid, new THREE.Vector3(0, 1, 0)).setPosition(eye).invert(), keep = { vp: u.uVP.value, cam: u.uCam.value.clone(), g: u.uGust.value }, K = 6 * clamp(LUM(this.day) * 1.05, .008, 1.1);
        u.uGust.value = 0; u.uPhK.value = K; u.uVP.value = new THREE.Matrix4().makeOrthographic(-d.x, d.x, d.y / 2, -d.y / 2, 1, 80).multiply(view); u.uCam.value.copy(eye); u.uFrame.value = v * 7; this.r.setClearColor(0, 0); this.r.setRenderTarget(this.photos, i * nv + v); this.r.clear(); this.r.render(sc, this.cam); u.uVP.value = keep.vp; u.uCam.value.copy(keep.cam); u.uGust.value = keep.g; this.phBase[i * nv + v] = { K, day: this.day.slice() }; this.lightPhotos(); yield;
      }
    }
  }

  // The far bank and the sky as seen from the middle of the lake, for the water to mirror what the screen does not show.
  bakePano(only) {   // all four quarters, or one of them
    const u = this.u, S = this.q.pano, H = Math.round(S * .425), t = this.pano ??= new THREE.WebGLRenderTarget(S * 4, H, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), keep = { vp: u.uVP.value, cam: u.uCam.value.clone(), g: u.uGust.value }, seen = new Set([this.sky, this.farMesh, this.billMesh]), was = this.scene.children.map(m => m.visible), sky = this.sky.material.uniforms.uIVP;
    this.scene.children.forEach(m => { m.visible = seen.has(m); }); u.uGust.value = 0; const [v0, v1] = u.uPanoV.value.toArray(), P = new THREE.Matrix4().makePerspective(-.5, .5, v1 * .5, v0 * .5, .5, 2600), eye = new THREE.Vector3(0, WATER, 0); t.scissorTest = true;
    [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([x, z], i) => { if (only !== undefined && only !== i) return; const view = new THREE.Matrix4().lookAt(eye, eye.clone().add(new THREE.Vector3(x, 0, z)), new THREE.Vector3(0, 1, 0)).setPosition(eye).invert(), VP = P.clone().multiply(view); u.uVP.value = VP; u.uIVP.value.copy(VP).invert(); u.uCam.value.copy(eye); t.viewport.set(i * S, 0, S, H); t.scissor.set(i * S, 0, S, H); this.r.setRenderTarget(t); this.r.clear(); this.r.render(this.scene, this.cam); });
    this.scene.children.forEach((m, i) => { m.visible = was[i]; }); u.uVP.value = keep.vp; u.uCam.value.copy(keep.cam); u.uGust.value = keep.g; u.tPano.value = t.texture; this.r.setRenderTarget(null);
  }
  // Something touched the water here.
  ripple(x, z, k, t) { const L = this.u.uRipple.value, i = this.rip = ((this.rip ?? -1) + 1) % L.length; L[i].set(x, z, t, k); }

  // ---- targets ------------------------------------------------------------------------------------------------------
  resize(w, h, scale) {
    this.outW = w; this.outH = h; this.scale = scale; const rw = Math.max(16, Math.round(w * scale)), rh = Math.max(16, Math.round(h * scale)), H = THREE.HalfFloatType, N = THREE.NearestFilter, Li = THREE.LinearFilter; this.rw = rw; this.rh = rh;
    for (const k of ['tMain', 'tHalfT', 'tComp', 'hA', 'hB', ...(this.bl || []).map((_, i) => i)]) if (typeof k == 'string') this[k]?.dispose(); (this.bl || []).forEach(t => t.dispose()); (this.bu || []).forEach(t => t.dispose());
    const rt = (w, h, f = Li, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: H, format: THREE.RGBAFormat, minFilter: f, magFilter: f, depthBuffer: false, ...o });
    this.tMain = rt(rw, rh, N, { depthBuffer: true, depthTexture: new THREE.DepthTexture(rw, rh, THREE.UnsignedIntType) }); this.tHalfT = rt(Math.ceil(rw / 2), Math.ceil(rh / 2), N); this.tComp = rt(rw, rh, N); this.hA = rt(w, h); this.hB = rt(w, h);
    this.bl = []; this.bu = []; let bw = w >> 1, bh = h >> 1; for (let i = 0; i < 6 && Math.min(bw, bh) > 4; i++) { this.bl.push(rt(bw, bh)); this.bu.push(rt(bw, bh)); bw >>= 1; bh >>= 1; }
    this.eA ??= rt(1, 1, N); this.eB ??= rt(1, 1, N); this.r.setSize(w, h, false); this.reset = 1;
    if (!this.m) { const S = (f, u) => this.screen(f, u); this.m = { half: S(G.HALF_FS, { uSteps: U(this.q.shafts), uAO: U(this.q.ao) }), comp: this.screen(G.COMP_FS, { tColor: U(null), tHalf: U(null) }, { NOBODY: 1, STEPS: this.q.mirror[0].toFixed(1), GROWTH: this.q.mirror[1].toFixed(2), WAVES: this.q.mirror[2].toFixed(1) }), taa: S(G.TAA_FS, { tCur: U(null), tHist: U(null) }), down: S(G.DOWN_FS, { t: U(null), uPx: U(new THREE.Vector2()), uFirst: U(0) }), up: S(G.UP_FS, { t: U(null), tB: U(null), uPx: U(new THREE.Vector2()), uK: U(.6) }), expo: S(G.EXPO_FS, { t: U(null), tPrev: U(null), uDt: U(.016) }), fin: S(G.FINAL_FS, { t: U(null), tBloom: U(null), tExpo: U(null), uFade: U(1), uBlur: U(0) }) }; }
  }

  setScale(scale) { this.scale = scale; const rw = Math.max(16, Math.round(this.outW * scale)), rh = Math.max(16, Math.round(this.outH * scale)); this.rw = rw; this.rh = rh; this.tMain.setSize(rw, rh); this.tHalfT.setSize(Math.ceil(rw / 2), Math.ceil(rh / 2)); this.tComp.setSize(rw, rh); }
  // ---- what to draw -------------------------------------------------------------------------------------------------
  cull(cam, fwd, planes) {
    const wc = this.wc, n = wc.length / 6, W = this.wood.map(m => m.geometry.attributes.aIdx.array), cnt = [0, 0, 0, 0], q = this.live, cx = cam[0], cy = cam[1], cz = cam[2], P = planes, lod0 = q.near, cap0 = W[0].length, cap1 = W[1].length, thin = q.thin * this.fine;   // without leaves the finest branches carry the crown, so they are drawn from farther away
    const out = (x, y, z, r) => { for (let i = 0; i < 20; i += 4) if (P[i] * x + P[i + 1] * y + P[i + 2] * z + P[i + 3] < -r) return true; return false; };
    const capW = W.map(a => a.length), wood = (x, y, z, R, r, i, k) => { // k: how much smaller than its original this tree is
      const dx = x - cx, dy = y - cy, dz = z - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - R; if (d > 1 && r < d * thin) return; if (d > .3 && out(x, y, z, R + .06)) return;
      const s = r / Math.max(d, .01); let l = d < lod0 ? 0 : d < 3.4 * k && s > .012 ? 1 : s > .009 ? 2 : 3;   // by its size in the picture: a twig ten pixels wide needs no eight sides
      if (l == 0 && (cnt[0] >= cap0 || r < .006)) l = 1; if (l == 1 && cnt[1] >= cap1) l = 2; if (cnt[l] < capW[l]) W[l][cnt[l]++] = i; };
    for (let i = 0, o = 0; i < n; i++, o += 6) wood(wc[o], wc[o + 1], wc[o + 2], wc[o + 3], wc[o + 4], i, 1);
    const LF = this.leaf, K = this.kinds, c3 = [0, 1, 2].map(() => new Uint32Array(K.length)), tw = this.tw, n0 = q.leaf0, n1 = q.leaf1, AR = LF.map(row => row.map(m => m && m.geometry.attributes.aIdx.array));
    const leaf = (x, y, z, R, c, id, k, share, X) => {
      const dx = x - cx, dy = y - cy, dz = z - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - R; if (d > .2 && out(x, y, z, R)) return; const f = c.kind, N = share < 1 ? Math.max(1, Math.round(c.n * share)) : c.n;
      if (d < n0 + .01) { for (let j = 0; j < N; j++) { const o = (c.s + j) * 12, p = X ? X.fwd([tw[o], tw[o + 1], tw[o + 2]]) : null, e = (p ? Math.hypot(p[0] - cx, p[1] - cy, p[2] - cz) : Math.hypot(tw[o] - cx, tw[o + 1] - cy, tw[o + 2] - cz)) - tw[o + 3] * .5 * k; let l = e < n0 ? 0 : 1; if (l == 0 && c3[0][f] >= AR[0][f].length) l = 1; if (c3[l][f] < AR[l][f].length) AR[l][f][c3[l][f]++] = id + c.s + j; } }
      else { const l = d < n1 * k || !LF[2][f] ? 1 : 2, A = AR[l][f]; let a = c3[l][f]; const m = Math.min(A.length - a, l == 2 && d > q.thinLeaf && !X ? Math.max(1, Math.round(N * .62)) : N); for (let j = 0; j < m; j++) A[a++] = id + c.s + j; c3[l][f] = a; }
    };
    for (const c of this.clumps) leaf(c.c[0], c.c[1], c.c[2], c.R, c, 0, 1, 1, null);
    // the outer belt: whole and thinned when far; close by, the original's own parts, thinned less and less as we come nearer
    for (const c of this.copies) {
      const D = Math.hypot(cx - c.X.at[0], cz - c.X.at[2]), v = !out(c.c[0], c.c[1], c.c[2], c.R), far = D >= 15, away = D > 15 + 15 * Math.min(1, c.X.s * 1.4); for (const m of c.meshes) m.visible = v && far && !away; for (const m of c.away) m.visible = v && away; if (far || !v) continue;
      const w = c.wc, l = c.lc, all = c.g.all, cl = c.g.cl, s = c.X.s, t = smooth(8, 15, D), share = lerp(1, this.q.farLeaf, t); for (let i = 0, o = 0; i < all.length; i++, o += 5) wood(w[o], w[o + 1], w[o + 2], w[o + 3], w[o + 4], c.id + all[i], s); for (let i = 0, o = 0; i < cl.length; i++, o += 4) leaf(l[o], l[o + 1], l[o + 2], l[o + 3], cl[i], c.id, s, share, c.X);
    }
    this.wood.forEach((m, i) => this.flush(m, cnt[i])); this.tufts.geometry.instanceCount = cnt[0]; this.tufts.visible = cnt[0] > 0;
    LF.forEach((row, l) => row.forEach((m, k) => m && this.flush(m, c3[l][k]))); this.nearLeaves = c3[0].reduce((a, b) => a + b, 0);
    const alt = cy - this.field.ground(cx, cz); for (const m of this.floor) {
      if (!(m.on && alt < m.reach * .9)) { m.visible = false; continue; }
      // only the cells in front of the eye, each as a box as tall as the ground may rise or fall over that distance
      const A = m.geometry.attributes.aIdx.array, N = m.n, s = m.cell, x0 = (Math.floor(cx / s) - N * .5) * s, z0 = (Math.floor(cz / s) - N * .5) * s, far = (m.reach * .96 + s) ** 2, e = s * .5 + .35, gy = cy - alt; let c = 0;
      for (let j = 0, i = 0; j < N; j++) for (let k = 0; k < N; k++, i++) { const x = x0 + (k + .5) * s, z = z0 + (j + .5) * s, d2 = (x - cx) ** 2 + (z - cz) ** 2; if (d2 > far) continue; const h = .45 + Math.sqrt(d2) * .6; let see = true; for (let q = 0; q < 16; q += 4) if (P[q] * x + P[q + 1] * gy + P[q + 2] * z + P[q + 3] < -(Math.abs(P[q]) + Math.abs(P[q + 2])) * e - Math.abs(P[q + 1]) * h) { see = false; break; } if (see) A[c++] = i; }
      this.flush(m, c);
    }
    for (const m of this.rings) { const s = m.step, v = m.material.uniforms.uRing.value; { v.x = Math.round(cx / s) * s; v.y = Math.round(cz / s) * s; } }
    this.rings[0].visible = this.rings[1].visible = true;
  }
  flush(m, n) { const g = m.geometry, a = g.attributes.aIdx; m.visible = n > 0; g.instanceCount = n; if (n) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; } }

  // cam: {p, f, up, fov(vertical, radians)}
  render(cam, dt, time) {
    const u = this.u, r = this.r, m = this.m, f = this.frame++; r.info.reset();
    const asp = this.outW / this.outH, th = Math.tan(cam.fov / 2), P = new THREE.Matrix4().makePerspective(-th * asp * .013, th * asp * .013, th * .013, -th * .013, .013, 2600);
    const e = new THREE.Vector3(...cam.p), view = new THREE.Matrix4().lookAt(e, e.clone().add(new THREE.Vector3(...cam.f)), new THREE.Vector3(...cam.up)).setPosition(e).invert(), VP = new THREE.Matrix4().multiplyMatrices(P, view);
    const hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }, ph = this.q.phases, jx = hal(f % ph + 1, 2) - .5, jy = hal(f % ph + 1, 3) - .5;
    const J = P.clone(); J.elements[8] -= jx * 2 / this.rw * 1; J.elements[9] -= jy * 2 / this.rh * 1; const JVP = new THREE.Matrix4().multiplyMatrices(J, view);
    const pl = [], el = VP.elements, row = (i) => [el[i], el[i + 4], el[i + 8], el[i + 12]], w = row(3); for (const [i, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1]]) { const a = row(i), q = w.map((x, k) => x + s * a[k]), l = Math.hypot(q[0], q[1], q[2]); pl.push(...q.map(x => x / l)); }
    this.cull(cam.p, cam.f, pl); this.own?.(pl);
    u.uTime.value = time; u.uFrame.value = f; u.uCam.value.set(...cam.p); u.uVP.value.copy(JVP); u.uIVP.value.copy(JVP).invert(); u.uRes.value.set(this.rw, this.rh, 1 / this.rw, 1 / this.rh); u.uOut.value.set(this.outW, this.outH, 1 / this.outW, 1 / this.outH); u.uProj.value.set(1 / (th * asp), 1 / th); u.uJit.value.set(jx, jy); u.uReset.value = this.reset;
    this.motes.material.uniforms.uPx.value.set(1, this.rh / th * .5); this.motes.material.uniforms.uRes2.value.set(this.rw, this.rh); u.tDepth.value = null; r.setRenderTarget(this.tMain); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.cam); this.stats = { calls: r.info.render.calls, tris: r.info.render.triangles };
    u.tDepth.value = this.tMain.depthTexture; this.pass(m.half, this.tHalfT);
    m.comp.uniforms.tColor.value = this.tMain.texture; m.comp.uniforms.tHalf.value = this.tHalfT.texture; this.pass(m.comp, this.tComp);
    // the jittered inverse maps this frame's depth; history was drawn without jitter
    const un = u.uIVP.value; m.taa.uniforms.tCur.value = this.tComp.texture; m.taa.uniforms.tHist.value = this.hA.texture; u.uIVP.value = new THREE.Matrix4().copy(VP).invert(); this.pass(m.taa, this.hB); u.uIVP.value = un;[this.hA, this.hB] = [this.hB, this.hA]; u.uPVP.value.copy(VP);
    let src = this.hA; this.bl.forEach((t, i) => { m.down.uniforms.t.value = src.texture; m.down.uniforms.uPx.value.set(1 / src.width, 1 / src.height); m.down.uniforms.uFirst.value = i == 0 ? 1 : 0; this.pass(m.down, t); src = t; });
    for (let i = this.bl.length - 2; i >= 0; i--) { m.up.uniforms.t.value = src.texture; m.up.uniforms.tB.value = this.bl[i].texture; m.up.uniforms.uPx.value.set(1 / src.width, 1 / src.height); this.pass(m.up, this.bu[i]); src = this.bu[i]; }
    m.expo.uniforms.t.value = this.bl[Math.min(3, this.bl.length - 1)].texture; m.expo.uniforms.tPrev.value = this.eA.texture; m.expo.uniforms.uDt.value = dt; this.pass(m.expo, this.eB);[this.eA, this.eB] = [this.eB, this.eA];
    m.fin.uniforms.t.value = this.hA.texture; m.fin.uniforms.tBloom.value = this.bu[0].texture; m.fin.uniforms.tExpo.value = this.eA.texture; u.uRes.value.set(this.outW, this.outH, 1 / this.outW, 1 / this.outH); this.pass(m.fin, null); this.reset = 0;
  }
}
