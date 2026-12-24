# Canopy

A small, realistic forest seen through the eyes of a squirrel. Climb any trunk or branch from any side, leap from tree to tree, and go up to the highest twigs. There is no score and nothing to win.

## Run it

It is a static site with no build step. It needs a web server because it uses ES modules and workers:

```
python3 -m http.server 8123
```

Then open http://localhost:8123. It needs a browser with WebGL 2. Detail is chosen for the device and can be changed in the settings, or with `?q=low`, `?q=medium` or `?q=high`.

| | Keyboard and mouse | Touch | Gamepad |
|---|---|---|---|
| Move | WASD, ZQSD or arrows | left thumb | left stick |
| Look | mouse | right thumb | right stick |
| Leap where you look | Space or click | tap, or the Leap button | A |
| Run | Shift | push the stick to its edge | right trigger |

## How it works

- **The forest is grown by code.** Each hero tree has its own hand-written recipe and a fixed seed, so it is the same forest every time (`trees.js`).
- **One distance field for everything you can stand on.** Bark is sculpted from it and the squirrel climbs it, so what you see is what you grip (`field.js`, `woodmesh.js`, `player.js`).
- **Light.** One sun with a high-resolution shadow map, bounced light baked into a voxel grid while loading, light passing through leaves, and shafts in the haze (`render.js`, `glsl.js`).
- **Movement.** Bounds on open ground, surges on bark, a careful walk on twigs. Head motion can be turned down to zero in the settings.
- **Paws.** Front legs with the bone lengths of a real red squirrel, growing out of a solid, furry chest. A hand sculpted as one smooth volume, digits that bend until they touch, and a coat drawn hair by hair (`paws.js`).
- **Wildlife.** Seven bird species that perch, feed, sing from where they sit and fly off if rushed (`birds.js`); ants, beetles, butterflies, hoverflies and orb webs (`insects.js`).
- **Sound.** Everything, birdsong included, is synthesised (`audio.js`).

## Files

```
index.html     title screen, HUD, settings
js/            the game, plain ES modules
lib/           three.js, trimmed to what is used
tex/           packed bark, ground and leaf textures
tools/         rebuild three.js or the textures, and the movement check
```

- `npm install && npm run three` rebuilds `lib/three.module.min.js` from `tools/three-entry.js`.
- `npm run check` plays a scripted walk with the server running and prints how smooth it was. It needs Python with Playwright, and Chrome.
- `npm run check -- tools/check-paws.js` puts the squirrel's legs through 26,000 random poses: no gaps and no stretching, and it measures how much the feet slip. `tools/check-leaps.js` leaps 400 times at whatever the ring points at.
- `?test` in the address loads `js/debug.js`, the hooks that check uses.

## Credits

- Bark, leaf, grass and moss scans: [ambientCG](https://ambientcg.com), CC0.
- Fern, litter, soil and lichen bark scans: [Poly Haven](https://polyhaven.com), CC0.
- [three.js](https://threejs.org), MIT (`lib/three-LICENSE.txt`).
