"""Capture selected policies into a new dated directory without overwriting history."""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path

from _core import collect_one
from policy_sources import SOURCES


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("ids", nargs="+", choices=sorted(SOURCES))
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--timeout", type=float, default=20)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=max(1, min(args.workers, 8))) as pool:
        jobs = [pool.submit(collect_one, policy_id, args.output, args.timeout)
                for policy_id in args.ids]
        results = [job.result() for job in as_completed(jobs)]
    results.sort(key=lambda item: item["policy_id"])
    report = args.output / "collection_report.json"
    previous = json.loads(report.read_text(encoding="utf-8")) if report.exists() else []
    by_id = {item["policy_id"]: item for item in previous}
    by_id.update({item["policy_id"]: item for item in results})
    report.write_text(json.dumps([by_id[key] for key in sorted(by_id)], ensure_ascii=False,
                                 indent=2) + "\n", encoding="utf-8")
    for item in results:
        print(f"{item['policy_id']}: {item['status']} ({item.get('text_characters', 0)} chars)")


if __name__ == "__main__":
    main()
