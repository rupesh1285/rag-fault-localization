import random
from rag import *
from llm import LLM
qs=random.Random(SEED).sample(QUESTIONS,40); l=LLM("models/writer")
for name in("grounded","strict"):
    c=HEALTHY|{"prompt":name}
    A=l.ask([(prompt(c,q["q"]),.3,.9,3) for q in qs]); B=l.ask([(prompt(c|{"search":"hybrid","k":5},q["q"]),.3,.9,3) for q in qs])
    print(name,[round(sum(correct(x,q["gold"]) for a,q in zip(Z,qs) for x in a)/120,2) for Z in(A,B)])
    if name=="grounded":
        for a,q in zip(A,qs):
            if not all(correct(x,q["gold"]) for x in a): print("-",has_gold(" ".join(passages(c,q["q"])),q["gold"]),"|",q["q"][:95],"|",q["gold"][:2],"|",a[0][:130].replace("\n"," "))
for p,k in [("full","words120"),("lossy","words120"),("full","words12"),("reparse","sentences4"),("lossy","sentences4"),("reparse","words120")]: vectors(p,k)
