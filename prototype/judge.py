"""Baseline: a bigger model reads the trace and names the broken stage."""
import json, re, sys
from collections import Counter
from rag import FAULTS
from llm import LLM

file = sys.argv[1]
data = json.load(open(file))
cases = data["cases"]
TEXT = """A question-answering system works in three stages:
- document: source files are parsed into text and cut into passages
- search: the most relevant passages are picked from the index
- answer: a language model writes the answer from the picked passages, using a prompt and sampling settings

Exactly one stage is broken. Find it.

Question: {q}
Expected answer: {gold}
Answers given in 3 runs: {answers}

Passages picked by the search stage:
{ps}
{extra}
First reason in 2 or 3 sentences. Then write a last line: STAGE: document, STAGE: search or STAGE: answer"""
DESC = {"words120": "120-word windows", "words12": "12-word windows", "dense": "384-dimension embeddings",
        "dense_cut": "embeddings cut to 12 dimensions", "dense_mid": "embeddings cut to 48 dimensions"}

def extra(c, on):
    if not on:
        return ""
    from rag import PROMPTS
    s = c["settings"]
    return (f"\nSettings: passages are {DESC[s['chunk']]}; search uses {DESC[s['search']]}, top {s['k']}; temperature {s['temp']}, top_p {s['top_p']}; "
            f"answer prompt: {PROMPTS[s['prompt']].replace('{ctx}', '<passages>').replace('{q}', '<question>')!r}\n")

llm = LLM("models/judge", 1)
for key, on in (("judge", False), ("judge_settings", True)):
    jobs = [(TEXT.format(q=c["q"]["q"], gold=c["q"]["gold"][0], answers=[a[:300] for a in c["answers"]], ps="\n".join(f"({i+1}) {p}" for i, p in enumerate(c["passages"])), extra=extra(c, on)), 0, 1, 1) for c in cases]
    for c, a in zip(cases, llm.ask(jobs, 170)):
        m = re.findall(r"STAGE:\W*(document|search|answer)", a[0], re.I)
        c[key], c[key + "_text"] = (m[-1].lower() if m else "unknown"), a[0]
json.dump(data, open(file, "w"), indent=1)
