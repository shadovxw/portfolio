import React, { useEffect, useRef, useState } from 'react';
import Spline from '@splinetool/react-spline';

// The object we steer. The exported scene already has a "Group" holding the knot; if you re-export with an
// empty group named "Rig" around it, that one is preferred. The knot's own built-in animation keeps playing.
const RIG_NAMES = ['Rig', 'Group'];
const SCENE = 'https://prod.spline.design/6TCirOsvq3fj6lWh/scene.splinecode';

export default function PulsingCore() {
  const [loading, setLoading] = useState(true);
  const wrapRef = useRef(null);
  const appRef = useRef(null);
  const rigRef = useRef(null);

  const onLoad = (app) => {
    appRef.current = app;
    rigRef.current = RIG_NAMES.map((n) => app.findObjectByName(n)).find(Boolean) || null;
    setLoading(false);
  };

  // Stop rendering while it's off-screen
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      const app = appRef.current;
      if (app) e.isIntersecting ? app.play() : app.stop();
    });
    io.observe(wrapRef.current);
    return () => io.disconnect();
  }, []);

  // Cursor + scroll steer the rig, eased
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let tx = 0, ty = 0, cx = 0, cy = 0, raf;
    const base = { x: null, y: null };
    const onMove = (e) => {
      tx = (e.clientY / window.innerHeight - 0.5) * 0.6;
      ty = (e.clientX / window.innerWidth - 0.5) * 0.9;
    };
    const tick = () => {
      const rig = rigRef.current;
      if (rig) {
        if (base.x === null) { base.x = rig.rotation.x; base.y = rig.rotation.y; }
        cx += (tx - cx) * 0.06;
        cy += (ty - cy) * 0.06;
        rig.rotation.x = base.x + cx + window.scrollY * 0.0006;
        rig.rotation.y = base.y + cy;
      }
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    raf = requestAnimationFrame(tick);
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf); };
  }, []);

  return (
    // pointer-events-none: the page always scrolls and the camera can never be zoomed by the wheel
    <div ref={wrapRef} data-flip="bare" className="pointer-events-none relative h-full w-full">
      {loading && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
        </div>
      )}
      {/* The scene's own accent is purple. The dark theme's colour overlay (App.jsx) turns it red; the light theme has no
          overlay, so there it is shifted to the ink blue.
          The clip cuts off the bottom-right corner, where the Spline badge is drawn. */}
      <Spline scene={SCENE} onLoad={onLoad} className="h-full w-full [clip-path:polygon(0_0,100%_0,100%_calc(100%-5rem),calc(100%-11rem)_calc(100%-5rem),calc(100%-11rem)_100%,0_100%)] light:[filter:hue-rotate(-38deg)_saturate(1.9)_contrast(1.1)]" />
    </div>
  );
}
