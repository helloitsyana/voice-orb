import { useEffect, useRef, useState } from 'react';
import Orb from './Orb';
import { openMic, fakeVoice } from './voice';

export default function App() {
  const source = useRef(null);          // the sound the orb listens to (mic, demo or nothing)
  const [mode, setMode] = useState('idle'); // idle · mic · demo
  const [error, setError] = useState('');
  const [seconds, setSeconds] = useState(0);

  // the timer in the pill counts while something is playing
  useEffect(() => {
    if (mode === 'idle') return;
    setSeconds(0);
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [mode]);

  async function talk() {
    setError('');
    try {
      source.current = await openMic();
      setMode('mic');
    } catch {
      setError('The microphone is blocked. Allow it in the browser, or play the demo voice.');
    }
  }

  function demo() {
    setError('');
    source.current = fakeVoice();
    setMode('demo');
  }

  function stop() {
    source.current?.close();
    source.current = null;
    setMode('idle');
  }

  const status = { idle: 'Tap the mic and say something', mic: 'Listening…', demo: 'Playing a demo voice' }[mode];
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <main>
      <Orb source={source} />

      <div className="controls">
        <p className={mode === 'mic' ? 'status shimmer' : 'status'} aria-live="polite">{error || status}</p>

        {/* a field on the left, a separate round button on the right */}
        <div className="bar">
          {mode === 'idle' ? (
            // the whole field is clickable too; screen readers hear only the round button
            <div className="pill field" onClick={talk} aria-hidden>
              Talk to the orb
            </div>
          ) : (
            <div className="pill field">
              <span className="rec" aria-hidden />
              <span className="time">{time}</span>
            </div>
          )}

          {mode === 'idle' ? (
            <button className="pill round" onClick={talk} aria-label="Start talking">
              <MicIcon />
            </button>
          ) : (
            <button className="pill round stop" onClick={stop} aria-label="Stop">
              <span />
            </button>
          )}
        </div>

        <button className={mode === 'idle' ? 'link' : 'link gone'} onClick={demo} tabIndex={mode === 'idle' ? 0 : -1}>
          No mic? Play a demo voice
        </button>
      </div>

      <footer>Voice Orb · dots that listen</footer>
    </main>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
    </svg>
  );
}
