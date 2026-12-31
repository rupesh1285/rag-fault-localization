import { useEffect, useRef, useState } from "react";
import { PARTS, STORY } from "../data";
import { clamp, ramp, stage, useProgress } from "../stage";
import { LAST, SECOND } from "./storySteps";

const fixes = (i: number) => (STORY.enough[PARTS[i].id] ?? 0) >= 0.5;

function Say({ step, known }: { step: number; known: boolean }) {
  if (step === 0) return <>
    <h2>One wrong answer.</h2>
    <p>We broke <b>reranking</b> on purpose. The detective is not told. It gets the question, the right answer and eight tested spare parts.</p>
  </>;
  if (step < SECOND) {
    const i = step - 1, p = PARTS[i];
    return <>
      <h2>Swap one part. Ask again.</h2>
      <p>The spare for <b>{p.id}</b> goes in ({p.spare}). {!known ? "Asking again." : fixes(i) ? <mark className="yes">The answer comes back.</mark> : <mark>Still wrong.</mark>}</p>
    </>;
  }
  if (step === SECOND) return <>
    <h2>Two swaps worked. Now turn it around.</h2>
    <p>Swap everything <b>except reranking</b>. <mark>Still wrong.</mark> So the fault stays wherever reranking stays.</p>
  </>;
  if (step === SECOND + 1) return <>
    <h2>Same test for the other suspect.</h2>
    <p>Swap everything <b>except evidence</b>. <mark className="yes">The answer comes back.</mark> Evidence was only hiding the problem.</p>
  </>;
  return <>
    <h2>It was reranking.</h2>
    <p>{STORY.replays} replays, {STORY.seconds} seconds on a laptop GPU. A simple rule without replays blamed the evidence guard for this same answer.</p>
  </>;
}

export default function Story() {
  const [at, setStep] = useState(0);
  const step = Math.floor(at), known = at % 1 > 0;
  const last = useRef(0);
  const ref = useProgress<HTMLElement>((p, el) => {
    const enter = clamp(1 - el.getBoundingClientRect().top / innerHeight);
    stage.enter = enter;
    stage.step = p * LAST;
    document.documentElement.style.setProperty("--iris", String(ramp(enter, 0.12, 0.9)));
    // whole number: which step the words describe; the half is added once the spare is in and the result is known
    const at = Math.max(0, stage.step - 0.1), s = Math.min(LAST - 1, Math.floor(at)) + (at % 1 > 0.3 || at >= LAST - 1 ? 0.5 : 0);
    if (s !== last.current) { last.current = s; setStep(s); }
  });
  useEffect(() => () => { stage.enter = 0; }, []);
  return (
    <section className="story" id="method" ref={ref} style={{ height: `${LAST * 62 + 100}svh` }}>
      <div className="story-in" ref={(el) => { stage.storyText = el; }}>
        <div className="slip">
          <p className="q">{STORY.question}</p>
          <dl>
            <div><dt>Right answer</dt><dd><code>{STORY.accepted[0]}</code></dd></div>
            <div><dt>The chatbot said</dt><dd>{STORY.answer}</dd></div>
          </dl>
        </div>
        <div className="say" key={step} aria-live="polite"><Say step={step} known={known} /></div>
        <ol className="tally" aria-label="Question one: does swapping only this part fix the answer?">
          {PARTS.map((p, i) => {
            const done = step > i + 1 || (step === i + 1 && known), ok = fixes(i);
            const cleared = p.id === "evidence" && (step > SECOND + 1 || (step === SECOND + 1 && known)), blamed = p.id === STORY.verdict && step >= SECOND + 2;
            return (
              <li key={p.id} className={`${done ? (ok ? "ok" : "no") : ""} ${step === i + 1 ? "now" : ""} ${cleared ? "cleared" : ""} ${blamed ? "blamed" : ""}`}>
                <span className="flap"><span>{p.id}</span><span>{ok ? "fixes it" : "still wrong"}</span></span>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
