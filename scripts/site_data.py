"""Collects the recorded investigations into site/src/data/cases.json for the website.  python -m scripts.site_data"""
import json
from pathlib import Path

from rag.suspects import SUSPECTS

load = lambda name: json.loads(Path("reports", name).read_text(encoding="utf-8"))
keep = ("question", "accepted", "answer", "verdict", "stage", "kind", "suspects", "enough", "needed", "before", "everything", "replays", "seconds")
final = load("detective_final.json")
cases = []
for fault, items in final["cases"].items():
    cases += [{k: c.get(k) for k in keep} | dict(group="One known fault", truth=[fault], rule=c["rule"]) for c in items]
for test, items in load("detective_hard.json")["cases"].items():
    group = "Two faults at once" if test.startswith("two") else "Mild fault"
    cases += [{k: c.get(k) for k in keep} | dict(group=group, truth=c["truth"], blamed=c["blamed"]) for c in items]
# these records hold no answers, so both come from the evaluation run they were found in
first = {r["question"]: r for name in ("eval_final.json", "eval_tune.json") for r in load(name)["rows"]}
for c in load("detective_real.json"):
    if "verdict" in c:
        cases.append({k: c.get(k) for k in keep} | dict(group="The system's own mistake", accepted=first[c["question"]]["answers"], answer=first[c["question"]]["answer"], truth=[], label=c["label"], why=c["why"]))
for c in cases:
    c["seconds"] = round(c["seconds"])
# 40 questions per fault, asked with the fault in and again with the detective's spare in: 1 is a right answer
bits = lambda name: "".join(str(int(x)) for x in final["accuracy"][name])
proof = {n: dict(broken=bits(f"broken {n}"), fixed=bits(f"fixed {n} with {n}")) for n in SUSPECTS}
out = dict(suspects={n: s for n, (s, _) in SUSPECTS.items()}, normal=bits("normal"), proof=proof, cases=cases)
Path("site/src/data/cases.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(cases), "cases")
