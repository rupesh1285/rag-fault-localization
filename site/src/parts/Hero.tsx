import { useRef } from "react";
import { count, FINAL, PARTS, PROOF, REPO } from "../data";
import { stage } from "../stage";
import { Cube, Snap, Stretch, Wave } from "./type";

export type Bench = { fault: number; state: "healthy" | "broken" | "searching" | "found"; trying: number };

function Report({ bench }: { bench: Bench }) {
  const { fault, state, trying } = bench;
  if (state === "healthy") return <p><b>36 of 40</b> answers are right. Pick a part to break.</p>;
  const part = PARTS[fault], p = PROOF[part.id];
  if (state === "broken") return <p className="bad"><b>{count(p.broken)} of 40</b> answers are right with {part.id} broken: {part.fault}.</p>;
  if (state === "searching") return <p><b>Trying {PARTS[trying].id}.</b> Its spare is going in.</p>;
  return <p className="good"><b>It was {part.id}.</b> With the spare in, {count(p.fixed)} of 40 are right again.</p>;
}

export default function Hero({ bench, onBreak, onFind }: { bench: Bench; onBreak: (i: number) => void; onFind: () => void }) {
  const from = useRef<number | null>(null);
  return (
    <section className="hero" id="try"
      onPointerDown={(e) => { if (e.pointerType === "mouse") from.current = e.clientY; }}
      onPointerMove={(e) => { if (from.current !== null) { stage.spin += (e.clientY - from.current) * 0.006; from.current = e.clientY; } }}
      onPointerUp={() => { from.current = null; }} onPointerLeave={() => { from.current = null; }}>
      <header className="top">
        <a href="#top" className="name">RAG Fault Localization</a>
        <nav aria-label="Main">
          <Wave href="#results">Results</Wave>
          <Wave href="#cases">Cases</Wave>
          <Wave href={REPO}>Code</Wave>
        </nav>
      </header>
      <div className="hero-say" ref={(el) => { stage.heroText = el; }}>
        <Stretch as="h1" lines={["Which", "part", <Snap key="s" word="broke?" />]} />
        <p className="lede">A document chatbot is a chain of eight parts. When it answers wrong, this swaps them one at a time until it finds the one to blame.</p>
        <div className="got">
          <p>Finds the broken stage in <b>{FINAL.ours} of {FINAL.of}</b> test cases ({Math.round(FINAL.ours / FINAL.of * 100)}%). A simple rule finds {FINAL.rule} (p{"\u00a0=\u00a0"}0.007).</p>
          <Cube href="#results" face="See results" back="Case by case" />
        </div>
      </div>
      <div className="slot" ref={(el) => { stage.slot = el; }} />
      <div className="bench">
        <div className="report" aria-live="polite"><Report bench={bench} /></div>
        <div className="chips" role="group" aria-label="Break a part">
          {PARTS.map((p, i) => (
            <button key={p.id} type="button" aria-pressed={bench.fault === i} className={bench.state === "found" && bench.fault === i ? "mended" : ""} onClick={() => onBreak(i)}>{p.id}</button>
          ))}
        </div>
        <div className="bench-go">
          {bench.state === "found"
            ? <Cube face="Put it back" back="All healthy" onClick={() => onBreak(-1)} />
            : bench.fault < 0
              ? <Cube face="Break one for me" back="Any of the eight" onClick={() => onBreak(2 + Math.floor(Math.random() * 6))} />
              : <Cube face="Find the broken part" back="Swap them all" onClick={onFind} disabled={bench.state === "searching"} />}
          <p className="key"><i /> right <i className="x" /> wrong, one ball per question</p>
        </div>
      </div>
    </section>
  );
}
