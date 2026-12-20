"""A swap is only usable if it works on its own. Checked on the old 140 questions only."""
import random
from rag import *
from llm import LLM
l=LLM("models/writer"); qs=random.Random(SEED).sample(QUESTIONS,140)
def rate(c): return sum(correct(x,q["gold"]) for a,q in zip(l.ask([(prompt(c,q["q"]),c["temp"],c["top_p"],3) for q in qs]),qs) for x in a)/420
print("healthy",round(rate(HEALTHY),2),flush=True)
for p in("strict","cite","reader"): print(p,round(rate(HEALTHY|dict(prompt=p,temp=0.0,top_p=1.0)),2),flush=True)
for s in("document","search"): print(s,round(rate(HEALTHY|SWAPS[s]),2),flush=True)
