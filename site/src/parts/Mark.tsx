import type { CSSProperties } from "react";
import { PARTS } from "../data";
import type { Bench } from "./Hero";

const RESTING = 1; // the part that sticks out while nothing is broken, same as in public/icon.svg

/** The logo: the drum seen from the end, eight parts around an axle, one of them out of place.
 *  It follows the drum: break a part and that one comes out, find it and it goes back in. */
export default function Mark({ bench }: { bench: Bench }) {
  const { fault, state, trying } = bench, out = state === "healthy" ? RESTING : fault;
  return (
    <a href="#top" className="name" aria-label="RAG Fault Localization, back to the top">
      <svg viewBox="-30 -30 60 60" aria-hidden="true">
        <circle r="4.6" />
        {PARTS.map((p, i) => (
          <g key={p.id} transform={`rotate(${i * 45})`}>
            <path d="M-7.3-21H7.3L3.5-11.8H-3.5Z" style={{ "--n": i } as CSSProperties}
              className={i !== out ? (state === "searching" && i === trying ? "trying" : "") : state === "found" ? "mended" : "out"} />
          </g>
        ))}
      </svg>
      <span aria-hidden="true"><b>{[..."RAG"].map((l, i) => <i key={l} style={{ "--n": i } as CSSProperties}>{l}</i>)}</b>Fault Localization</span>
    </a>
  );
}
