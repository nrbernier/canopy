// Three tiers; the game picks one from the device and then adapts its resolution to the measured frame time.
export const TIERS = {
  low:    { fur: 9, motes: 420, rain: 1100, tracks: 2400, tufts: 700, floor: [['leaf', 34, .1, 0, 8, 14], ['leaf', 40, .22, 1, 8, 14], ['grass', 28, .3, 2, 0, 15], ['sorrel', 24, .17, 3, 0, 16], ['tuft', 40, .035, 4, 0, 17], ['anemone', 32, .24, 5, 0, 16]],
            tex: 512,  shadow: 2048, taps: 5, shafts: 8,  ao: 5, wood: [32, 14], woodMid: [7, 5], near: .7, relief: 1.5, leaf0: 1.0, leaf1: 5,  thin: .0015, thinLeaf: 13, mirror: [12, 1.42, 5], pano: 384, farLeaf: .22, farWood: .034, aniso: 2, phases: 8, photo: [192, 320, 4], maxPx: 1.0e6, scale: .6 },
  medium: { fur: 14, motes: 620, rain: 1600, tracks: 4000, tufts: 1400, floor: [['leaf', 52, .085, 0, 8, 14], ['leaf', 52, .2, 1, 8, 14], ['grass', 40, .27, 2, 0, 15], ['sorrel', 34, .15, 3, 0, 16], ['tuft', 64, .03, 4, 0, 17], ['anemone', 48, .22, 5, 0, 16]],
            tex: 1024, texD: 512, shadow: 3072, taps: 7, shafts: 12, ao: 7, wood: [44, 18], woodMid: [9, 7], near: .9, relief: 2.2, leaf0: 1.5, leaf1: 7,  thin: .0014, thinLeaf: 18, mirror: [18, 1.28, 7], pano: 640, farLeaf: .28, farWood: .024, aniso: 4, phases: 8, photo: [256, 416, 6], maxPx: 1.7e6, scale: .67 },
  high:   { fur: 22, motes: 900, rain: 2200, tracks: 6000, tufts: 2800, floor: [['leaf', 76, .075, 0, 8, 14], ['leaf', 72, .19, 1, 8, 14], ['grass', 56, .25, 2, 0, 15], ['sorrel', 48, .13, 3, 0, 16], ['tuft', 100, .027, 4, 0, 17], ['anemone', 72, .20, 5, 0, 16]],
            tex: 1024, shadow: 4096, taps: 10, shafts: 18, ao: 9, wood: [64, 26], woodMid: [10, 8], near: 1.1, relief: 3.4, leaf0: 2.3, leaf1: 10, thin: .0009, thinLeaf: 24, mirror: [28, 1.17, 7], pano: 1024, farLeaf: .4, farWood: .013, aniso: 8, phases: 16, photo: [320, 512, 8], maxPx: 3.2e6, scale: .8 },
};
export function save(k, v) { try { if (v === undefined) return localStorage.getItem('canopy.' + k); localStorage.setItem('canopy.' + k, v); } catch { return null; } }
export function pickTier() {
  const q = new URLSearchParams(location.search).get('q') || location.hash.slice(1); if (TIERS[q]) return q; const kept = save('tier'); if (TIERS[kept]) return kept;
  const touch = matchMedia('(pointer: coarse)').matches, mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 4;
  if (touch) return mem <= 4 || cores <= 4 ? 'low' : 'medium';
  return mem < 8 || cores < 6 ? 'medium' : 'high';
}
// A phone's screen is small and its chip has no fan: beyond this, more pixels and more hairs cost heat and show nothing.
export const trim = (q) => { if (!matchMedia('(pointer: coarse)').matches) return q; q.maxPx = Math.min(q.maxPx, 1.5e6); q.fur = Math.min(q.fur, 12); q.wood = [Math.min(q.wood[0], 48), Math.min(q.wood[1], 20)]; q.shadow = Math.min(q.shadow, 3072); return q; };
