"""A small RAG pipeline whose every stage can be swapped, plus the faults and the replay swaps."""
import random
import re
import string
from functools import lru_cache
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq
from rank_bm25 import BM25Okapi
from sentence_transformers import SentenceTransformer

DATA = "data/squad_v2/validation-00000-of-00001.parquet"
SEED = 7

# The pipeline as its developer wants it
HEALTHY = dict(parse="full", chunk="words120", search="dense", k=3, prompt="grounded", temp=0.3, top_p=0.9)

# Known faults: one setting broken at a time -> (stage, broken settings)
FAULTS = {
    "lost_text": ("document", dict(parse="lossy")),          # parser silently drops sentences
    "tiny_chunks": ("document", dict(chunk="words12")),      # facts cut away from their context
    "weak_embedding": ("search", dict(search="dense_cut")),  # embeddings cut to a few dimensions
    "low_k": ("search", dict(search="dense_mid", k=1)),      # only one passage, mediocre ranking
    "hot_sampling": ("answer", dict(temp=1.9, top_p=1.0)),   # too much randomness
    "loose_prompt": ("answer", dict(prompt="loose")),        # prompt does not tie the answer to the text
}

# What the detective may try. None of these equals the healthy value, so a fix is not just "undo".
SWAPS = {
    "document": dict(parse="reparse", chunk="sentences4"),
    "search": dict(search="hybrid", k=5),
    "answer": dict(prompt="cite", temp=0.0, top_p=1.0),
}

PROMPTS = {
    "grounded": "Use the passages to answer the question.\n\n{ctx}\n\nQuestion: {q}\nAnswer briefly, using the passages. If they do not contain the answer, say \"not found\".",
    "strict": "Passages:\n{ctx}\n\nCopy the shortest phrase from the passages that answers this question: {q}\nIf no passage answers it, write: not found",
    "cite": "Read these passages carefully.\n\n{ctx}\n\nNow answer this question in one short sentence, based only on what the passages say: {q}",
    "reader": "Question: {q}\n\nFind the answer in this text and state it in a few words.\n\n{ctx}\n\nAnswer to \"{q}\":",
    "loose": "{ctx}\n\nYou are a creative assistant. Forget about being literal and share your own thoughts on: {q}",
}


def load():
    rows = pq.read_table(DATA).to_pylist()
    docs = {}
    for r in rows:
        docs.setdefault(r["title"], [])
        if r["context"] not in docs[r["title"]]:
            docs[r["title"]].append(r["context"])
    questions = [
        dict(id=r["id"], title=r["title"], q=r["question"].strip(), gold=sorted(set(r["answers"]["text"])), context=r["context"])
        for r in rows if r["answers"]["text"]
    ]
    return docs, questions


def sentences(text):
    return [s for s in re.split(r"(?<=[.!?])\s+", text.replace("\n", " ")) if s]


DOCS, QUESTIONS = load()


@lru_cache(None)
def parsed(parse):
    """Document text after parsing. 'reparse' is a second, independent read of the source."""
    out = {}
    for title, paras in DOCS.items():
        if parse == "lossy":
            rng = random.Random(title)
            paras = [" ".join(s for s in sentences(p) if rng.random() > 0.35) for p in paras]
        out[title] = " ".join(paras)
    return out


@lru_cache(None)
def chunks(parse, chunk):
    out = []
    for title, text in parsed(parse).items():
        name = title.replace("_", " ")
        if chunk.startswith("words"):
            size = int(chunk[5:])
            words, step = text.split(), max(size - size // 5, 1)
            parts = [" ".join(words[i:i + size]) for i in range(0, len(words), step)]
        else:
            size = int(chunk[9:])
            sents = sentences(text)
            parts = [" ".join(sents[i:i + size]) for i in range(0, len(sents), size - 1)]
        out += [f"[{name}] {p}" for p in parts if p]
    return out


@lru_cache(None)
def encoder():
    return SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2", device="cpu")


@lru_cache(None)
def vectors(parse, chunk):
    file = Path(f"data/vec_{parse}_{chunk}.npy")  # delete these files if the chunking code changes
    if not file.exists():
        np.save(file, encoder().encode(chunks(parse, chunk), batch_size=128, normalize_embeddings=True))
    return np.load(file)


@lru_cache(None)
def bm25(parse, chunk):
    return BM25Okapi([tokens(c) for c in chunks(parse, chunk)])


def tokens(text):
    return re.findall(r"\w+", text.lower())


@lru_cache(None)
def query_vector(q):
    return encoder().encode([q], normalize_embeddings=True)[0]


@lru_cache(None)
def retrieve(parse, chunk, search, k, q):
    """Indices of the k best chunks."""
    vec, qv = vectors(parse, chunk), query_vector(q)
    cut = {"dense_cut": 12, "dense_mid": 48}.get(search)
    if cut:
        vec, qv = vec[:, :cut], qv[:cut]
        vec = vec / (np.linalg.norm(vec, axis=1, keepdims=True) + 1e-9)
    dense = np.argsort(-(vec @ qv))[:60]
    if search != "hybrid":
        return tuple(int(i) for i in dense[:k])
    words = np.argsort(-bm25(parse, chunk).get_scores(tokens(q)))[:60]
    score = {}
    for ranking in (dense, words):  # reciprocal rank fusion
        for rank, i in enumerate(ranking):
            score[int(i)] = score.get(int(i), 0) + 1 / (60 + rank)
    return tuple(sorted(score, key=score.get, reverse=True)[:k])


def passages(cfg, q):
    all_chunks = chunks(cfg["parse"], cfg["chunk"])
    return [all_chunks[i] for i in retrieve(cfg["parse"], cfg["chunk"], cfg["search"], cfg["k"], q)]


def prompt(cfg, q):
    ctx = "\n\n".join(f"({i + 1}) {p}" for i, p in enumerate(passages(cfg, q)))
    return PROMPTS[cfg["prompt"]].format(ctx=ctx, q=q)


def norm(text):
    text = "".join(c for c in text.lower() if c not in string.punctuation)
    return " ".join(w for w in text.split() if w not in ("a", "an", "the"))


def correct(answer, gold):
    """The expected phrase appears as whole words in a short answer."""
    a = norm(answer)
    return len(a.split()) <= 60 and any(g and f" {g} " in f" {a} " for g in map(norm, gold))


def has_gold(text, gold):
    t = f" {norm(text)} "
    return any(g and f" {g} " in t for g in map(norm, gold))
