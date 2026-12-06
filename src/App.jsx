import { useEffect, useRef, useState } from 'react';
import Orb from './Orb';
import { openMic, fakeVoice } from './voice';

// Knobs
const THINK_MS = 1800;      // how long the assistant «thinks» before it answers
const SPEECH_LEVEL = 0.08;  // how loud counts as speech (0…1); raise it in a noisy room
const PAUSE_MS = 1200;      // this much quiet after you spoke = you're done, the assistant answers
const GIVE_UP_MS = 6000;    // if you say nothing for this long, the mic turns itself off
const DEMO_LINES = 2;       // in the demo, how many times the pretend user speaks before going quiet

// The assistant is simulated: it answers with one of these lines, in turn
const REPLIES = [
  'Sure. I moved your meeting to four and let everyone know.',
  'It’s twelve degrees and cloudy. Take a light jacket.',
  'Done. Focus mode is on, and notifications are paused for an hour.',
];

// Line-break rule: short words (to, and, a, for, an…) never stay alone at the end of a line.
// A non-breaking space glues each of them to the next word.
const glue = (text) => text.replace(/(?<=^|\s)([\p{L}’]{1,3}) /gu, '$1 ');

// silence: a sound source that never hears anything (the demo user after they've said their lines)
const quiet = { read: () => null, close() {} };

// One screen, always with the assistant. Two controls:
//   mic: does the assistant hear you? (off = muted, you're still in the conversation)
//   ✕: leave the conversation
// off → (mic on) → listening → thinking → speaking → listening …
//   mic off → muted (✕ still works) · ✕ → off (the demo link comes back)
export default function App() {
  const source = useRef(null);   // the sound the orb follows: your mic, a pretend voice or nothing
  const timer = useRef(null);    // the pending «next step», so it can be cancelled
  const turn = useRef(0);        // counts turns, so a late answer from an old turn is ignored
  const answers = useRef(0);     // which reply comes next
  const micOn = useRef(false);   // the mic switch, read inside callbacks
  const demo = useRef(0);        // demo: how many lines the pretend user still has
  const isDemo = useRef(false);
  const [mode, setMode] = useState('off');
  const [mic, setMic] = useState(false); // the same switch, for drawing the button
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');

  function switchMic(on) {
    micOn.current = on;
    setMic(on);
  }

  // mic button: on → the assistant starts listening; off → it stops hearing you
  function toggleMic() {
    if (micOn.current) return micOff();
    switchMic(true);
    if (mode === 'off') { isDemo.current = false; listen(); } // entering: a real conversation with your mic
    else if (mode === 'muted') listen();                       // inside: carry on (the demo stays a demo)
    // thinking or speaking: just remember it; it listens once it has finished answering
  }

  // the demo link: like turning the mic on, but a pretend user talks
  function startDemo() {
    isDemo.current = true;
    demo.current = DEMO_LINES;
    switchMic(true);
    listen();
  }

  // Mic off. If the assistant is in the middle of an answer, it finishes it, then waits.
  function micOff() {
    if (mode === 'listening') stopListening();
    else switchMic(false);
  }

  // stop hearing you and wait with the mic off
  function stopListening() {
    switchMic(false);
    turn.current++;
    source.current?.close();
    source.current = null;
    setMode('muted');
  }

  // 1. Listening: to your mic, or to the pretend user in the demo
  async function listen() {
    const id = ++turn.current;
    setError('');
    try {
      if (!isDemo.current) source.current = await openMic();
      else source.current = demo.current-- > 0 ? fakeVoice() : quiet;
    } catch {
      setError('The microphone is blocked. Allow it in the browser, or try the demo.');
      switchMic(false);
      setMode((m) => (m === 'off' ? 'off' : 'muted')); // outside a conversation, stay outside
      return;
    }
    // switched off or stopped while the mic was opening: let it go
    if (id !== turn.current || !micOn.current) {
      source.current?.close();
      source.current = null;
      if (id === turn.current) setMode((m) => (m === 'off' ? 'off' : 'muted')); // never entered: stay outside
      return;
    }
    setMode('listening');
  }

  // While listening: notice when you start talking, and when you've finished.
  // Nobody presses «send» in a conversation: a pause is the signal.
  useEffect(() => {
    if (mode !== 'listening') return;
    // a plain timer, not animation frames: those stop in a hidden tab, and the assistant would never answer
    let start, spoke = false, lastLoud;
    const id = setInterval(() => {
      const now = Date.now();
      start ??= now; // the first check marks when listening began
      const bands = source.current?.read() ?? [];
      const loudness = bands.reduce((a, b) => a + b, 0) / (bands.length || 1);
      if (loudness > SPEECH_LEVEL) { spoke = true; lastLoud = now; }
      if (spoke && now - lastLoud > PAUSE_MS) { clearInterval(id); think(); }          // you spoke, then paused
      else if (!spoke && now - start > GIVE_UP_MS) { clearInterval(id); stopListening(); } // a long silence: mic off
    }, 50);
    return () => clearInterval(id);
  }, [mode]);

  // 2. Thinking: the mic is closed, the orb waits for the «answer»
  function think() {
    clearTimeout(timer.current);
    source.current?.close();
    source.current = null;
    setReply('');
    setMode('thinking');
    timer.current = setTimeout(speak, THINK_MS);
  }

  // 3. Speaking: the browser reads the answer aloud, the orb moves with a pretend voice.
  // Then: mic on → it listens to you again; mic off → it waits.
  function speak() {
    const id = turn.current;
    const text = REPLIES[answers.current++ % REPLIES.length];
    setReply(text);
    source.current = fakeVoice();
    setMode('speaking');
    say(text).then(() => {
      if (id !== turn.current) return; // stopped meanwhile
      source.current?.close();
      source.current = null;
      if (micOn.current) listen();
      else setMode('muted');
    });
  }

  // ✕ leave the conversation: no answer, no listening
  function stop() {
    turn.current++;
    clearTimeout(timer.current);
    window.speechSynthesis?.cancel(); // cut it off mid-sentence
    source.current?.close();
    source.current = null;
    switchMic(false);
    setReply('');
    setError(''); // a fresh start: old messages go too
    setMode('off');
  }

  // one or two words: they live in the middle of the sphere
  const status = { off: 'Mic off', muted: 'Muted', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' }[mode];
  const inside = mode !== 'off'; // in a conversation: ✕ works, the demo link hides

  return (
    <main>
      {/* the stage: the sphere and the status written in its middle */}
      <div className="stage">
        <Orb source={source} mood={mode} />
        {/* key: a new word is a new element, so it fades in again on every change */}
        <p key={mode} className={mode === 'thinking' ? 'status shimmer' : 'status'} aria-live="polite">{status}</p>
      </div>

      <div className="controls">
        {/* subtitles: the answer is readable even with the sound off */}
        <p className={mode === 'speaking' ? 'caption' : 'caption gone'} aria-live="polite">{glue(reply)}</p>
        {error && <p className="error" role="alert">{error}</p>}

        <div className="bar">
          {/* the mic switch: aria-pressed tells a screen reader whether it's on */}
          <button className={mic ? 'btn mic on' : 'btn mic'} onClick={toggleMic} aria-pressed={mic}
            aria-label="Microphone">
            {mic ? <MicIcon /> : <MicOffIcon />}
          </button>
          <button className="btn" onClick={stop} disabled={!inside} aria-label="Leave the conversation">
            <CloseIcon />
          </button>
        </div>

        <button className={inside ? 'link gone' : 'link'} onClick={startDemo} disabled={inside}>
          No mic? Try a demo conversation
        </button>
      </div>

    </main>
  );
}

// Reads the text aloud with the browser's own voice; resolves when it has finished.
// If the browser can't speak, it waits about as long as reading would take.
function say(text) {
  return new Promise((done) => {
    const words = text.split(' ').length;
    const fallback = () => setTimeout(done, words * 380);
    // safety net: Chrome sometimes never reports the end of speech; don't get stuck in «Speaking»
    setTimeout(done, words * 600 + 3000);
    if (!('speechSynthesis' in window)) return fallback();
    const line = new SpeechSynthesisUtterance(text);
    line.lang = 'en-US';
    line.rate = 1;
    line.onend = done;
    line.onerror = fallback;
    speechSynthesis.cancel();
    speechSynthesis.speak(line);
  });
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  );
}

// the same mic, crossed out
function MicOffIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M4 4l16 16" />
    </svg>
  );
}

// ✕: stop
function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M7 7l10 10M17 7L7 17" />
    </svg>
  );
}
