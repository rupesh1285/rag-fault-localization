"""Collects the recorded investigations into docs/cases.json for the website.  python -m scripts.site_data"""
import json
from pathlib import Path

from rag.suspects import SUSPECTS

load = lambda name: json.loads(Path("reports", name).read_text(encoding="utf-8"))
keep = ("question", "accepted", "answer", "verdict", "stage", "kind", "suspects", "enough", "needed", "before", "everything", "replays", "seconds")
cases = []
for fault, items in load("detective_final.json")["cases"].items():
    cases += [{k: c.get(k) for k in keep} | dict(group="One known fault", truth=[fault], rule=c["rule"]) for c in items]
for test, items in load("detective_hard.json")["cases"].items():
    group = "Two faults at once" if test.startswith("two") else "Mild fault"
    cases += [{k: c.get(k) for k in keep} | dict(group=group, truth=c["truth"], blamed=c["blamed"]) for c in items]
for c in load("detective_real.json"):
    if "verdict" in c:
        cases.append({k: c.get(k) for k in keep} | dict(group="The system's own mistake", truth=[], label=c["label"], why=c["why"]))
for c in cases:
    c["seconds"] = round(c["seconds"])
out = dict(suspects={n: s for n, (s, _) in SUSPECTS.items()}, cases=cases)
Path("docs/cases.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(cases), "cases")
