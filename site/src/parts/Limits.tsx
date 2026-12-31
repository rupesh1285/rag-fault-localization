import { Stretch } from "./type";

const LIMITS = [
  { n: "2 of 10", head: "On the system's own mistakes, it mostly missed the stage.", text: "With no fault put in, each wrong answer was labelled from its saved record before the run. The detective named the same stage only twice. It finds a change that fixes the answer, which is not always the part that broke." },
  { n: "1 of 24", head: "Two faults at once hide each other.", text: "It found both faults only once. It names the stronger one and misses the second." },
  { n: "Same symptom", head: "Some faults look identical from outside.", text: "Keeping one passage instead of five and a broken reranker both hide the right passage. From one answer they cannot be told apart, so it names both." },
];

export default function Limits() {
  return (
    <section className="limits" id="limits">
      <Stretch lines={["Where it", "gets it wrong"]} />
      <div className="stack">
        {LIMITS.map((l, i) => (
          <article key={l.n} style={{ ["--i" as string]: i }}>
            <div><p className="big">{l.n}</p><div><h3>{l.head}</h3><p>{l.text}</p></div></div>
          </article>
        ))}
      </div>
    </section>
  );
}
