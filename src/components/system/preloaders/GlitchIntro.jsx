import React, { useEffect, useState } from 'react';
import IntroShell from './IntroShell';
import useBootProgress from './useBootProgress';

// Same words, font and weight as the hero's name, so the intro reads as the first frame of the site.
const NAME = 'Vrishank Warrier';
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

const hex = (bytes) =>
  Array.from({ length: bytes }, () =>
    Math.floor(Math.random() * 256).toString(16).padStart(2, '0'),
  ).join('');

// Labels use the hero's SYSTEM_STATUS style: mono, 10px, uppercase, wide tracking, greys.
const LABEL = 'font-mono text-[10px] uppercase tracking-widest';

// The name scrambles and settles letter by letter as the page really loads (violet and white only),
// a 1px line fills underneath, then the panel fades out while the hero builds itself behind it.
const GlitchIntro = ({ onComplete }) => {
  const { progress, complete: loaded, tasks } = useBootProgress(1100);
  const [skipped, setSkipped] = useState(false);
  const complete = loaded || skipped;
  const randomLetters = () => Array.from(NAME, () => CHARS[Math.floor(Math.random() * CHARS.length)]);
  const [noise, setNoise] = useState(randomLetters);
  const [session] = useState(() => hex(3).toUpperCase());

  // new scramble letters ~16x/s (also keeps the clock moving); stops once settled
  useEffect(() => {
    if (complete) return undefined;
    const id = setInterval(() => setNoise(randomLetters()), 60);
    return () => clearInterval(id);
  }, [complete]);

  // any click or key press skips the intro
  useEffect(() => {
    const skip = () => setSkipped(true);
    window.addEventListener('keydown', skip);
    window.addEventListener('pointerdown', skip);
    return () => {
      window.removeEventListener('keydown', skip);
      window.removeEventListener('pointerdown', skip);
    };
  }, []);

  const revealed = complete ? NAME.length : Math.floor((progress / 100) * NAME.length);
  const display = NAME.split('').map((c, i) =>
    i < revealed || c === ' ' ? c : noise[i],
  );

  const current = tasks.find((t) => t.ms === undefined);
  const status = complete ? 'Ready' : current ? current.label : 'Finalizing';
  const clock = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' });

  return (
    <IntroShell complete={complete} onComplete={onComplete} holdMs={skipped ? 0 : 350}>
      <div className="relative h-full w-full overflow-hidden">
        {/* top bar: the logo sits where the nav logo will be */}
        <div className="absolute top-8 inset-x-8 md:inset-x-10 flex items-center justify-between">
          <span className="font-sans font-black tracking-tighter text-fg text-2xl leading-none">
            vw<span className="text-fuchsia-400">.</span>
          </span>
          <span className={`${LABEL} hidden sm:inline text-gray-500`}>session::0x{session}</span>
          <span className={`${LABEL} tabular-nums text-gray-400`}>
            <span className="text-gray-600">IST</span> {clock}
          </span>
        </div>

        {/* centre: the name, then a hairline progress bar */}
        <div className="h-full flex flex-col items-center justify-center px-6">
          <h1
            className={`font-sans font-black tracking-tighter leading-[0.95] text-fg text-5xl md:text-7xl xl:text-8xl whitespace-nowrap transition-[transform,opacity,filter] duration-500 ease-out ${complete ? 'scale-[1.04]' : ''}`}
            aria-label={`${NAME}.`}
          >
            {display.map((c, i) => (
              <span
                key={i}
                aria-hidden="true"
                // unsettled letters are dimmer and carry a faint violet ghost; settled ones are plain white
                className={i < revealed || c === ' ' ? '' : 'text-fg/20 [text-shadow:1px_0_0_rgb(232_121_249/0.35)]'}
              >
                {c}
              </span>
            ))}
            <span className={`text-fuchsia-400 transition-opacity duration-300 ${complete ? 'opacity-100' : 'opacity-0'}`}>.</span>
          </h1>

          <div className="mt-10 w-64 md:w-96">
            <div className="h-px w-full bg-fg/10 overflow-hidden">
              <div
                className="h-full bg-fuchsia-400 transition-[width] duration-200 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className={`${LABEL} mt-3 flex justify-between`}>
              <span className={complete ? 'text-fg/80' : 'text-gray-500'}>{status}</span>
              <span className="tabular-nums text-fuchsia-400">{progress}%</span>
            </div>
          </div>

          {/* teaser for the swarm rebuild that follows (it only runs on desktop-sized screens) */}
          <p className={`${LABEL} hidden md:block mt-12 text-center leading-relaxed text-fg/50 animate-[fadeIn_1.2s_0.3s_ease-out_both]`}>
            Stay a few seconds
            <br />
            and watch this website build itself<span className="animate-pulse text-fuchsia-400">_</span>
          </p>
        </div>

        <div className={`${LABEL} absolute bottom-8 right-8 md:right-10 text-gray-600`}>shadovxw // v.2</div>
      </div>
    </IntroShell>
  );
};

export default GlitchIntro;
