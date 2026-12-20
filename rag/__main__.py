"""python -m rag "your question" """
import sys

from .pipeline import answer

r = answer(" ".join(sys.argv[1:]), save="runs")[0]
print(r["answer"])
for n in r["guard"]["sources"]:
    print(f"  [{n}] {r['search'][n - 1]['page']} > {r['search'][n - 1]['heading']}")
if r["guard"]["unsupported"]:
    print("  Held back, not in the sources:", r["guard"]["unsupported"], "| draft:", r["draft"])
