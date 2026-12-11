"""Fetch a raw official API response without persisting the API key.

This is deliberately source agnostic. Obtain the endpoint and parameter names
from the official API specification after the service application is approved.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import sys
from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse
from urllib.request import Request, urlopen


ALLOWED_HOSTS = (
    "data.go.kr",
    "law.go.kr",
    "kosis.kr",
    "bok.or.kr",
)
MAX_BYTES = 20 * 1024 * 1024


def official_host(url: str) -> str:
    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not any(
        host == allowed or host.endswith("." + allowed) for allowed in ALLOWED_HOSTS
    ):
        raise ValueError("HTTPS 공식 API 호스트만 사용할 수 있습니다.")
    return host


def parse_params(items: list[str]) -> dict[str, str]:
    result: dict[str, str] = {}
    for item in items:
        key, separator, value = item.partition("=")
        if not separator or not key:
            raise ValueError("--param은 이름=값 형식이어야 합니다.")
        result[key] = value
    return result


def fetch(args: argparse.Namespace) -> tuple[Path, Path]:
    host = official_host(args.endpoint)
    official_host(args.source_page)
    if not re.fullmatch(r"[a-z][a-z0-9_-]{1,49}", args.source):
        raise ValueError("--source는 영문 소문자·숫자·밑줄·하이픈만 사용하세요.")
    params = dict(parse_qsl(urlparse(args.endpoint).query, keep_blank_values=True))
    params.update(parse_params(args.param))
    if args.key_env:
        key = os.environ.get(args.key_env)
        if not key:
            raise ValueError(f"환경변수 {args.key_env}에 API 키가 없습니다.")
        params[args.key_param] = key

    parsed = urlparse(args.endpoint)
    request_url = urlunparse(parsed._replace(query=urlencode(params)))
    request = Request(request_url, headers={"User-Agent": "YoungPlannerResearch/0.1"})
    with urlopen(request, timeout=25) as response:
        official_host(response.geturl())
        payload = response.read(MAX_BYTES + 1)
        if len(payload) > MAX_BYTES:
            raise ValueError("응답이 20MB를 초과했습니다.")
        content_type = response.headers.get("Content-Type", "")
    if not payload:
        raise ValueError("비어 있는 응답입니다.")
    if args.format == "json":
        json.loads(payload.decode("utf-8-sig"))
    elif not payload.lstrip().startswith(b"<"):
        raise ValueError("XML 응답으로 보이지 않습니다.")

    now = datetime.now(timezone.utc)
    stamp = now.strftime("%Y%m%dT%H%M%SZ")
    directory = args.out.resolve() / args.source
    directory.mkdir(parents=True, exist_ok=True)
    body_path = directory / f"{stamp}.{args.format}"
    meta_path = directory / f"{stamp}.meta.json"
    if body_path.exists() or meta_path.exists():
        raise FileExistsError("같은 시각의 스냅샷이 이미 있습니다. 다시 시도하세요.")
    digest = hashlib.sha256(payload).hexdigest()
    metadata = {
        "source": args.source,
        "source_page": args.source_page,
        "request_host": host,
        "retrieved_at": now.isoformat(),
        "content_type": content_type,
        "bytes": len(payload),
        "sha256": digest,
        "verification_status": "raw",
    }
    temp_body = body_path.with_suffix(body_path.suffix + ".tmp")
    temp_meta = meta_path.with_suffix(meta_path.suffix + ".tmp")
    temp_body.write_bytes(payload)
    temp_meta.write_text(json.dumps(metadata, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp_body, body_path)
    os.replace(temp_meta, meta_path)
    return body_path, meta_path


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, help="로컬 자료 이름")
    parser.add_argument("--source-page", required=True, help="공식 설명 페이지 HTTPS URL")
    parser.add_argument("--endpoint", required=True, help="승인받은 공식 API 엔드포인트")
    parser.add_argument("--format", choices=("json", "xml"), required=True)
    parser.add_argument("--key-env", help="키를 읽을 환경변수 이름")
    parser.add_argument("--key-param", default="serviceKey", help="인증키 요청변수 이름")
    parser.add_argument("--param", action="append", default=[], help="추가 요청변수 이름=값")
    parser.add_argument("--out", type=Path, default=Path("data/raw"))
    args = parser.parse_args()
    try:
        body, meta = fetch(args)
    except (OSError, ValueError, UnicodeError, json.JSONDecodeError) as error:
        print(f"수집 실패: {error}", file=sys.stderr)
        return 1
    print(f"저장: {body}")
    print(f"메타데이터: {meta}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
