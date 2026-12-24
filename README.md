# EX NIHILO: the birth of everything

An interactive film in nine acts. The scrollbar is cosmic time: you scroll the
universe out of a single point, through the Big Bang, inflation, the first
matter, the first light, the first stars, a galaxy, a galactic collision, and
end on a pale blue dot in exactly the place where the first point was.

Every frame is drawn live with Three.js and hand-written GLSL, and the score is
synthesised in the browser. There is no video, no sample and no stock texture.

## Run it

```bash
npm install
npm run dev                        # http://localhost:5173
npm run build && npm run preview   # production build on the same port
npm test                           # clock, simulations, flash limits, page checks
```

Click **Begin** (with sound) or **Begin without sound**, then scroll.

## The nine acts

1. **The Quantum Dark.** A point heavy enough to bend light. Each view ray is integrated through curved space, so the ring and the arch above it appear by themselves.
2. **Let There Be.** The detonation: a hot interior torn into radial fingers, sparks that outrun it, and a shock front that refracts the picture.
3. **Inflation.** An endless zoom built from octaves. Each doubling of space hands over to the next.
4. **The Particle Era.** Quarks find each other in threes, then protons and neutrons fuse into the first nuclei.
5. **First Light.** Fog, then the cosmic microwave background, first as an even glow and then with its contrast turned up. The camera leaves the last-scattering sphere and it reddens away.
6. **First Stars.** The same ripples, grown by gravity into the cosmic web (Zel'dovich approximation). Gas falls into the heaviest knot until it ignites and clears a bubble.
7. **Galaxies.** A raymarched disc with a warm bulge, dust lanes that really absorb, and blue arms.
8. **Collisions.** A restricted N-body merger computed on the visitor's device while the page loads, then replayed in either direction by the scroll.
9. **You Are Here.** Thousands of galaxies, one of them, one arm, one star, and Earth in a shaft of sunlight, after Voyager 1.

## Controls

- **Scroll** drives picture, camera, words and sound, forwards and backwards.
- **Ruler** at the foot of the screen: drag it, or use the arrow keys; Page Up and Page Down move by act. Its ticks are powers of ten in the age of the universe.
- **Chapters**, **Drift** (the film plays itself), **Motion** (nine finished stills joined by dissolves), **Sound**.
- **Pointer or finger** has gravity: it bends light and pulls particles.
- **Deep link:** `?p=0.5&t=6` holds one exact moment. `?nogl` shows the still version.

## How it is put together

```
src/core/Film.js        loading, doorway, clock, frame loop, context loss
src/core/Stage.js       the image pipeline: volumes, temporal filter, particles, bloom, print
src/core/Timeline.js    acts, cosmic clock, temperatures, epochs
src/core/Rig.js         one camera pose for both the raymarcher and three.js
src/world/Cosmos.js     the cast of nine acts, their dissolves, the flash governor
src/world/scenes/       one self-contained world per act
src/world/bakes.js      noise volume, microwave sky, galaxy maps, all made on the GPU at load
src/sim/                cosmic web and galaxy merger, run in a worker
src/ui/                 narration, instrument, dialogs
src/audio/              the score
```

- **True black.** Film grain and dither are added after tone mapping, in display space, and fade out at black.
- **Readable type.** Words are always the same warm white. Where they appear, the print shader holds the picture back by its own local brightness, with a hard ceiling that keeps at least 4.5:1.
- **No surprises.** Every act is built and drawn once behind the doorway, so nothing compiles or uploads while you scroll. Two acts that dissolve share one budget of samples.
- **Silent shader faults.** WebGL reads a uniform nobody supplied as zero, without an error. `npm run dev` reports those by name.
- **No scale through zero.** A CSS animation that squashes an element to nothing can make Chrome paint it at a vast scale and stall the page for seconds. A test guards against it.
- **Slow machines.** The volumes are rendered at about 1.1 megapixels and filtered over time. If frames stay long, that budget shrinks first and the picture's resolution second.
- **The flash** is governed in time as well as by scroll. However fast someone scrubs across it, it cannot strobe, and with reduced motion it is only a glow.
- **Without WebGL 2 or JavaScript** the same HTML is an illustrated essay with stills captured from the film.

## What is science and what is not

Times and temperatures are rounded textbook values. The point before the
beginning is imagined and labelled as such. Inflation is described as the
leading idea, not as proven. The size of the microwave spots, the growth of the
web and the tidal tails come from calculation. The lighting, the colours and
the pace are art direction.

`public/plates/` and `public/og.jpg` are captured from the running site.
Fonts: Fraunces and Space Mono, vendored in `public/fonts`. The source image and
prompt of the favicon are kept in `design/`.

Made with [Purvang](https://purvang.app/). Sister sites: [Anima](https://purvang-anima.vercel.app), [Halcyon](https://purvang-halcyon.vercel.app).
