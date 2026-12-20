"""A spare part must work before it can be trusted as evidence.  python -m scripts.check_spares [writer]"""
import json
import sys
import time
from pathlib import Path

from rag.config import Config
from rag.grade import grade
from rag.pipeline import answer
from rag.suspects import FAULTS, SPARES, swap

base = Config(writer=sys.argv[1] if len(sys.argv) > 1 else "qwen2.5-7b")
questions = [q for q in json.loads(Path("questions/questions.json").read_text(encoding="utf-8")) if q["split"] == "tune" and q["answers"]]
setups = {"normal": base} | {f"spare {n}": swap(base, [n]) for n in SPARES} | {"all spares": swap(base, list(SPARES))} | {f"fault {n}": base.but(**f) for n, f in FAULTS.items()}
memory, table = {q["question"]: {} for q in questions}, {}
for name, cfg in setups.items():
    t = time.time()
    table[name] = [grade(answer(q["question"], cfg, memory=memory[q["question"]])[0]["answer"], q["answers"]) for q in questions]
    print(f"{name:18} right {table[name].count('right')}/{len(questions)}  refused {table[name].count('refused')}  {time.time() - t:.0f} s", flush=True)
Path("reports", f"spares_{base.writer}.json").write_text(json.dumps(dict(questions=[q["question"] for q in questions], grades=table), indent=1), encoding="utf-8")
