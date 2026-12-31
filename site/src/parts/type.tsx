import { useEffect, useRef, type ReactNode } from "react";
import { calm, useSeen } from "../stage";

/** A heading whose letters open up when it scrolls in, and widen around the mouse. */
export function Stretch({ lines, as: Tag = "h2", className = "" }: { lines: ReactNode[]; as?: "h1" | "h2"; className?: string }) {
  const [ref, seen] = useSeen<HTMLHeadingElement>(0.25);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (calm || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const el = box.current!, letters = [...el.querySelectorAll<HTMLElement>(".l")];
    let queued = 0, x = 0, y = 0, near = false;
    const paint = () => {
      queued = 0;
      const r = el.getBoundingClientRect(), reach = 230;
      const inside = x > r.left - 160 && x < r.right + 160 && y > r.top - 120 && y < r.bottom + 120;
      if (!inside) { if (near) letters.forEach((l) => l.style.removeProperty("font-stretch")); near = false; return; }
      near = true;
      const at = letters.map((l) => { const b = l.getBoundingClientRect(); return Math.hypot(b.left + b.width / 2 - x, (b.top + b.height / 2 - y) * 1.3); });
      letters.forEach((l, i) => { l.style.fontStretch = `${Math.round(84 + 62 * Math.max(0, 1 - at[i] / reach))}%`; });
    };
    const move = (e: PointerEvent) => { x = e.clientX; y = e.clientY; queued ||= requestAnimationFrame(paint); };
    addEventListener("pointermove", move, { passive: true });
    return () => { removeEventListener("pointermove", move); cancelAnimationFrame(queued); };
  }, []);
  let n = 0;
  const split = (node: ReactNode) => typeof node === "string"
    ? [...node].map((c, i) => <span className="l" style={{ transitionDelay: seen ? undefined : "0ms", ["--n" as string]: n++ }} key={i}>{c === " " ? "\u00a0" : c}</span>)
    : node;
  const plain = lines.map((l) => (typeof l === "string" ? l : (l as { props: { word: string } }).props.word)).join(" ");
  return (
    <Tag ref={ref} className={`stretch ${seen ? "seen" : ""} ${className}`}>
      <span className="sr">{plain}</span>
      <span aria-hidden="true" ref={box}>{lines.map((l, i) => <span className="line" key={i}>{typeof l === "string" ? split(l) : <Snapped word={(l as { props: { word: string } }).props.word} split={split} />}</span>)}</span>
    </Tag>
  );
}

/** A word whose underline has snapped in two. Pass it to Stretch as a line. */
export function Snap(_: { word: string }) { return null; }
function Snapped({ word, split }: { word: string; split: (n: ReactNode) => ReactNode }) {
  return <span className="snapped">{split(word)}<i className="held" /><i className="fell" /></span>;
}

/** A button that is a block: it turns over to its other face, like the parts on the drum. */
export function Cube({ face, back, onClick, href, disabled }: { face: string; back: string; onClick?: () => void; href?: string; disabled?: boolean }) {
  const inner = (
    <span className="cube-in">
      <span className="cube-a">{face}</span>
      <span className="cube-b" aria-hidden="true">{back}</span>
    </span>
  );
  return href ? <a className="cube" href={href}>{inner}</a> : <button className="cube" type="button" onClick={onClick} disabled={disabled}>{inner}</button>;
}

/** A link with an underline that starts to run like a wave. */
export function Wave({ href, children }: { href: string; children: ReactNode }) {
  return <a className="wave" href={href}>{children}</a>;
}
