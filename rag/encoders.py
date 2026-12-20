"""The two small search models (embeddings and reranker), run with OpenVINO on the Intel GPU."""
from functools import lru_cache

import numpy as np
import openvino as ov
from tokenizers import Tokenizer

ENCODER, RERANKER = "models/bge-small-en-v1.5", "models/ms-marco-MiniLM-L6-v2"
MAX_TOKENS = 512
SIZES = (64, 128, 256, 384, 512)  # a few fixed lengths, so the GPU does not recompile for each batch


class Model:
    def __init__(self, folder, pairs):
        self.tok = Tokenizer.from_file(f"{folder}/tokenizer.json")
        self.tok.no_padding()
        # For (question, passage) only the passage may be shortened
        self.tok.enable_truncation(MAX_TOKENS, strategy="only_second" if pairs else "longest_first")
        core = ov.Core()
        device = "GPU" if "GPU" in core.available_devices else "CPU"
        self.net = core.compile_model(f"{folder}/model.onnx", device, {"CACHE_DIR": "models/cache", "PERFORMANCE_HINT": "LATENCY"})

    def run(self, items, batch=16):
        coded = self.tok.encode_batch(items)
        order = sorted(range(len(items)), key=lambda i: len(coded[i].ids))
        out = [None] * len(items)
        for at in range(0, len(order), batch):
            part = order[at:at + batch]
            size = next(s for s in SIZES if s >= len(coded[part[-1]].ids))
            ids, mask, kinds = (np.zeros((batch, size), np.int64) for _ in range(3))
            mask[:, 0] = 1  # unused rows
            for row, i in enumerate(part):
                n = len(coded[i].ids)
                ids[row, :n], mask[row, :n], kinds[row, :n] = coded[i].ids, 1, coded[i].type_ids
            # Vector of the first token for the encoder, one score for the reranker
            result = self.net(dict(input_ids=ids, attention_mask=mask, token_type_ids=kinds))[0][:, 0]
            for row, i in enumerate(part):
                out[i] = np.array(result[row], dtype=np.float32)
        return np.array(out)


@lru_cache(None)
def _model(folder, pairs):
    return Model(folder, pairs)


def embed(texts):
    v = _model(ENCODER, False).run(list(texts))
    return v / np.linalg.norm(v, axis=1, keepdims=True)


def relevance(question, texts):
    return _model(RERANKER, True).run([(question, t) for t in texts])
