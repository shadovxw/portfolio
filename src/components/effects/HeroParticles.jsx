import React, { Component, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import heroUrl from '../../assets/hero.webp';
import cutoutUrl from '../../assets/hero-portrait-cutout.webp';

// The hero painting as a particle field: the portrait is a dense cloud sampled from a clean cut-out of the figure,
// the rest of the canvas is sparse dust sampled from the painting. Points scatter in and assemble on load, breathe
// while idle, and the cursor pushes nearby points away. Orthographic camera, so 1 world unit = 1 CSS pixel and the
// cloud covers the hero exactly like the <img> (object-cover) it replaces.

const GRID_W = 1000; // dust samples across the painting (the source is 1000px wide)
const PORTRAIT_W = 820; // portrait samples across the cut-out's width (denser than the painting grid)
const FLOATERS = 2600; // extra dust not tied to the painting
// where the cut-out sits on the painting, as fractions of the painting (it was cropped at 370,70 590x488 of 1000x558)
const CROP = { x: 370 / 1000, y: 70 / 558, w: 590 / 1000, h: 488 / 558 };

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });

const readPixels = (img, w, h, x = 0, y = 0, dw = w, dh = h, blur = 0) => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  if (blur) ctx.filter = `blur(${blur}px)`;
  ctx.drawImage(img, x, y, dw, dh);
  return ctx.getImageData(0, 0, w, h).data;
};

const lumaOf = (px, n) => {
  const L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
  return L;
};

// local contrast: strokes, strands, the glasses frame
const edgeFn = (L, w, h) => (cx, cy) => {
  const xl = Math.max(cx - 1, 0), xr = Math.min(cx + 1, w - 1), yu = Math.max(cy - 1, 0), yd = Math.min(cy + 1, h - 1);
  return Math.min(Math.hypot(L[cy * w + xr] - L[cy * w + xl], L[yd * w + cx] - L[yu * w + cx]) * 3, 1);
};

// Turn the images into typed arrays. Points sit where the picture has "tone" (bright on the dark theme, dark on
// the light theme), plus extra on edges, so detail survives.
const buildData = (painting, cutout, light) => {
  const home = [];
  const scatter = [];
  const data = []; // tone, seed, kind (0 portrait, 1 dust), size factor
  const push = (x, y, tone, kind, size) => {
    home.push(x, y, 0);
    const a = Math.random() * Math.PI * 2;
    const r = 250 + Math.random() * 650;
    scatter.push(Math.cos(a) * r * 1.5, Math.sin(a) * r * 0.9 - 160, 0);
    data.push(tone, Math.random(), kind, size);
  };

  // --- portrait, from the cut-out
  const PW = PORTRAIT_W;
  const PH = Math.round((PW * cutout.height) / cutout.width);
  const cp = readPixels(cutout, PW, PH);
  const CL = lumaOf(cp, PW * PH);
  const cEdge = edgeFn(CL, PW, PH);
  for (let cy = 0; cy < PH; cy++) {
    for (let cx = 0; cx < PW; cx++) {
      const al = cp[(cy * PW + cx) * 4 + 3] / 255;
      if (al < 0.35) continue;
      // dark theme: light on black (points where the painting is bright). Light theme: ink on paper (points where it
      // is dark). The cut-out has no background, so inverting can't flood the silhouette with ink.
      const tone = light ? 1 - CL[cy * PW + cx] : CL[cy * PW + cx];
      const edge = cEdge(cx, cy);
      const pr = Math.min(Math.pow(Math.min(Math.max((tone - 0.1) / 0.6, 0), 1), 0.8) * 0.85 + edge * 0.45, 1) * Math.min((al - 0.35) / 0.4, 1);
      if (Math.random() >= pr) continue;
      const x = CROP.x + ((cx + Math.random()) / PW) * CROP.w - 0.5;
      const y = 0.5 - (CROP.y + ((cy + Math.random()) / PH) * CROP.h);
      push(x, y, tone, 0, 0.85);
      if (tone > 0.6 && Math.random() < 0.25) push(x + (Math.random() - 0.5) * (CROP.w / PW), y + (Math.random() - 0.5) * (CROP.h / PH), tone, 0, 0.75);
    }
  }

  // --- dust, from the painting, outside the figure (the cut-out's alpha, blurred, is the mask)
  const GW = GRID_W;
  const GH = Math.round((GRID_W * painting.height) / painting.width);
  const px = readPixels(painting, GW, GH);
  const mask = readPixels(cutout, GW, GH, CROP.x * GW, CROP.y * GH, CROP.w * GW, CROP.h * GH, Math.round(GW * 0.008));
  const L = lumaOf(px, GW * GH);
  const edge = edgeFn(L, GW, GH);
  for (let cy = 0; cy < GH; cy++) {
    for (let cx = 0; cx < GW; cx++) {
      const m = mask[(cy * GW + cx) * 4 + 3] / 255;
      if (m > 0.3) continue;
      const tone = L[cy * GW + cx];
      if (Math.random() < (tone + edge(cx, cy) * 0.6) * (light ? 0.03 : 0.045) * (1 - (m / 0.3) * 0.7)) {
        push((cx + Math.random()) / GW - 0.5, 0.5 - (cy + Math.random()) / GH, tone, 1, 1);
      }
    }
  }
  for (let i = 0; i < FLOATERS; i++) push(Math.random() - 0.5, Math.random() - 0.5, 0.3, 1, 1);

  return {
    home: new Float32Array(home),
    scatter: new Float32Array(scatter),
    data: new Float32Array(data),
    aspect: painting.width / painting.height,
    count: data.length / 4,
  };
};

// point data per theme; the source images never change, so it is built once per theme
const cache = {};
const pointsFor = ({ painting, cutout }, light) =>
  (cache[light ? 'light' : 'dark'] ??= buildData(painting, cutout, light));

const VERTEX = /* glsl */ `
  attribute vec3 aScatter;
  attribute vec4 aData;   // x: tone, y: seed, z: kind (0 portrait, 1 dust), w: size
  uniform float uTime;
  uniform float uForm;
  uniform vec2 uPlane;    // painting size in px (cover-fitted)
  uniform vec2 uMouse;
  uniform float uMouseOn;
  uniform float uDpr;
  uniform float uSizeScale;
  uniform vec2 uWave;     // theme switch: where the shockwave starts
  uniform float uWaveOn;
  uniform float uWaveIn;  // 0: flying apart (nearest go first), 1: coming back
  varying float vAlpha;
  varying float vKind;
  varying float vTone;

  void main() {
    float seed = aData.y;
    float dust = aData.z;
    vec2 home = position.xy * uPlane;

    // assembly: staggered, so the cloud pours in rather than snapping
    // (on a theme switch the order follows the distance from the toggle, and points are thrown straight away from it)
    vec2 away = home - uWave;
    float reach = clamp(length(away) / length(uPlane), 0.0, 1.0);
    float order = mix(seed, clamp(mix(1.0 - reach, reach, uWaveIn) + (seed - 0.5) * 0.25, 0.0, 1.0), uWaveOn);
    float f = smoothstep(0.0, 1.0, clamp(uForm * 1.7 - order * 0.7, 0.0, 1.0));
    vec2 thrown = away / max(length(away), 0.001) * (260.0 + seed * 620.0);
    vec2 p = mix(home + mix(aScatter.xy, thrown, uWaveOn), home, f);

    // idle: portrait points breathe a little, dust drifts in slow loops
    vec2 breathe = vec2(sin(uTime * 0.9 + seed * 40.0), cos(uTime * 0.8 + seed * 31.0)) * 1.4;
    vec2 drift = vec2(sin(uTime * 0.13 + seed * 50.0) * 30.0, cos(uTime * 0.11 + seed * 37.0) * 22.0 + sin(uTime * 0.2 + seed * 11.0) * 8.0);
    p += mix(breathe, drift, dust) * f;

    // cursor: push nearby points outward (and sideways a touch), eased by uMouseOn
    vec2 d = p - uMouse;
    float dist = length(d);
    float fall = exp(-dist * dist / (2.0 * 80.0 * 80.0)) * uMouseOn;
    vec2 dir = d / max(dist, 0.001);
    p += (dir * 46.0 + vec2(-dir.y, dir.x) * 14.0) * fall * (1.0 + dust * 0.8);

    float twinkle = 0.78 + 0.22 * sin(uTime * 1.7 + seed * 90.0);
    float base = mix(0.25 + pow(aData.x, 1.4) * 0.95, 0.16 + seed * 0.38, dust);
    vAlpha = base * twinkle * f;
    vKind = dust;
    vTone = aData.x;

    float size = mix(1.0 + aData.x * 1.4, 1.3 + seed * 2.0, dust) * aData.w;
    gl_PointSize = size * uDpr * uSizeScale * (1.0 + fall * 0.7);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform float uLight;
  varying float vAlpha;
  varying float vKind;
  varying float vTone;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    float a = smoothstep(0.5, 0.3, r) * vAlpha;
    vec3 col;
    if (uLight > 0.5) {
      // ink: near-black portrait, blue dust
      col = mix(vec3(0.02, 0.025, 0.05), vec3(0.15, 0.38, 0.92), vKind);
    } else {
      // portrait stays neutral white; dust is cyan (the page's colour overlay turns it purple)
      col = mix(vec3(0.93), vec3(0.45, 0.9, 1.0), vKind);
    }
    gl_FragColor = vec4(col, a);
  }
`;

const Field = ({ images, light, wrapRef, onReady }) => {
  const data = pointsFor(images, light); // cached per theme
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const form = useRef(0);
  const mouse = useRef({ x: 0, y: 0, on: 0, target: 0 });
  const told = useRef(false);
  // while the intro panel is up, hold the cloud scattered; it assembles as the panel fades ('intro-leaving')
  const go = useRef(!document.querySelector('[data-intro-shell]'));
  // theme switch (utils/themeTransition.js): fly apart in the old ink, stay hidden while it changes, re-form in the new
  const burst = useRef(false);
  const formTime = useRef(2.8); // seconds to assemble
  const wave = useRef({ x: 0, y: 0, on: 0 });
  const pointsRef = useRef(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: light ? THREE.NormalBlending : THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uForm: { value: 0 },
          uPlane: { value: new THREE.Vector2(1, 1) },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uMouseOn: { value: 0 },
          uDpr: { value: 1 },
          uSizeScale: { value: 1 },
          uWave: { value: new THREE.Vector2(0, 0) },
          uWaveOn: { value: 0 },
          uWaveIn: { value: 0 },
          uLight: { value: light ? 1 : 0 },
        },
      }),
    [light]
  );

  useEffect(() => {
    const start = () => { go.current = true; };
    window.addEventListener('intro-leaving', start);
    return () => window.removeEventListener('intro-leaving', start);
  }, []);

  useEffect(() => {
    const onBurst = (e) => {
      const r = wrapRef.current?.getBoundingClientRect();
      if (r) {
        wave.current = {
          x: ((e.detail.x - r.left) / r.width - 0.5) * size.width,
          y: (0.5 - (e.detail.y - r.top) / r.height) * size.height,
          on: 1,
        };
      }
      burst.current = true;
      formTime.current = 1.1;
    };
    const onForm = () => { burst.current = false; };
    window.addEventListener('theme-burst', onBurst);
    window.addEventListener('theme-form', onForm);
    return () => {
      window.removeEventListener('theme-burst', onBurst);
      window.removeEventListener('theme-form', onForm);
    };
  }, [wrapRef, size.width, size.height]);

  // pointer -> plane pixels (origin at the centre, y up), measured against the wrapper so its CSS zoom is accounted for
  useEffect(() => {
    const onMove = (e) => {
      const el = wrapRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width;
      const ny = (e.clientY - r.top) / r.height;
      mouse.current.x = (nx - 0.5) * size.width;
      mouse.current.y = (0.5 - ny) * size.height;
      mouse.current.target = nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1 ? 1 : 0;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [wrapRef, size.width, size.height]);

  useFrame(({ clock }, dt) => {
    const u = pointsRef.current?.material.uniforms;
    if (!u) return;
    u.uTime.value = clock.getElapsedTime();
    u.uDpr.value = gl.getPixelRatio();

    // cover-fit the painting into the canvas, same as object-cover
    const planeH = Math.max(size.height, size.width / data.aspect);
    const planeW = planeH * data.aspect;
    u.uPlane.value.set(planeW, planeH);
    u.uSizeScale.value = Math.min(Math.max(planeW / 1600, 0.75), 1.8);

    const step = Math.min(dt, 0.1); // a long pause (tab switch, theme snapshot) must not skip the animation
    if (burst.current) form.current = Math.max(form.current - step / 0.22, 0);
    else if (go.current) form.current = Math.min(form.current + step / formTime.current, 1);
    u.uForm.value = form.current;
    u.uWave.value.set(wave.current.x, wave.current.y);
    u.uWaveOn.value = wave.current.on;
    u.uWaveIn.value = burst.current ? 0 : 1;

    const m = mouse.current;
    m.on += (m.target - m.on) * Math.min(dt * 5, 1);
    u.uMouse.value.set(m.x, m.y);
    u.uMouseOn.value = m.on;

    if (!told.current) {
      told.current = true;
      onReady?.();
    }
  });

  // Set by hand rather than as JSX props: React's dev build compares changed props value by value, and walking these
  // arrays (hundreds of thousands of numbers) froze the page for over a second on every theme switch.
  useLayoutEffect(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.home, 3));
    geometry.setAttribute('aScatter', new THREE.BufferAttribute(data.scatter, 3));
    geometry.setAttribute('aData', new THREE.BufferAttribute(data.data, 4));
    pointsRef.current.geometry = geometry;
    return () => geometry.dispose();
  }, [data]);

  return (
    <points ref={pointsRef} material={material} frustumCulled={false} />
  );
};

// a WebGL failure must never leave the hero empty: report it so the painting comes back
class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail?.(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const HeroParticles = ({ light = false, onReady, onFail }) => {
  const wrapRef = useRef(null);
  const [images, setImages] = useState(null);
  const [active, setActive] = useState(true);

  // phones and reduced-motion visitors keep the plain painting
  const simple = useMemo(
    () => window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  useEffect(() => {
    if (simple) { onFail?.(); return; }
    let alive = true;
    Promise.all([loadImage(heroUrl), loadImage(cutoutUrl)])
      .then(([painting, cutout]) => { if (alive) setImages({ painting, cutout }); })
      .catch(() => onFail?.());
    return () => { alive = false; };
  }, [simple]); // eslint-disable-line react-hooks/exhaustive-deps

  // have the other theme's points ready before anyone switches (building them blocks for a moment)
  useEffect(() => {
    if (!images) return;
    const idle = window.requestIdleCallback ?? ((fn) => setTimeout(fn, 1500));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(() => pointsFor(images, !light));
    return () => cancel(id);
  }, [images, light]);

  // pause drawing while the hero is off screen
  useEffect(() => {
    if (simple || !wrapRef.current) return;
    const io = new IntersectionObserver(([e]) => setActive(e.isIntersecting), { rootMargin: '100px 0px' });
    io.observe(wrapRef.current);
    return () => io.disconnect();
  }, [simple]);

  if (simple) return null;

  return (
    <div ref={wrapRef} className="hero-particles pointer-events-none absolute inset-0" aria-hidden="true">
      {images && (
        <Boundary onFail={onFail}>
          <Canvas
            orthographic
            camera={{ position: [0, 0, 10], zoom: 1, near: 0.1, far: 100 }}
            dpr={[1, 1.5]}
            frameloop={active ? 'always' : 'never'}
            gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}
            flat
            style={{ pointerEvents: 'none' }}
          >
            <Field images={images} light={light} wrapRef={wrapRef} onReady={onReady} />
          </Canvas>
        </Boundary>
      )}
    </div>
  );
};

export default HeroParticles;
