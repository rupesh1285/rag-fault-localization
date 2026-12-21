"""Stage 2: meaning search and keyword search in a vector database, then a reranker."""
import atexit
import hashlib
import json
import math
import re
import zlib
from collections import Counter
from functools import lru_cache
from pathlib import Path

import numpy as np
from qdrant_client import QdrantClient, models as qm

from .documents import Passage, passages
from .encoders import ENCODER, embed, relevance

QUERY_PREFIX = "Represent this sentence for searching relevant passages: "  # the encoder was trained with it
INDEX = Path("data/index")


def words(text):
    """Lowercase words; `response_model` gives the whole name and its parts."""
    out = []
    for w in re.findall(r"[a-z0-9_]+", text.lower()):
        out.append(w)
        if "_" in w.strip("_"):
            out += [p for p in w.split("_") if p]
    return out


def term_id(word):
    return zlib.crc32(word.encode())


def sparse(text, average, k1=1.2, b=0.75):
    """BM25 term weights; the database multiplies in how rare each word is."""
    counts = Counter(words(text))
    length = sum(counts.values())
    weights = Counter()
    for w, n in counts.items():
        weights[term_id(w)] += n * (k1 + 1) / (n + k1 * (1 - b + b * length / average))
    return qm.SparseVector(indices=list(weights), values=list(weights.values()))


class Index:
    """One vector database collection for one way of reading and cutting the documents."""

    def __init__(self, cfg):
        items = passages(cfg)
        key = hashlib.sha256(json.dumps([ENCODER, [p.full() for p in items]]).encode()).hexdigest()[:16]
        folder = INDEX / key
        ready = (folder / "ready").exists()
        self.size, self.key = len(items), key
        self.db = QdrantClient(path=str(folder))
        atexit.register(self.db.close)
        if not ready:
            self._build(items)
            (folder / "ready").touch()

    def _build(self, items):
        texts = [p.full() for p in items]
        average = sum(len(words(t)) for t in texts) / len(texts)
        vectors = embed(texts)
        if self.db.collection_exists("docs"):
            self.db.delete_collection("docs")
        self.db.create_collection(
            "docs",
            vectors_config={"meaning": qm.VectorParams(size=vectors.shape[1], distance=qm.Distance.COSINE)},
            sparse_vectors_config={"words": qm.SparseVectorParams(modifier=qm.Modifier.IDF)},
        )
        self.db.upload_points("docs", [
            qm.PointStruct(id=i, vector={"meaning": v.tolist(), "words": sparse(t, average)},
                           payload=dict(page=p.page, heading=p.heading, text=p.text))
            for i, (p, t, v) in enumerate(zip(items, texts, vectors))
        ])

    def find(self, question, cfg):
        """Ranked hits with the reason each one was picked."""
        rankings = {}
        if cfg.matcher == "weak":
            rankings["meaning"] = self._weak(embed([QUERY_PREFIX + question])[0], cfg.candidates)
        if cfg.matcher in ("meaning", "both"):
            vector = embed([QUERY_PREFIX + question])[0].tolist()
            rankings["meaning"] = self._query(vector, "meaning", cfg.candidates)
        if cfg.matcher in ("words", "both"):
            counts = Counter(term_id(w) for w in words(question))
            query = qm.SparseVector(indices=list(counts), values=[float(v) for v in counts.values()])
            rankings["words"] = self._query(query, "words", cfg.candidates)
        fused, hits = Counter(), {}
        for name, points in rankings.items():
            for rank, p in enumerate(points, 1):  # reciprocal rank fusion
                fused[p.id] += 1 / (60 + rank)
                hit = hits.setdefault(p.id, dict(id=p.id, passage=Passage(**p.payload), ranks={}))
                hit["ranks"][name] = rank
        order = sorted(hits, key=lambda i: (-fused[i], i))[:cfg.candidates]
        out = [hits[i] | dict(fused=round(fused[i], 5)) for i in order]
        if cfg.rerank != "none" and out:
            texts = [h["passage"].full() for h in out]
            if cfg.rerank == "cut":  # a broken reranker that sees only the first words
                texts = [" ".join(t.split()[:8]) for t in texts]
            scores = relevance(question, texts)
            for h, s in zip(out, scores):
                h["relevance"] = round(float(s), 3)
            if cfg.rerank != "score":  # "score" keeps the search order, but the guard still gets its score
                out.sort(key=lambda h: -h["relevance"])
        return out[:cfg.top_passages]

    def _weak(self, vector, limit, dims=8):
        """A broken meaning search: embeddings cut to a few numbers."""
        if not hasattr(self, "_cut"):
            points = self.db.scroll("docs", limit=self.size, with_vectors=["meaning"], with_payload=True)[0]
            cut = np.array([p.vector["meaning"][:dims] for p in points])
            self._cut = points, cut / np.linalg.norm(cut, axis=1, keepdims=True)
        points, cut = self._cut
        return [points[i] for i in np.argsort(-(cut @ vector[:dims]), kind="stable")[:limit]]

    def _query(self, query, using, limit):
        return self.db.query_points("docs", query=query, using=using, limit=limit, with_payload=True).points


@lru_cache(None)  # a closed index keeps its lock, so none is ever dropped
def _index(parser, chunker, chunk_words):
    from .config import Config
    return Index(Config(parser=parser, chunker=chunker, chunk_words=chunk_words))


def index_for(cfg):
    return _index(cfg.parser, cfg.chunker, cfg.chunk_words)
