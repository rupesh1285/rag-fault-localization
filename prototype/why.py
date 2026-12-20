import json
from collections import defaultdict
cs=json.load(open("cases_160_skip140.json"))["cases"]
for f in dict.fromkeys(c["fault"] for c in cs):
    g=[c for c in cs if c["fault"]==f]; print(f"{f:15}",{k:round(sum(c['values'][k] for c in g)/len(g),2) for k in g[0]['values']})
for f in("hot_sampling","loose_prompt"):
    print("==",f)
    for c in [c for c in cs if c["fault"]==f and c["replay"]!="answer"][:9]: print(c["replay"],c["values"],"|",c["q"]["q"][:70],"|",c["q"]["gold"][0][:40],"|",repr(c["answers"][0][:110]))
