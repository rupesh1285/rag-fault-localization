"""Is an answer right? Checked by rule, not by another model."""
import re

from .guard import refused


def flat(text):
    return re.sub(r"\s+", " ", re.sub(r"[`\"'*]", "", text.lower()))


def contains(text, phrase):
    """The phrase stands on its own in the text: `top_k` is not found inside `top_k_mask`."""
    return re.search(rf"(?<![a-z0-9_]){re.escape(flat(phrase).strip())}(?![a-z0-9_])", flat(text)) is not None


def grade(answer, accepted):
    """right, wrong or refused. For an unanswerable question only refusing is right."""
    answer = re.sub(r"\[\d+\]", "", answer)  # source marks are not answers
    if refused(answer) and not any(contains(answer, a) for a in accepted):
        return "refused"
    return "right" if any(contains(answer, a) for a in accepted) else "wrong"
