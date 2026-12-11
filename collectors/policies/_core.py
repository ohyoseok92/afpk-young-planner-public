"""Capture dated policy source snapshots without inferring eligibility.

Run one policy module or run_all.py. The output is evidence for a human review,
not a live benefit calculation. No credentials or personal data are used.
"""

import argparse
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
from datetime import datetime, timezone

from policy_sources import SOURCES

MAX_BYTES = 8 * 1024 * 1024


class TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript", "svg"}:
            self.hidden += 1
        elif tag in {"p", "div", "li", "tr", "br", "h1", "h2", "h3", "h4"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript", "svg"} and self.hidden:
            self.hidden -= 1
        elif tag in {"p", "div", "li", "tr", "h1", "h2", "h3", "h4"}:
            self.parts.append("\n")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)


def html_text(data: bytes, charset: str) -> str:
    parser = TextExtractor()
    parser.feed(data.decode(charset, errors="replace"))
    lines = [re.sub(r"\s+", " ", line).strip() for line in "".join(parser.parts).splitlines()]
    return "\n".join(line for line in lines if line)


def pdf_text(data: bytes) -> str:
    try:
        from io import BytesIO
        from pypdf import PdfReader
        return "\n".join(page.extract_text() or "" for page in PdfReader(BytesIO(data)).pages)
    except ImportError:
        return "PDF text extraction unavailable: install pypdf; raw PDF was saved."


def relevant_excerpts(text: str, terms: tuple[str, ...], limit: int = 16) -> list[str]:
    excerpts = []
    for term in terms:
        for match in re.finditer(re.escape(term), text, flags=re.IGNORECASE):
            excerpt = re.sub(r"\s+", " ", text[max(0, match.start() - 100):match.end() + 220]).strip()
            if excerpt and excerpt not in excerpts:
                excerpts.append(excerpt)
            if len(excerpts) >= limit:
                return excerpts
    return excerpts


def collect_one(policy_id: str, output_root: Path, timeout: float = 15) -> dict:
    source = SOURCES[policy_id]
    destination = output_root / policy_id
    destination.mkdir(parents=True, exist_ok=True)
    captured_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    result = {
        "policy_id": policy_id,
        "title": source.title,
        "source_url": source.url,
        "source_tier": source.source_tier,
        "captured_at_utc": captured_at,
        "human_review_required": True,
        "status": "error",
    }
    try:
        request = Request(source.url, headers={"User-Agent": "AFPK-YoungPlanner-Research/1.0 (+source-review)", "Accept": "text/html,application/pdf,*/*"})
        with urlopen(request, timeout=timeout) as response:
            data = response.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                raise ValueError(f"Source exceeds {MAX_BYTES} byte capture limit")
            content_type = response.headers.get("Content-Type", "")
            final_url = response.url
            charset = response.headers.get_content_charset() or "utf-8"
            status = response.status
        is_pdf = data.startswith(b"%PDF") or "application/pdf" in content_type.lower()
        raw_name = "source.pdf" if is_pdf else "source.html"
        (destination / raw_name).write_bytes(data)
        extracted = pdf_text(data) if is_pdf else html_text(data, charset)
        (destination / "extracted.txt").write_text(extracted, encoding="utf-8")
        excerpts = relevant_excerpts(extracted, source.terms)
        focus_term_present = bool(re.search(re.escape(source.terms[0]), extracted, re.IGNORECASE))
        result.update({
            "status": "captured_for_review" if focus_term_present and len(extracted) >= 500 else "needs_manual_review",
            "http_status": status,
            "final_url": final_url,
            "content_type": content_type,
            "byte_count": len(data),
            "sha256": hashlib.sha256(data).hexdigest(),
            "raw_file": raw_name,
            "text_characters": len(extracted),
            "matching_terms": [term for term in source.terms if re.search(re.escape(term), extracted, re.IGNORECASE)],
            "focus_term_present": focus_term_present,
            "excerpts": excerpts,
        })
    except (HTTPError, URLError, TimeoutError, ValueError, UnicodeError) as exc:
        result["error"] = f"{type(exc).__name__}: {exc}"
    (destination / "snapshot.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return result


def cli(policy_id: str) -> None:
    parser = argparse.ArgumentParser(description=f"Collect source: {SOURCES[policy_id].title}")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent.parent / "output")
    parser.add_argument("--timeout", type=float, default=15)
    args = parser.parse_args()
    print(json.dumps(collect_one(policy_id, args.output, args.timeout), ensure_ascii=False, indent=2))
