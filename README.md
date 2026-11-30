# Nebula Chart Murmuration

**A live radial chart that shows a stream of classification results as a flock of colored particles.**

<div align="center"> <img src="nebula_swarm_auto.gif" width="525"> </div>


Confident, consistent detections pull the flock into tight, bright spikes. Uncertain ones spread it into faint, broad fans. Old results fade, so the shape always reflects what the model is seeing *right now*.

This repo contains the HTML/Javascript only, open-source version of an [Ōkami Forge](https://github.com/Okami-Forge) cross-platform data visualization widget.

---
## Inspiration

This data visualization was inspired by mesmerizing [murmurations of starlings flocks](https://www.nationalgeographic.com/photography/article/starling-birds-flock-cloud) and the basic color wheel. Each category is assigned a base color - opposite colors are complimentary while adjacent colors are complimentary.

<div align="center"> <img src="color-wheel.png" width="451"> </div>


The data moves and clusters just like the starlings but is color coded around the categories of interest. This could be useful to visualize things like how well an object detection model performs on a live video stream.

---

## Why

Most charts for classifier output show one number per class: a bar or a radar point. That hides two things that matter when you watch a model run on live data:

1. **How sure it is.** A 70% guess with a ±5% margin is very different from a 70% guess with a ±30% margin.
2. **How consistent it is over time.** One confident frame is noise. A hundred agreeing frames is a signal.

The Nebula chart shows both at a glance, without numbers. The motivating use case is **streaming video object detection**. When a frame contains objects the model recognizes, the matching axes grow dense spikes and the other axes stay thin and faint.

## How to read it

| You see | It means |
|---|---|
| Which axis a spike is on | Which category was detected |
| How far out the spike reaches | Probability (center = 0%, outer ring = 100%) |
| How wide the spike is | The ± margin (±50% = complete uncertainty, halfway to the next axis) |
| How dense and bright it is | How many recent detections agree |
| Color | Position around the color wheel; each axis is its pure hue, blending into the analogous hues between axes |

Categories are arranged in color-wheel order (Yellow, Orange, Red, Purple, Blue, Green), so neighboring categories have related colors and opposite ones are complementary.

**Extreme case:** a stream of "100% Yellow, ±0%" collapses the flock into a solid yellow line on the Yellow axis that reaches the outer ring.

## How it works

```
detections ──► wedges ──► density field ──► particle flock ──► pixels
 (c, p, ±s)    (geometry)  (stack + decay)    (sample + move)
```

1. **Each detection becomes a wedge.** A detection `(category c, probability p, margin s)` becomes a pie slice on axis `c` that reaches out to radius `p`, is `s/0.5 × half the gap to the next axis` wide on each side, and is filled back to the center. Wedges are never connected to neighboring axes; this is not a traditional radar polygon.
2. **Wedges stack up in a hidden density field.** The field is a polar grid (360 angles × 90 radii). Each wedge adds about 25% opacity, and stacking works like layers of tinted glass, `1 − 0.75ⁿ`, so agreement builds toward opaque. Stacking increases density only; colors never mix.
3. **Old detections fade.** Every cell decays by half over a configurable half-life (default 1 s).
4. **Particles are distributed by the field.** Each of the ~6,000 particles keeps a fixed pair of random numbers that map to a spot in the field. When the field changes, the same pair maps to a new spot, so the **whole flock flows smoothly** to the new shape instead of particles jumping around.
5. **A shared swirl makes it a murmuration.** Particles spring toward their spots while a gentle shared swirl nudges neighbors together, which creates the rippling flock motion. Each particle takes the color of the part of the chart it is flying over, and fades when it crosses empty space.

## Try it

No build step and no server needed:

```bash
git clone https://github.com/steven-lyles/nebula-chart.git
open nebula_swarm_standalone.html     # or double-click it
```

The prototype includes simulated video scenes, sliders for every tuning option, an optional overlay showing the underlying density field, and buttons that copy or download the current frame as an SVG.

## Use the simulation in your own code

`sim.js` is plain JavaScript with no dependencies or browser APIs. It runs in the browser or in Node.

```js
const NebulaSim = require('./sim.js');        // or <script src="sim.js">

const chart = NebulaSim.create();              // default 6 color-wheel categories
chart.setParticleCount(6000);
chart.params.halfLife = 1.0;                   // seconds
chart.params.weight   = 0.25;                  // opacity per wedge
chart.params.swarm    = 0.45;                  // swirl strength

// feed detections as they arrive (one per detected image region)
chart.add(/* category */ 0, /* probability */ 0.72, /* ± margin */ 0.08);

// each animation frame
chart.step(dt);
for (const p of chart.particles) {
  // p.x, p.y   → position in unit-circle coordinates (outer ring = 1)
  // p.k        → color index: chart.lut[p.k] = [r, g, b]
  // p.a        → opacity 0..1
}

// static vector snapshot (e.g. for Illustrator)
const svg = NebulaSim.toSVG(chart, 1000);
```

To render a still frame from the command line:

```bash
node export_frame.js yr 6 frame.svg     # scene id, seconds to simulate, output file
```

### Tuning options

| Option | Default | Effect |
|---|---|---|
| `halfLife` | 1.0 s | How quickly old detections fade |
| `weight` | 0.25 | Opacity each wedge adds |
| particle count | 6000 | Flock size |
| `swarm` | 0.45 | Swirl strength (0 = particles sit exactly on their spots) |
| `centerBias` | 8 | Keeps the center of the chart from looking empty |
| `angleBins` / `radiusBins` | 360 / 90 | Field resolution |

## Repository contents

| File                             | What it is                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------- |
| `nebula_swarm_standalone.html`   | Interactive prototype; open it in any browser                                |
| `sim.js`                         | Simulation core: field, stacking, decay, flock, simulated stream, SVG export |
| `export_frame.js`                | Command-line script that renders a still SVG frame                           |
| `nebula_swarm_auto.gif` / `.mp4` | Recording of the automatic scene cycle                                       |

## Design history

The chart went through several versions before this one. They are recorded here so they don't get reinvented:

1. **Radar polygon with fuzzy edges showing spread:** wide margins made uncertain categories look *bigger*, the opposite of the intent.
2. **Grain or dot-density fills:** too pixelated at widget size.
3. **Saturation showing spread:** grey areas still drew the eye.
4. **One gradient per wedge:** produced a faceted "cut gem" look; replaced by a color blend based only on angle.
5. **Filled polygon with opacity showing spread:** readable, but too rigid for continuous streaming data.
6. **Per-detection wedges → density field → particle flock:** the current design. ✅

## Full Feature Roadmap for Professional Version

- [ ] **Show volume:** the flock size is fixed, so the chart shows *where* detections fall but not *how many*. Scale brightness or particle count with total activity?
- [ ] **Saturation:** at high detection rates, spikes fill to full density and stay bright after their data has mostly faded. Cap the stacked count, or use a non-linear fade?
- [ ] GPU renderer (WebGL/WebGPU) for 20k+ particles and mobile.
- [ ] Light theme.
- [ ] Accessible text summary of the dominant categories.
- [ ] Hook up a real detector feed in place of the simulated stream.

## License

[MIT License](LICENSE)

<div align="center"> <img src="steven-lyles-ventures-footer-900-1.png" width="225"> </div>
