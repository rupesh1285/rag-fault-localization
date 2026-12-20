"""Break one part, let the detective work, then prove its fix on other questions.

    python -m scripts.experiment tune 4      at most 4 wrong answers for each fault
    python -m scripts.experiment final 10

Fixed before the final run: a case is a question the normal system answers right and the broken one does not,
twice in a row. If the second run differs from the first, both are kept under "unrepeated".
Questions are split in two halves by position: cases come from the first half, fixes are proved on the second.
Progress is saved after every case, so the run can be stopped and continued.
"""
import json
import sys
import time
from pathlib import Path

from rag.config import Config
from rag.detective import incident, investigate
from rag.grade import contains, grade
from rag.pipeline import answer
from rag.search import index_for
from rag.suspects import FAULTS, SPARES, SUSPECTS, swap

split, cap = sys.argv[1], int(sys.argv[2])
file = Path("reports", f"detective_{split}.json")
state = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
base, t0 = Config(), time.time()
questions = [q for q in json.loads(Path("questions/questions.json").read_text(encoding="utf-8")) if q["split"] == split and q["answers"]]


def save():
    file.write_text(json.dumps(state, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def run(q, cfg):
    return answer(q["question"], cfg)[0]


def simple_rule(q, cfg, record):
    """Baseline without replays: follow the expected answer through the stages. Names a stage only."""
    holds = lambda text: any(contains(text, a) for a in q["answers"])
    if any(holds(h["text"]) for h in record["search"]):
        return "answer" if record["guard"]["evidence"] else "guard"
    index = index_for(cfg)
    points = index.db.scroll("docs", limit=index.size, with_payload=True)[0]
    return "search" if any(p.payload["page"].startswith(q["library"]) and holds(p.payload["text"]) for p in points) else "document"


def accuracy(name, cfg, qs):
    """Share of right answers, remembered by name."""
    table = state.setdefault("accuracy", {})
    if name not in table:
        table[name] = [grade(run(q, cfg)["answer"], q["answers"]) == "right" for q in qs]
        save()
    return sum(table[name]), len(table[name])


state.setdefault("normal", {})
for q in questions:
    if q["question"] not in state["normal"]:
        state["normal"][q["question"]] = grade(run(q, base)["answer"], q["answers"])
save()
half = len(questions) // 2 + len(questions) % 2
order = sorted(questions, key=lambda q: sum(map(ord, q["question"])) % 1009)  # mixes the libraries, always the same way
first, second = order[:half], order[half:]
first = [q for q in first if state["normal"][q["question"]] == "right"]
print(f"{len(first)} questions for cases, {len(second)} for proving fixes, {time.time() - t0:.0f} s", flush=True)

for fault, change in FAULTS.items():
    cfg, cases = base.but(**change), state.setdefault("cases", {}).setdefault(fault, [])
    seen = {c["question"] for c in cases} | set(state.setdefault("survived", {}).setdefault(fault, []))
    for q in first:
        if len(cases) >= cap:
            break
        if q["question"] in seen:
            continue
        record = run(q, cfg)
        if grade(record["answer"], q["answers"]) == "right":
            state["survived"][fault].append(q["question"])
            continue
        again = run(q, cfg)
        if again["tokens"] != record["tokens"] or again["answer"] != record["answer"]:
            keep = lambda r: dict(answer=r["answer"], draft=r["draft"], guard=r["guard"], prompt=r["prompt"], relevance=[h.get("relevance") for h in r["search"]])
            state.setdefault("unrepeated", []).append(dict(fault=fault, question=q["question"], first=keep(record), second=keep(again)))
        if grade(again["answer"], q["answers"]) == "right":
            state["survived"][fault].append(q["question"])
            save()
            continue
        t = time.time()
        report = investigate(q["question"], q["answers"], cfg)
        cases.append(dict(question=q["question"], accepted=q["answers"], answer=record["answer"], rule=simple_rule(q, cfg, record), seconds=round(time.time() - t, 1), **report))
        save()
    if cases:
        found = incident(cases)
        state.setdefault("incidents", {})[fault] = found
        right = sum(c["verdict"] == fault for c in cases)
        print(f"{fault:10} exact {right}/{len(cases)}  incident: {found['verdict']}  {[c['verdict'] for c in cases]}  {time.time() - t0:.0f} s", flush=True)
        broken = accuracy(f"broken {fault}", cfg, second)
        fixed = accuracy(f"fixed {fault} with {found['verdict']}", swap(cfg, [found["verdict"]] if found["verdict"] else []), second)
        print(f"           other questions: broken {broken[0]}/{broken[1]}, after the fix {fixed[0]}/{fixed[1]}", flush=True)
    save()

cases = [(f, c) for f, cs in state["cases"].items() for c in cs]
stage = lambda f: SUSPECTS[f][0]
print("named or level with the named", sum(f in c["suspects"] for f, c in cases), "| one clear cause", sum(c["kind"] == "one cause" for _, c in cases),
      "of which exact", sum(c["kind"] == "one cause" and c["verdict"] == f for f, c in cases))
print("exact setting", sum(c["verdict"] == f for f, c in cases), "stage", sum(c["stage"] == stage(f) for f, c in cases),
      "rule stage", sum(c["rule"] == stage(f) for f, c in cases), "of", len(cases), "| incidents", sum(state["incidents"][f]["verdict"] == f for f in state["incidents"]), "of", len(state["incidents"]),
      "| mean replays", round(sum(c["replays"] for _, c in cases) / len(cases), 1), "| seconds per case", round(sum(c["seconds"] for _, c in cases) / len(cases)))
print("wrong answers that did not repeat exactly", len(state.get("unrepeated", [])))
print("normal system on the second half", accuracy("normal", base, second))
