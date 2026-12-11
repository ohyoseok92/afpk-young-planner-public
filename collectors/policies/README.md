# 정책별 원문 수집기

공개 자료에서 확인한 정책 29건은 Python으로 개별 수집할 수 있다. 개인 정보나 인증키를 사용하지 않으며, 원문 HTML/PDF와 추출 텍스트, 수집 시각·해시·출처를 남긴다. 추출 문장은 **검토 단서**일 뿐 자격 판정이나 확정 수치가 아니다.

```powershell
python collectors/policies/youth_future_savings.py --output collectors/output/2026-11-01
python collectors/policies/run_all.py --output collectors/output/2026-11-01 --workers 4
```

각 정책 폴더의 `snapshot.json`에서 `status`, `source_tier`, `final_url`, `matching_terms`, `excerpts`를 먼저 확인한다. `captured_for_review`도 사람의 기관 원문·시행일 검증 전에는 사이트의 자동 계산 규칙으로 쓰지 않는다. `needs_manual_review`는 원문에 검색어가 없거나 JavaScript 페이지라 본문 추출이 부족한 경우다. `error`는 HTTP 차단·시간초과 등을 뜻한다.

정책 목록과 출처는 `policy_sources.py`에서 관리한다. 은행·민간 설명자료는 `secondary`로 표시했다. 행정안전부의 취득세 자료는 **개편안 발표**이므로 현행 법령으로 해석하지 않는다. 파일을 수정한 뒤 `python collectors/policies/generate_entrypoints.py`로 개별 실행 파일을 다시 만든다.

수집본을 출처·검토 상태별로 검색 가능한 SQLite에 담으려면 저장소 루트에서 `python collectors/build_policy_db.py --snapshots <수집 폴더> --output <DB 파일>`을 실행한다. DB와 챗봇에 반영되는 검토 범위는 [정책 데이터 저장과 챗봇 근거](../../docs/policy-knowledge.md)에 기록했다.
