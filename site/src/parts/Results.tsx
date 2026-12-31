import { useMemo, useState } from "react";
import { CASES, count, GROUPS, PARTS, PROOF, stageOf } from "../data";
import { useSeen } from "../stage";
import { Stretch } from "./type";

export default function Results() {
  const [rule, setRule] = useState(false);
  const [ref, seen] = useSeen<HTMLDivElement>(0.2);
  const rows = useMemo(() => PARTS.map((p) => ({
    part: p.id,
    cases: CASES.filter((c) => c.group === GROUPS[0] && c.truth[0] === p.id).map((c) => ({ q: c.question, ours: c.stage === stageOf(p.id), rule: c.rule === stageOf(p.id) })),
  })), []);
  const all = rows.flatMap((r) => r.cases), hits = all.filter((c) => (rule ? c.rule : c.ours)).length;
  const sum = (k: "broken" | "fixed") => PARTS.reduce((s, p) => s + count(PROOF[p.id][k]), 0);
  let n = 0;
  return (
    <section className="results" id="results">
      <Stretch lines={["Right stage,", "86% of the time"]} />
      <p className="lede">Eight faults, put in one at a time, gave {all.length} wrong answers. The questions were never used for tuning. Each tile is one investigation.</p>
      <div className="board" ref={ref}>
        <div className="score">
          <p className="huge" key={hits}>{hits}<small>of {all.length}</small></p>
          <div className="flipper" role="group" aria-label="Whose results to show">
            <button type="button" aria-pressed={!rule} onClick={() => setRule(false)}>This detective</button>
            <button type="button" aria-pressed={rule} onClick={() => setRule(true)}>A rule, no replays</button>
          </div>
          <p className="fine">The detective was right where the rule was wrong in 17 cases. The reverse happened in 4 (sign test, p = 0.007).</p>
        </div>
        <div className={`tiles ${seen ? "seen" : ""} ${rule ? "rule" : ""}`}>
          {rows.map((r) => (
            <div className="tile-row" key={r.part}>
              <span>{r.part}</span>
              <div>{r.cases.map((c) => (
                <i key={c.q} style={{ ["--n" as string]: n++ }} title={c.q}>
                  <b className={c.ours ? "" : "miss"} /><b className={c.rule ? "" : "miss"} />
                </i>
              ))}</div>
              <span className="n">{r.cases.filter((c) => (rule ? c.rule : c.ours)).length}/{r.cases.length}</span>
            </div>
          ))}
          <p className="key"><i /> right stage named <i className="x" /> wrong stage</p>
        </div>
      </div>
      <div className="proof">
        <p><b>47 of 58</b>times it named the exact broken part, not only the stage.</p>
        <p><b>39 of 41</b>right when it said there was one clear cause.</p>
        <p><b>{sum("broken")} to {sum("fixed")}</b>right answers out of 320, after putting in the spare it chose: 40 other questions for each of the eight faults.</p>
      </div>
    </section>
  );
}
