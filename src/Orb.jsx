import { useEffect, useRef } from 'react';
import { BANDS } from './voice';

// Knobs
const DOTS = 7000;   // how many dots make the sphere
const SHELL = 0.18;  // how thick the layer of dust is (0 = a thin surface, 0.5 = half the sphere deep)
const HOLE = 0.42;   // the empty window in the middle for the status text (0.42 = 42% of the radius)
const SPARKLE = 0.45; // how strongly the dots twinkle (0 = steady light)
const TILT = 0.4;    // how much the sphere leans towards you, radians
const SPIN = 0.18;   // rotation speed when silent
const SPIN_BOOST = 0.5; // how much the voice speeds up the rotation
const SCATTER = 1.1; // how far the farthest dots fly at full voice (1.1 = a bit more than the radius)
const LOUD = 6;      // how much voice it takes to scatter: bigger = scatters at a quieter voice
const FADE = 0.7;    // how much a flying dot fades, like dust (0 = no fading)
const RISE = 0.05;   // how fast the dots follow a louder voice (1 = instantly, 0.05 = very slowly)
const FALL = 0.018;  // how fast they settle back when the voice gets quieter
const DOT = 1;       // dot size
const TINT = 7;        // how quickly the voice paints the dots (bigger = more color at a quiet voice)
const CALM_TINT = 0.12; // a hint of color even in silence
// Colors of light through a prism (thin-film iridescence), taken from the reference:
// amber → gold → icy white-blue → turquoise → electric violet → magenta, and around again
const COLORS = [
  [235, 150, 60],   // amber
  [245, 215, 110],  // gold
  [215, 240, 255],  // icy white-blue
  [70, 215, 225],   // turquoise
  [105, 85, 255],   // electric violet
  [215, 70, 220],   // magenta
];

// A repeatable «random» number 0…1 for dot i: the same every reload, so the cloud keeps its shape
const rand = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

// Dust, not a grid: every dot gets a random place inside a thick shell.
// Seen from the front, a shell looks denser at the edge and see-through in the middle.
// Each dot listens to one band: dots at the equator hear the low voice, dots near the poles the high voice.
// Each dot also gets its own way to fly when the sphere scatters: a direction and a distance.
const points = Array.from({ length: DOTS }, (_, i) => {
  const y0 = rand(i, 6) * 2 - 1;                 // a random point on the sphere…
  const ring = Math.sqrt(1 - y0 * y0);
  const a = rand(i, 7) * Math.PI * 2;
  const depth = 1 - SHELL * rand(i, 8) ** 1.5;   // …pushed a little inside, most dots stay near the surface
  const x = Math.cos(a) * ring * depth, y = y0 * depth, z = Math.sin(a) * ring * depth;
  return {
    x, y, z,
    band: Math.min(BANDS - 1, Math.floor(Math.abs(y0) * BANDS)),
    hue: Math.atan2(y0, Math.cos(a) * ring) / (2 * Math.PI) + 0.5, // where on the rainbow this dot sits
    seed: rand(i, 9) * Math.PI * 2,
    size: 0.35 + 1.6 * rand(i, 10) ** 4,         // mostly tiny, a few bigger sparkles
    ...flight(x, y, z, i),
  };
});

// Almost any direction, only slightly outwards, so the dots don't leave in neat rows
function flight(x, y, z, i) {
  const dx = x * 0.4 + (rand(i, 1) - 0.5) * 2, dy = y * 0.4 + (rand(i, 2) - 0.5) * 2, dz = z * 0.4 + (rand(i, 3) - 0.5) * 2;
  const len = Math.hypot(dx, dy, dz) || 1;
  // cubed: most dots barely move, only a few fly far, which reads as scattering dust
  return { fx: dx / len, fy: dy / len, fz: dz / len, far: 0.08 + 0.92 * rand(i, 4) ** 3, beat: 0.6 + rand(i, 5) * 1.2 };
}

// A color from the prism palette; u goes 0 → 1 and wraps around
function iridescent(u) {
  const k = (((u % 1) + 1) % 1) * COLORS.length;
  const a = COLORS[Math.floor(k)], b = COLORS[(Math.floor(k) + 1) % COLORS.length], f = k % 1;
  return a.map((v, i) => v + (b[i] - v) * f);
}

// source: a ref to a sound source with read() (see voice.js), or null when silent
export default function Orb({ source }) {
  const canvas = useRef(null);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bands = new Float32Array(BANDS);
    let raf, last = performance.now(), angle = 0, level = 0;

    // sharp on retina screens: draw at 2× the pixels and scale back
    function fit() {
      const dpr = Math.min(2, devicePixelRatio);
      const { width, height } = el.getBoundingClientRect();
      el.width = width * dpr;
      el.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);

    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      // 1. Listen. Rise fast, fall slowly — that's what makes it feel alive rather than jittery.
      const heard = source.current?.read();
      let sum = 0;
      for (let b = 0; b < BANDS; b++) {
        const target = heard ? heard[b] : 0;
        bands[b] += (target - bands[b]) * (target > bands[b] ? RISE : FALL);
        sum += bands[b];
      }
      level += (sum / BANDS - level) * 0.03;
      angle += dt * (still ? SPIN * 0.3 : SPIN + level * SPIN_BOOST);

      // 2. Draw
      const { width: w, height: h } = el.getBoundingClientRect();
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter'; // overlapping light adds up, like real glow

      const cx = w / 2, cy = h / 2, R = Math.min(w * 0.38, h * 0.3); // on a narrow phone the sphere may take more of the width
      const glow = ctx.createRadialGradient(cx, cy, R * 0.1, cx, cy, R * 1.7);
      glow.addColorStop(0, `rgba(105,85,255,${0.04 + level * 0.4})`);
      glow.addColorStop(0.45, `rgba(235,150,60,${level * 0.14})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const breathe = 1 + 0.015 * Math.sin(t * 1.3); // even in silence it breathes a little
      const [ca, sa, ct, st] = [Math.cos(angle), Math.sin(angle), Math.cos(TILT), Math.sin(TILT)];
      const tint = Math.min(1, CALM_TINT + level * TINT); // silent: almost silver; speaking: colors flow in

      for (const p of points) {
        // how far this dot has flown: the whole voice scatters the sphere, its own band adds a little life
        const energy = Math.min(1, level * LOUD + bands[p.band] * 0.25);
        // every dot breathes in its own rhythm (beat), so they don't move as one body
        const fly = still ? 0 : SCATTER * energy * p.far * (0.55 + 0.45 * Math.sin(t * p.beat + p.seed * 3));
        const px = p.x + p.fx * fly, py = p.y + p.fy * fly, pz = p.z + p.fz * fly;

        // turn around the vertical axis, then lean towards the viewer
        const x = px * ca + pz * sa;
        const z0 = -px * sa + pz * ca;
        const y = py * ct - z0 * st;
        const z = Math.min(1.5, py * st + z0 * ct); // -1 = far side, +1 = facing you

        const scale = 2.6 / (2.6 - z); // perspective: closer dots sit further from the center
        const r = R * breathe * scale;
        const front = Math.min(1, Math.max(0, (z + 1) / 2));
        const away = fly / SCATTER || 0; // 0 = on the sphere, 1 = flown the farthest

        const mix = Math.min(1, tint + away);
        const [cr, cg, cb] = iridescent(p.hue + t * 0.05).map((c) => 225 + (c - 225) * mix);
        // dots that land in the middle fade out softly, so the status word has a clear window
        const fromCenter = Math.hypot(x, y) * scale; // 0 = the very middle, 1 = the edge of the sphere
        const clear = Math.min(1, Math.max(0, (fromCenter - HOLE * 0.55) / (HOLE * 0.45)));
        const twinkle = 1 - SPARKLE * (0.5 + 0.5 * Math.sin(t * p.beat * 2.5 + p.seed * 7)); // each dot flickers on its own
        ctx.fillStyle = `rgba(${cr | 0},${cg | 0},${cb | 0},${(0.25 + front * 0.6) * twinkle * clear * (1 - away * FADE)})`;
        ctx.beginPath();
        ctx.arc(cx + x * r, cy + y * r, DOT * p.size * (0.7 + front * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); watch.disconnect(); };
  }, [source]);

  return <canvas ref={canvas} className="orb" role="img" aria-label="A sphere of dots that moves with your voice" />;
}
