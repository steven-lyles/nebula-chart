// Nebula murmuration chart: simulation core (no DOM). Shared by the page and the SVG exporter.
const NebulaSim = (function () {
  const TAU = Math.PI * 2;
  const CATS = [
    { name: 'Yellow', hue: 52 }, { name: 'Orange', hue: 28 }, { name: 'Red', hue: 355 },
    { name: 'Purple', hue: 285 }, { name: 'Blue', hue: 218 }, { name: 'Green', hue: 140 }];

  // Simulated video scenes: objects in frame (category index, mean probability, mean ± spread).
  const SCENES = [
    { id: 'yr', label: 'Yellow + Red objects', objs: [{ c: 0, p: 0.80, s: 0.06 }, { c: 2, p: 0.68, s: 0.10 }] },
    { id: 'g', label: 'Green, partly hidden', objs: [{ c: 5, p: 0.58, s: 0.24 }] },
    { id: 'bp', label: 'Blue + Purple objects', objs: [{ c: 4, p: 0.88, s: 0.04 }, { c: 3, p: 0.52, s: 0.16 }] },
    { id: 'none', label: 'Nothing found (noise only)', objs: [] },
    { id: 'max', label: 'Test: 100% Yellow, ± 0%', objs: [{ c: 0, p: 1, s: 0 }], pure: true },
  ];

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hsl2rgb(h, s, l) {
    h = (((h % 360) + 360) % 360) / 360;
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = ((t % 1) + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(v => Math.round(v * 255));
  }
  const smooth = t => t * t * (3 - 2 * t);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function create(o = {}) {
    const rng = o.rng || Math.random;
    const cats = o.cats || CATS, N = cats.length, SEG = TAU / N;
    const AB = o.angleBins || 360, RB = o.radiusBins || 90, bw = TAU / AB;
    const CENTER_BIAS = o.centerBias ?? 8;
    const field = new Float32Array(AB * RB);   // accumulated (decaying) wedge count per polar cell
    const alpha = new Float32Array(AB * RB);   // 1 - (1 - weight)^count  -> stacked opacity
    const condCDF = new Float32Array(AB * RB); // radial CDF per angle bin (area weighted)
    const angCDF = new Float64Array(AB + 1);   // angular marginal CDF

    // Colour by angle: pure hue on each axis, smoothstep through analogous hues to the neighbour.
    const lut = [];
    for (let b = 0; b < AB; b++) {
      const th = b * bw, i = Math.floor(th / SEG + 1e-9) % N, j = (i + 1) % N;
      const t = smooth((th - i * SEG) / SEG);
      const d = ((cats[j].hue - cats[i].hue + 540) % 360) - 180;
      lut.push(hsl2rgb(cats[i].hue + d * t, 0.95, 0.58));
    }

    const S = {
      cats, N, SEG, AB, RB, bw, field, alpha, lut, mass: 0, t: 0,
      params: { halfLife: 1.0, weight: 0.25, swarm: 0.45 },
      particles: [],
    };

    // One detection = one wedge: radius = probability, half-angle = spread/0.5 * (SEG/2), filled to centre.
    S.add = (c, p, s) => {
      p = clamp(p, 0, 1); s = clamp(s, 0, 0.5);
      const half = Math.max(s * SEG, bw * 0.5);
      const ctr = c * SEG, lo = ctr - half, hi = ctr + half;
      const b0 = Math.round(lo / bw), b1 = Math.round(hi / bw);
      const rEdge = p * RB, rFull = Math.floor(rEdge), rFrac = rEdge - rFull;
      for (let b = b0; b <= b1; b++) {
        const cov = (Math.min(hi, (b + 0.5) * bw) - Math.max(lo, (b - 0.5) * bw)) / bw;
        if (cov <= 0) continue;
        const base = (((b % AB) + AB) % AB) * RB;
        for (let r = 0; r < rFull; r++) field[base + r] += cov;
        if (rFull < RB && rFrac > 0) field[base + rFull] += cov * rFrac;
      }
    };

    S.setParticleCount = (n) => {
      const P = S.particles;
      while (P.length < n) {
        const a = rng() * TAU, r = Math.sqrt(rng()) * 0.9;
        P.push({ u1: rng(), u2: rng(), x: r * Math.sin(a), y: -r * Math.cos(a), vx: 0, vy: 0, tx: 0, ty: 0, a: 0, k: 0 });
      }
      P.length = n;
    };

    function sampleAngle(u) {
      const target = u * angCDF[AB];
      let lo = 0, hi = AB - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (angCDF[m] <= target) lo = m; else hi = m - 1; }
      const span = angCDF[lo + 1] - angCDF[lo];
      return { b: lo, th: (lo - 0.5 + (span > 0 ? (target - angCDF[lo]) / span : 0.5)) * bw };
    }
    function sampleRadius(b, u) {
      const base = b * RB, total = condCDF[base + RB - 1];
      if (total <= 0) return 0;
      const target = u * total;
      let lo = 0, hi = RB - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (condCDF[base + m] < target) lo = m + 1; else hi = m; }
      const prev = lo ? condCDF[base + lo - 1] : 0, span = condCDF[base + lo] - prev;
      return (lo + (span > 0 ? (target - prev) / span : 0.5)) / RB;
    }

    S.step = (dt) => {
      const P = S.params;
      S.t += dt;
      const decay = Math.pow(0.5, dt / P.halfLife), lk = Math.log(1 - P.weight);
      for (let b = 0; b < AB; b++) {
        const base = b * RB; let acc = 0;
        for (let r = 0; r < RB; r++) {
          const k = base + r;
          field[k] *= decay;
          const a = 1 - Math.exp(lk * field[k]);
          alpha[k] = a;
          acc += a * (r + 0.5 + CENTER_BIAS); // cell area grows with radius (+ small bias so the hub isn't empty)
          condCDF[k] = acc;
        }
        angCDF[b + 1] = angCDF[b] + acc;
      }
      S.mass = angCDF[AB];
      const has = S.mass > 1e-3, sw = P.swarm, t = S.t;
      const K = 22, D = 8.5, F = 1.3 * sw;
      for (const p of S.particles) {
        // quantiles wander slowly -> birds drift through the flock
        p.u1 = (p.u1 + (rng() - 0.5) * 0.006 * sw + 1) % 1;
        p.u2 = clamp(p.u2 + (rng() - 0.5) * 0.02 * sw, 0.001, 0.999);
        if (has) {
          const A = sampleAngle(p.u1), rho = sampleRadius(A.b, p.u2);
          p.tx = rho * Math.sin(A.th); p.ty = -rho * Math.cos(A.th);
        }
        // shared flow field -> neighbours turn together (murmuration ripples)
        const phi = 2.4 * (Math.sin(p.x * 9.3 + t * 0.9) + Math.cos(p.y * 8.1 - t * 0.7) + Math.sin((p.x - p.y) * 5.7 + t * 1.1));
        p.vx += (K * (p.tx - p.x) - D * p.vx + F * Math.cos(phi)) * dt;
        p.vy += (K * (p.ty - p.y) - D * p.vy + F * Math.sin(phi)) * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        // colour + visibility from the cell the bird is flying over
        let th = Math.atan2(p.x, -p.y); if (th < 0) th += TAU;
        const b = Math.round(th / bw) % AB, r = Math.min(RB - 1, Math.floor(Math.hypot(p.x, p.y) * RB));
        p.k = b;
        const target = has ? 0.2 + 0.8 * alpha[b * RB + r] : 0;
        p.a += (target - p.a) * Math.min(1, dt * 6);
      }
    };
    return S;
  }

  // Simulated detection stream: one record per detected image region.
  function createStream(S, rng = Math.random) {
    const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-12)) * Math.cos(TAU * rng());
    const st = { scene: SCENES[0], rate: 40, auto: true, sceneTime: 0, acc: 0, recent: [] };
    st.setScene = (id) => { st.scene = SCENES.find(s => s.id === id) || SCENES[0]; st.sceneTime = 0; };
    st.tick = (dt) => {
      st.sceneTime += dt;
      if (st.auto && st.sceneTime > 7) {
        const cyc = SCENES.filter(s => !s.pure), i = cyc.indexOf(st.scene);
        st.setScene(cyc[(i + 1) % cyc.length].id);
      }
      st.acc += dt * st.rate;
      while (st.acc >= 1) {
        st.acc -= 1;
        const sc = st.scene; let d;
        if (sc.pure) d = { c: sc.objs[0].c, p: sc.objs[0].p, s: sc.objs[0].s };
        else if (sc.objs.length && rng() < 0.78) {
          const o = sc.objs[Math.floor(rng() * sc.objs.length)];
          d = { c: o.c, p: clamp(o.p + gauss() * 0.06, 0.02, 1), s: clamp(o.s + gauss() * 0.03, 0, 0.5) };
        } else {   // background regions: weak, uncertain guesses
          d = { c: Math.floor(rng() * S.N), p: 0.05 + rng() * 0.3, s: 0.2 + rng() * 0.3 };
        }
        S.add(d.c, d.p, d.s);
        st.recent.unshift(d); if (st.recent.length > 8) st.recent.pop();
      }
    };
    return st;
  }

  // Static vector snapshot (no trails) for Illustrator.
  function toSVG(S, size = 1000) {
    const cx = size / 2, cy = size / 2, R = size * 0.38, f = v => v.toFixed(1);
    const o = [`<?xml version="1.0" encoding="UTF-8"?>`,
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
      `<g id="Background"><rect width="${size}" height="${size}" fill="#0B0E1A"/></g>`,
      `<g id="Grid" fill="none" stroke="#8A93B8">`];
    for (const q of [0.25, 0.5, 0.75, 1]) o.push(`<circle cx="${cx}" cy="${cy}" r="${f(R * q)}" stroke-opacity="${q === 1 ? 0.35 : 0.15}"/>`);
    S.cats.forEach((c, i) => {
      const a = i * S.SEG, [r, g, b] = S.lut[Math.round(a / S.bw) % S.AB];
      o.push(`<line x1="${cx}" y1="${cy}" x2="${f(cx + R * Math.sin(a))}" y2="${f(cy - R * Math.cos(a))}" stroke="rgb(${r},${g},${b})" stroke-opacity="0.3"/>`);
    });
    o.push(`</g><g id="Swarm">`);
    for (const p of S.particles) {
      if (p.a < 0.03) continue;
      const [r, g, b] = S.lut[p.k];
      o.push(`<circle cx="${f(cx + p.x * R)}" cy="${f(cy + p.y * R)}" r="${f(size / 650)}" fill="rgb(${r},${g},${b})" opacity="${p.a.toFixed(2)}"/>`);
    }
    o.push(`</g><g id="Labels" font-family="Helvetica, Arial, sans-serif" font-size="${f(size / 46)}" font-weight="700">`);
    S.cats.forEach((c, i) => {
      const a = i * S.SEG, x = cx + (R + size * 0.045) * Math.sin(a), y = cy - (R + size * 0.045) * Math.cos(a);
      const anchor = Math.abs(Math.sin(a)) < 0.2 ? 'middle' : Math.sin(a) > 0 ? 'start' : 'end';
      const [r, g, b] = S.lut[Math.round(a / S.bw) % S.AB];
      o.push(`<text x="${f(x)}" y="${f(y + 6)}" text-anchor="${anchor}" fill="rgb(${r},${g},${b})">${c.name}</text>`);
    });
    o.push(`</g></svg>`);
    return o.join('\n');
  }

  return { CATS, SCENES, create, createStream, toSVG, mulberry32 };
})();
if (typeof module !== 'undefined') module.exports = NebulaSim;
