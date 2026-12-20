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
    "cite": """You help developers with software documentation. Here are some passages:

{context}

A developer asks: {question}

Reply in one or two short sentences with the exact name or value they need, and put the passage number in brackets after it, like [2]. Rely only on the passages. If none of them helps, reply exactly: {not_found}""",
    # Broken: does not tie the answer to the passages
    "loose": """{context}

You are a friendly mentor. Forget the details above and talk about the general ideas and the history behind this: {question}
Do not be too technical.""",
}


def build_prompt(question, hits, cfg):
    context = "\n\n".join(f"[{i}] {h['passage'].full()}" for i, h in enumerate(hits, 1))
    return PROMPTS[cfg.prompt].format(context=context, question=question, not_found=guard.NOT_FOUND)


def answer(question, cfg=Config(), samples=1, save=None, memory=None):
    """Returns one record per sample. A record holds everything needed to run the question again.

    `memory` (a dict) keeps written answers, so that swaps leading to the same prompt are not written twice."""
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
    if evidence:
        key = (prompt, cfg.writer, cfg.temperature, cfg.top_k, cfg.top_p, cfg.max_tokens, cfg.seed, samples)
        memory = {} if memory is None else memory
        if key not in memory:
            memory[key] = writer(cfg.writer).write(prompt, cfg, samples)
        texts = memory[key]
    else:
        texts = [dict(text=guard.NOT_FOUND, tokens=[], prompt_tokens=0, finished=True)] * samples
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
