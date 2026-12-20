"""Every setting of the pipeline in one place, grouped by stage, so that one run can be repeated exactly."""
from dataclasses import asdict, dataclass, fields, replace

STAGES = {  # stage -> its settings; the detective swaps these
    "document": ("parser", "chunker", "chunk_words"),
    "search": ("dense", "keywords", "candidates", "rerank", "top_passages"),
    "answer": ("prompt", "temperature", "top_k", "top_p", "max_tokens", "seed"),
    "guard": ("min_relevance", "check_sources"),
}


@dataclass(frozen=True)
class Config:
    parser: str = "markdown"
    chunker: str = "sections"
    chunk_words: int = 180
    dense: bool = True
    keywords: bool = True
    candidates: int = 30  # how many chunks each search hands to the reranker
    rerank: bool = True
    top_passages: int = 5
    prompt: str = "grounded"
    temperature: float = 0.2
    top_k: int = 40
    top_p: float = 0.9
    max_tokens: int = 160
    seed: int = 0
    min_relevance: float = -8.0  # reranker score below which nothing counts as evidence
    check_sources: bool = True

    def but(self, **changes):
        return replace(self, **changes)

    def as_dict(self):
        return asdict(self)


assert sorted(sum(STAGES.values(), ())) == sorted(f.name for f in fields(Config))
