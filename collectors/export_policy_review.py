"""Export policy evidence and unverified rule checks for a human reviewer.

This packet is a task list. It does not confer policy-rule approval or decide
whether a client qualifies for any benefit.
"""

import argparse
import csv
from pathlib import Path
import sqlite3


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--overwrite", action="store_true", help="Replace an existing review packet")
    args = parser.parse_args()
    if args.output.exists() and not args.overwrite:
        parser.error("검토 중인 파일을 보호하기 위해 덮어쓰지 않습니다. 새 출력 경로를 쓰거나 --overwrite를 지정하세요")
    with sqlite3.connect(f"file:{args.database.resolve()}?mode=ro", uri=True) as db:
        rows = db.execute("""
            SELECT p.id, p.title, p.url, t.evidence_state, c.captured_at,
                   c.raw_sha256, COUNT(cl.id), t.effective_period,
                   t.eligibility_scope, t.exceptions, t.client_match,
                   t.next_action
            FROM review_task t
            JOIN policy p ON p.id = t.policy_id
            LEFT JOIN capture c ON c.id = t.capture_id
            LEFT JOIN claim cl ON cl.policy_id = p.id
            GROUP BY p.id
            ORDER BY CASE p.id WHEN 'newlywed_special_supply' THEN 0
                               WHEN 'income_contingent_student_loan' THEN 1
                               ELSE 2 END, p.id
        """).fetchall()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with args.output.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(("정책 ID", "정책명", "공식 출처", "근거 검토 상태", "원문 수집 시각",
                         "원문 SHA-256", "검토 문장 수", "시행기간", "자격 요건", "예외",
                         "고객 자료 대조", "다음 확인 작업", "담당자", "검토일", "판정", "검토 메모"))
        writer.writerows((*row, "", "", "", "") for row in rows)
    print(f"{len(rows)} policy review tasks: {args.output}")


if __name__ == "__main__":
    main()
