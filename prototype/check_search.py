"""Does each document/search fault really hurt, before any LLM is involved?"""
import random
from rag import *
rng=random.Random(SEED); qs=rng.sample(QUESTIONS,300)
cfgs={"healthy":HEALTHY}|{n:HEALTHY|c for n,(s,c) in FAULTS.items() if s!="answer"}|{"swap_"+n:HEALTHY|c for n,c in SWAPS.items()}
for n,c in cfgs.items():
    cs=chunks(c["parse"],c["chunk"])
    hit=sum(has_gold(" ".join(passages(c,q["q"])),q["gold"]) for q in qs)/3
    print(f"{n:16} chunks {len(cs):5}  answer text among passages {hit:.0f}%")
