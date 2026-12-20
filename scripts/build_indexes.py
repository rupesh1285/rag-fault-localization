"""Build every index the experiments need (each is kept on disk)."""
import time

from rag.config import Config
from rag.search import index_for
from rag.suspects import FAULTS, SPARES, swap

base, seen = Config(), set()
for doc in ({}, FAULTS["parser"], FAULTS["chunking"]):
    for names in ((), ("parser",), ("chunking",), ("parser", "chunking")):
        c = swap(base.but(**doc), names)
        key = (c.parser, c.chunker, c.chunk_words)
        if key not in seen:
            seen.add(key)
            t = time.time()
            print(key, index_for(c).size, "passages", round(time.time() - t), "s", flush=True)
