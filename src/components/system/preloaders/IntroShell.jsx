import React, { useEffect, useRef, useState } from 'react';

// Shared frame: a full-screen panel in the page colour that fades away once `complete` is true,
// while the hero builds itself behind it (the particle portrait waits for 'intro-leaving' to assemble).
const FADE_MS = 550;

const IntroShell = ({ complete, onComplete, holdMs = 300, children }) => {
  const [leaving, setLeaving] = useState(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  });

  useEffect(() => {
    if (!complete) return;
    const lift = setTimeout(() => {
      setLeaving(true);
      // the swarm rebuild's intro mode and the particle portrait start here
      window.dispatchEvent(new CustomEvent('intro-leaving'));
    }, holdMs);
    const done = setTimeout(() => onCompleteRef.current(), holdMs + FADE_MS + 100);
    return () => {
      clearTimeout(lift);
      clearTimeout(done);
    };
  }, [complete, holdMs]);

  return (
    <div
      data-swarm-skip
      data-intro-shell
      style={{ transitionDuration: `${FADE_MS}ms` }}
      className={`fixed inset-0 z-[250] bg-page text-fg font-mono transition-[opacity,filter] ease-out ${leaving ? 'opacity-0 blur-sm pointer-events-none' : 'opacity-100'}`}
    >
      <div className="relative h-full w-full">{children}</div>
    </div>
  );
};

export default IntroShell;
