import { useState } from "react";
import { Cube, Stretch } from "./type";

// The same steps, in the same order, as rag/sampler.py. The scores are an example.
const WORDS = ["None", "0", "False", "''", "null", "an", "Optional", "the"];
const SCORES = [4.2, 2.6, 2.3, 1.7, 1.2, 0.8, 0.5, 0.1];

function chances(t: number, k: number, p: number) {
  if (t <= 0) return WORDS.map((_, i) => +(i === 0));
  const kept = k > 0 ? SCORES.slice(0, k) : SCORES;
  const norm = (v: number[]) => { const s = v.reduce((a, b) => a + b, 0); return v.map((x) => x / s); };
  let pr = norm(kept.map((s) => Math.exp((s - kept[0]) / t)));
  if (p < 1) {
    let sum = 0, keep = pr.length;
    for (let j = 0; j < pr.length; j++) { sum += pr[j]; if (sum >= p) { keep = j + 1; break; } }
    pr = norm(pr.slice(0, keep));
  }
  return WORDS.map((_, i) => pr[i] ?? 0);
}

const PRESETS: [string, number, number, number][] = [["Always the likeliest", 0, 0, 1], ["This system", 0.2, 0, 0.9], ["The fault", 2, 0, 1]];

export default function Sampling() {
  const [[t, k, p], set] = useState<[number, number, number]>([2, 0, 1]);
  const [drawn, setDrawn] = useState<{ words: number[]; run: number }>({ words: [], run: 0 });
  const pr = chances(t, k, p);
  const change = (v: [number, number, number]) => { set(v); setDrawn({ words: [], run: 0 }); };
  const draw = () => setDrawn((d) => ({
    run: d.run + 1,
    words: Array.from({ length: 40 }, () => { let r = Math.random(); for (let i = 0; i < pr.length; i++) { r -= pr[i]; if (r < 0) return i; } return 0; }),
  }));
  const off = drawn.words.filter((w) => w !== 0).length;
  return (
    <section className="sampling" id="sampling">
      <div className="sampling-say">
        <Stretch lines={["One part", "rolls dice"]} />
        <p className="lede">The model scores every possible next word, then <b>sampling</b> picks one. Turn the temperature up and it starts picking bad ones.</p>
        <div className="presets" role="group" aria-label="Settings">
          {PRESETS.map(([name, ...v]) => <button key={name} type="button" aria-pressed={v[0] === t && v[1] === k && v[2] === p} onClick={() => change(v)}>{name}</button>)}
        </div>
        <label>Temperature <output>{t.toFixed(2)}</output><input type="range" min="0" max="2" step="0.05" value={t} onChange={(e) => change([+e.target.value, k, p])} /></label>
        <label>Keep the top words <output>{k || "all"}</output><input type="range" min="0" max="8" value={k} onChange={(e) => change([t, +e.target.value, p])} /></label>
        <label>Keep this much chance <output>{Math.round(p * 100)}%</output><input type="range" min="0.05" max="1" step="0.05" value={p} onChange={(e) => change([t, k, +e.target.value])} /></label>
      </div>
      <div className="sampling-show">
        <p className="line-of-code"><code>q: str | None = <mark>{drawn.words.length ? WORDS[drawn.words[drawn.words.length - 1]] : "?"}</mark></code></p>
        <div className="cols" role="img" aria-label={WORDS.map((w, i) => `${w} ${(pr[i] * 100).toFixed(0)}%`).join(", ")}>
          {WORDS.map((w, i) => (
            <div key={w} className={pr[i] ? "" : "cut"}>
              <span className="pct">{(pr[i] * 100).toFixed(0)}%</span>
              <span className="col" style={{ height: `${2 + pr[i] * 68}%` }} />
              <code>{w}</code>
            </div>
          ))}
        </div>
        <div className="draw">
          <Cube face="Draw 40 words" back="Roll the dice" onClick={draw} />
          <p aria-live="polite">{drawn.words.length ? <><b>{off} of 40</b> were not the likeliest word.</> : "The scores here are an example."}</p>
        </div>
        <p className="drawn" key={drawn.run}>{drawn.words.map((w, i) => <code key={i} className={w ? "off" : ""} style={{ ["--n" as string]: i }}>{WORDS[w]}</code>)}</p>
      </div>
    </section>
  );
}
