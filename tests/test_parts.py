import numpy as np

from rag.config import Config
from rag.documents import Passage, Section, chunk_sections, chunk_windows
from rag.guard import cited, has_evidence, unsupported
from rag.sampler import distribution, draw

LOGITS = np.log([0.5, 0.25, 0.15, 0.1])


def test_greedy_takes_the_best_token():
    assert draw(LOGITS, np.random.default_rng(0), 0)[0] == 0


def test_temperature_sharpens_and_flattens():
    cold, normal, hot = (distribution(LOGITS, t)[1][0] for t in (0.5, 1.0, 2.0))
    assert cold > normal > hot
    assert np.isclose(normal, 0.5)


def test_top_k_and_top_p_limit_the_choice():
    assert list(distribution(LOGITS, 1.0, top_k=2)[0]) == [0, 1]
    ids, p = distribution(LOGITS, 1.0, top_p=0.7)
    assert list(ids) == [0, 1] and np.isclose(p.sum(), 1)


def test_draws_follow_the_probabilities():
    rng = np.random.default_rng(0)
    counts = np.bincount([draw(LOGITS, rng, 1.0)[0] for _ in range(20000)], minlength=4) / 20000
    assert np.allclose(counts, [0.5, 0.25, 0.15, 0.1], atol=0.015)


def test_same_seed_same_draws():
    runs = [[draw(LOGITS, r, 1.0)[0] for _ in range(50)] for r in (np.random.default_rng(3), np.random.default_rng(3))]
    assert runs[0] == runs[1]


def test_chunks_keep_headings_apart_and_code_whole():
    code = "```python\na = 1\n\nb = 2\n```"
    out = chunk_sections([Section("p", "A", "one two three\n\n" + code), Section("p", "B", "four")], 50)
    assert [p.heading for p in out] == ["A", "B"] and code in out[0].text


def test_windows_lose_no_words():
    text = " ".join(str(i) for i in range(500))
    out = chunk_windows([Section("p", "A", text)], 60)
    assert {w for p in out for w in p.text.split()} == set(text.split())


def hits(text, relevance=1.0):
    return [dict(passage=Passage("httpx/a.md", "T", text), relevance=relevance)]


def test_guard_finds_invented_facts():
    h = hits("The default `timeout` is 5 seconds.")
    assert unsupported("It is 5 seconds [1].", h) == []
    assert unsupported("Set `max_wait` to 30 [1].", h) == ["max_wait", "30"]


def test_guard_accepts_split_names_and_example_code():
    h = hits("Returns `200`, which is OK. Use `PrivateAttr`.")
    assert unsupported("It is `200 OK`.", h) == []
    assert unsupported("Use `PrivateAttr`:\n```python\nclass MyModel: ...\n```", h) == []


def test_grading():
    from rag.grade import grade
    assert grade("Use `top_k` [1].", ["top_k"]) == "right"
    assert grade("Use `top_k_mask` [1].", ["top_k"]) == "wrong"
    assert grade("It is high [5].", ["5"]) == "wrong"
    assert grade("I could not find this in the documents.", ["5"]) == "refused"


def test_guard_needs_evidence_and_real_sources():
    assert not has_evidence(hits("x", -11), Config())
    assert not has_evidence([], Config())
    assert cited("a [1], b [7]", hits("x")) == ([1], [7])
    assert cited("a [1, 7]", hits("x")) == ([1], [7])
    assert unsupported("It is x [1, 7].", hits("x")) == []


def fake_world(monkeypatch, works):
    """Replace the pipeline: `works(cfg)` says whether the answer is right."""
    from rag import detective
    monkeypatch.setattr(detective, "answer", lambda q, cfg, samples, memory: [dict(answer="yes" if works(cfg) else "no")] * samples)
    return detective


def test_detective_finds_one_cause(monkeypatch):
    d = fake_world(monkeypatch, lambda c: c.top_passages > 1)
    r = d.investigate("q", ["yes"], Config(top_passages=1))
    assert (r["verdict"], r["kind"], r["replays"]) == ("passages", "one cause", 9)


def test_detective_prefers_the_needed_part(monkeypatch):
    # More passages also help, but only a new parser is enough when everything else is replaced
    d = fake_world(monkeypatch, lambda c: c.parser == "plain" or (c.top_passages == 8 and c.matcher == "both"))
    assert d.investigate("q", ["yes"], Config(parser="lossy"))["verdict"] == "parser"


def test_detective_names_both_when_level(monkeypatch):
    d = fake_world(monkeypatch, lambda c: c.parser == "plain" or c.prompt == "cite")
    r = d.investigate("q", ["yes"], Config(parser="lossy"))
    assert r["kind"] == "one of several" and r["suspects"] == ["parser", "prompt"]


def test_scoring_spare_keeps_the_guard_working():
    from rag.suspects import FAULTS, SUSPECTS, swap
    strict = Config(**FAULTS["evidence"])
    assert swap(strict, ["reranking"]).rerank != "none"  # "none" would also switch the guard off
    assert swap(strict, [n for n in SUSPECTS if n != "evidence"]).min_relevance == strict.min_relevance


def test_detective_sees_two_causes_and_admits_doubt(monkeypatch):
    d = fake_world(monkeypatch, lambda c: c.parser == "plain" and c.prompt == "cite")
    r = d.investigate("q", ["yes"], Config(parser="lossy", prompt="loose"))
    assert r["kind"] == "several causes together" and {n for n, v in r["needed"].items() if v >= 0.5} == {"parser", "prompt"}
    d = fake_world(monkeypatch, lambda c: False)
    assert d.investigate("q", ["yes"], Config())["verdict"] is None


def test_faults_and_spares_differ_from_normal():
    from rag.suspects import FAULTS, SPARES, SUSPECTS
    normal = Config()
    for n, (_, owned) in SUSPECTS.items():
        assert set(FAULTS[n]) | set(SPARES[n]) <= set(owned)
        assert normal.but(**FAULTS[n]) != normal != normal.but(**SPARES[n]) and FAULTS[n] != SPARES[n]
