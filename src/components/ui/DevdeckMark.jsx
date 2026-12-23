import React, { useId } from 'react';

// devdeck's logo mark as its sidebar shows it in the default theme: cyan-blue running to red (the purple in the repo's
// brand/ files belongs to the older Cyber theme). Shades mixed as in web/src/design/tokens.css. Drawn inline so the prompt can follow
// the theme and its cursor can blink (story-caret in index.css, still for reduced motion).
// The dark theme's full-screen hue-rotate(90deg) (App.jsx) would shift the brand colours, so the mark is turned back first.
const RIBBON = 'M12 0H195Q215 0 229 15L298 90Q320 115 320 165C320 250 260 320 185 320H12L92 244H185C250 244 280 190 270 173L175 76H92Z';

const DevdeckMark = ({ className = '' }) => {
  const id = useId();
  return (
    <svg viewBox="-8 -8 336 336" className={`[filter:hue-rotate(-90deg)] light:[filter:none] ${className}`}>
      <defs>
        <linearGradient id={`${id}stem`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#205059" /><stop offset=".42" stopColor="#22d3ee" /><stop offset="1" stopColor="#22d3ee" />
        </linearGradient>
        <linearGradient id={`${id}upper`} x1="12" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#22d3ee" /><stop offset=".45" stopColor="#22d3ee" /><stop offset="1" stopColor="#ce8b94" />
        </linearGradient>
        <linearGradient id={`${id}lower`} x1="12" y1="0" x2="320" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#ce8b94" /><stop offset=".45" stopColor="#f43f5e" /><stop offset=".72" stopColor="#f43f5e" />
          <stop offset=".88" stopColor="#742730" /><stop offset="1" stopColor="#742730" />
        </linearGradient>
        <clipPath id={`${id}clip`}><path d={RIBBON} /></clipPath>
      </defs>
      <path d="M0 8L80 84V236L0 312Z" fill={`url(#${id}stem)`} />
      <path d={RIBBON} fill={`url(#${id}upper)`} />
      <g clipPath={`url(#${id}clip)`}>
        <path d="M0 212L262 168L320 138H340V340H0Z" fill={`url(#${id}lower)`} />
        <path d="M262 168L320 138" stroke="#fff" strokeOpacity=".28" strokeWidth="2" />
      </g>
      <path d="M118 128L152 160L118 192" fill="none" strokeWidth="17" strokeLinecap="square" className="stroke-[#d7f4fb] light:stroke-[#0b0f12]" />
      <rect x="166" y="186" width="54" height="16" rx="2" className="story-caret fill-[#f43f5e] light:fill-[#0b0f12]" />
    </svg>
  );
};

export default DevdeckMark;
