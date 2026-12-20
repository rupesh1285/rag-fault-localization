"""How the next token is chosen: temperature, then top-k, then top-p, then a random draw."""
import numpy as np


def distribution(logits, temperature, top_k=0, top_p=1.0):
    """Token ids that may be drawn and their probabilities, most likely first."""
    logits = np.asarray(logits, dtype=np.float64)
    if temperature <= 0:  # greedy: always the most likely token
        return np.array([int(logits.argmax())]), np.array([1.0])
    # Keep the k highest scores
    k = min(top_k, logits.size) if top_k > 0 else logits.size
    ids = np.argpartition(-logits, k - 1)[:k]
    ids = ids[np.lexsort((ids, -logits[ids]))]
    # Low temperature sharpens the distribution, high temperature flattens it
    z = logits[ids] / temperature
    p = np.exp(z - z.max())
    p /= p.sum()
    # Keep the smallest set of tokens whose probabilities add up to top_p
    if top_p < 1:
        keep = int(np.searchsorted(np.cumsum(p), top_p) + 1)
        ids, p = ids[:keep], p[:keep]
        p /= p.sum()
    return ids, p


def draw(logits, rng, temperature, top_k=0, top_p=1.0):
    """One token: (id, chance it had of being drawn, number of tokens that were possible)."""
    ids, p = distribution(logits, temperature, top_k, top_p)
    i = min(int(np.searchsorted(np.cumsum(p), rng.random(), side="right")), len(ids) - 1) if len(ids) > 1 else 0
    return int(ids[i]), float(p[i]), len(ids)
