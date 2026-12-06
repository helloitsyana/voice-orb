# Voice Orb

A voice assistant interface made of dust: 11,000 dots on a canvas that listen to your voice and scatter as you speak.

**Live:** [voice-orb-topaz.vercel.app](https://voice-orb-topaz.vercel.app)

![Voice Orb](public/og.png)

## How it works

- **One button.** The mic is the conversation: turn it on and the assistant listens, thinks and answers, then listens again. Turn it off and everything stops at once, even mid-sentence.
- **No «send».** A pause in your speech is the signal that you've finished.
- **Four states in one orb.** Listening: the dust stirs. Thinking: the ring draws in and a bright arc runs around it. Speaking: the dust scatters with the voice. Mic off: calm.
- **Subtitles.** The answer is read aloud by the browser and shown as text, so it works with the sound off.
- **No mic?** A demo conversation with a pretend voice.

The assistant itself is simulated: it answers with prepared lines. The interface is the point.

## Under the hood

- React + Vite, no animation libraries
- Canvas 2D: a dust shell plus a fine fringe, perspective, clockwise rotation, additive light
- Web Audio API: `getUserMedia` → `AnalyserNode` → 16 frequency bands
- Speech: `speechSynthesis` with a fallback when the browser can't speak

## Knobs

Every look and feel decision is a constant at the top of a file:

- `src/Orb.jsx`: number of dots, shell thickness, the empty window, spin, scatter, how each state looks
- `src/App.jsx`: how loud counts as speech, how long a pause ends your turn, when the mic gives up

## Run it

```bash
npm install
npm run dev
```
