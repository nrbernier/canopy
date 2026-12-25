// Measures every tree the way a forester would: height, girth, crown, taper, limbs.  node tools/measure-trees.mjs
import { Field } from '../js/field.js';
import { plant } from '../js/trees.js';
const F = plant(new Field(), { belt: false }), rows = {};
for (const t of F.trees) {
  const B = F.branches.filter(b => b.tree == t.id), stem = B.find(b => b.level == 0), limbs = B.filter(b => b.level == 1 && b.parent >= 0); if (!stem || !limbs.length) continue;
  const y0 = t.base[1], P = stem.pts, H = Math.max(...B.flatMap(b => b.pts.map(p => p[1]))) - y0, top = P.at(-1)[1] - y0, d = (h) => 2 * P.reduce((a, p) => Math.abs(p[1] - y0 - h) < Math.abs(a[1] - y0 - h) ? p : a)[3], dbh = d(1.3);
  const out = B.map(b => Math.hypot(b.pts.at(-1)[0] - t.base[0], b.pts.at(-1)[2] - t.base[2])).sort((a, b) => a - b), low = Math.min(...limbs.map(b => b.pts[0][1])) - y0;
  rows[t.name] = { 'height m': +H.toFixed(1), 'trunk cm': Math.round(dbh * 100), 'height / trunk': Math.round(H / dbh), 'crown m': +(2 * out[out.length * .985 | 0]).toFixed(1), 'bare trunk %': Math.round(low / H * 100), 'main limbs': limbs.length, 'trunk at half height %': Math.round(d(top / 2) / dbh * 100) };
}
console.table(rows);
