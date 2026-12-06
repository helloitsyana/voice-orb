import { useEffect, useRef } from 'react';
import { BANDS } from './voice';

// Knobs
const DOTS = 2000;   // how many dots make the sphere
const TILT = 0.4;    // how much the sphere leans towards you, radians
const SPIN = 0.18;   // rotation speed when silent
const SPIN_BOOST = 0.5; // how much the voice speeds up the rotation
const PUSH = 0.55;   // how far the dots fly out at full voice (0.55 = 55% of the radius)
const RISE = 0.05;   // how fast the dots follow a louder voice (1 = instantly, 0.05 = very slowly)
const FALL = 0.018;  // how fast they settle back when the voice gets quieter
const DOT = 0.75;    // dot size
const TINT = 7;        // how quickly the voice paints the dots (bigger = more color at a quiet voice)
const CALM_TINT = 0.12; // a hint of color even in silence
const COLORS = [[90, 225, 230], [95, 165, 255], [175, 155, 255]]; // turquoise → sky blue → lavender

// Dots spread evenly over a sphere: the «golden angle» trick (Fibonacci sphere).
// Each dot listens to one band: dots at the equator hear the low voice, dots near the poles the high voice.
const points = Array.from({ length: DOTS }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / DOTS;
  const ring = Math.sqrt(1 - y * y);
  const a = i * Math.PI * (3 - Math.sqrt(5));
  return {
    x: Math.cos(a) * ring, y, z: Math.sin(a) * ring,
    band: Math.min(BANDS - 1, Math.floor(Math.abs(y) * BANDS)),
    hue: Math.atan2(y, Math.cos(a) * ring) / (2 * Math.PI) + 0.5, // where on the rainbow this dot sits
    seed: (i * 2.399) % (2 * Math.PI),
  };
});

// A color between pink, violet and blue; u goes 0 → 1 and wraps around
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
      glow.addColorStop(0, `rgba(95,165,255,${0.04 + level * 0.4})`);
      glow.addColorStop(0.45, `rgba(90,225,230,${level * 0.14})`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      const breathe = 1 + 0.015 * Math.sin(t * 1.3); // even in silence it breathes a little
      const [ca, sa, ct, st] = [Math.cos(angle), Math.sin(angle), Math.cos(TILT), Math.sin(TILT)];
      const tint = Math.min(1, CALM_TINT + level * TINT); // silent: almost silver; speaking: colors flow in

      for (const p of points) {
        // turn around the vertical axis, then lean towards the viewer
        const x = p.x * ca + p.z * sa;
        const z0 = -p.x * sa + p.z * ca;
        const y = p.y * ct - z0 * st;
        const z = p.y * st + z0 * ct; // -1 = far side, +1 = facing you

        const push = still ? 0 : PUSH * bands[p.band] * (0.65 + 0.35 * Math.sin(t * 1.6 + p.seed));
        const scale = 2.6 / (2.6 - z); // perspective: closer dots sit further from the center
        const r = R * breathe * (1 + push) * scale;
        const front = (z + 1) / 2;

        const mix = Math.min(1, tint + push * 2);
        const [cr, cg, cb] = iridescent(p.hue + t * 0.05).map((c) => 225 + (c - 225) * mix);
        ctx.fillStyle = `rgba(${cr | 0},${cg | 0},${cb | 0},${0.1 + front * 0.75})`;
        ctx.beginPath();
        ctx.arc(cx + x * r, cy + y * r, DOT * (0.45 + front * 1.05) * (1 + push * 1.2), 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); watch.disconnect(); };
  }, [source]);

  return <canvas ref={canvas} className="orb" role="img" aria-label="A sphere of dots that moves with your voice" />;
}
