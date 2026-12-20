"""Stage 1: read the markdown pages and cut them into passages."""
import random
import re
from dataclasses import dataclass
from pathlib import Path

DOCS = Path("data/docs")


@dataclass(frozen=True)
class Section:
    page: str      # fastapi/tutorial/query-params.md
    heading: str   # Query Parameters > Defaults
    text: str


@dataclass(frozen=True)
class Passage:
    page: str
    heading: str
    text: str

    @property
    def library(self):
        return self.page.split("/")[0]

    def full(self):
        return f"{self.library} docs > {self.heading}\n{self.text}"


def clean(text):
    """Drop what a reader of the page never sees."""
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"\[\[[^\]\n]*\]\]", "", text)                    # anchors such as [[overview]]
    text = re.sub(r"(?m)^(#+ .*?)\s*\{\s*#.*?\}\s*$", r"\1", text)     # heading ids
    text = re.sub(r"(?m)^\s*(/// ?\w*.*|///|</?(hfoption|Tip|div|iframe|img|a)\b.*)$", "", text)
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)                # images
    text = re.sub(r"\[([^\]]+)\](\([^)\s]*\)|\[[^\]]*\])", r"\1", text)  # links keep their words
    text = re.sub(r"(```\w*)[ {][^\n]*", r"\1", text)                 # options after the code language
    return re.sub(r"\n\s*\n+", "\n\n", text).strip()


def read_page(path, page, clean=clean):
    """Split a page at its headings. Headings inside code blocks do not count."""
    sections, trail, lines, in_code = [], [], [], False

    def close():
        body = "\n".join(lines).strip()
        if body:
            sections.append(Section(page, " > ".join(t for _, t in trail) or page, body))
        lines.clear()

    for line in clean(path.read_text(encoding="utf-8")).split("\n"):
        if line.lstrip().startswith("```"):
            in_code = not in_code
        m = None if in_code else re.match(r"(#{1,6})\s+(.*)", line)
        if m:
            close()
            level = len(m[1])
            trail[:] = [(n, t) for n, t in trail if n < level] + [(level, m[2].strip("# "))]
        else:
            lines.append(line)
    close()
    return sections


def read_all(docs=DOCS, clean=clean):
    return [s for p in sorted(docs.rglob("*.md")) for s in read_page(p, p.relative_to(docs).as_posix(), clean)]


def blocks(text):
    """Paragraphs and whole code blocks, so that code is not cut in the middle."""
    out, part, in_code = [], [], False
    for line in text.split("\n"):
        if line.lstrip().startswith("```"):
            in_code = not in_code
        if not line.strip() and not in_code:
            if part:
                out.append("\n".join(part))
            part = []
        else:
            part.append(line)
    return out + (["\n".join(part)] if part else [])


def split_long(block, size):
    """Cut a very long block at line ends; pieces of a code block stay code blocks."""
    lines = block.split("\n")
    if len(block.split()) <= size or len(lines) < 2:
        return [block]
    fence = lines[0].lstrip()[:3] == "```"
    open_, body = (lines[0], lines[1:-1]) if fence else (None, lines)
    out, part, count = [], [], 0
    for line in body:
        n = len(line.split())
        if part and count + n > size:
            out.append(part)
            part, count = [], 0
        part.append(line)
        count += n
    out.append(part)
    return ["\n".join([open_, *p, "```"] if fence else p) for p in out]


def chunk_sections(sections, size):
    """Fill passages up to `size` words without crossing a heading. One paragraph of overlap."""
    out = []
    for s in sections:
        part, count = [], 0
        for b in (piece for block in blocks(s.text) for piece in split_long(block, size)):
            n = len(b.split())
            if part and count + n > size:
                out.append(Passage(s.page, s.heading, "\n\n".join(part)))
                last = part[-1]
                part = [last] if len(last.split()) <= size // 4 else []
                count = len(" ".join(part).split())
            part.append(b)
            count += n
        if part:
            out.append(Passage(s.page, s.heading, "\n\n".join(part)))
    return out


def chunk_windows(sections, size):
    """Fixed windows over the whole page, blind to headings and code blocks."""
    pages = {}
    for s in sections:
        pages.setdefault(s.page, []).append(s)
    out = []
    for page, parts in pages.items():
        words = [(w, s.heading) for s in parts for w in re.findall(r"\S+\s*", s.text + "\n")]
        step = max(size - size // 5, 1)
        for i in range(0, max(len(words) - size // 5, 1), step):
            window = words[i:i + size]
            out.append(Passage(page, window[0][1], "".join(w for w, _ in window).strip()))
    return out


def read_plain():
    """A second, simpler reader: keeps all markup and only drops hidden comments."""
    return read_all(clean=lambda text: re.sub(r"<!--.*?-->", "", text, flags=re.S))


def read_lossy():
    """A broken reader that silently loses about a third of the paragraphs."""
    out = []
    for s in read_all():
        rng = random.Random(s.page + s.heading)
        kept = [b for b in blocks(s.text) if rng.random() > 0.35]
        if kept:
            out.append(Section(s.page, s.heading, "\n\n".join(kept)))
    return out


PARSERS = {"markdown": read_all, "plain": read_plain, "lossy": read_lossy}
CHUNKERS = {"sections": chunk_sections, "windows": chunk_windows}


def passages(cfg):
    return CHUNKERS[cfg.chunker](PARSERS[cfg.parser](), cfg.chunk_words)
