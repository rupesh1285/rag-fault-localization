"""Accuracy of the pipeline.  python -m scripts.evaluate tune --search   (search only, seconds)
                              python -m scripts.evaluate tune writer=qwen2.5-1.5b"""
import json
import sys
import time
from collections import Counter
from pathlib import Path

from rag.config import Config
from rag.grade import contains, grade
from rag.pipeline import answer
from rag.search import index_for

split, *rest = sys.argv[1:]
changes = {k: type(getattr(Config(), k))(json.loads(v) if v[0] in "0123456789tf-" else v) for k, v in (r.split("=") for r in rest if "=" in r)}
cfg = Config(**changes)
questions = [q for q in json.loads(Path("questions/questions.json").read_text(encoding="utf-8")) if q["split"] == split]
asked = [q for q in questions if q["answers"]]


def holds(hit, q):
    p = hit["passage"]
    return p.library == q["library"] and any(contains(p.full(), a) for a in q["answers"])


if "--search" in rest:
    index_for(cfg)
    for name, c in {"meaning only": dict(matcher="meaning", rerank="none"), "words only": dict(matcher="words", rerank="none"),
                    "both": dict(rerank="none"), "both + reranker": {}}.items():
        c = cfg.but(**c)
        ranks = [next((i for i, h in enumerate(index_for(c).find(q["question"], c), 1) if holds(h, q)), 0) for q in asked]
        print(f"{name:16} in top {c.top_passages}: {sum(r > 0 for r in ranks)}/{len(asked)}  first: {sum(r == 1 for r in ranks)}")
    scores = lambda qs: sorted(index_for(cfg).find(q["question"], cfg)[0]["relevance"] for q in qs)
    print("best relevance, answerable:", scores(asked)[:10], "...\nunanswerable:", scores([q for q in questions if not q["answers"]]))
    sys.exit()

t0, rows = time.time(), []
for q in questions:
    r = answer(q["question"], cfg, save=f"runs/{split}")[0]
    rows.append(q | dict(grade=grade(r["answer"], q["answers"]), draft_grade=grade(r["draft"], q["answers"]), answer=r["answer"], draft=r["draft"],
                         unsupported=r["guard"]["unsupported"], evidence=r["guard"]["evidence"], sources=r["guard"]["sources"],
                         found=any(contains(h["text"], a) for h in r["search"] for a in q["answers"]), seconds=sum(r["seconds"].values())))
good, none = [r for r in rows if r["answers"]], [r for r in rows if not r["answers"]]
summary = dict(split=split, changes=changes, answerable=len(good), right=sum(r["grade"] == "right" for r in good),
               grades=Counter(r["grade"] for r in good), before_guard=Counter(r["draft_grade"] for r in good),
               unanswerable=len(none), refused=sum(r["grade"] == "refused" for r in none), refused_before_guard=sum(r["draft_grade"] == "refused" for r in none),
               with_source=sum(bool(r["sources"]) for r in good if r["grade"] == "right"), seconds_per_question=round((time.time() - t0) / len(rows), 1))
tag = "_".join([split] + [f"{k}-{v}" for k, v in changes.items()])
Path("reports", f"eval_{tag}.json").write_text(json.dumps(dict(summary=summary, rows=rows), indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
print(json.dumps(summary))
for r in rows:
    if r["grade"] != ("right" if r["answers"] else "refused"):
        print(f"- [{r['grade']}, draft {r['draft_grade']}, found {r['found']}] {r['question']} => {r['answers']} | {r['draft'][:170]!r} {r['unsupported']}")
