// Test hooks, loaded only with ?test in the address.
export function install(g, canvas) {
  const { R, F, P } = g; g.tree = (key) => F.trees.find(t => t.key == key);
  g.shot = () => canvas.toDataURL('image/jpeg', .92);
  // "@key height azimuth heading pitch" stands the squirrel on a trunk
  g.view = async (v, N) => { const [key, h, az, hd, pi] = v.slice(1).split(' '), t = g.tree(key), a = +az, br = F.branches.filter(b => b.tree == t.id && b.level == 0)[0]; let e = br.pts[0]; for (const q of br.pts) if (Math.abs(q[1] - t.base[1] - h) < Math.abs(e[1] - t.base[1] - h)) e = q; const d = [Math.cos(a), 0, Math.sin(a)], o = [e[0] + d[0] * (e[3] + .3), e[1], e[2] + d[2] * (e[3] + .3)]; P.place(o, [0, 1, 0], +pi); P.fwd = P.tangent([0, 1, 0]); const c = Math.cos(+hd), s = Math.sin(+hd), n = P.n, f = P.fwd, sd = [f[1] * n[2] - f[2] * n[1], f[2] * n[0] - f[0] * n[2], f[0] * n[1] - f[1] * n[0]]; P.fwd = f.map((x, i) => x * c + sd[i] * s); return g.shoot(N); };
  g.shoot = (N) => { R.reset = 1; for (let i = 0; i < N; i++) { P.update(.016, { x: 0, y: 0, yaw: 0, pitch: 0 }, g.wind); g.lens(P.view); g.paws.update(.016, P); R.u.uBodyOn.value = 1; R.u.uStand.value.set(...P.n, 1); R.render(P.view, .2, 10 + i * .016); } return [g.shot(), JSON.stringify({ ...R.stats, p: P.p.map(x => +x.toFixed(2)), n: P.n.map(x => +x.toFixed(2)) }), R.gl.getError()]; };
}
