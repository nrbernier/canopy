// Time and weather on the move. The clock may stand still, run through a day in 45 minutes, or keep the real time; the weather
// follows its own slow course. What is cheap changes all the time; the light of the whole forest is woven anew in slivers, a few
// each frame, and faded in (weave() in render.js).
import { clamp, lerp, smooth, noise3 } from './math.js';
import { lightAt, skyRow, source, between, weathered, airAt, yearAt, seasonOf, moment, today, falls, spellAfter, spellTime, WEATHER, SW, SH } from './almanac.js';

export const DAYLONG = 45 * 60;   // seconds for a day
const ease = (dt, t) => 1 - Math.exp(-dt / t);

export class Weather {
  constructor() { this.auto = true; this.kind = 'fair'; this.left = spellTime('fair'); this.now = { ...WEATHER.fair, sun: 1, wet: 0 }; this.t = Math.random() * 900; }
  // 'auto', 'fair', 'grey', 'fog', or 'wet': rain, or snow in the cold months
  choose(k, day) { this.auto = k == 'auto'; if (!this.auto) this.kind = k == 'wet' ? 'rain' : WEATHER[k] ? k : 'fair'; else this.left = Math.min(this.left, spellTime(this.kind)); this.turn(day); }
  turn(day) { if (this.kind == 'rain' || this.kind == 'snow') this.kind = falls(day); }
  // at once, for the start and after a doze
  jump(day) { this.turn(day); for (let i = 0; i < 400; i++) this.step(1, day, true); }
  step(dt, day, only) {
    const w = this.now, was = [w.cover, w.sun, w.veil, w.rain, w.flakes, w.wet]; this.t += dt;
    if (this.auto && !only && (this.left -= dt) < 0) { this.kind = spellAfter(this.kind, day); this.left = spellTime(this.kind); this.turn(day); }
    const g = WEATHER[this.kind], k = ease(dt, 15), shut = smooth(.78, .95, w.cover); for (const p of ['cover', 'patchy', 'veil', 'wind']) w[p] += (g[p] - w[p]) * k; for (const p of ['rain', 'flakes']) { w[p] += (g[p] * shut - w[p]) * ease(dt, g[p] ? 11 : 6); if (w[p] < .004 && !g[p]) w[p] = 0; }   // clouds first, then rain; and rain stops before they part
    const gap = smooth(-.18, .22, noise3(this.t * .045, 1.7, 5.1)); w.sun = (1 - smooth(.18, .80, w.cover)) * (1 - .94 * w.veil) * lerp(1, lerp(.10, 1, gap), w.patchy);
    w.wet = clamp(w.wet + (w.rain > .05 ? w.rain * dt / 22 : -dt / lerp(190, 80, w.sun)), 0, 1); if (yearAt(day).snow > .3) w.wet = 0;
    return Math.max(...[w.cover, w.sun, w.veil, w.rain, w.flakes, w.wet].map((x, i) => Math.abs(x - was[i])));
  }
}

export class Flow {
  constructor(R) { this.R = R; this.W = new Weather(); this.pace = 'still'; this.day = 169; this.hour = 12; this.keys = new Map(); this.since = 0; this.moved = 0; this.credit = 0; this.job = null; this.lull = 1; }
  at(day, hour) { return moment(day, hour, { ...this.W.now }); }
  // From this moment on, just after it has been drawn in full.
  begin(M) { this.day = M.day; this.hour = M.hour; this.year = M.year; this.keys.clear(); this.job = null; this.credit = 0; this.moved = 1; this.since = 0; }
  key(n) { n = (n + 144) % 144; let k = this.keys.get(n); if (!k) { if (this.keys.size > 5) this.keys.delete(this.keys.keys().next().value); this.keys.set(n, k = { rows: 0, map: new Float32Array(SW * SH * 3), src: source(this.day, n / 6) }); } return k; }
  // a little of the sky ten minutes ahead, or all of it if it is needed now
  brew(n, rows) { const k = this.key(n); while (rows-- > 0 && k.rows < SH) skyRow(k.map, k.rows++, k.src); if (k.rows >= SH && !k.L) k.L = lightAt(this.day, ((n + 144) % 144) / 6, k.map); return k.L; }
  update(dt) {
    const R = this.R, live = this.pace == 'live'; if (this.pace != 'still') { const was = this.hour; if (live) { const t = new Date(); this.hour = t.getHours() + t.getMinutes() / 60 + t.getSeconds() / 3600 + t.getMilliseconds() / 36e5; } else this.hour = (this.hour + dt * 24 / DAYLONG) % 24; this.moved += Math.abs(this.hour - was); }
    this.moved += this.W.step(dt, this.day) * 4; this.since += dt;
    if (this.moved > .0004 && this.since > .07) { this.since = 0; this.moved = 0; this.apply(); }
    R.blend(dt, live ? 14 : 8);
    // the loom: work off a whole round in about a quarter of a minute, evenly
    if (!this.job) { if (R.stale()) { this.job = R.weave(); this.credit = 0; } else return; }
    this.credit = Math.min(8, this.credit + dt / (live ? 34 : 15) * R.load); let n = 0; while (this.credit >= 1 && n++ < 5) { this.credit--; if (this.job.next().done) { this.job = null; break; } }
  }
  apply() {
    const n = Math.floor(this.hour * 6), f = this.hour * 6 - n, A = this.brew(n, SH), B = this.brew(n + 1, SH); if (this.pace != 'still') this.brew(n + 2, 1);
    const W = { ...this.W.now }, light = weathered(between(A, B, f, this.day, this.hour), W); this.R.setLight({ day: this.day, hour: this.hour, light, year: this.year, air: airAt(this.year, light, W), season: seasonOf(this.day), weather: W });
  }
}
