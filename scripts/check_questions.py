"""Every accepted answer must really be in the docs of that library. Writes questions/questions.json, split for tuning and final tests."""
import json
import random
import re
from pathlib import Path

from rag.documents import read_all
from rag.grade import contains

SEED = 5


def main():
    docs, bad, out = {}, [], []
    for s in read_all():
        docs.setdefault(s.page.split("/")[0], []).append(s)
    for line in Path("questions/answerable.txt").read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        library, question, answers = (x.strip() for x in line.split(" | "))
        answers = [a.strip() for a in answers.split(";;")]
        found = {a: sum(contains(s.heading + " " + s.text, a) for s in docs[library]) for a in answers}
        if not any(found.values()):
            bad.append((question, found))
        out.append(dict(library=library, question=question, answers=answers))
    for q in Path("questions/unanswerable.txt").read_text(encoding="utf-8").splitlines():
        if q.strip() and not q.startswith("#"):
            out.append(dict(library=None, question=q.strip(), answers=[]))
    # Tuning questions may be looked at; final questions only at the end of a phase
    groups = {}
    for q in out:
        groups.setdefault(q["library"], []).append(q)
    for g in groups.values():
        random.Random(SEED).shuffle(g)
        for i, q in enumerate(g):
            q["split"] = "tune" if i < len(g) * 0.4 else "final"
    Path("questions/questions.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print({k or "unanswerable": (len(g), sum(q["split"] == "tune" for q in g)) for k, g in groups.items()}, "not in docs:", bad)


if __name__ == "__main__":
    main()
