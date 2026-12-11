"""Build a provenance-preserving SQLite policy store from dated captures.

Only manually checked claims enter the searchable index. Raw captures remain
available for review and are never treated as approved eligibility rules.
"""

import argparse
import hashlib
import json
from pathlib import Path
import sqlite3

from policies.policy_sources import SOURCES


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--snapshots", type=Path, nargs="+", required=True,
                        help="One or more dated capture directories; newer roots follow older roots")
    parser.add_argument("--reviewed", type=Path, default=Path(__file__).parent.parent / "data" / "reviewed-policy-evidence.json")
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    reviewed = json.loads(args.reviewed.read_text(encoding="utf-8"))
    records = {item["id"]: item for item in reviewed["records"]}
    if len(records) != len(reviewed["records"]) or not set(records) <= set(SOURCES):
        raise ValueError("Duplicate or unknown reviewed policy ID")
    queue_data = json.loads((args.reviewed.parent / "policy-review-queue.json").read_text(encoding="utf-8"))
    queue = {item["id"]: item for item in queue_data["records"]}
    if len(queue) != len(queue_data["records"]) or set(records) | set(queue) != set(SOURCES) or set(records) & set(queue):
        raise ValueError("Every policy must appear in exactly one review category")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    temporary_output = args.output.with_name(args.output.name + ".building")
    temporary_output.unlink(missing_ok=True)
    db = sqlite3.connect(temporary_output)
    try:
        db.executescript("""
            PRAGMA foreign_keys = ON;
            CREATE TABLE policy (id TEXT PRIMARY KEY, title TEXT NOT NULL, agency TEXT,
              url TEXT NOT NULL, source_tier TEXT NOT NULL, review_state TEXT NOT NULL);
            CREATE TABLE capture (id TEXT PRIMARY KEY, policy_id TEXT NOT NULL REFERENCES policy(id),
              captured_at TEXT NOT NULL, source_url TEXT NOT NULL, source_tier TEXT NOT NULL,
              status TEXT NOT NULL, raw_sha256 TEXT NOT NULL, raw_path TEXT NOT NULL,
              extracted_text TEXT NOT NULL);
            CREATE TABLE claim (id TEXT PRIMARY KEY, policy_id TEXT NOT NULL REFERENCES policy(id),
              topic TEXT NOT NULL, statement TEXT NOT NULL, anchor TEXT NOT NULL,
              locator TEXT NOT NULL, checked_at TEXT NOT NULL, source_sha256 TEXT NOT NULL,
              capture_id TEXT NOT NULL REFERENCES capture(id));
            CREATE TABLE concept (name TEXT PRIMARY KEY);
            CREATE TABLE policy_concept (policy_id TEXT REFERENCES policy(id),
              concept_name TEXT REFERENCES concept(name), PRIMARY KEY(policy_id, concept_name));
            CREATE TABLE review_issue (policy_id TEXT PRIMARY KEY REFERENCES policy(id),
              issue TEXT NOT NULL, reason TEXT NOT NULL, next_action TEXT NOT NULL,
              reviewed_at TEXT NOT NULL);
            CREATE TABLE review_task (policy_id TEXT PRIMARY KEY REFERENCES policy(id),
              evidence_state TEXT NOT NULL, capture_id TEXT REFERENCES capture(id),
              effective_period TEXT NOT NULL DEFAULT 'unchecked',
              eligibility_scope TEXT NOT NULL DEFAULT 'unchecked',
              exceptions TEXT NOT NULL DEFAULT 'unchecked',
              client_match TEXT NOT NULL DEFAULT 'unchecked',
              next_action TEXT NOT NULL);
            CREATE VIRTUAL TABLE claim_fts USING fts5(claim_id UNINDEXED, statement, topic,
              tokenize='unicode61');
        """)
        for policy_id, source in SOURCES.items():
            approved = records.get(policy_id)
            db.execute("INSERT INTO policy VALUES (?,?,?,?,?,?)", (policy_id, source.title,
                approved["agency"] if approved else None, approved["url"] if approved else source.url, source.source_tier,
                "source_excerpt_checked" if approved else "captured_for_review"))
            selected = None
            found_capture = False
            latest_capture_id = None
            for root in args.snapshots:
                folder = root / policy_id
                if not (folder / "snapshot.json").is_file():
                    continue
                found_capture = True
                snapshot = json.loads((folder / "snapshot.json").read_text(encoding="utf-8"))
                raw = folder / snapshot["raw_file"]
                raw_sha = hashlib.sha256(raw.read_bytes()).hexdigest()
                if raw_sha != snapshot["sha256"] or snapshot["policy_id"] != policy_id:
                    raise ValueError(f"Capture provenance mismatch: {policy_id}")
                extracted = (folder / "extracted.txt").read_text(encoding="utf-8")
                capture_id = f"{policy_id}:{snapshot['captured_at_utc']}:{raw_sha[:12]}"
                db.execute("INSERT OR IGNORE INTO capture VALUES (?,?,?,?,?,?,?,?,?)", (
                    capture_id, policy_id, snapshot["captured_at_utc"], snapshot["source_url"],
                    snapshot["source_tier"], snapshot["status"], raw_sha, str(raw), extracted))
                latest_capture_id = capture_id
                if approved and approved["snapshotSha256"] == raw_sha and approved["url"] == snapshot["source_url"]:
                    selected = (capture_id, raw_sha, extracted)
            if not found_capture:
                raise ValueError(f"No capture found: {policy_id}")
            if not approved:
                item = queue[policy_id]
                db.execute("INSERT INTO review_issue VALUES (?,?,?,?,?)", (policy_id,
                    item["issue"], item["reason"], item["nextAction"], queue_data["reviewedAt"]))
                db.execute("INSERT INTO review_task (policy_id, evidence_state, capture_id, next_action) VALUES (?,?,?,?)",
                    (policy_id, "captured_for_review", latest_capture_id, item["nextAction"]))
                continue
            if selected is None:
                raise ValueError(f"Reviewed source not found in captures: {policy_id}")
            capture_id, raw_sha, extracted = selected
            db.execute("INSERT INTO review_task (policy_id, evidence_state, capture_id, next_action) VALUES (?,?,?,?)",
                (policy_id, "source_excerpt_checked", capture_id,
                 "시행기간·자격·예외를 담당자가 확인하고 고객 증빙과 대조한 뒤 승인 여부 결정"))
            for concept in approved["concepts"]:
                db.execute("INSERT OR IGNORE INTO concept VALUES (?)", (concept,))
                db.execute("INSERT INTO policy_concept VALUES (?,?)", (policy_id, concept))
            for index, claim in enumerate(approved["claims"], 1):
                if claim["anchor"] not in extracted:
                    raise ValueError(f"Claim anchor not in capture: {policy_id}/{index}")
                claim_id = f"{policy_id}:{index}"
                db.execute("INSERT INTO claim VALUES (?,?,?,?,?,?,?,?,?)", (claim_id,
                    policy_id, claim["topic"], claim["statement"], claim["anchor"],
                    claim["locator"], reviewed["checkedAt"], raw_sha, capture_id))
                db.execute("INSERT INTO claim_fts VALUES (?,?,?)", (claim_id,
                    claim["statement"], claim["topic"]))
        db.commit()
        assert not db.execute("PRAGMA foreign_key_check").fetchall()
        counts = {name: db.execute(f"SELECT count(*) FROM {name}").fetchone()[0]
                  for name in ("policy", "capture", "claim", "concept", "policy_concept", "review_issue", "review_task")}
    finally:
        db.close()
    temporary_output.replace(args.output)
    print(json.dumps({"database": str(args.output), "counts": counts}, ensure_ascii=False))


if __name__ == "__main__":
    main()
