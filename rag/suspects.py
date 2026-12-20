"""The eight suspects: settings that can cause a wrong answer, a tested replacement for each, and known faults."""

# suspect -> (stage, settings it owns)
SUSPECTS = {
    "parser": ("document", ("parser",)),
    "chunking": ("document", ("chunker", "chunk_words")),
    "matching": ("search", ("matcher",)),
    "reranking": ("search", ("rerank",)),
    "passages": ("search", ("top_passages",)),
    "prompt": ("answer", ("prompt",)),
    "sampling": ("answer", ("temperature", "top_k", "top_p")),
    "evidence": ("guard", ("min_relevance",)),
}

# Parts the detective puts in. None equals the normal setting, so a fix is never just "undo".
# scripts/check_spares.py proves that each works on questions the normal system gets right.
SPARES = {
    "parser": dict(parser="plain"),
    "chunking": dict(chunker="windows", chunk_words=220),
    "matching": dict(matcher="meaning"),
    "reranking": dict(rerank="score"),
    "passages": dict(top_passages=8),
    "prompt": dict(prompt="cite"),
    "sampling": dict(temperature=0.0, top_k=0, top_p=1.0),
    "evidence": dict(min_relevance=-2.0),
}

# Faults put in on purpose, so that the true cause is known
FAULTS = {
    "parser": dict(parser="lossy"),
    "chunking": dict(chunker="windows", chunk_words=30),
    "matching": dict(matcher="weak"),
    "reranking": dict(rerank="cut"),
    "passages": dict(top_passages=1),
    "prompt": dict(prompt="loose"),
    "sampling": dict(temperature=2.0, top_k=0, top_p=1.0),
    "evidence": dict(min_relevance=8.0),
}


def swap(cfg, names):
    for n in names:
        cfg = cfg.but(**SPARES[n])
    return cfg
