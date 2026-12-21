"""Harder tests for the detective, which is not changed for them.

    python -m scripts.hard 6      at most 6 cases for each test

two faults   two known faults at once: are both named?
mild faults  weaker versions of four faults: is the right one still named?

Cases come from all answerable questions that the normal system gets right (from the Phase 2 runs),
and that the broken system gets wrong twice in a row. Progress is saved after every case.
"""
import json
import sys
import time
from pathlib import Path

from rag.config import Config
from rag.detective import SURE, investigate
from rag.grade import grade
from rag.pipeline import answer
from rag.suspects import FAULTS

cap = int(sys.argv[1])
file = Path("reports/detective_hard.json")
state = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
base, t0 = Config(), time.time()
normal = {}
for split in ("tune", "final"):
    normal |= json.loads(Path(f"reports/detective_{split}.json").read_text(encoding="utf-8"))["normal"]
questions = [q for q in json.loads(Path("questions/questions.json").read_text(encoding="utf-8")) if normal.get(q["question"]) == "right"]
questions.sort(key=lambda q: sum(map(ord, q["question"])) % 1009)

PAIRS = [("matching", "prompt"), ("passages", "sampling"), ("chunking", "evidence"), ("parser", "reranking")]
MILD = {
    "chunking": dict(chunker="windows", chunk_words=60),
    "passages": dict(top_passages=2),
    "sampling": dict(temperature=1.0, top_k=0, top_p=1.0),
    "evidence": dict(min_relevance=4.0),
}
TESTS = {f"two faults: {a} + {b}": ((a, b), {**FAULTS[a], **FAULTS[b]}) for a, b in PAIRS}
TESTS |= {f"mild fault: {n}": ((n,), change) for n, change in MILD.items()}


def save():
    file.write_text(json.dumps(state, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")


def named(report):
    """Parts the detective blames: the level suspects, or every part that was needed."""
    needed = {n for n, v in report["needed"].items() if v >= SURE}
    return sorted(needed if report["kind"] == "several causes together" else report["suspects"])


for test, (truth, change) in TESTS.items():
    cfg = base.but(**change)
    cases = state.setdefault("cases", {}).setdefault(test, [])
    seen = {c["question"] for c in cases} | set(state.setdefault("survived", {}).setdefault(test, []))
    for q in questions:
        if len(cases) >= cap:
            break
        if q["question"] in seen:
            continue
        first, again = (answer(q["question"], cfg)[0] for _ in range(2))
        if "right" in (grade(first["answer"], q["answers"]), grade(again["answer"], q["answers"])):
            state["survived"][test].append(q["question"])
            continue
        t = time.time()
        report = investigate(q["question"], q["answers"], cfg)
        cases.append(dict(question=q["question"], accepted=q["answers"], answer=first["answer"], truth=list(truth),
                          blamed=named(report), seconds=round(time.time() - t, 1), **report))
        save()
    blamed = [c["blamed"] for c in cases]
    every = sum(set(b) == set(truth) for b in blamed)
    some = sum(bool(b) and set(b) <= set(truth) for b in blamed)
    wrong = sum(bool(set(b) - set(truth)) for b in blamed)
    print(f"{test:34} cases {len(cases)}  exactly the faults {every}  only true faults {some}  a wrong part {wrong}  not sure {blamed.count([])}"
          f"  survived {len(state['survived'][test])}  {time.time() - t0:.0f} s", flush=True)
    save()
