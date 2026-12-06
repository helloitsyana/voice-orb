import { useEffect, useRef } from 'react';
import { BANDS } from './voice';

// Knobs
const DOTS = 7000;   // how many dots make the sphere
const SHELL = 0.18;  // how thick the layer of dust is (0 = a thin surface, 0.5 = half the sphere deep)
const HOLE = 0.84;   // the empty window in the middle for the status text (0.84 = 84% of the radius)
const SPARKLE = 0.45; // how strongly the dots twinkle (0 = steady light)
const SPIN = 0.023;  // rotation speed when silent (0.023 ≈ one turn in 4.5 minutes)
const SPIN_BOOST = 0.07; // how much the voice speeds up the rotation
const SCATTER = 0.4; // how far the farthest dots fly at full voice (0.4 = 40% of the radius)
const LOUD = 4;      // how much voice it takes to scatter: bigger = scatters at a quieter voice
const FADE = 0.7;    // how much a flying dot fades, like dust (0 = no fading)
const RISE = 0.05;   // how fast the dots follow a louder voice (1 = instantly, 0.05 = very slowly)
const FALL = 0.018;  // how fast they settle back when the voice gets quieter
const DOT = 1;       // dot size
const HALO = 4000;   // tiny dots in a soft fringe around the outer edge
const HALO_SPREAD = 0.14; // how far the fringe reaches outside the sphere (0.14 = 14% of the radius)

// Knobs for each state
const LISTEN_SCATTER = 0.5; // while listening the dust only stirs: half the scatter of speaking
const THINK_SPIN = 0.9;     // thinking: how much faster the ring turns
const THINK_SHRINK = 0.06;  // thinking: how much the ring draws in (0.06 = 6% smaller)
const THINK_RUN = 2.2;      // thinking: how fast the bright arc runs around the ring
const THINK_DIM = 0.8;      // thinking: how dark the ring gets outside the bright arc
const BLEND = 0.04;         // how softly the orb moves from one state into the next

// A repeatable «random» number 0…1 for dot i: the same every reload, so the cloud keeps its shape
const rand = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

// Dust, not a grid: every dot gets a random place inside a thick shell.
// Seen from the front, a shell looks denser at the edge and see-through in the middle.
// Each dot listens to one band: dots at the equator hear the low voice, dots near the poles the high voice.
// Each dot also gets its own way to fly when the sphere scatters: a direction and a distance.
// The first DOTS dots make the shell; the next HALO dots are a fine fringe just outside it.
const points = Array.from({ length: DOTS + HALO }, (_, i) => {
  const halo = i >= DOTS;
  const y0 = rand(i, 6) * 2 - 1;                 // a random point on the sphere…
  const ring = Math.sqrt(1 - y0 * y0);
  const a = rand(i, 7) * Math.PI * 2;
  const depth = halo
    ? 1 + HALO_SPREAD * rand(i, 8) ** 2          // …the fringe: a little outside, thinning out further away
    : 1 - SHELL * rand(i, 8) ** 1.5;             // …the shell: a little inside, most dots stay near the surface
  const x = Math.cos(a) * ring * depth, y = y0 * depth, z = Math.sin(a) * ring * depth;
  return {
    x, y, z,
    band: Math.min(BANDS - 1, Math.floor(Math.abs(y0) * BANDS)),
    seed: rand(i, 9) * Math.PI * 2,
    size: halo ? 0.2 + 0.25 * rand(i, 10) : 0.35 + 1.6 * rand(i, 10) ** 4, // fringe: all tiny; shell: a few bigger sparkles
    glow: halo ? 0.6 : 1,                        // the fringe is a little dimmer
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

// source: a ref to a sound source with read() (see voice.js), or null when silent
// mood: idle · listening · thinking · speaking
export default function Orb({ source, mood }) {
  const canvas = useRef(null);
  // the animation loop reads the mood from here, so changing it doesn't restart the loop
  const moodNow = useRef(mood);
  useEffect(() => { moodNow.current = mood; }, [mood]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el.getContext('2d');
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bands = new Float32Array(BANDS);
    let raf, last = performance.now(), angle = 0, level = 0;
    let think = 0, stir = 1; // 0…1 how much the orb is «thinking»; how strong the scatter is right now

    // sharp on retina screens: draw at 2× the pixels and scale back.
    // Checked at the start of every frame, right before drawing: resizing a canvas wipes it,
    // and a separate resize watcher could wipe it after the frame was drawn (a blank flash).
    function fit(width, height) {
      const dpr = Math.min(2, devicePixelRatio);
      const pw = Math.round(width * dpr), ph = Math.round(height * dpr);
      if (el.width === pw && el.height === ph) return;
      el.width = pw;
      el.height = ph;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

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
      // 2. Blend into the current state, a little every frame
      const m = moodNow.current;
      think += ((m === 'thinking' ? 1 : 0) - think) * BLEND;
      stir += ((m === 'listening' ? LISTEN_SCATTER : 1) - stir) * BLEND;
      angle += dt * (still ? SPIN * 0.3 : SPIN + level * SPIN_BOOST + think * THINK_SPIN);

      // 3. Draw
      const { width: w, height: h } = el.getBoundingClientRect();
      fit(w, h);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter'; // overlapping light adds up, like real glow

      const cx = w / 2, cy = h / 2, R = Math.min(w * 0.38, h * 0.3); // on a narrow phone the sphere may take more of the width

      const breathe = (1 + 0.015 * Math.sin(t * 1.3)) * (1 - think * THINK_SHRINK); // breathes a little; draws in while thinking
      const [ca, sa] = [Math.cos(angle), Math.sin(angle)];

      for (const p of points) {
        // how far this dot has flown: the whole voice scatters the sphere, its own band adds a little life
        const energy = Math.min(1, level * LOUD + bands[p.band] * 0.25);
        // every dot breathes in its own rhythm (beat), so they don't move as one body
        const fly = still ? 0 : SCATTER * stir * energy * p.far * (0.55 + 0.45 * Math.sin(t * p.beat + p.seed * 3));
        const px = p.x + p.fx * fly, py = p.y + p.fy * fly, pz = p.z + p.fz * fly;

        // turn like clock hands: around the axis that points at you.
        // On a screen y grows downwards, so a growing angle turns clockwise.
        const x = px * ca - py * sa;
        const y = px * sa + py * ca;
        const z = Math.min(1.5, pz); // -1 = far side, +1 = facing you

        const scale = 2.6 / (2.6 - z); // perspective: closer dots sit further from the center
        const r = R * breathe * scale;
        const front = Math.min(1, Math.max(0, (z + 1) / 2));
        const away = fly / SCATTER || 0; // 0 = on the sphere, 1 = flown the farthest

        // dots that land in the middle fade out softly, so the status word has a clear window
        const fromCenter = Math.hypot(x, y) * scale; // 0 = the very middle, 1 = the edge of the sphere
        const clear = Math.min(1, Math.max(0, (fromCenter - HOLE * 0.55) / (HOLE * 0.45)));
        // thinking: a bright arc runs clockwise around the ring, the rest dims
        const arc = (0.5 + 0.5 * Math.cos(Math.atan2(y, x) - t * THINK_RUN)) ** 6;
        const thinking = 1 - think * THINK_DIM * (1 - arc);
        const twinkle = 1 - SPARKLE * (0.5 + 0.5 * Math.sin(t * p.beat * 2.5 + p.seed * 7)); // each dot flickers on its own
        ctx.fillStyle = `rgba(255,255,255,${(0.25 + front * 0.6) * p.glow * thinking * twinkle * clear * (1 - away * FADE)})`; // white only
        ctx.beginPath();
        ctx.arc(cx + x * r, cy + y * r, DOT * p.size * (0.7 + front * 0.6), 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [source]);

  return <canvas ref={canvas} className="orb" role="img" aria-label="A sphere of dots that moves with your voice" />;
}
