import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion as Motion } from 'framer-motion';
import { useSystem } from '../../hooks/useSystem';

const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

// How many characters ahead of the resolved text may show scramble noise.
// Everything beyond the window stays blank, so junk never fills the line.
const SCRAMBLE_WINDOW = 3;

// Light theme: the same phrases, swapped with a soft fade-and-slide instead of the scramble.
const CalmHeadline = ({ phrases, interval = 3200, className }) => {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % phrases.length), interval);
    return () => clearInterval(id);
  }, [phrases.length, interval]);
  return (
    <span className={`${className} relative block`}>
      <AnimatePresence mode="wait" initial={false}>
        <Motion.span
          key={index}
          className="block"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        >
          {phrases[index]}
        </Motion.span>
      </AnimatePresence>
    </span>
  );
};

const FlickeringHeadline = (props) => {
  const { isLight } = useSystem();
  return isLight ? <CalmHeadline phrases={props.phrases} className={props.className} /> : <ScrambleHeadline {...props} />;
};

const ScrambleHeadline = ({
  phrases,
  switchInterval = 2800,   // ⬅ slower phrase switching
  scrambleSpeed = 1,      // ⬅ slower scrambling
  settlePause = 800,       // ⬅ pause after text resolves
  className
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [displayText, setDisplayText] = useState(phrases[0]);
  const scrambleInterval = useRef(null);
  const timeoutRef = useRef(null);

  const scrambleToText = (text) => {
    let iteration = 0;
    clearInterval(scrambleInterval.current);

    scrambleInterval.current = setInterval(() => {
      setDisplayText(
        text
          .split("")
          .map((_, index) => {
            if (index < iteration) return text[index];
            if (text[index] === " " || index >= iteration + SCRAMBLE_WINDOW) return " ";
            return characters[Math.floor(Math.random() * characters.length)];
          })
          .join("")
      );

      if (iteration >= text.length) {
        clearInterval(scrambleInterval.current);

        // ⬇ pause once text fully settles
        timeoutRef.current = setTimeout(() => {
          setCurrentIndex((prev) => (prev + 1) % phrases.length);
        }, settlePause);
      }

      iteration += 1 / 4; // ⬅ slower reveal
    }, scrambleSpeed);
  };

  useEffect(() => {
    scrambleToText(phrases[currentIndex]);

    return () => {
      clearInterval(scrambleInterval.current);
      clearTimeout(timeoutRef.current);
    };
  }, [currentIndex]);

  // whitespace-pre keeps the blank tail in place, so the line never reflows mid-scramble
  return <span className={`${className} md:whitespace-pre`}>{displayText}</span>;
};

export default FlickeringHeadline;
