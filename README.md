# Canopy

A small, realistic forest seen through the eyes of a squirrel. Climb any trunk or branch from any side, leap from tree to tree, and go up to the highest twigs. The forest stands on an island in a lake, so its edge is a shore and not a wall. There is no score and nothing to win.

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

- **The forest is grown by code.** Each hero tree has its own hand-written recipe and a fixed seed, so it is the same forest every time (`trees.js`). Limbs grow until they meet the outline typical of the species: a dome for beech and oak, a cone for spruce, a cloud on a bare mast for pine. `node tools/measure-trees.mjs` prints height, girth, crown and taper of each.
- **One distance field for everything you can stand on.** Bark is sculpted from it and the squirrel climbs it, so what you see is what you grip (`field.js`, `woodmesh.js`, `player.js`).
- **The island.** The shoreline is a curve with bays and points; the squirrel stops at the water, and if it falls in it swims back. 27 trees have a recipe of their own. Over a hundred more, mostly toward the shore, repeat them turned, scaled or leaning: they share bark and leaves in memory, and the distance field looks them up at their original, so they can be climbed too (`field.js`, `trees.js`).
- **The lake.** Found per pixel by intersecting the view ray with the surface: the bed bent and tinted by depth, reflections traced on screen and completed from a panorama of the far bank taken while loading, ripples where the wind touches down or something falls in (`COMP_FS` in `glsl.js`).
- **Seasons and hours.** `almanac.js` holds one model of the year: where the sun and the moon stand over 46.5° north for any date and time, the colour of the sky from light scattered in the air, and how far each kind of tree, flower, bird and insect has got. Oak and beech come into leaf weeks after hazel and birch; each species turns its own colour, leaf by leaf; some dead leaves stay on young oaks, beeches and hornbeams until spring. The moon is always near full, since a truly dark forest shows nothing. Twilight and night are drawn brighter than they are, as eyes adapt to them (`tools/check-year.js`).
- **Time that flows.** A day lasts 45 minutes, or time stands still, or it follows the clock and calendar outside. Nothing is ever redrawn at once: shadows, bounced light, the photographs of distant trees and the panorama are remade in small slices, one per frame, and each new state is faded in over the old one (`flow.js`, the loom in `render.js`).
- **Weather.** Fair, grey, fog, light rain, and falling snow in winter, changing by themselves as often as the season would have it, or chosen. Drops ring on the lake, make leaves nod, and leave bark and litter dark and shiny for a while. Birds sing less in the rain and shelter longer.
- **Performance test.** In the settings: about a minute and a half through six places, rain and snow, ending in a report to copy. It times frames as shown and also their true cost, which the screen's refresh rate hides (`bench.js`).
- **Even frames.** A device that cannot hold sixty frames a second gets a steady thirty at full resolution, and the game remembers it.
- **Tracks.** On snow the squirrel leaves its prints, in groups of four with the larger hind feet ahead of the front feet. Each is a real hollow, found by following the line of sight into it; new snow fills them (`tracks.js`).
- **Light.** One sun or moon with a high-resolution shadow map, bounced light baked into a voxel grid, light passing through leaves, and shafts in the haze (`render.js`, `glsl.js`).
- **Movement.** Bounds on open ground, surges on bark, a careful walk on twigs and at low speed. At rest only the head turns, and it is held level with the world however steep the perch; on the move the body goes where the head looks. On slender wood it lies along the branch and faces about only to walk the other way. Leaps are thrown, not flown: one push of at most 5.2 m/s, then only gravity, so a leap upward ends at about 1.4 m. Head motion can be turned down to zero in the settings.
- **Paws.** Front legs with the bone lengths of a real red squirrel, growing out of a solid, furry chest. A hand sculpted as one smooth volume, digits that bend until they touch, and a coat drawn hair by hair. The paws hold on to the wood itself and sway along with it (`paws.js`).
- **Birds.** Seven species, each with its own ways of spending a minute. They notice the squirrel, watch it, then leave before it can get a close look: legs push off, small species alternate wingbeats with closed-wing bounds, and they rear up to land. Wingspans, take-off speed, beat rate and the order of escape distances follow published measurements; the distances themselves are scaled down for a squirrel, which is a guess (`birds.js`). After ten to twenty seconds without a clear view of one, a bird comes over to an open perch, as near as its kind dares. Sit still with a bird ahead and the view slowly settles on it (off when head motion is at zero).
- **Insects.** Ants, beetles, butterflies, hoverflies and orb webs (`insects.js`).
- **Sound.** Everything, birdsong included, is synthesised (`audio.js`). Who sings follows the date and the height of the sun: a dawn chorus in spring, the robin through autumn and winter, a tawny owl at night, frogs and glow-worms in June, wood crickets from July to October.

## Moving about

The squirrel walks on the distance field (`player.js`). Twigs far thinner than what it stands on bend aside, the thinnest ones are followed along their centre line, and a small hop clears whatever still holds it up. `tools/check-stuck.js` walks straight ahead from 2,800 places and reports anything that stops it. The bark is sculpted in workers from the page's own branches, then checked against them; missing or misplaced strips are made again on the page.

## Hearing

Songs, alarm calls and wingbeats come from the birds themselves. Within 40 m they pass through a model of the ear (HRTF), so with headphones a bird ahead, behind or overhead sounds different (`audio.js`, measured by `tools/check-hearing.js`).

## Offline

After the first visit the whole game is stored on the device (`sw.js`, `js/offline.js`). A new version downloads in the background and starts the next time the game is opened; "Get the latest version" in the settings does it at once. After changing any file of the game, run `python3 tools/offline.py` before committing, or phones will keep the old version. `npm run check` stops if it was forgotten.

## Files

```
index.html     title screen, HUD, settings
js/            the game, plain ES modules
icons/         home-screen icon, drawn by tools/icon.py
lib/           three.js, trimmed to what is used
tex/           packed bark, ground and leaf textures
tools/         rebuild three.js or the textures, and the checks
```

- `npm install && npm run three` rebuilds `lib/three.module.min.js` from `tools/three-entry.js`.
- `npm run check` plays the game by script with the server running and prints what it measured. It needs Python with Playwright, and Chrome. Name a file to run just one: `npm run check -- tools/check-birds.js`.
  - `check-movement.js`: a walk up the oak and the pine, round a trunk, and a few leaps.
  - `check-paws.js`: the squirrel's legs in 26,000 random poses. No gaps, no stretching, and how much the feet slip.
  - `check-still.js`: do the paws stay put when sitting, creeping and turning, and does the horizon stay level when looking round.
  - `check-leaps.js`: 400 leaps at whatever the ring points at, and 120 at nothing in particular. How fast they start and how high they go.
  - `check-shore.js`: walks and falls into the lake from every side, and climbs every repeated tree.
  - `check-year.js`: every season at several hours. Sun times, brightness, who is awake, graphics memory, and whether the summer morning comes back unchanged. Slow; `DETAIL=low` helps.
  - `check-sounds.js`: loudness and pitch of owl, frogs, crickets and rain.
  - `check-birds.js`: creeps, walks, runs and leaps at each bird, and records how near it ever got, how fast they flew and what they flew through.
- `?test` in the address loads `js/debug.js`, the hooks the checks use.

## Credits

- Bark, leaf, grass and moss scans: [ambientCG](https://ambientcg.com), CC0.
- Fern, litter, soil and lichen bark scans: [Poly Haven](https://polyhaven.com), CC0.
- [three.js](https://threejs.org), MIT (`lib/three-LICENSE.txt`).
