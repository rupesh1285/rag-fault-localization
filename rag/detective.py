"""Find which setting caused a wrong answer, by replaying the question with parts swapped.

For each suspect two questions are asked:
  enough  - swap only this part: does the answer become right?
  needed  - swap every part except this one: does the answer stay wrong?
The culprit is the suspect with the strongest evidence (enough + needed). Close calls and answers
that are only sometimes wrong get more samples; suspects that stay level are all named.
"""
from .config import Config
from .grade import grade
from .pipeline import answer
from .suspects import SUSPECTS, swap

SURE = 0.5  # a swap counts when it changes the share of right answers by at least this much
CLOSE = 0.25  # suspects whose evidence differs by less are level


class Replays:
    """Runs configurations for one question and remembers the results."""

    def __init__(self, question, accepted, samples):
        self.question, self.accepted, self.samples = question, accepted, samples
        self.done, self.written = {}, {}

    def rate(self, cfg):
        if (cfg, self.samples) not in self.done:
            grades = [grade(r["answer"], self.accepted) for r in answer(self.question, cfg, self.samples, memory=self.written)]
            self.done[cfg, self.samples] = sum(g == "right" for g in grades) / len(grades)
        return self.done[cfg, self.samples]


def investigate(question, accepted, cfg, samples=2, more=4):
    """Returns the verdict and all the evidence for one wrong answer."""
    run = Replays(question, accepted, samples)
    report = _evidence(run, cfg)
    if samples < more and (report["before"] > 0 or len(report["suspects"]) > 1):
        run.samples = more
        report = _evidence(run, cfg)
    return report | dict(samples=run.samples, replays=len(run.done), answers_written=len(run.written))


def _evidence(run, cfg):
    names = list(SUSPECTS)
    before = run.rate(cfg)
    enough = {n: run.rate(swap(cfg, [n])) - before for n in names}
    able = [n for n in names if enough[n] >= SURE]
    needed, everything = {}, None
    if len(able) != 1:  # one clear suspect needs no second question
        everything = run.rate(swap(cfg, names))
        if everything - before >= SURE:
            for n in able or names:
                needed[n] = everything - run.rate(swap(cfg, [m for m in names if m != n]))
    score = {n: enough[n] + needed.get(n, 0) for n in names}
    ranked = sorted(names, key=lambda n: -score[n])  # ties keep the pipeline's order
    level = [n for n in ranked if score[n] > score[ranked[0]] - CLOSE]
    if able:
        kind, verdict = "one cause" if len(level) == 1 else "one of several", ranked[0]
    elif any(v >= SURE for v in needed.values()):
        kind, verdict = "several causes together", ranked[0]
    else:
        kind, verdict = "not sure", None
    return dict(verdict=verdict, stage=SUSPECTS[verdict][0] if verdict else None, kind=kind, before=before, enough=enough, needed=needed,
                everything=everything, score=score, suspects=level if verdict else [])


def incident(reports):
    """One cause usually breaks many answers. Adds up the evidence of several investigations."""
    total = {n: sum(r["score"][n] for r in reports) for n in SUSPECTS}
    best = max(total, key=total.get)
    return dict(verdict=best if total[best] >= SURE else None, total=total)
