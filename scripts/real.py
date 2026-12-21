"""The normal system's own wrong answers, labelled by hand before this runs (questions/real_failures.json).

    python -m scripts.real

Right: the stage of the named suspect equals the hand label. "Not sure" is counted apart."""
import json
import time
from pathlib import Path

from rag.config import Config
from rag.detective import investigate
from rag.grade import grade
from rag.pipeline import answer

labels = json.loads(Path("questions/real_failures.json").read_text(encoding="utf-8"))["cases"]
accepted = {q["question"]: q["answers"] for q in json.loads(Path("questions/questions.json").read_text(encoding="utf-8"))}
file, out = Path("reports/detective_real.json"), []
for case in labels:
    q, t = case["question"], time.time()
    now = grade(answer(q, Config())[0]["answer"], accepted[q])
    report = investigate(q, accepted[q], Config()) if now != "right" else {}
    out.append(dict(question=q, label=case["stage"], why=case["why"], now=now, seconds=round(time.time() - t, 1), **report))
    print(f"label {case['stage']:7} found {str(report.get('stage')):7} {str(report.get('verdict')):10} {report.get('kind')}  {q[:60]}", flush=True)
    file.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
named = [c for c in out if c.get("verdict")]
print("stage as labelled", sum(c["stage"] == c["label"] for c in named), "of", len(named), "named | not sure",
      sum(c.get("kind") == "not sure" for c in out), "| right this time", sum(c["now"] == "right" for c in out), "of", len(out))
