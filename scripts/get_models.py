"""Downloads the four models (about 5.7 GB) from Hugging Face and checks every file.

    python -m scripts.get_models

Qwen2.5 7B and 1.5B Instruct in 4-bit for OpenVINO (Apache-2.0), bge-small-en-v1.5 embeddings (MIT)
and the ms-marco-MiniLM-L6-v2 reranker (Apache-2.0). Files already present and correct are skipped."""
import hashlib
import shutil
import urllib.request
from pathlib import Path

# local path, repository, file in the repository, bytes, sha256
FILES = [
    ("judge/openvino_model.xml", "OpenVINO/Qwen2.5-7B-Instruct-int4-ov", "openvino_model.xml", 2441511, "2218d6519fc28130411e5905e81a8dd71c05d0972f17ddb85fbf5a0cd26cf36d"),
    ("judge/openvino_model.bin", "OpenVINO/Qwen2.5-7B-Instruct-int4-ov", "openvino_model.bin", 4456584796, "96eaf78c4e0ecfa5ca207805880b5b28e66bc15005d76f9fe5fd3cb09a33a590"),
    ("judge/config.json", "OpenVINO/Qwen2.5-7B-Instruct-int4-ov", "config.json", 773, "47107d0e2030a880ae170474241652978a54ef24ce349d275739624020b55c83"),
    ("judge/tokenizer.json", "OpenVINO/Qwen2.5-7B-Instruct-int4-ov", "tokenizer.json", 11421896, "9c5ae00e602b8860cbd784ba82a8aa14e8feecec692e7076590d014d7b7fdafa"),
    ("writer/openvino_model.xml", "OpenVINO/Qwen2.5-1.5B-Instruct-int4-ov", "openvino_model.xml", 2435810, "1a63bd4be7ae756e5780ba4aa3b686bef24dd953a2e268e0a8688251146287a5"),
    ("writer/openvino_model.bin", "OpenVINO/Qwen2.5-1.5B-Instruct-int4-ov", "openvino_model.bin", 909864660, "c06a0c7346e6cad8dea0cdf3f0e11f4f5d3dbc49fa79366b867d17cba7a1c73d"),
    ("writer/config.json", "OpenVINO/Qwen2.5-1.5B-Instruct-int4-ov", "config.json", 772, "02fec3fa03044d99b25edb12b59102a9301f365be9ae6e0995d45be0c4a188ee"),
    ("writer/tokenizer.json", "Qwen/Qwen2.5-1.5B-Instruct", "tokenizer.json", 7031645, "c0382117ea329cdf097041132f6d735924b697924d6f6fc3945713e96ce87539"),
    ("bge-small-en-v1.5/model.onnx", "BAAI/bge-small-en-v1.5", "onnx/model.onnx", 133093490, "828e1496d7fabb79cfa4dcd84fa38625c0d3d21da474a00f08db0f559940cf35"),
    ("bge-small-en-v1.5/tokenizer.json", "BAAI/bge-small-en-v1.5", "tokenizer.json", 711396, "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66"),
    ("ms-marco-MiniLM-L6-v2/model.onnx", "cross-encoder/ms-marco-MiniLM-L6-v2", "onnx/model.onnx", 91011230, "5d3e70fd0c9ff14b9b5169a51e957b7a9c74897afd0a35ce4bd318150c1d4d4a"),
    ("ms-marco-MiniLM-L6-v2/tokenizer.json", "cross-encoder/ms-marco-MiniLM-L6-v2", "tokenizer.json", 711396, "d241a60d5e8f04cc1b2b3e9ef7a4921b27bf526d9f6050ab90f9267a1f9e5c66"),
]


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 24), b""):
            h.update(block)
    return h.hexdigest()


for local, repo, remote, size, digest in FILES:
    path = Path("models", local)
    if path.exists() and path.stat().st_size == size and sha256(path) == digest:
        print("ok      ", local)
        continue
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(path.suffix + ".part")
    print(f"download {local} ({size / 1e6:.0f} MB)", flush=True)
    with urllib.request.urlopen(f"https://huggingface.co/{repo}/resolve/main/{remote}") as r, open(part, "wb") as f:
        shutil.copyfileobj(r, f, 1 << 24)
    if sha256(part) != digest:
        part.unlink()
        raise SystemExit(f"{local}: the download does not match the expected file")
    part.replace(path)
print("all models ready")
