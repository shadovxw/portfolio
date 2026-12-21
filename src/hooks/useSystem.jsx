import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { sfx } from '../utils/sfx';
import { THEME_TOGGLE } from '../utils/features';

const SystemContext = createContext();


// Theme: 'cyber' (default) or 'light'. The inline script in index.html sets <html data-theme>
// before the first paint; we start from that so React and the page always agree.
const THEME_KEY = 'theme';
const THEME_COLORS = { cyber: '#000000', light: '#fafaf9' };
const readTheme = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'cyber');
// While the toggle is hidden, nobody should get stuck in a light theme saved earlier: go back to cyberpunk.
if (!THEME_TOGGLE && readTheme() === 'light') {
  document.documentElement.dataset.theme = 'cyber';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS.cyber);
  try { localStorage.removeItem(THEME_KEY); } catch { /* storage blocked */ }
}

export const SystemProvider = ({ children }) => {
  const [matrixMode, setMatrixMode] = useState(false);
  const [theme, setThemeState] = useState(readTheme);

  // One place that changes the theme; the transitions below wrap it.
  const setTheme = useCallback((next) => {
    const value = next === 'light' ? 'light' : 'cyber';
    document.documentElement.dataset.theme = value;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[value]);
    try { localStorage.setItem(THEME_KEY, value); } catch { /* storage blocked: theme just won't persist */ }
    if (value === 'light') setMatrixMode(false); // matrix mode is a cyberpunk-only effect
    setThemeState(value);
  }, []);

  // A calm crossfade through the View Transitions API
  // (see html[data-vt="theme"] in index.css). flushSync renders the new theme inside the snapshot callback.
  const crossfadeTo = useCallback((next) => {
    if (!document.startViewTransition) { setTheme(next); return; }
    const root = document.documentElement;
    root.dataset.vt = 'theme';
    const transition = document.startViewTransition(() => flushSync(() => setTheme(next)));
    const clear = () => delete root.dataset.vt;
    transition.ready.catch(() => {}); // rejects when the browser skips it (e.g. hidden tab); the theme still changes
    transition.finished.then(clear, clear);
  }, [setTheme]);

  // The toggle: a calm crossfade between the two themes (see html[data-vt="theme"] in index.css).
  const toggleTheme = useCallback(() => {
    crossfadeTo(readTheme() === 'light' ? 'cyber' : 'light');
  }, [crossfadeTo]);

  // Audio: see utils/sfx.js (loads after the first click/key, respects the mute toggle)
  const [muted, setMuted] = useState(sfx.muted);
  useEffect(() => sfx.subscribe(setMuted), []);
  const playHover = useCallback(() => sfx.play('hover'), []);
  const playClick = useCallback(() => sfx.play('click'), []);
  const toggleSound = useCallback(() => sfx.toggle(), []);

  useEffect(() => {
    let buffer = "";

    const handleKeyDown = (e) => {
      // Add key to buffer and keep last 6 chars
      buffer = (buffer + e.key).slice(-6).toLowerCase();
      
      // console.log("Typing Buffer:", buffer); 

      // Type "light" or "dark" anywhere (not while typing in a field) to switch theme. Dark is the default.
      const t = e.target;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const want = buffer.endsWith('light') ? 'light' : buffer.endsWith('dark') ? 'cyber' : null;
        if (want) {
          buffer = "";
          if (readTheme() !== want) crossfadeTo(want);
          return;
        }
      }

      if (buffer === "matrix") {
          if (readTheme() === 'light') { buffer = ""; return; } // cyberpunk-only easter egg
          console.log("MATRIX MODE ACTIVATED");
          setMatrixMode(prev => !prev);
          // Optional: Reset buffer so it doesn't toggle immediately again if you type 'x'
          buffer = ""; 
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [crossfadeTo]);

  return (
    <SystemContext.Provider value={{ matrixMode, setMatrixMode, playHover, playClick, muted, toggleSound, theme, setTheme, toggleTheme, isLight: theme === 'light' }}>
      {children}
    </SystemContext.Provider>
  );
};

export const useSystem = () => {
    const context = useContext(SystemContext);
    if (!context) {
        throw new Error('useSystem must be used within a SystemProvider');
    }
    return context;
};