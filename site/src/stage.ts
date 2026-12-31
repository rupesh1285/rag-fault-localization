import { useEffect, useRef, useState } from "react";
import { NORMAL, PARTS } from "./data";

/** What the 3D drum should show. The page writes here, the render loop reads it every frame. */
export const stage = {
  enter: 0, // 0 in the hero, 1 when the scroll story has taken over
  step: 0, // position in the story, in steps (see Story.tsx)
  front: -1, // hero: part turned to the front, -1 lets the drum idle
  fault: -1, // hero: broken part
  swapped: -1, // hero: part showing its spare
  bits: NORMAL, // one character per question ball, "1" is a right answer
  slot: null as HTMLElement | null, // hero on narrow screens: the gap in the page the drum stands in
  spin: 0, // hero: extra turn from dragging, in radians
};

export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ramp = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const STEP = (Math.PI * 2) / PARTS.length;

/** Calls back with 0 to 1 while the element's scroll range passes through the window. */
export function useProgress<T extends HTMLElement>(onChange: (p: number, el: T) => void) {
  const ref = useRef<T>(null);
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    let queued = 0;
    const read = () => {
      queued = 0;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      cb.current(clamp(-r.top / Math.max(1, r.height - innerHeight)), el);
    };
    const ask = () => { queued ||= requestAnimationFrame(read); };
    read();
    addEventListener("scroll", ask, { passive: true });
    addEventListener("resize", ask);
    return () => { cancelAnimationFrame(queued); removeEventListener("scroll", ask); removeEventListener("resize", ask); };
  }, []);
  return ref;
}

/** True once the element has come into view. */
export function useSeen<T extends HTMLElement>(threshold = 0.3) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect(); } }, { threshold });
    io.observe(ref.current!);
    return () => io.disconnect();
  }, [threshold]);
  return [ref, seen] as const;
}
