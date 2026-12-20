import time, openvino_genai as g
from transformers import AutoTokenizer
import pyarrow.parquet as pq
t=pq.read_table("data/squad_v2/validation-00000-of-00001.parquet").to_pylist()
print(len(t), len({r['context'] for r in t}), len({r['title'] for r in t}))
sc=g.SchedulerConfig(); sc.cache_size=3; sc.enable_prefix_caching=True; sc.max_num_seqs=32; sc.max_num_batched_tokens=4096
a=time.time(); p=g.ContinuousBatchingPipeline("models/writer",sc,"GPU"); print("load",time.time()-a)
tok=AutoTokenizer.from_pretrained("models/writer")
rows=[r for r in t if r['answers']['text']][::90][:60]
P=[tok.apply_chat_template([{"role":"user","content":f"Context:\n{r['context']}\n{r['context']}\n{r['context']}\n\nQuestion: {r['question']}\nAnswer in as few words as possible."}],tokenize=False,add_generation_prompt=True) for r in rows]
c=g.GenerationConfig(); c.max_new_tokens=40; c.do_sample=True; c.temperature=.3; c.top_p=.9; c.num_return_sequences=3
a=time.time(); o=p.generate(P,[c]*len(P)); d=time.time()-a
print("gens",len(P)*3,"sec",round(d,1))
for r,x in list(zip(rows,o))[:6]: print(r['question'],'|',r['answers']['text'][0],'|',x.m_generation_ids)
