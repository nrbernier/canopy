// Regrows the same forest from the same seeds, then sculpts its share of the bark.
import { Field } from './field.js';
import { plant, inhabit } from './trees.js';
import { layout, sculpt } from './woodmesh.js';
onmessage = (e) => {
  const { i, n } = e.data, field = new Field(), F = plant(field, { belt: false }); field.setBranches(F.branches); inhabit(F, field, { belt: false }); const total = layout(F), B = F.branches;
  // split by number of points so everyone finishes together
  const edge = (k) => { let j = 0; while (j < B.length && B[j].base < total * k / n) j++; return k == n ? B.length : j; }, from = edge(i), to = edge(i + 1), a = B[from].base, z = to < B.length ? B[to].base : total;
  const pos = new Float32Array((z - a) * 4), nor = new Float32Array((z - a) * 4); sculpt(F, field, from, to, pos, nor, a, p => postMessage({ p })); postMessage({ a, pos, nor }, [pos.buffer, nor.buffer]);
};
