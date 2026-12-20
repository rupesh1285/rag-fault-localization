"""Stage 3: an open LLM run token by token, with our own sampling. Nothing here calls an online API."""
from functools import lru_cache

import numpy as np
import openvino as ov
from openvino import opset13 as op
from tokenizers import Tokenizer

from .sampler import draw

WRITERS = {"qwen2.5-7b": "models/judge", "qwen2.5-1.5b": "models/writer"}  # 4-bit Instruct models
STOP = {151645, 151643}  # <|im_end|>, <|endoftext|>


def last_position_only(model):
    """Compute scores for the newest token only. Scores for a whole prompt would need gigabytes."""
    node = model.output("logits").get_node().input_value(0).get_node()
    while node.get_type_name() != "MatMul":
        node = node.input_value(0).get_node()
    hidden = node.input_value(0)
    ints = lambda *v: op.constant(np.array(v, np.int64))
    node.input(0).replace_source_output(op.slice(hidden, ints(-1), ints(np.iinfo(np.int64).max), ints(1), ints(1)).output(0))
    model.validate_nodes_and_infer_types()


class Writer:
    def __init__(self, folder):
        self.tok = Tokenizer.from_file(f"{folder}/tokenizer.json")
        core = ov.Core()
        model = core.read_model(f"{folder}/openvino_model.xml")
        last_position_only(model)
        device = "GPU" if "GPU" in core.available_devices else "CPU"
        self.run = core.compile_model(model, device, {"CACHE_DIR": "models/cache", "PERFORMANCE_HINT": "LATENCY"}).create_infer_request()

    def _scores(self, ids, start):
        """Read new tokens; the model keeps what it has read before (the KV cache)."""
        n = len(ids)
        self.run.infer(dict(input_ids=np.array([ids], np.int64), attention_mask=np.ones((1, start + n), np.int64),
                            position_ids=np.arange(start, start + n, dtype=np.int64)[None], beam_idx=np.zeros(1, np.int32)))
        return self.run.get_tensor("logits").data[0, -1]

    def write(self, prompt, cfg, samples=1):
        """`samples` answers to one prompt. Sample i always uses seed + i, so a run can be repeated."""
        ids = self.tok.encode(f"<|im_start|>system\nYou are a helpful assistant.<|im_end|>\n<|im_start|>user\n{prompt}<|im_end|>\n<|im_start|>assistant\n").ids
        out = []
        self.run.reset_state()
        first = np.array(self._scores(ids, 0))
        saved = [(s, ov.Tensor(np.array(s.state.data))) for s in self.run.query_state()] if samples > 1 and cfg.temperature > 0 else []
        for i in range(samples):
            if cfg.temperature <= 0 and out:
                out.append(out[0])  # greedy never changes
                continue
            for state, value in saved if i else ():
                state.state = value  # back to the end of the prompt, without reading it again
            rng = np.random.default_rng(cfg.seed + i)
            scores, tokens = first, []
            while True:
                token, chance, options = draw(scores, rng, cfg.temperature, cfg.top_k, cfg.top_p)
                if token in STOP or len(tokens) >= cfg.max_tokens:
                    break
                tokens.append((token, round(chance, 4), options))
                scores = self._scores([token], len(ids) + len(tokens) - 1)
            out.append(dict(text=self.tok.decode([t for t, _, _ in tokens]).strip(), tokens=tokens, prompt_tokens=len(ids),
                            finished=len(tokens) < cfg.max_tokens))
        return out


@lru_cache(1)
def writer(name):
    return Writer(WRITERS[name])
