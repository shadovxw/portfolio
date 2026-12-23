// Theme switch: a shockwave leaves the toggle, and every component on screen flips as the wave reaches it, switching
// off like an old TV (it squashes to a bright line) and opening again in the new theme. The background goes last:
//   to dark  = boot:       cyan ring, components flicker on, then the dark floods out from the toggle
//   to light = power down: pale ring, components open cleanly, then the old screen collapses to a line
// The hero particles are blown away from the toggle and re-form in the new ink. A click mid-switch skips to the end.
//
// It is one View Transition. Each visible [data-flip] element gets its own view-transition-name for the duration,
// so the browser hands us an old and a new picture of it, and we animate those. (Don't nest [data-flip] elements.)
// The static half (no default fades, stacking order) is under html[data-vt="theme"] in index.css.

const BURST = 240; // particles fly apart, on the live page
const SPREAD = 320; // how long the wave takes to cross the screen
const OFF = 130;
const ON = 240;
const ROOT_AT = SPREAD + OFF + 70;
const ROOT = 320;
const MAX_PIECES = 24;

// fixed UI that already has a name (see index.css) and flips along with the rest
const PINNED = ['site-nav', 'sys-monitor', 'cmdk-hint', 'scroll-ring'];
const ABOVE_HUE = new Set(['site-nav', 'cmdk-hint', 'scroll-ring']); // sit above the hue overlay
// the scroll ring is round and hidden at the top of the page: a panel behind it would show as an empty box
const BARE = new Set(['scroll-ring']);

let skip = null; // set while a switch is running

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

// The wave starts at the visible toggle (nav or mobile menu), however the switch was triggered.
const findOrigin = () => {
  for (const el of document.querySelectorAll('[data-theme-toggle]')) {
    const r = el.getBoundingClientRect();
    if (inView(r)) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return { x: innerWidth / 2, y: innerHeight / 2 };
};

// The ring itself: a real element, added inside the snapshot callback so it gets a layer above everything else.
const makeWave = (origin, far, toLight) => {
  const wave = document.createElement('div');
  wave.className = 'theme-wave';
  wave.setAttribute('aria-hidden', 'true');
  const ring = document.createElement('div');
  const color = toLight ? '255 255 255' : '34 211 238';
  Object.assign(ring.style, {
    position: 'absolute',
    left: `${origin.x - far}px`,
    top: `${origin.y - far}px`,
    width: `${far * 2}px`,
    height: `${far * 2}px`,
    borderRadius: '50%',
    background: `radial-gradient(closest-side, transparent 86%, rgb(${color} / .22) 97%, rgb(${color} / .95) 99.6%, transparent)`,
    transform: 'scale(0)',
  });
  wave.append(ring);
  return { wave, ring };
};

export const runThemeTransition = async (toLight, apply) => {
  if (skip) { skip(); return; }
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(); return; }

  const root = document.documentElement;
  const origin = findOrigin();
  const far = Math.hypot(Math.max(origin.x, innerWidth - origin.x), Math.max(origin.y, innerHeight - origin.y));
  const { wave, ring } = makeWave(origin, far, toLight);
  let pieces = [];
  const anims = [];
  let formTimer = 0;
  let transition = null;
  let skipped = false;
  let endBurst = () => {};
  skip = () => { skipped = true; endBurst(); transition?.skipTransition(); };
  // swallow the click, so it only skips and doesn't also press whatever is underneath
  const onClick = (e) => { e.preventDefault(); e.stopImmediatePropagation(); skip?.(); };
  window.addEventListener('click', onClick, true);

  try {
    const canvas = document.querySelector('.hero-particles canvas');
    if (canvas && inView(canvas.getBoundingClientRect())) {
      window.dispatchEvent(new CustomEvent('theme-burst', { detail: origin }));
      await new Promise((r) => { endBurst = r; setTimeout(r, BURST); });
    }
    root.dataset.vt = 'theme';
    if (skipped) { apply(); return; }

    root.dataset.vtTo = toLight ? 'light' : 'dark';
    pieces = collect();
    pieces.forEach((el, i) => { el.style.viewTransitionName = `flip-${i}`; });
    const all = pieces.map((el, i) => ({ name: `flip-${i}`, rect: el.getBoundingClientRect(), radius: getComputedStyle(el).borderRadius }));
    for (const name of PINNED) {
      const el = document.querySelector(`[style*="view-transition-name: ${name}"]`);
      // the monitor only exists in the dark theme; anywhere near the bottom left is right for it
      all.push({ name, rect: el?.getBoundingClientRect() ?? { left: 32, top: innerHeight * 0.8, width: 180, height: 80 } });
    }

    const oldHue = hueFilter();
    transition = document.startViewTransition(() => { apply(); document.body.append(wave); });
    // rejects when it is skipped or the browser won't animate (e.g. hidden tab); the theme still changes
    const ready = await transition.ready.then(() => true, () => false);
    if (ready && !skipped) {
      const newHue = hueFilter();
      const line = toLight ? '#ffffff' : 'rgb(34 211 238)';
      const paper = getComputedStyle(root).getPropertyValue('--color-page').trim();
      const clear = `color-mix(in srgb, ${paper} 0%, transparent)`;
      const animate = (which, name, frames, delay, duration, easing = 'linear') =>
        anims.push(root.animate(frames, { pseudoElement: `::view-transition-${which}(${name})`, delay, duration, easing, fill: 'both' }));

      // linear, so the ring is exactly where the components are flipping
      anims.push(ring.animate(
        [{ transform: 'scale(0)', opacity: 1 }, { transform: 'scale(.75)', opacity: 0.9, offset: 0.75 }, { transform: 'scale(1)', opacity: 0 }],
        { duration: SPREAD, fill: 'both' }
      ));

      for (const { name, rect, radius = '0px' } of all) {
        const flash = BARE.has(name) ? clear : line;
        const panel = BARE.has(name) ? clear : paper;
        const dist = Math.hypot(rect.left + rect.width / 2 - origin.x, rect.top + rect.height / 2 - origin.y);
        const delay = Math.min(dist / far, 1) * SPREAD;
        const thin = `scaleY(${Math.min(3 / Math.max(rect.height, 1), 1)})`;
        const hue = (f) => (ABOVE_HUE.has(name) ? 'none' : f);
        animate('old', name, [
          { transform: 'none', backgroundColor: 'transparent', filter: hue(oldHue), easing: 'cubic-bezier(.7, 0, .84, 0)' },
          { transform: thin, backgroundColor: flash, filter: 'none', offset: 0.99 },
          { transform: thin, backgroundColor: flash, filter: 'none', opacity: 0 },
        ], delay, OFF);
        // Opens on a panel of the new page colour, readable over the old background; the panel melts away once that is gone.
        const total = ROOT_AT + ROOT - delay - OFF;
        const at = (ms) => Math.min(ms / total, 1);
        animate('new', name, [
          { transform: thin, backgroundColor: flash, easing: 'cubic-bezier(.16, 1, .3, 1)' },
          { transform: 'none', backgroundColor: panel, offset: at(ON) },
          { transform: 'none', backgroundColor: panel, offset: at(total - ROOT * 0.25) },
          { transform: 'none', backgroundColor: clear },
        ], delay + OFF, total);
        // to light: clean. To dark: the picture stutters on, like a screen warming up
        animate('new', name, toLight
          ? [{ opacity: 0 }, { opacity: 1, offset: 0.01 }, { opacity: 1 }]
          : [{ opacity: 0 }, { opacity: 1, offset: 0.01 }, { opacity: 1, offset: 0.4 }, { opacity: 0.35, offset: 0.5 }, { opacity: 1, offset: 0.62 }, { opacity: 0.6, offset: 0.74 }, { opacity: 1 }],
          delay + OFF, ON);
        animate('new', name, [{ filter: hue(newHue), borderRadius: radius }, { filter: hue(newHue), borderRadius: radius }], 0, 1);
      }

      // the background last
      if (toLight) {
        const thin = 4 / innerHeight;
        animate('old', 'root', [
          { transform: 'none', filter: 'none', easing: 'cubic-bezier(.7, 0, .84, 0)' },
          { transform: `scale(1, ${thin})`, filter: 'brightness(3)', offset: 0.6, easing: 'cubic-bezier(.7, 0, .84, 0)' },
          { transform: `scale(0, ${thin})`, filter: 'brightness(4)' },
        ], ROOT_AT, ROOT);
      } else {
        const circle = (r) => ({ clipPath: `circle(${r}px at ${origin.x}px ${origin.y}px)` });
        animate('new', 'root', [circle(0), circle(far)], ROOT_AT, ROOT, 'cubic-bezier(.4, 0, .6, 1)');
      }
      formTimer = setTimeout(() => window.dispatchEvent(new Event('theme-form')), ROOT_AT + ROOT * 0.4);
    }
    await transition.finished;
  } finally {
    clearTimeout(formTimer);
    window.removeEventListener('click', onClick, true);
    window.dispatchEvent(new Event('theme-form')); // always: the particles must never stay scattered
    anims.forEach((a) => a.cancel());
    wave.remove();
    pieces.forEach((el) => el.style.removeProperty('view-transition-name'));
    delete root.dataset.vt;
    delete root.dataset.vtTo;
    skip = null;
  }
};
