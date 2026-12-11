"""Save a specified LH or 청약홈 모집공고 for later eligibility review.

The notice URL must identify the actual application. Capturing it does not
approve a rule or decide whether a client qualifies.
"""

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

from _core import html_text, pdf_text


def official_notice_url(url: str) -> bool:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and (
        host == "lh.or.kr" or host.endswith(".lh.or.kr") or
        host == "applyhome.co.kr" or host.endswith(".applyhome.co.kr")
    )


class OfficialRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        if not official_notice_url(newurl):
            raise ValueError(f"Redirected outside the official notice domain: {newurl}")
        return super().redirect_request(request, fp, code, msg, headers, newurl)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--notice-url", required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--timeout", type=float, default=30)
    args = parser.parse_args()
    if not official_notice_url(args.notice_url):
        parser.error("LH 또는 청약홈의 HTTPS 모집공고 URL을 입력하세요")
    request = Request(args.notice_url, headers={"User-Agent": "AFPK-YoungPlanner-Research/1.0 (+source-review)",
                                               "Accept": "application/pdf,text/html,*/*"})
    with build_opener(OfficialRedirect).open(request, timeout=args.timeout) as response:
        data = response.read(16 * 1024 * 1024 + 1)
        if len(data) > 16 * 1024 * 1024:
            raise ValueError("Notice exceeds 16 MiB capture limit")
        final_url = response.url
        if not official_notice_url(final_url):
            raise ValueError(f"Redirected outside the official notice domain: {final_url}")
        content_type = response.headers.get("Content-Type", "")
        charset = response.headers.get_content_charset() or "utf-8"
    pdf = data.startswith(b"%PDF") or "application/pdf" in content_type.lower()
    try:
        extracted = pdf_text(data) if pdf else html_text(data, charset)
    except (UnicodeError, ValueError) as exc:
        extracted = f"원문 추출 실패: {type(exc).__name__}: {exc}"
    captured_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    sha = hashlib.sha256(data).hexdigest()
    folder = args.output / "newlywed_special_supply" / f"notice_{captured_at.replace(':', '-')}_{sha[:12]}"
    folder.mkdir(parents=True, exist_ok=False)
    raw_name = "source.pdf" if pdf else "source.html"
    (folder / raw_name).write_bytes(data)
    (folder / "extracted.txt").write_text(extracted, encoding="utf-8")
    snapshot = {"policy_id": "newlywed_special_supply", "notice_url": args.notice_url,
                "final_url": final_url, "captured_at_utc": captured_at, "source_tier": "official_notice",
                "content_type": content_type, "raw_file": raw_name, "sha256": sha,
                "text_characters": len(extracted), "human_review_required": True,
                "status": "captured_for_review" if len(extracted) >= 500 else "needs_manual_review"}
    (folder / "snapshot.json").write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n",
                                           encoding="utf-8")
    print(json.dumps({"folder": str(folder), "status": snapshot["status"], "sha256": sha}, ensure_ascii=False))


if __name__ == "__main__":
    main()
