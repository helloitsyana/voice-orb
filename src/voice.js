// Where the sound comes from. Both sources answer one question, 60 times a second:
// «how loud is each part of the voice right now?» — an array of BANDS numbers from 0 to 1,
// low voice first, high voice last.

export const BANDS = 16;

// 1. The real microphone, through the Web Audio API
export async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true }); // the browser asks for permission here
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;                // splits the sound into 256 frequency slices
  analyser.smoothingTimeConstant = 0.6;  // knob: 0 = jittery, 0.9 = lazy
  ctx.createMediaStreamSource(stream).connect(analyser);
  const slices = new Uint8Array(analyser.frequencyBinCount);

  return {
    read() {
      analyser.getByteFrequencyData(slices); // 0–255 for every slice
      // a voice lives roughly between 80 Hz and 4 kHz (slices 1…48): group them into bands,
      // narrow ones for the low voice and wider ones for the high voice, like the ear hears
      const out = new Array(BANDS);
      for (let b = 0; b < BANDS; b++) {
        const from = Math.round(1 + 47 * Math.pow(b / BANDS, 1.6));
        const to = Math.max(from + 1, Math.round(1 + 47 * Math.pow((b + 1) / BANDS, 1.6)));
        let sum = 0;
        for (let i = from; i < to; i++) sum += slices[i];
        out[b] = Math.min(1, sum / (to - from) / 200);
      }
      return out;
    },
    close() {
      stream.getTracks().forEach((t) => t.stop()); // the mic light in the browser turns off
      ctx.close();
    },
  };
}

// 2. A pretend voice: syllables that rise and fall. For people without a mic, and for recording the video.
// skip: start this many seconds into the phrase, so it ends (and pauses) sooner
export function fakeVoice(skip = 0) {
  const start = performance.now();
  return {
    read() {
      const t = (performance.now() - start) / 1000 + skip;
      // syllables about 4 times a second, grouped into phrases with short pauses
      // the rhythm wobbles a little, like real speech (and a perfectly regular beat could hide from a slow checker)
      const syllable = Math.max(0, Math.sin(t * 4 * Math.PI + Math.sin(t * 1.3) * 2.5)) ** 2;
      const phrase = Math.max(0, Math.sin(t * 0.9) + 0.35);
      const loud = Math.min(1, syllable * phrase);
      return Array.from({ length: BANDS }, (_, b) => {
        const shape = Math.exp(-((b - 4 - 3 * Math.sin(t * 1.7)) ** 2) / 18); // most energy in the low-middle bands
        return Math.min(1, loud * (0.25 + shape) * (0.8 + 0.2 * Math.sin(t * 11 + b)));
      });
    },
    close() {},
  };
}
