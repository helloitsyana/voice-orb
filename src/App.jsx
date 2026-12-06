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

  const active = mode !== 'idle';
  // one or two words: they live in the middle of the sphere
  const status = { idle: 'Tap the mic', mic: 'Listening', demo: 'Speaking' }[mode];
  const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return (
    <main>
      {/* the stage: the sphere and the status written in its middle */}
      <div className="stage">
        <Orb source={source} />
        {/* key: a new word is a new element, so it fades in again on every change */}
        <p key={mode} className={mode === 'mic' ? 'status shimmer' : 'status'} aria-live="polite">{status}</p>
      </div>

      <div className="controls">
        {error && <p className="error" role="alert">{error}</p>}

        {/* one glass button: a circle when idle, it stretches into a pill while listening */}
        <div className={active ? 'voice open' : 'voice'}>
          <span className="recording" aria-hidden={!active}>
            <span className="rec" />
            <span className="time">{time}</span>
          </span>
          <button className="round" onClick={active ? stop : talk} aria-label={active ? 'Stop' : 'Start talking'}>
            {active ? <span className="stop" /> : <MicIcon />}
          </button>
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
