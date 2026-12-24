# Rework notes, December 2026

The nine acts, their order, the Begin doorway, the generated score, the cosmic
clock, the chapter map, the time scrubber and drift playback are all kept. The
rendering, the interface and the sound engine were rebuilt.

## Causes of the old faults

| Fault | Cause | Fix |
| --- | --- | --- |
| Grey blacks with a screen-door grid | Grain was added to linear light before tone mapping, so it was clipped at zero and could only brighten; its hash repeated on whole pixels | Grain and triangular dither in display space, fading out at black |
| Words flipping between black and white | Each word sampled the picture and chose its own ink | One ink, and a picture that dims under it |
| Hitches of 60 to 150 ms while scrolling | Shaders compiled and buffers uploaded when an act first appeared | Every act is drawn into the real targets behind the doorway |
| Vinyl-record galaxies | Evenly spaced rings of points | A raymarched disc with logarithmic arms, absorption and a resolved star layer |
| Blurry final ball | A small sphere with bloom | A dot of about three pixels in a band of scattered light |

## Checked references

- [NASA: The Big Bang](https://science.nasa.gov/universe/the-big-bang/)
- [W3C: Three flashes or below threshold](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold)
- [W3C: Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide)

## No longer used, kept in the tree

`src/experience.js`, `src/core/Experience.js`, `src/world/SceneBase.js`, `src/world/CosmicWeb.js`, `src/world/lib/galaxy.js`, `src/world/scenes/Starfield.js`, `src/ui/AdaptiveContrast.js`, `src/ui/Interface.js`, `src/ui/Observatory.js`, `src/lib/webgl.js`, `public/assets/*`, `tools/render-film.py`.
