"""Capture every policy in the team inventory, with a status report."""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import json
from pathlib import Path

from _core import collect_one
from policy_sources import SOURCES


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=Path(__file__).parent.parent / "output" / datetime.now(timezone.utc).strftime("%Y-%m-%d"))
    parser.add_argument("--timeout", type=float, default=15)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    results = []
    with ThreadPoolExecutor(max_workers=max(1, min(args.workers, 8))) as executor:
        futures = {executor.submit(collect_one, key, args.output, args.timeout): key for key in SOURCES}
        for future in as_completed(futures):
            result = future.result()
            results.append(result)
            print(f"{result['policy_id']}: {result['status']}", flush=True)
    results.sort(key=lambda item: item["policy_id"])
    (args.output / "collection_report.json").write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Report: {args.output / 'collection_report.json'}")


if __name__ == "__main__":
    main()
