"""Break one stage at a time, then see whether replay finds the broken stage.

Decided before looking at results:
- a question is used only if the healthy pipeline answers it 3 times out of 3
- a case is a question the broken pipeline gets right at most 1 time out of 3
- replay verdict = stage with the highest Shapley value over all 8 on/off combinations of the
  three swaps; a tie goes to the earlier stage; no gain at all = "unknown" (counted as wrong)
"""
import json, os, random, sys, time
from itertools import combinations
from math import factorial
from rag import *
from llm import LLM

N_Q, CAP, N = int(sys.argv[1]), int(sys.argv[2]), 3
STAGES = list(SWAPS)
t0 = time.time()
llm = LLM("models/writer")
log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
log("model ready")

def run(pairs):
    ans = llm.ask([(prompt(c, q["q"]), c["temp"], c["top_p"], N) for c, q in pairs])
    return [(a, sum(correct(x, q["gold"]) for x in a) / N) for a, (c, q) in zip(ans, pairs)]

# SKIP leaves out the questions used while building the method
SKIP = int(os.environ.get("SKIP", 0))
used = {q["q"] for q in random.Random(SEED).sample(QUESTIONS, SKIP)} if SKIP else set()
qs = random.Random(SEED + SKIP).sample([q for q in QUESTIONS if q["q"] not in used], N_Q)
OUT = f"cases_{N_Q}_skip{SKIP}.json"
healthy = run([(HEALTHY, q) for q in qs])
good = [q for q, (_, s) in zip(qs, healthy) if s == 1]
log(f"healthy: mean {sum(s for _, s in healthy)/len(qs):.0%}, always right {len(good)}/{len(qs)}")

cases, rates = [], {}
for name, (stage, change) in FAULTS.items():
    cfg = HEALTHY | change
    res = run([(cfg, q) for q in good])
    rates[name] = sum(s for _, s in res) / len(good)
    bad = [dict(fault=name, stage=stage, q=q, answers=a, rate=s) for q, (a, s) in zip(good, res) if s <= 1 / 3 + 1e-9]
    log(f"{name}: right {rates[name]:.0%}, failures {len(bad)}")
    cases += bad[:CAP]

subsets = [s for r in range(4) for s in combinations(STAGES, r)]
pairs = []
for c in cases:
    for s in subsets[1:]:
        cfg = HEALTHY | FAULTS[c["fault"]][1]
        for st in s:
            cfg = cfg | SWAPS[st]
        pairs.append((cfg, c["q"]))
res = run(pairs)
log("replays done", len(pairs))
for i, c in enumerate(cases):
    v = {(): c["rate"]} | {s: res[i * 7 + j][1] for j, s in enumerate(subsets[1:])}
    shap = {st: sum(factorial(len(s)) * factorial(2 - len(s)) / 6 * (v[tuple(x for x in STAGES if x in s or x == st)] - v[s])
                    for s in subsets if st not in s) for st in STAGES}
    cfg = HEALTHY | FAULTS[c["fault"]][1]
    c["values"] = {"+".join(s) or "none": x for s, x in v.items()}
    c["shapley"] = shap
    best = max(shap.values())
    c["replay"] = next(s for s in STAGES if shap[s] >= best - 1e-9) if best > 1e-9 else "unknown"
    ps = passages(cfg, c["q"]["q"])
    name = c["q"]["title"].replace("_", " ")
    index_has = any(has_gold(x, c["q"]["gold"]) for x in chunks(cfg["parse"], cfg["chunk"]) if x.startswith(f"[{name}]"))
    c["rule"] = "answer" if has_gold(" ".join(ps), c["q"]["gold"]) else "search" if index_has else "document"
    c["both"] = c["rule"] if c["replay"] == "unknown" else c["replay"]  # decided before the fresh run
    c["passages"], c["settings"] = ps, cfg
json.dump(dict(rates=rates, healthy=sum(s for _, s in healthy) / len(qs), cases=cases), open(OUT, "w"), indent=1)
for m in ("replay", "rule", "both"):
    log(m, f"{sum(c[m]==c['stage'] for c in cases)}/{len(cases)}",
        {n: f"{sum(c[m]==c['stage'] for c in cases if c['fault']==n)}/{sum(c['fault']==n for c in cases)}" for n in FAULTS})
