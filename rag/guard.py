"""Guardrails: no answer without evidence, and no answer whose facts are missing from the sources."""
import re

NOT_FOUND = "I could not find this in the documents."
MARK = re.compile(r"\[\d+(?:\s*,\s*\d+)*\]")  # source marks: [2] or [2, 3]


def has_evidence(hits, cfg):
    """Before writing: is at least one passage relevant enough? Without a reranker there is no score to judge by."""
    scores = [h["relevance"] for h in hits if "relevance" in h]
    return bool(hits) and (not scores or max(scores) >= cfg.min_relevance)


def facts(answer):
    """Things a reader could copy and be hurt by: code names, flags and numbers."""
    text = re.sub(r"```.*?(```|$)", "", answer, flags=re.S)  # example code may use made-up names
    text = MARK.sub("", text)
    text = re.sub(r"(?m)^\s*\d+\.\s", "", text)  # list numbers
    names = re.findall(r"`([^`\n]+)`", text)
    names += re.findall(r"\b[A-Za-z]+_\w+\b|\b[A-Z][a-z0-9]+[A-Z]\w+\b", text)  # snake_case, CamelCase
    numbers = re.findall(r"(?<![\w.])\d+(?:\.\d+)?(?![\w.]*\w)", text)
    return list(dict.fromkeys(n.strip() for n in names + numbers if n.strip()))


def flat(text):
    return re.sub(r"[\s\"'`]+", "", text.lower())


def unsupported(answer, hits, question=""):
    """Facts in the answer that appear neither in the passages nor in the question."""
    source = flat(question + " ".join(h["passage"].full() for h in hits))
    return [f for f in facts(answer) if flat(f) not in source and not all(flat(part) in source for part in f.split())]


def cited(answer, hits):
    """Source numbers used in the answer, and those that do not exist."""
    marks = sorted({int(n) for m in MARK.findall(answer) for n in re.findall(r"\d+", m)})
    return [n for n in marks if 1 <= n <= len(hits)], [n for n in marks if not 1 <= n <= len(hits)]


def refused(answer):
    return bool(re.search(r"could not find this|not found in the (documents|passages)|(do|does) not (contain|mention|provide|specify|include) ", answer, re.I))
