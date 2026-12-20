"""Batched answers from a local open model on the Intel GPU."""
import openvino_genai as g
from transformers import AutoTokenizer


class LLM:
    def __init__(self, path, cache_gb=2):
        s = g.SchedulerConfig()
        s.cache_size, s.enable_prefix_caching, s.max_num_seqs, s.max_num_batched_tokens = cache_gb, True, 48, 4096
        self.pipe = g.ContinuousBatchingPipeline(path, s, "GPU")
        self.tok = AutoTokenizer.from_pretrained(path)

    def ask(self, jobs, max_tokens=60):
        """jobs: [(prompt, temperature, top_p, n)] -> list of n answers each"""
        texts, cfgs = [], []
        for i, (p, temp, top_p, n) in enumerate(jobs):
            c = g.GenerationConfig()
            c.max_new_tokens, c.rng_seed = max_tokens, 1000 + i
            if temp > 0:
                c.do_sample, c.temperature, c.top_p, c.num_return_sequences = True, temp, top_p, n
            texts.append(self.tok.apply_chat_template([{"role": "user", "content": p}], tokenize=False, add_generation_prompt=True))
            cfgs.append(c)
        out = []
        for (_, temp, _, n), r in zip(jobs, self.pipe.generate(texts, cfgs)):
            a = [x.strip() for x in r.m_generation_ids]
            out.append(a if temp > 0 else a * n)  # greedy gives the same answer each time
        return out
