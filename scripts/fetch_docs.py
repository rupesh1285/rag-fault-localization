"""Download fixed versions of the library docs and keep only the pages we use.

    python -m scripts.fetch_docs
"""
import hashlib
import io
import json
import re
import tarfile
import urllib.request
from pathlib import Path

OUT = Path("data/docs")
SOURCES = {  # library: (repository, tag, docs folder, licence, pages to leave out)
    "fastapi": ("fastapi/fastapi", "0.168.3", "docs/en/docs/", "MIT",
                r"release-notes|fastapi-people|external-links|newsletter|management|help-fastapi|contributing|reference/|translation"),
    "pydantic": ("pydantic/pydantic", "v2.14.4", "docs/", "MIT", r"changelog|contributing|api/|blog|pydantic_people|internals/|plugins/"),
    "httpx": ("encode/httpx", "0.29.0", "docs/", "BSD-3-Clause", r"contributing|code_of_conduct|third_party"),
    "transformers": ("huggingface/transformers", "v5.27.1", "docs/source/en/", "Apache-2.0", r"model_doc/|internal/|main_classes/|contributing|index"),
}
INCLUDE = re.compile(r"^\{\*\s*(?:\.\./)*(docs_src/\S+\.py).*\*\}\s*$", re.M)  # FastAPI pulls code in from files


def main():
    manifest = {}
    for name, (repo, tag, folder, licence, skip) in SOURCES.items():
        url = f"https://codeload.github.com/{repo}/tar.gz/refs/tags/{tag}"
        raw = urllib.request.urlopen(url, timeout=120).read()
        pages, code = {}, {}
        with tarfile.open(fileobj=io.BytesIO(raw)) as tar:
            for m in tar:
                path = m.name.split("/", 1)[-1]
                if not m.isfile():
                    continue
                if path.startswith(folder) and path.endswith(".md") and not re.search(skip, path[len(folder):]):
                    pages[path[len(folder):]] = tar.extractfile(m).read().decode("utf-8")
                elif path.startswith("docs_src/") and path.endswith(".py"):
                    code[path] = tar.extractfile(m).read().decode("utf-8")
        digest = hashlib.sha256()
        for page, text in sorted(pages.items()):
            text = INCLUDE.sub(lambda m: f"```python\n{code.get(m[1], '').strip()}\n```", text)
            digest.update(page.encode() + text.encode())
            file = OUT / name / page
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(text, encoding="utf-8", newline="\n")
        manifest[name] = dict(repo=repo, tag=tag, licence=licence, pages=len(pages), sha256=digest.hexdigest())
        print(name, tag, len(pages), "pages", sum(len(t.split()) for t in pages.values()), "words")
    pinned = Path("docs_manifest.json")
    if pinned.exists() and json.loads(pinned.read_text()) != manifest:
        raise SystemExit("The downloaded docs differ from docs_manifest.json")
    pinned.write_text(json.dumps(manifest, indent=2) + "\n", newline="\n")


if __name__ == "__main__":
    main()
