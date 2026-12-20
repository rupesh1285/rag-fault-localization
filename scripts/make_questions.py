"""Draft test questions from the docs with the local 7B model, then keep only those that pass checks.

The drafts are machine-written, so they are read by a person before use (see questions/README.md).
"""
import json
import random
import re
import sys
import time

import openvino_genai as g
from transformers import AutoTokenizer

from rag.documents import read_all

MODEL, PER_LIBRARY, SEED = "models/judge", int(sys.argv[1]) if len(sys.argv) > 1 else 90, 11
DRAFT = """Here is part of the {lib} documentation ("{heading}"):

{text}

Write one question that a developer would really ask and that this text answers.
- The question must make sense to someone who has not seen this text. Name {lib} in it. Never say "the text", "this section" or "the example".
- It must have exactly one correct answer, a fact about how {lib} works, not a detail of an example.
- The answer must be copied exactly from the text: a name, value or short phrase of 1 to 6 words.
Reply with JSON only: {{"question": "...", "answer": "..."}}"""
CHECK = "{lib} documentation:\n\n{text}\n\nQuestion: {q}\nAnswer with a name, value or short phrase only."


def norm(s):
    return " ".join(re.findall(r"[a-z0-9_.+\-]+", s.lower().replace("`", "")))


class Batch:
    def __init__(self):
        s = g.SchedulerConfig()
        s.cache_size, s.max_num_seqs, s.max_num_batched_tokens = 1, 24, 2048
        self.pipe, self.tok = g.ContinuousBatchingPipeline(MODEL, s, "GPU"), AutoTokenizer.from_pretrained(MODEL)

    def __call__(self, prompts, tokens):
        c = g.GenerationConfig()
        c.max_new_tokens = tokens
        texts = [self.tok.apply_chat_template([{"role": "user", "content": p}], tokenize=False, add_generation_prompt=True) for p in prompts]
        return [r.m_generation_ids[0].strip() for r in self.pipe.generate(texts, [c] * len(texts))]


def main():
    t0, rng = time.time(), random.Random(SEED)
    pool = {}
    for s in read_all():
        prose = re.sub(r"```.*?```", "", s.text, flags=re.S)
        if 40 <= len(prose.split()) <= 350:
            pool.setdefault(s.page.split("/")[0], []).append(s)
    picked = [s for lib in sorted(pool) for s in rng.sample(pool[lib], min(PER_LIBRARY, len(pool[lib])))]
    ask, lib = Batch(), lambda s: s.page.split("/")[0]
    print(len(picked), "sections", round(time.time() - t0), "s", flush=True)
    drafts = ask([DRAFT.format(lib=lib(s), heading=s.heading, text=s.text[:3500]) for s in picked], 90)
    print("drafted", round(time.time() - t0), "s", flush=True)
    kept, why = [], {}
    for s, d in zip(picked, drafts):
        try:
            j = json.loads(re.search(r"\{.*\}", d, re.S)[0])
            q, a = j["question"].strip(), j["answer"].strip().strip("`.\"'")
        except (TypeError, ValueError, KeyError, AttributeError):
            reason = "not JSON"
        else:
            reason = ("answer not in text" if norm(a) not in norm(s.text) or not norm(a) else
                      "answer too long" if len(a.split()) > 6 else
                      "answer given away" if norm(a) in norm(q) else
                      "library not named" if lib(s) not in q.lower() else
                      "points at the text" if re.search(r"\b(this|the) (text|section|example|documentation|passage|guide)\b", q, re.I) else None)
            if not reason:
                kept.append(dict(library=lib(s), page=s.page, heading=s.heading, question=q, answer=a, text=s.text[:3500]))
        if reason:
            why[reason] = why.get(reason, 0) + 1
    replies = ask([CHECK.format(lib=k["library"], text=k["text"], q=k["question"]) for k in kept], 30)
    final = [{n: v for n, v in k.items() if n != "text"} for k, r in zip(kept, replies) if norm(k["answer"]) in norm(r)]
    why["second reading gave another answer"] = len(kept) - len(final)
    json.dump(final, open("questions/drafts.json", "w", encoding="utf-8", newline="\n"), indent=1, ensure_ascii=False)
    print(len(final), "kept; dropped:", why, round(time.time() - t0), "s")


if __name__ == "__main__":
    main()
