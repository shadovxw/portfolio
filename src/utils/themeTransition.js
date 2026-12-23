// Theme switch: every component on screen switches off like an old TV (squashes to a bright line) and opens again
// in the new theme, top to bottom; then the background does the same, and the hero particles re-form in the new ink.
//
// It is one View Transition. Each visible [data-flip] element gets its own view-transition-name for the duration,
// so the browser hands us an old and a new picture of it, and we animate those. (Don't nest [data-flip] elements.)
// The static half (no default fades, stacking order) is under html[data-vt="theme"] in index.css.

const BURST = 420; // particles fly apart, on the live page
const SPREAD = 500; // first component to last
const OFF = 200;
const ON = 320;
const ROOT_AT = SPREAD + OFF + ON * 0.5;
const ROOT = 450;
const MAX_PIECES = 24;

// fixed UI that already has a name (see index.css) and flips along with the rest
const PINNED = ['site-nav', 'sys-monitor', 'cmdk-hint', 'scroll-ring'];
const ABOVE_HUE = new Set(['site-nav', 'cmdk-hint', 'scroll-ring']); // sit above the hue overlay

let running = false;

const inView = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;

// A separate snapshot loses its ancestors' opacity, so a half-faded piece would pop to full: leave those to the background.
const fadedByParent = (el) => {
  for (let p = el.parentElement; p; p = p.parentElement) if (Number(getComputedStyle(p).opacity) < 0.99) return true;
  return false;
};

const collect = () =>
  [...document.querySelectorAll('[data-flip]')]
    .filter((el) => inView(el.getBoundingClientRect()) && Number(getComputedStyle(el).opacity) > 0 && !fadedByParent(el))
    .slice(0, MAX_PIECES);

// The dark theme's colours come from a full-screen backdrop hue-rotate (App.jsx). Separate snapshots miss it, so re-apply it.
const hueFilter = () => {
  const el = document.querySelector('[data-hue-overlay]');
  return (el && getComputedStyle(el).backdropFilter) || 'none';
};

export const runThemeTransition = async (toLight, apply) => {
  if (running) return;
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(); return; }
  running = true;
  const root = document.documentElement;
  let pieces = [];
  let anims = [];
  let formTimer = 0;
  try {
    const canvas = document.querySelector('.hero-particles canvas');
    if (canvas && inView(canvas.getBoundingClientRect())) {
      window.dispatchEvent(new Event('theme-burst'));
      await new Promise((r) => setTimeout(r, BURST));
    }

    root.dataset.vt = 'theme';
    pieces = collect();
    pieces.forEach((el, i) => { el.style.viewTransitionName = `flip-${i}`; });
    const all = pieces.map((el, i) => ({ name: `flip-${i}`, rect: el.getBoundingClientRect(), radius: getComputedStyle(el).borderRadius }));
    for (const name of PINNED) {
      const el = document.querySelector(`[style*="view-transition-name: ${name}"]`);
      // the monitor only exists in the dark theme; anywhere near the bottom left is right for it
      all.push({ name, rect: el?.getBoundingClientRect() ?? { top: innerHeight * 0.8, height: 80 } });
    }

    // the scroll ring is round and hidden at the top of the page: a panel behind it would show as an empty box
    const bare = new Set(['scroll-ring']);

    const oldHue = hueFilter();
    const transition = document.startViewTransition(apply);
    // rejects when the browser skips the animation (e.g. hidden tab); the theme still changes
    const ready = await transition.ready.then(() => true, () => false);
    if (ready) {
      const newHue = hueFilter();
      const line = toLight ? '#ffffff' : 'rgb(34 211 238)';
      const paper = getComputedStyle(root).getPropertyValue('--color-page').trim();
      const clear = `color-mix(in srgb, ${paper} 0%, transparent)`;
      const animate = (which, name, frames, delay, duration) =>
        anims.push(root.animate(frames, { pseudoElement: `::view-transition-${which}(${name})`, delay, duration, fill: 'both' }));

      for (const { name, rect, radius = '0px' } of all) {
        const flash = bare.has(name) ? clear : line;
        const panel = bare.has(name) ? clear : paper;
        const delay = Math.min(Math.max(rect.top / innerHeight, 0), 1) * SPREAD;
        const thin = `scaleY(${Math.min(3 / Math.max(rect.height, 1), 1)})`;
        const hue = (f) => (ABOVE_HUE.has(name) ? 'none' : f);
        animate('old', name, [
          { transform: 'none', backgroundColor: 'transparent', filter: hue(oldHue), easing: 'cubic-bezier(.7, 0, .84, 0)' },
          { transform: thin, backgroundColor: flash, filter: 'none', offset: 0.99 },
          { transform: thin, backgroundColor: flash, filter: 'none', opacity: 0 },
        ], delay, OFF);
        // Opens on a panel of the new page colour, readable over the old background; the panel melts away as that flips.
        const total = ROOT_AT + ROOT - delay - OFF;
        animate('new', name, [
          { transform: thin, backgroundColor: flash, opacity: 0, offset: 0 },
          { transform: thin, backgroundColor: flash, opacity: 1, offset: 0.001, easing: 'cubic-bezier(.16, 1, .3, 1)' },
          { transform: 'none', backgroundColor: panel, offset: ON / total },
          { transform: 'none', backgroundColor: panel, offset: (ROOT_AT - delay - OFF + ROOT * 0.4) / total },
          { transform: 'none', backgroundColor: clear, offset: 1 },
        ], delay + OFF, total);
        animate('new', name, [{ filter: hue(newHue), borderRadius: radius }, { filter: hue(newHue), borderRadius: radius }], 0, 1);
      }

      // the background last: the old screen collapses to a line, then to a dot, uncovering the new one
      animate('old', 'root', [
        { transform: 'none', filter: 'none', easing: 'cubic-bezier(.7, 0, .84, 0)' },
        { transform: `scale(1, ${4 / innerHeight})`, filter: 'brightness(3)', offset: 0.6, easing: 'cubic-bezier(.7, 0, .84, 0)' },
        { transform: `scale(0, ${4 / innerHeight})`, filter: 'brightness(4)' },
      ], ROOT_AT, ROOT);
      formTimer = setTimeout(() => window.dispatchEvent(new Event('theme-form')), ROOT_AT + ROOT * 0.4);
    }
    await transition.finished;
  } finally {
    clearTimeout(formTimer);
    window.dispatchEvent(new Event('theme-form')); // always: the particles must never stay scattered
    anims.forEach((a) => a.cancel());
    pieces.forEach((el) => el.style.removeProperty('view-transition-name'));
    delete root.dataset.vt;
    running = false;
  }
};
