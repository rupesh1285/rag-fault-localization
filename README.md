# RAG post-mortem (working name)

When a chatbot over your documents gives a wrong answer, which part is to blame: the document parsing, the search or the language model? This project answers that by replaying the same question with one part swapped at a time.

**Status:** the RAG system under test works. The detective exists as a [prototype](prototype) and is being rebuilt on top of it.

```mermaid
flowchart LR
    D[389 docs pages] --> C[Passages] --> V[(Vector database)]
    Q[Question] --> S[Meaning + keyword search] --> R[Reranker] --> G{Evidence?}
    V --> S
    G -- no --> N[Not found]
    G -- yes --> L[Open LLM, own sampling] --> F[Fact check] --> A[Answer with sources]
    S & R & L & F -.-> B[Black box record] -.-> P[Exact replay]
```

## Results

| Test on questions not used for tuning | Result |
|---|---|
| Right answers | 74/81, 91.4% (95% CI 83.2 to 95.8) |
| "Not found" for questions without an answer | 14/14 |
| Identical answer when a record is replayed | 10/10 |
| Time per question, laptop GPU | 2.5 s |

Hybrid search with reranking did not beat plain meaning search here (right passage in the top 5: 76 against 79 of 81). The reranker stays because its score shows when there is no evidence.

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

## Run it

Python 3.12, an Intel GPU or a patient CPU, and the models in `models/` (download script: to do).

```powershell
pip install -r requirements.txt
python -m scripts.fetch_docs
python -m rag "How do I make a query parameter optional in FastAPI?"
python -m scripts.evaluate tune
python -m pytest
```

The docs belong to their projects: FastAPI and Pydantic (MIT), HTTPX (BSD-3-Clause), Transformers (Apache-2.0). They are downloaded, not stored here.
