import json, sys, random
from collections import Counter
from rag import FAULTS
d = json.load(open(sys.argv[1])); cs = d["cases"]
print(f"healthy {d['healthy']:.0%}, cases {len(cs)}", {k: f"{v:.0%}" for k, v in d["rates"].items()})
rng = random.Random(0)
for m in ("replay", "both", "rule", "judge", "judge_settings"):
    if m not in cs[0]: continue
    ok = [c[m] == c["stage"] for c in cs]
    boot = sorted(sum(rng.choices(ok, k=len(ok))) / len(ok) for _ in range(2000))
    per = {n: f"{sum(c[m]==c['stage'] for c in cs if c['fault']==n)}/{sum(c['fault']==n for c in cs)}" for n in FAULTS}
    macro = sum(eval(x) for x in per.values() if not x.endswith("/0")) / sum(not x.endswith("/0") for x in per.values())
    print(f"{m:15} {sum(ok)/len(ok):.0%} (95% {boot[50]:.0%}-{boot[1949]:.0%}) mean over faults {macro:.0%}", per)
    print("   ", {s: dict(Counter(c[m] for c in cs if c["stage"] == s)) for s in ("document", "search", "answer")})
