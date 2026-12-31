# RAG Fault Localization

Finding the component behind a wrong answer with counterfactual replay.

When a chatbot over your documents gives a wrong answer, which part is to blame: the document parsing, the search or the language model? This project answers that by replaying the same question with one part swapped at a time.

**Status:** the RAG system and the detective work and are measured, including harder tests and the limits they show. **Website:** [rupesh1285.github.io/rag-fault-localization](https://rupesh1285.github.io/rag-fault-localization/) lets you break a part and find it on a 3D model, walks through one real investigation, and holds all 117 recorded cases with the evidence behind each verdict.

```mermaid
flowchart LR
    D[389 docs pages] --> C[Passages] --> V[(Vector database)]
    Q[Question] --> S[Meaning + keyword search] --> R[Reranker] --> G{Evidence?}
    V --> S
    G -- no --> N[Not found]
    G -- yes --> L[Open LLM, own sampling] --> F[Fact check] --> A[Answer with sources]
    S & R & L & F -.-> B[Black box record] -.-> P[Exact replay]
```

## The RAG system under test

| Test on questions not used for tuning | Result |
|---|---|
| Right answers | 74/81, 91.4% (95% CI 83.2 to 95.8) |
| "Not found" for questions without an answer | 14/14 |
| Identical answer when a record is replayed | 10/10 |
| Time per question, laptop GPU | 2.5 s |

Hybrid search with reranking did not beat plain meaning search here (right passage in the top 5: 76 against 79 of 81). The reranker stays because its score shows when there is no evidence.

## The detective

Eight suspects: parser, chunking, matching, reranking, number of passages, prompt, sampling and the evidence check. Each has a replacement part that was first checked on questions the normal system gets right (all 8 kept 49 to 56 of 58, against 53 for the normal system).

For one wrong answer it asks two questions per suspect, two samples each (four when the answer is only sometimes wrong or two suspects are level):
- **enough:** swap only this part. Does the answer become right?
- **needed:** swap every part except this one. Does it stay wrong?

To test it, one known fault is put in at a time, and every question that the normal system gets right and the broken one gets wrong twice in a row becomes a case (at most 10 per fault).

| Final run, questions not used for tuning (once) | Result |
|---|---|
| Exact setting named | 47/58, 81.0% (95% CI 69.1 to 89.1) |
| Right stage | **50/58, 86.2%** (CI 75.1 to 92.8) |
| Simple rule without replays (follows the expected answer through the stages) | 37/58, 63.8% (CI 50.9 to 74.9) |
| Detective right where the rule was wrong / the reverse | 17 / 4 (exact sign test p = 0.007) |
| Clear single cause: share that was right | 39/41, 95.1% |
| True cause named, alone or level with the named one | 53/58, 91.4% |
| Cause found from all cases of one fault together | 8/8 |
| Fix proved on 40 other questions | 160/320 broken, 289/320 after the fix (normal: 36/40 each) |
| Wrong answers that did not repeat exactly | 0 |
| Replays per case / time per case | 15.1 / 115 s |

Where it fails: faults with the same effect cannot be told apart from one answer. One passage instead of five and a broken reranker both hide the right passage, and either swap fixes it; the detective then names both.

On the tuning questions the first version named the exact setting in 20 of 31 cases. Its replacement for the reranker also switched off the evidence check, so three evidence faults were blamed on the reranker. After the fix: 25 of 31. In that first run 2 of 27 wrong answers did not repeat when run again, and the cause was not found; since then every case is confirmed twice, and none differed in the final run.

## Harder tests (Phase 3)

The detective was not changed for these. Cases come from questions the normal system gets right.

| Test | Cases | Result |
|---|---|---|
| Two faults at once (4 pairs) | 24 | Named only true faults in 20, both faults only once, a wrong part in 3, not sure in 1. It finds the stronger fault and misses the second |
| Mild fault: evidence check | 6 | 6 right |
| Mild faults: chunking, passages, sampling | 18 | Right part alone in 4. Often many swaps each fix the answer, so it names several parts (a wrong one among them in 11) |
| The system's own wrong answers, stage labelled by hand first ([labels](questions/real_failures.json)) | 11 | Same stage as the label in 2 of 10; not sure in 1 |

What this shows: replay finds **a change that fixes the answer**, which is not always **the part that broke**. With a known fault the two agree. Without one, a different way of cutting the documents often brings the right passage to the top by chance, so the detective blames the parser or chunking while the hand label says search or answer. A replay result is a lead to check, not a verdict.

The questions are in [questions/](questions). They were written with an AI assistant, and a script checks that every accepted answer is in the docs. They have short answers, so this does not measure long explanations.

## Parts

| File | What it does |
|---|---|
| `rag/documents.py` | Reads markdown, cuts it at headings, keeps code blocks whole |
| `rag/search.py`, `rag/encoders.py` | Embeddings and BM25 in Qdrant, rank fusion, reranker |
| `rag/sampler.py` | Temperature, top-k and top-p, written from scratch |
| `rag/model.py` | Token-by-token decoding of Qwen2.5-7B (4-bit) with a KV cache, on OpenVINO |
| `rag/guard.py` | Evidence check, source check, invented names and numbers |
| `rag/pipeline.py` | Runs a question and records every stage, so that it can be replayed |
| `rag/suspects.py`, `rag/detective.py` | Suspects, replacement parts, known faults; the replay investigation |
| `scripts/hard.py`, `scripts/real.py` | Two faults at once, mild faults, the system's own wrong answers |
| `scripts/check_spares.py`, `scripts/experiment.py` | Checks the replacement parts; runs the detective test and proves each fix |

## Website

The site is in `site/` (React, Three.js, Vite) and its build goes to `docs/`, which GitHub Pages and Vercel serve as it is. Build before you push. Its numbers come from `reports/` through `scripts/site_data.py`; the scores in the sampling section are an example.

```powershell
python -m scripts.site_data
cd site
npm install
npm run dev
npm run build
```

## Run it

Python 3.12 and an Intel GPU (a CPU works, slowly). The models take about 5.7 GB.

```powershell
pip install -r requirements.txt
python -m scripts.get_models
python -m scripts.fetch_docs
python -m rag "How do I make a query parameter optional in FastAPI?"
python -m scripts.evaluate tune
python -m scripts.build_indexes
python -m scripts.experiment tune 4
python -m scripts.site_data
python -m pytest
```

The docs belong to their projects: FastAPI and Pydantic (MIT), HTTPX (BSD-3-Clause), Transformers (Apache-2.0). They are downloaded, not stored here.
