"""The whole system: question in, answer with sources out, and a black box record of every stage."""
import hashlib
import json
import time
from pathlib import Path

from . import guard
from .config import Config
from .model import writer
from .search import index_for

PROMPTS = {
    "grounded": """Answer the question using only the numbered passages from software documentation.

{context}

Question: {question}

Rules:
- Start with the answer itself, in one or two short sentences. Copy names and values exactly.
- After each fact, add the number of the passage it comes from, like [2].
- If the passages do not answer the question, reply exactly: {not_found}""",
}


def build_prompt(question, hits, cfg):
    context = "\n\n".join(f"[{i}] {h['passage'].full()}" for i, h in enumerate(hits, 1))
    return PROMPTS[cfg.prompt].format(context=context, question=question, not_found=guard.NOT_FOUND)


def answer(question, cfg=Config(), samples=1, save=None):
    """Returns one record per sample. A record holds everything needed to run the question again."""
    clock, times = time.perf_counter(), {}

    def lap(name):
        nonlocal clock
        now = time.perf_counter()
        times[name], clock = round(now - clock, 3), now

    index = index_for(cfg)
    hits = index.find(question, cfg)
    lap("search")
    evidence = guard.has_evidence(hits, cfg)
    prompt = build_prompt(question, hits, cfg) if evidence else None
    texts = writer(cfg.writer).write(prompt, cfg, samples) if evidence else [dict(text=guard.NOT_FOUND, tokens=[], prompt_tokens=0, finished=True)] * samples
    lap("answer")
    records = []
    for i, t in enumerate(texts):
        good, bad = guard.cited(t["text"], hits)
        missing = guard.unsupported(t["text"], hits, question) if cfg.check_sources and evidence else []
        records.append(dict(
            question=question, config=cfg.but(seed=cfg.seed + i).as_dict(),
            versions=dict(index=index.key, passages=index.size),
            search=[{k: v for k, v in h.items() if k != "passage"} | dict(page=h["passage"].page, heading=h["passage"].heading, text=h["passage"].text) for h in hits],
            prompt=prompt, draft=t["text"], tokens=t["tokens"], prompt_tokens=t["prompt_tokens"], finished=t["finished"],
            guard=dict(evidence=evidence, sources=good, unknown_sources=bad, unsupported=missing),
            answer=guard.NOT_FOUND if missing else t["text"], seconds=dict(times),
        ))
    if save:
        for r in records:
            name = hashlib.sha256(json.dumps([r["question"], r["config"], r["versions"]], sort_keys=True).encode()).hexdigest()[:12]
            Path(save).mkdir(parents=True, exist_ok=True)
            Path(save, f"{name}.json").write_text(json.dumps(r, indent=1, ensure_ascii=False), encoding="utf-8")
    return records


def replay(record):
    """Run a saved record again with the same settings. Identical unless the code, model or documents changed."""
    return answer(record["question"], Config(**record["config"]))[0]
