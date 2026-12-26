// Sculpts its share of the bark. The branches come from the page itself, never regrown here: a forest that differed by a
// single branch, from an older stored file or a last-digit rounding, would hang every later strip of bark on the wrong tree.
import { Field } from './field.js';
import { unpack, layout, sculpt } from './woodmesh.js';
onmessage = (e) => {
  const { i, n, wood, h, holes } = e.data, field = new Field(), B = unpack(wood), F = { branches: B }; field.h = h; field.setBranches(B); field.holes = holes; const total = layout(F);
  // split by number of points so everyone finishes together
  const edge = (k) => { let j = 0; while (j < B.length && B[j].base < total * k / n) j++; return k == n ? B.length : j; }, from = edge(i), to = edge(i + 1), a = B[from].base, z = to < B.length ? B[to].base : total;
  const pos = new Float32Array((z - a) * 4), nor = new Float32Array((z - a) * 4); sculpt(F, field, from, to, pos, nor, a, p => postMessage({ p })); postMessage({ a, total, pos, nor }, [pos.buffer, nor.buffer]);
};
