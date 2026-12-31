import { useMemo, useState } from "react";
import { CASES, GROUPS, named, outcome, PARTS, STORY, type Case, type Rates } from "../data";
import { Cube, Stretch } from "./type";

const LABEL: Record<string, string> = { [GROUPS[0]]: "One fault", [GROUPS[1]]: "Two faults", [GROUPS[2]]: "Mild fault", [GROUPS[3]]: "Its own mistakes" };

function Bar({ rates, id }: { rates: Rates; id: keyof Rates }) {
  const v = rates[id];
  if (v === undefined || v === null) return <span className="bar none">not asked</span>;
  return <span className="bar"><i style={{ transform: `scaleX(${Math.max(0, v)})` }} /><b>{Math.round(v * 100)}</b></span>;
}

function Back({ c }: { c: Case }) {
  const [mark, text] = outcome(c), n = named(c);
  return <>
    <p className={`verdict ${mark}`}><b>{n.length ? n.join(" + ") : "Not sure"}</b><span>{text}</span></p>
    <table>
      <thead><tr><th scope="col">Part</th><th scope="col">Swap only this: fixed?</th><th scope="col">Swap all but this: still wrong?</th></tr></thead>
      <tbody>{PARTS.map((p) => (
        <tr key={p.id} className={`${n.includes(p.id) ? "named" : ""} ${c.truth.includes(p.id) ? "true" : ""}`}>
          <th scope="row">{p.id}</th><td><Bar rates={c.enough} id={p.id} /></td><td><Bar rates={c.needed} id={p.id} /></td>
        </tr>
      ))}</tbody>
    </table>
    <p className="fine">Change in the share of right answers, in points. {c.replays} replays, {c.seconds} s.{c.rule ? ` The rule without replays said ${c.rule}.` : ""}</p>
  </>;
}

export default function Cases() {
  const [group, setGroup] = useState(GROUPS[0]);
  const [find, setFind] = useState("");
  const [open, setOpen] = useState(STORY);
  const [flipped, setFlipped] = useState(false);
  const list = useMemo(() => {
    const q = find.trim().toLowerCase();
    return CASES.filter((c) => (q ? c.question.toLowerCase().includes(q) : c.group === group));
  }, [group, find]);
  const show = (c: Case) => { setOpen(c); setFlipped(false); };
  const next = () => show(list[(list.indexOf(open) + 1) % list.length] ?? open);
  return (
    <section className="cases" id="cases">
      <Stretch lines={["Blame someone,", "then flip"]} />
      <p className="lede">All {CASES.length} recorded investigations are here. Read the wrong answer, guess the part, then turn the card over.</p>
      <div className="desk">
        <div className="rolo">
          <span className="under" /><span className="under" />
          <article className="card" key={CASES.indexOf(open)}>
            <div className={`card-in ${flipped ? "flipped" : ""}`}>
              <div className="face" inert={flipped}>
                <p className="group">{open.group}</p>
                <h3>{open.question}</h3>
                <dl>
                  <div><dt>Right answer</dt><dd>{open.accepted.map((a) => <code key={a}>{a}</code>)}</dd></div>
                  <div><dt>The chatbot said</dt><dd className="said">{open.answer}</dd></div>
                </dl>
              </div>
              <div className="face back" inert={!flipped}>
                <p className="group">{open.truth.length ? `Broken on purpose: ${open.truth.join(" + ")}` : `No fault put in. Labelled ${open.label} before the run: ${open.why}`}</p>
                <Back c={open} />
              </div>
            </div>
          </article>
          <div className="rolo-go">
            <Cube face={flipped ? "Turn it back" : "Flip for the verdict"} back={flipped ? "The question" : "Who did it?"} onClick={() => setFlipped(!flipped)} />
            <button className="wave" type="button" onClick={next}>Next case</button>
          </div>
        </div>
        <div className="drawer">
          <div className="tabs" role="group" aria-label="Kind of case">
            {GROUPS.map((g) => (
              <button key={g} type="button" aria-pressed={!find && g === group} onClick={() => { setGroup(g); setFind(""); show(CASES.find((c) => c.group === g)!); }}>
                {LABEL[g]} <small>{CASES.filter((c) => c.group === g).length}</small>
              </button>
            ))}
          </div>
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={`Search ${CASES.length} questions`} aria-label="Search questions" />
          <ul tabIndex={-1}>
            {list.map((c) => <li key={CASES.indexOf(c)}><button type="button" aria-current={c === open} onClick={() => show(c)}>{c.question}</button></li>)}
            {!list.length && <li className="empty">No question matches. Try a library name, like FastAPI.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
}
