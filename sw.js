// Keeps the whole game on the device, so it starts without a connection.
// Files are stored under their fingerprint: a new version downloads only what changed, checks every byte, and takes over
// the next time the game is opened, or at once when asked to from the settings. An incomplete download changes nothing.
const FILES = {
 "index.html": "31b16ef534b272e1ceba8233f6b2ab5b6f2deb6a290352be0ccd5d90bba8105b",
 "manifest.webmanifest": "e8f21d9f97a2a3f39a47cf994d176a1a3358e8daeba8cd0096e38694404af67d",
 "icons/apple-touch-icon.png": "ab4cb027ea7928b54619ca632de00ada27315b09615e74037dc152ae2d127bb5",
 "icons/favicon-48.png": "8dc6bf66a60438cdf86d2889c228861a03c31274ec6783c80f7d590a65a5bab2",
 "icons/icon-192.png": "7d6a74104623ecd53ae598e8c63072c07255c68996c45c339b190b732193001e",
 "icons/icon-512.png": "ecf31f8665a5f2da2367624b6769953283dc9a5465070c2ffa26991db0cba246",
 "js/almanac.js": "be6c29b50d439c348f5da7dd0acee0ead676247700eb98818b52b9d6f75f1324",
 "js/audio.js": "ec8bac95eb9d38cf7248477a54f07516b294f2be28a7d3e3e4f10dcf49a1341e",
 "js/bench.js": "8bceda2afe08d8d25bc353fe4fe7bfd47729c1a8f809ea76f2f0a27a9964e569",
 "js/birds.js": "24f17f741dac36685114fac0d471261e2c6581d290c250426fd5a7ac083da9fb",
 "js/field.js": "2ac788b481fed4aa729421f48af517f0633304f0b1106fea8b9de935d7083b39",
 "js/flow.js": "6da26593ef1b6631d1f83f84e8475b7b170c50b4df8268abbfa1c2483fcf6d59",
 "js/foliage.js": "389ad0855b18b3e7dc171aa4f6557023655cba41db1ed74a0a717333ec4bf617",
 "js/glsl.js": "0c287724a3eafc4c47e462c1a0ba19036f451846c1b0f3da4a653c1517537c14",
 "js/input.js": "db7655715c2643c402f35a6cd203290dfe18819a659bcc1f218d3a457997d3be",
 "js/insects.js": "4a8d99bd5d6abf91eb80f7affc482a7d401b17706d7885e5cd937e9ed22f5b07",
 "js/main.js": "411301f49fa484617c79b2ff5e7a9cc9f74c306bd8c6c0a55be1267d90ba10bd",
 "js/math.js": "51826768298c08e2fa4f0a923db869b7ef026d8c2f1bf00eff6a7fb96b6fa597",
 "js/offline.js": "0d4ccf0bc7cabd09738e5baddc0d39cd5c8139978bd409c1fa59cf26bf0ccec6",
 "js/paws.js": "4b9d9b6d9a97a31e1c87019ed47dc41b88b4a63e896de739b9694b03b2eceb81",
 "js/player.js": "435aadbe70b4dac9b0e1d9808f547989c0d0e4a15f167af9823f5f88868b63d2",
 "js/quality.js": "7b44d79e352f7d1871578a8d3da2ccf11f708a14d9e6b15cf7d766df52c0fe49",
 "js/render.js": "ab71e3ca1740d6e8cdbc05841d5f3f14b2bb324b71468199cce75e4ade088192",
 "js/tracks.js": "d2ee12cbae65140fbedc0ad2d7eaf89308b08d849b277079920a1a9c1e2f65fc",
 "js/trees.js": "12fe7b31118529771f96a6770a2142a1cf71dc7380f4066a0f1c1cc5e0ee2e91",
 "js/woodmesh.js": "4dc45722e1523de88d9526801a6ce97f09243d15237d0a79276b20584e8db438",
 "js/worker.js": "c220bf3e91cbb6697839c80afa02dc28d234887cfc0162065f6257f87d0d95f5",
 "lib/three.module.min.js": "29a191b1ba9979bfa0721588240765ea587dddbd6b9e4e8579a09f724efefe3a",
 "tex/leaf_beech_c.jpg": "ea97f750fdae7f6dfee695738934181a059a47388ac7d1254a4d119cc323267d",
 "tex/leaf_beech_d.jpg": "94abb47ff8eb7faab85f99dfae298304f965bd1bdf7057c6d83f0be16addebfd",
 "tex/leaf_birch_c.jpg": "ed6086d4836858638adf566d0c603da83de007b585832cdf9ed1f992c59d810e",
 "tex/leaf_birch_d.jpg": "f07133a632bcb48978248bc968190be59f29aebc94fd806cbfdae16fbd113765",
 "tex/leaf_dead_c.jpg": "394575a534fd27fab609e54d0382c9d1ef2573d350d7b6e0e7736b497fd59cbd",
 "tex/leaf_dead_d.jpg": "b8d34c4f1f2128816ecc89ad6521f8e6216ff9708eafc5e43ade9b1a5e19e26d",
 "tex/leaf_fern_c.jpg": "5f61b3b6db57d2f59331dc68c1b6aadd3dca871375e8c6b769cc094ced315459",
 "tex/leaf_fern_d.jpg": "70618be9a508ad610c75f1f7fe7a882afb824ad16e2cb33af56f63b8a1fe7ee5",
 "tex/leaf_fir_c.jpg": "444d5cb6fda6e5980fbc3ee3cf677c38ded2d1e7f73296f3132dc1ca94b5c55f",
 "tex/leaf_fir_d.jpg": "ccdc846f23c346b4faf75049fa2a4b8816e17bf5dd3965f26f73b3596d65d6c5",
 "tex/leaf_grass_c.jpg": "1a998e351aaca3a233d0f97625149d08d69a11cd939f7087b00816d52663cd03",
 "tex/leaf_grass_d.jpg": "991fb01a055c1ca7a07a9c4fa6da23c610d9488fb14d2c9500a32daf8a9d9a25",
 "tex/leaf_hazel_c.jpg": "d032ea1286b17856b06762df5f2ce9cd834adc846aa93f8c4108115ae80af6da",
 "tex/leaf_hazel_d.jpg": "1cc615f62fb785d5a242836f11ac8b9049b89f53d2e6fda5905ddea1a3d6d938",
 "tex/leaf_hornbeam_c.jpg": "eb1230870d115a670c7ac23e3f971547d3315ed4c6cd5cbcd4237bafbe4cf8f3",
 "tex/leaf_hornbeam_d.jpg": "b136faf225be6a0f9b900918e394aebba6ae8c40d1c60ebf9d07a883e4a786cb",
 "tex/leaf_ivy_c.jpg": "b46e568f3e0851b8b80d474f6aed00f6e0d05c3f69704381f9fd9d031ef8c099",
 "tex/leaf_ivy_d.jpg": "47a3c150b707a0925d92d995275020c0c17e97b9daea6214d6921be0b8831122",
 "tex/leaf_linden_c.jpg": "57e6d7a9451a8e572d146035217a38edcc1c1c534bb6edac8242f4e84aacb2a2",
 "tex/leaf_linden_d.jpg": "9085f652cf3eaadb3dab755664fdd094171e320c54e1dac3c01409770d3217eb",
 "tex/leaf_maple_c.jpg": "5170eb96dd9dcc60a6f21b0affcffee4d7c743a0a7f01aac5412f06471528f83",
 "tex/leaf_maple_d.jpg": "bd14fc480fbde934f12749d3791b893b2ec71bd07ce734ec7c916b95655de2d3",
 "tex/leaf_oak_c.jpg": "c1ad48e846cc5de8e40f015f9ea73522c901a3946f2a9f353a051056107c9140",
 "tex/leaf_oak_d.jpg": "cd647087f7a039680879a5ff75613d10ef66765ad33e6c8385180d70fedc64e3",
 "tex/leaves.json": "79458bf5bebb20d59ba60a5c0263ab40c9f9270305330e76d2aee3c27de623b4",
 "tex/mat_beech_c.jpg": "8e0356393584fb535a92dc5e70ba59b5e6bb32b43d98fbbd9b0aac7554bb575b",
 "tex/mat_beech_d.jpg": "43236c5806727f60bbaa8408c9cc4ae02545f1a86d6ce5add798fe2f2d8d9caf",
 "tex/mat_birch_c.jpg": "fe8f570e7ce78441ac0e83141209bf35b8e4e86296cb04444ecd996795286dfd",
 "tex/mat_birch_d.jpg": "4a7d3852634154746f40bed8859b6b2a5c6aab94ae1c2c262fca64005e3cd733",
 "tex/mat_dead_c.jpg": "35e0c8649565a589d3cdfa73c60819b1fac211080d2d6aa764b28745fdbb0b7d",
 "tex/mat_dead_d.jpg": "5dbb172a22ec0edf7cf83650193bbb338734f6525b7e7586144552fe7c70a358",
 "tex/mat_lichen_c.jpg": "ccec7a64bbbe06962e4ad66f26b05abecb15d9bae2e39433633b63dc0305443c",
 "tex/mat_lichen_d.jpg": "3cc43a3399819eb0252f7398fad91cec34a4b9fdeced588fe3d8aee6657af265",
 "tex/mat_linden_c.jpg": "73d4beda8d43bc1543cfc23f55b41f53bcc875a512b86b1e3d2fa44887d00718",
 "tex/mat_linden_d.jpg": "9ce90e5af19620ad85ab596f1dc73b4838d8ee36d0f1df831eb65042aec42306",
 "tex/mat_litter_c.jpg": "5c6e4c924e3b39e1bfc16d710690430e2796b6afd69d84aa4fa1c0e19878ba7c",
 "tex/mat_litter_d.jpg": "42c0c6fdf45e197beee02b940e62291e68c8a8bacf1ac546f8fb8b6ff78a2395",
 "tex/mat_moss_c.jpg": "234b3c41c7fb016df3da8cf23885607ad9b139540536fa74d89fcd150328b78f",
 "tex/mat_moss_d.jpg": "d6949171562eff548b5c3bdc31bf6fce2a854de12f0f3a784adfe32c599fd722",
 "tex/mat_oak_c.jpg": "87afe33563ea3e1c3ce0b78184b31fdb52dabf54e3c508a96d346934782e9134",
 "tex/mat_oak_d.jpg": "e19f2d3d03c23e4c859db5209f3291ce4262881c71be30bb81340895c002b0d0",
 "tex/mat_pine_c.jpg": "02a1675e206591e266cf10f8c058930bc386daf91136d2addd4118d0c09c3ef0",
 "tex/mat_pine_d.jpg": "de83e9c2b3dd2c3fb31fb5a92cf9a19f9a816fe10a1c594bb17d31f2ed286d0c",
 "tex/mat_plane_c.jpg": "c938548fd0f201bf91e7a0c3673d500d2f18aafa07fcc1c0198e2bd25b722adb",
 "tex/mat_plane_d.jpg": "5f6e108842eafd15716eb6f5c97208edff480e6cb894e5cb41ed54fd1b96d46e",
 "tex/mat_soil_c.jpg": "5296f178f81bc118435b657731a120bba5cddd9d771662109fefc0d014f0db79",
 "tex/mat_soil_d.jpg": "3fd85fdda7e7b861ef5fe476c9018b12d7f735e27a289676c2cbf2c17d01756f",
 "tex/mat_spruce_c.jpg": "a9948db074d8e560d5f021c3ef3266805e71c76f25a62dcdbbc37634efa8ad26",
 "tex/mat_spruce_d.jpg": "aca016412cc3407a3be738657b66876fd4a4039c30924009f998dcc3af4a5e37"
};
const STORE = 'canopy-files', FONTS = 'canopy-fonts', key = (n) => new URL('stored/' + FILES[n], registration.scope).href;
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', jpg: 'image/jpeg', png: 'image/png' };

const intact = async (r, n) => { if (!r.ok) return null; const b = await r.arrayBuffer(), h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].map(x => x.toString(16).padStart(2, '0')).join(''); return h == FILES[n] ? b : null; };
async function fetchAll() {
  const store = await caches.open(STORE), todo = []; for (const n in FILES) if (!await store.match(key(n))) todo.push(n);
  const next = async () => { for (let n; (n = todo.pop());) {
    const url = new URL(n, registration.scope).href; let b = await fetch(url).then(r => intact(r, n)).catch(() => null);   // what the browser already holds will do, if it is the right version
    b ||= await fetch(url + '?v=' + FILES[n].slice(0, 12), { cache: 'no-store' }).then(r => intact(r, n)); if (!b) throw new Error('not the expected file: ' + n);
    await store.put(key(n), new Response(b, { headers: { 'Content-Type': TYPES[n.split('.').pop()] } }));
  } };
  await Promise.all([next(), next(), next(), next()]);
}
async function tidy() { const store = await caches.open(STORE), keep = new Set(Object.keys(FILES).map(key)); for (const r of await store.keys()) if (!keep.has(r.url)) await store.delete(r); await clients.claim(); }

addEventListener('install', (e) => e.waitUntil(fetchAll()));
addEventListener('activate', (e) => e.waitUntil(tidy()));
addEventListener('message', (e) => { if (e.data == 'now') skipWaiting(); });
addEventListener('fetch', (e) => {
  const q = e.request, u = new URL(q.url); if (q.method != 'GET') return;
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(caches.open(FONTS).then(async (c) => { const had = await c.match(q); if (had) return had; const r = await fetch(q); if (r.ok || r.type == 'opaque') c.put(q, r.clone()); return r; }));
  if (!q.url.startsWith(registration.scope)) return; const n = u.href.slice(registration.scope.length).split(/[?#]/)[0] || 'index.html';
  if (Object.hasOwn(FILES, n)) e.respondWith(caches.open(STORE).then(async (c) => (await c.match(key(n))) || fetch(q)));
});
