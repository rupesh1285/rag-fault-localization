import sys, time
from collections import Counter
from rag.config import Config
from rag.search import index_for
from rag.documents import passages
c=Config(); ps=passages(c); n=sorted(len(p.text.split()) for p in ps)
print(len(ps),"passages",Counter(p.library for p in ps),"words median",n[len(n)//2],"p95",n[int(len(n)*.95)],"max",n[-1])
t=time.time(); ix=index_for(c); print("index",round(time.time()-t,1),"s")
for q in sys.argv[1:]:
    t=time.time(); hs=ix.find(q,c); print("\n##",q,round(time.time()-t,2),"s")
    for h in hs: print("  ",h["relevance"],h["ranks"],h["passage"].page,"|",h["passage"].heading,"|",h["passage"].text[:70].replace("\n"," "))
