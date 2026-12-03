// Theme transitions (loaded on demand, the first time the theme toggle is hovered or used).
//
// One rule both ways: the current page is glass, the toggle is the impact point. The glass cracks
// outward from the hit, holds for a beat, then breaks and falls away to reveal the other theme.
//
//   ~120ms  cracks race out from the impact (nearest first), with a short white flash at the hit
//    ~60ms  pause: the glass hangs, cracked
//   ~750ms  shards fall: pieces near the hit fly off fast, pieces near the edges mostly drop;
//           each starts a little later the farther it is from the hit, tips in 3D and glints
//
// How the page gets into the shards: modern-screenshot renders the visible part of the page into a
// canvas (see capture()). The screenshot starts when the pointer reaches the toggle, so it is usually
// ready by the click; if it is slow or fails, the shards are plain tinted glass instead.
// d3-delaunay cuts the screen into Voronoi cells: tiny near the hit, large slabs farther out, and
// seeded along a few rays so long cracks run out from the centre.
//
// Every run ends by removing its overlay and calling apply() exactly once, even if something fails
// or the tab is hidden (where animation frames stop): see guard().

import { Delaunay } from 'd3-delaunay';
import { domToCanvas } from 'modern-screenshot';
import { sfx } from './sfx';

const FX_ATTR = 'data-theme-fx'; // marks our own overlay, so a capture never includes it
const CAPTURE_WAIT = 900; // ms the cracked glass may wait for a screenshot before using plain glass
const CAPTURE_MAX_AGE = 1800; // ms a hover-time screenshot stays usable
const SAFETY = 4000; // ms after which a run is force-finished

const CRACK_MS = 120;
const HOLD_MS = 60;
const RIPPLE_MS = 200; // extra start delay for the shard farthest from the hit

const rand = (a, b) => a + Math.random() * (b - a);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const viewport = () => ({ w: document.documentElement.clientWidth, h: window.innerHeight });
const isMobile = () => window.innerWidth < 768;

/* ------------------------------------------------------------------ capture */

// Google Fonts' stylesheet is cross-origin, so the screenshot can't read it from the page;
// fetch it ourselves (CORS allows that) and keep only the Latin subsets to stay quick.
let fontCss = null;
const loadFontCss = () =>
  (fontCss ??= (async () => {
    try {
      const link = document.querySelector('link[rel="stylesheet"][href*="fonts.googleapis"]');
      if (!link) return '';
      const css = await fetch(link.href).then((r) => r.text());
      return css.split('/*').filter((b) => b.startsWith(' latin */')).map((b) => `/*${b}`).join('\n');
    } catch {
      return '';
    }
  })());

const capture = async () => {
  const { w, h } = viewport();
  const y = window.scrollY;
  // Elements entirely off screen stay in the copy as empty boxes (their size is kept, so the layout
  // doesn't move) but their contents are skipped: that is most of the cost on a long page.
  const offScreen = (el) => {
    if (getComputedStyle(el).position === 'fixed') return false;
    const r = el.getBoundingClientRect();
    return r.bottom < -40 || r.top > h + 40;
  };
  const filter = (node) => {
    if (node.nodeType === 1 && node.hasAttribute(FX_ATTR)) return false;
    const parent = node.parentElement;
    return !(parent && parent !== document.body && offScreen(parent));
  };
  const canvas = await domToCanvas(document.body, {
    width: w,
    height: h,
    scale: 1,
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    style: { marginTop: `-${y}px` },
    filter,
    font: { cssText: await loadFontCss() },
  });
  return { canvas, w, h, y, at: performance.now() };
};

let pending = null; // { promise, y, at, theme }
const theme = () => document.documentElement.dataset.theme;
const isFresh = () => pending && pending.y === window.scrollY && pending.theme === theme() && performance.now() - pending.at < CAPTURE_MAX_AGE;

// Called when the pointer reaches the toggle: start the screenshot of the current page early.
export const prewarm = () => {
  loadFontCss();
  if (isFresh()) return;
  pending = { y: window.scrollY, at: performance.now(), theme: theme(), promise: capture().catch(() => null) };
};

const takeCapture = () => {
  const p = isFresh() ? pending.promise : capture().catch(() => null);
  pending = null;
  return p;
};

// The site's colour overlay (backdrop-filter: hue-rotate) is not part of a screenshot, so bake the
// same rotation into the pixels. This is the CSS hue-rotate() matrix applied by hand: a canvas
// 'filter' plus an image encode cost ~0.5s here, this costs ~20ms. Every shard draws from the result.
const toSource = (shot, hue) => {
  const src = shot.canvas;
  if (!hue) return src;
  const g = src.getContext('2d', { willReadFrequently: true });
  if (!g) return src;
  const r = (hue * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const m = [
    0.213 + c * 0.787 - s * 0.213, 0.715 - c * 0.715 - s * 0.715, 0.072 - c * 0.072 + s * 0.928,
    0.213 - c * 0.213 + s * 0.143, 0.715 + c * 0.285 + s * 0.140, 0.072 - c * 0.072 - s * 0.283,
    0.213 - c * 0.213 - s * 0.787, 0.715 - c * 0.715 + s * 0.715, 0.072 + c * 0.928 + s * 0.072,
  ];
  const img = g.getImageData(0, 0, src.width, src.height);
  const d = img.data; // Uint8ClampedArray: out-of-range values clamp on write
  for (let i = 0; i < d.length; i += 4) {
    const R = d[i], G = d[i + 1], B = d[i + 2];
    d[i] = m[0] * R + m[1] * G + m[2] * B;
    d[i + 1] = m[3] * R + m[4] * G + m[5] * B;
    d[i + 2] = m[6] * R + m[7] * G + m[8] * B;
  }
  g.putImageData(img, 0, 0);
  return src;
};

/* ------------------------------------------------------------------ geometry */

// Seeds for the Voronoi cells: packed tightly around the impact (tiny pieces there, big slabs far out),
// plus seeds along a handful of rays from the impact, which turn into long cracks running outward.
const makeCells = (w, h, ox, oy, mobile) => {
  const R = Math.hypot(w, h);
  const pts = [[ox, oy]];
  const scatter = mobile ? 34 : 60;
  for (let i = 0; i < scatter; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = R * Math.pow(Math.random(), 2.2);
    pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
  }
  const rays = mobile ? 7 : 10;
  for (let k = 0; k < rays; k++) {
    const a = (k / rays) * Math.PI * 2 + Math.random() * 0.3;
    for (let r = 40; r < R; r *= 1.6) pts.push([ox + Math.cos(a) * r + rand(-6, 6), oy + Math.sin(a) * r + rand(-6, 6)]);
  }
  for (let i = 0; i < (mobile ? 4 : 8); i++) pts.push([Math.random() * w, Math.random() * h]); // so far corners aren't one slab
  const seeds = pts.filter(([x, y]) => x > 0 && x < w && y > 0 && y < h);

  const voronoi = Delaunay.from(seeds).voronoi([0, 0, w, h]);
  const cells = [];
  const edges = new Map();
  const onBorder = (a, b) =>
    (a[0] < 0.5 && b[0] < 0.5) || (a[1] < 0.5 && b[1] < 0.5) || (a[0] > w - 0.5 && b[0] > w - 0.5) || (a[1] > h - 0.5 && b[1] > h - 0.5);
  for (let i = 0; i < seeds.length; i++) {
    const poly = voronoi.cellPolygon(i);
    if (!poly) continue;
    const ring = poly.slice(0, -1); // the last point repeats the first
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, cx = 0, cy = 0;
    ring.forEach(([x, y], j) => {
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      cx += x; cy += y;
      const b = ring[(j + 1) % ring.length];
      if (onBorder([x, y], b)) return;
      const k1 = `${Math.round(x)},${Math.round(y)}`, k2 = `${Math.round(b[0])},${Math.round(b[1])}`;
      const key = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
      if (!edges.has(key)) edges.set(key, { a: [x, y], b, d: Math.hypot((x + b[0]) / 2 - ox, (y + b[1]) / 2 - oy) });
    });
    cells.push({ ring, x0, y0, x1, y1, cx: cx / ring.length, cy: cy / ring.length });
  }
  return { cells, edges: [...edges.values()] };
};

/* ------------------------------------------------------------------ cracks */

const SVG_NS = 'http://www.w3.org/2000/svg';

// Thin cracks that catch the light unevenly: most are faint hairlines, a few glint.
// Grouped into rings by distance from the impact so they can race outward, nearest first.
const crackLayer = (edges, w, h, dark) => {
  const RINGS = 8;
  const kinds = dark
    ? [{ c: 'rgba(255,255,255,0.6)', sw: 1 }, { c: 'rgba(255,255,255,0.22)', sw: 0.8 }, { c: '#fff', sw: 1.2, f: 'drop-shadow(0 0 2px rgba(165,243,252,0.9))' }]
    : [{ c: 'rgba(15,23,42,0.42)', sw: 1 }, { c: 'rgba(15,23,42,0.15)', sw: 0.8 }, { c: 'rgba(15,23,42,0.85)', sw: 1.1 }];
  const maxD = Math.max(1, ...edges.map((e) => e.d));
  const paths = Array.from({ length: RINGS }, () => kinds.map(() => ''));
  for (const { a, b, d } of edges) {
    const r = Math.random();
    const kind = r < 0.12 ? 2 : r < 0.42 ? 1 : 0;
    const ring = Math.min(RINGS - 1, Math.floor((d / maxD) * RINGS));
    paths[ring][kind] += `M${a[0].toFixed(1)},${a[1].toFixed(1)}L${b[0].toFixed(1)},${b[1].toFixed(1)}`;
  }
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', w);
  svg.setAttribute('height', h);
  svg.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
  const rings = paths.map((ringPaths) => {
    const g = document.createElementNS(SVG_NS, 'g');
    g.style.opacity = '0';
    ringPaths.forEach((d, k) => {
      if (!d) return;
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', kinds[k].c);
      p.setAttribute('stroke-width', kinds[k].sw);
      p.setAttribute('stroke-linecap', 'round');
      if (kinds[k].f) p.style.filter = kinds[k].f;
      g.append(p);
    });
    svg.append(g);
    return g;
  });
  return { svg, rings };
};

/* ------------------------------------------------------------------ shards */

// One shard: its piece of the screenshot drawn into a canvas clipped to the cell, with a 1px light
// edge (what makes it read as glass with thickness), plus a glint layer that flashes as it tilts.
const makeShard = (cell, { source, tint, edge }) => {
  const { ring, x0, y0, x1, y1, cx, cy } = cell;
  const bx = Math.floor(x0), by = Math.floor(y0);
  const bw = Math.ceil(x1) - bx + 1, bh = Math.ceil(y1) - by + 1;
  const el = document.createElement('div');
  el.style.cssText =
    `position:absolute;left:0;top:0;width:${bw}px;height:${bh}px;transform:translate3d(${bx}px,${by}px,0);` +
    `transform-origin:${cx - bx}px ${cy - by}px;will-change:transform,opacity;`;
  const outline = (g) => {
    g.beginPath();
    ring.forEach(([px, py], i) => (i ? g.lineTo(px - bx, py - by) : g.moveTo(px - bx, py - by)));
    g.closePath();
  };
  const layer = () => {
    const c = document.createElement('canvas');
    c.width = bw;
    c.height = bh;
    c.style.cssText = 'position:absolute;left:0;top:0;';
    return c;
  };

  const glass = layer();
  const g = glass.getContext('2d');
  if (g) {
    outline(g);
    g.save();
    g.clip();
    if (source) g.drawImage(source, bx, by, bw, bh, 0, 0, bw, bh);
    else { g.fillStyle = tint; g.fillRect(0, 0, bw, bh); }
    g.lineWidth = 2; // clipped: 1px shows, on the inside of the edge
    g.strokeStyle = edge;
    g.stroke();
    g.restore();
  }

  const glint = layer();
  glint.style.opacity = '0';
  glint.style.willChange = 'opacity';
  const s = glint.getContext('2d');
  if (s) {
    const grad = s.createLinearGradient(0, 0, bw, bh);
    grad.addColorStop(0.38, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.6)');
    grad.addColorStop(0.62, 'rgba(255,255,255,0)');
    outline(s);
    s.fillStyle = grad;
    s.fill();
  }
  el.append(glass, glint);
  return { el, glint, bx, by, cx, cy };
};

// The fall. Pieces near the impact fly off fast, pieces near the edges mostly drop; each starts a
// little later the farther it is from the impact, then tips in 3D, speeds up under gravity, shrinks
// a touch and fades over the last 30% of its life. Units are px per 60fps frame, scaled by real time.
const GRAVITY = 0.6;
const fall = (shards, ox, oy, R) =>
  new Promise((resolve) => {
    let end = 0;
    for (const s of shards) {
      const dx = s.cx - ox, dy = s.cy - oy;
      const dist = Math.hypot(dx, dy) || 1;
      const near = Math.max(0, 1 - dist / (R * 0.5));
      s.delay = (dist / R) * RIPPLE_MS + rand(0, 25);
      s.life = rand(650, 850);
      s.vx = (dx / dist) * (rand(1, 2.5) + near * 9);
      s.vy = (dy / dist) * (0.5 + near * 7) - rand(1.5, 3.5) * (0.4 + near);
      s.vz = rand(-1, 5) * (0.4 + near);
      s.rx = rand(-3, 3) * (0.6 + near);
      s.ry = rand(-3, 3) * (0.6 + near);
      s.rz = rand(-1, 1) * (0.5 + near * 2.5);
      end = Math.max(end, s.delay + s.life);
    }
    const start = performance.now();
    const step = (now) => {
      const t = now - start;
      for (const s of shards) {
        if (s.done) continue;
        const lt = t - s.delay;
        if (lt <= 0) continue;
        const p = lt / s.life;
        if (p >= 1) { s.el.style.visibility = 'hidden'; s.done = true; continue; }
        const f = lt / 16.667;
        const x = s.bx + s.vx * f;
        const y = s.by + s.vy * f + 0.5 * GRAVITY * f * f;
        const rx = s.rx * f, ry = s.ry * f;
        s.el.style.transform =
          `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${(s.vz * f).toFixed(1)}px) ` +
          `rotateX(${rx.toFixed(1)}deg) rotateY(${ry.toFixed(1)}deg) rotateZ(${(s.rz * f).toFixed(1)}deg) scale(${(1 - 0.15 * p).toFixed(3)})`;
        s.el.style.opacity = p < 0.7 ? '1' : (1 - (p - 0.7) / 0.3).toFixed(3);
        s.glint.style.opacity = (Math.pow(Math.abs(Math.sin(((rx + ry) * Math.PI) / 120)), 4) * 0.7).toFixed(3);
      }
      if (t < end) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });

/* ------------------------------------------------------------------ overlay */

const makeRoot = () => {
  const { w, h } = viewport();
  const root = document.createElement('div');
  root.setAttribute(FX_ATTR, '');
  root.setAttribute('aria-hidden', 'true');
  // above everything (nav, cursor, modals); it also swallows clicks while the transition runs
  root.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;z-index:2147483000;overflow:hidden;perspective:900px;`;
  document.body.append(root);
  return root;
};

// Run `body` with a hard stop: whatever happens, the overlay goes, Lenis scrolls again,
// and apply() has run exactly once.
const guard = async (apply, body) => {
  let applied = false;
  const applyOnce = () => { if (!applied) { applied = true; apply(); } };
  const roots = [];
  window.__lenis?.stop();
  try {
    if (document.hidden) { applyOnce(); return; } // no animation frames in a hidden tab
    await Promise.race([body(applyOnce, roots), wait(SAFETY)]);
  } finally {
    applyOnce();
    roots.forEach((r) => r.remove());
    window.__lenis?.start();
  }
};

/* ------------------------------------------------------------------ the shatter */

// `hue`: the colour rotation the site's overlay applies on top of this page (cyberpunk only).
export const shatter = ({ x, y, apply, hue = 0 }) =>
  guard(apply, async (applyOnce, roots) => {
    const { w, h } = viewport();
    const R = Math.hypot(w, h);
    const dark = theme() !== 'light'; // the page that breaks
    const shotPromise = takeCapture();
    const root = makeRoot();
    roots.push(root);
    const t0 = performance.now();

    // 1. impact: a short flash, and the cracks race outward from it
    const { cells, edges } = makeCells(w, h, x, y, isMobile());
    const { svg, rings } = crackLayer(edges, w, h, dark);
    root.append(svg);
    rings.forEach((g, i) =>
      g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 24, delay: (i / rings.length) * CRACK_MS, fill: 'forwards' }));
    const flash = document.createElement('div');
    flash.style.cssText =
      `position:absolute;left:${x - 90}px;top:${y - 90}px;width:180px;height:180px;border-radius:50%;pointer-events:none;` +
      'background:radial-gradient(circle, rgba(255,255,255,0.95), rgba(255,255,255,0.35) 30%, transparent 65%);';
    root.append(flash);
    flash.animate([{ opacity: 1, transform: 'scale(0.4)' }, { opacity: 0, transform: 'scale(1.3)' }], { duration: 140, easing: 'ease-out', fill: 'forwards' });
    sfx.synth('shatter');

    // 2. the glass: the screenshot cut into shards, laid exactly over the page, which switches theme beneath
    const shot = await Promise.race([shotPromise, wait(CAPTURE_WAIT).then(() => null)]);
    const source = shot && shot.w === w && shot.h === h && shot.y === window.scrollY ? toSource(shot, hue) : null;
    const opts = {
      source,
      tint: dark ? 'rgba(11,10,13,0.94)' : 'rgba(250,250,249,0.94)',
      edge: dark ? 'rgba(255,255,255,0.3)' : 'rgba(15,23,42,0.2)',
    };
    const layer = document.createElement('div');
    layer.style.cssText = 'position:absolute;inset:0;transform-style:preserve-3d;';
    const shards = cells.map((cell) => {
      const s = makeShard(cell, opts);
      layer.append(s.el);
      return s;
    });
    root.insertBefore(layer, svg);
    await nextFrame();
    applyOnce();
    await nextFrame();

    // 3. the beat where the cracked glass hangs, then it breaks and falls
    await wait(Math.max(0, CRACK_MS + HOLD_MS - (performance.now() - t0)));
    svg.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' });
    await fall(shards, x, y, R);
  });
