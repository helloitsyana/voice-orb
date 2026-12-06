import { useEffect, useRef, useState } from 'react';
import Orb from './Orb';
import { openMic, fakeVoice } from './voice';

// Knobs
const THINK_MS = 1800;      // how long the assistant «thinks» before it answers
const SPEECH_LEVEL = 0.08;  // how loud counts as speech (0…1); raise it in a noisy room
const PAUSE_MS = 1200;      // this much quiet after you spoke = you're done, the assistant answers
const GIVE_UP_MS = 6000;    // if you say nothing for this long, the conversation closes by itself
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

// A conversation is a mode, like a call:
// idle → [listening → thinking → speaking] → listening again … until ✕ or a long silence → idle
export default function App() {
  const source = useRef(null);   // the sound the orb follows: your mic, a pretend voice or nothing
  const timer = useRef(null);    // the pending «next step», so it can be cancelled
  const turn = useRef(0);        // counts turns, so a late answer from an old turn is ignored
  const answers = useRef(0);     // which reply comes next
  const demo = useRef(0);        // demo: how many lines the pretend user still has (0 = not a demo)
  const isDemo = useRef(false);
  const [mode, setMode] = useState('idle');
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(0);
  const inCall = mode !== 'idle';

  // the time in the pill counts for the whole conversation
  useEffect(() => {
    if (!inCall) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [inCall]);

  // Enter the conversation (the mic button, or the demo link)
  function start(withDemo) {
    isDemo.current = withDemo;
    demo.current = withDemo ? DEMO_LINES : 0;
    setSeconds(0);
    listen();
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
      setMode('idle');
      return;
    }
    if (id !== turn.current) return;
    setMode('listening');
  }

  // While listening: notice when you start talking, and when you've finished.
  // Nobody presses «send» in a conversation: a pause is the signal.
  useEffect(() => {
    if (mode !== 'listening') return;
    let start, spoke = false, lastLoud, raf;
    function check(now) {
      start ??= now; // the first frame marks when listening began
      const bands = source.current?.read() ?? [];
      const loudness = bands.reduce((a, b) => a + b, 0) / (bands.length || 1);
      if (loudness > SPEECH_LEVEL) { spoke = true; lastLoud = now; }
      if (spoke && now - lastLoud > PAUSE_MS) return think();   // you spoke, then paused
      if (!spoke && now - start > GIVE_UP_MS) return end();     // you said nothing: close the conversation
      raf = requestAnimationFrame(check);
    }
    raf = requestAnimationFrame(check);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  // 2. Thinking: the mic is off, the orb waits for the «answer»
  function think() {
    clearTimeout(timer.current);
    source.current?.close();
    source.current = null;
    setReply('');
    setMode('thinking');
    timer.current = setTimeout(speak, THINK_MS);
  }

  // 3. Speaking: the browser reads the answer aloud, the orb moves with a pretend voice.
  // When it's done, it listens to you again: the conversation goes on.
  function speak() {
    const id = turn.current;
    const text = REPLIES[answers.current++ % REPLIES.length];
    setReply(text);
    source.current = fakeVoice();
    setMode('speaking');
    say(text).then(() => {
      if (id !== turn.current) return; // the conversation was closed meanwhile
      source.current?.close();
      source.current = null;
      listen();
    });
  }

  // ✕ leave the conversation, from any state
  function end() {
    turn.current++;
    clearTimeout(timer.current);
    window.speechSynthesis?.cancel(); // stop talking mid-sentence
    source.current?.close();
    source.current = null;
    setReply('');
    setMode('idle');
  }

  // one word: it lives in the middle of the sphere
  const status = { idle: 'Tap the mic', listening: 'Listening', thinking: 'Thinking', speaking: 'Speaking' }[mode];
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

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
          {/* the mic circle; in a conversation it stretches into a pill that only shows what's going on */}
          <div className={inCall ? 'voice open' : 'voice'}>
            <span className="recording" aria-hidden={!inCall}>
              {/* red while it listens to you, grey while it thinks or speaks */}
              <span className={mode === 'listening' ? 'rec' : 'rec off'} />
              <span className="time">{time}</span>
            </span>
            <button className="round" onClick={() => start(false)} aria-label="Start a conversation"
              tabIndex={inCall ? -1 : 0} aria-hidden={inCall}>
              <MicIcon />
            </button>
          </div>

          {/* ✕ sits outside the pill: it doesn't act inside the conversation, it takes you out of it */}
          <button className={inCall ? 'close' : 'close gone'} onClick={end} aria-label="End the conversation"
            tabIndex={inCall ? 0 : -1}>
            <CloseIcon />
          </button>
        </div>

        <button className={inCall ? 'link gone' : 'link'} onClick={() => start(true)} tabIndex={inCall ? -1 : 0}>
          No mic? Try a demo conversation
        </button>
      </div>

      <footer>Voice Orb · a voice assistant made of dust</footer>
    </main>
  );
}

// Reads the text aloud with the browser's own voice; resolves when it has finished.
// If the browser can't speak, it waits about as long as reading would take.
function say(text) {
  return new Promise((done) => {
    const fallback = () => setTimeout(done, text.split(' ').length * 380);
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
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  );
}

// ✕: leave
function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M7 7l10 10M17 7L7 17" />
    </svg>
  );
}
