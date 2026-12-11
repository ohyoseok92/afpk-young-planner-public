# 정책 데이터 저장과 챗봇 근거

기준일: 2026-11-01. 공개 자료에서 확인한 정책 29건을 개별 수집기로 저장했다. 수집 결과는 원문 HTML/PDF, 추출 텍스트, URL, 수집 시각, SHA-256 해시로 구성된다. `captured_for_review`는 수집 성공 표시이며 정책 요건 승인 표시가 아니다.

## 현재 구조

`collectors/build_policy_db.py`가 여러 수집 폴더를 읽어 SQLite의 `policy`, `capture`, `claim`, `concept`, `policy_concept`, `review_issue`, `review_task` 테이블을 만든다. 원문 해시와 사람이 확인한 근거 문장의 위치를 대조한 뒤, `claim_fts`에는 검토된 문장만 넣는다. 29개 정책의 원문 수집본 45개를 보존하고, 그중 28개 정책의 근거 문장 58개를 대조했다. 신혼부부 특별공급 1건은 단지별 모집공고가 있어야 조건을 확정할 수 있으므로 `data/policy-review-queue.json`에 남겼다. 정책별 `concept`는 대상·목표·혜택 형태를 잇는 작은 관계 모델이다. 이 규모에서는 SQLite와 관계 테이블로 변경 이력과 출처를 관리할 수 있다. 그래프 DB나 정식 온톨로지는 정책 간 복잡한 추론 요구가 생길 때 검토한다.

```powershell
python collectors/policies/run_all.py --output data/raw/policy_snapshots --workers 4
python collectors/policies/run_selected.py child_allowance --output data/raw/policy_snapshots_refresh_2026-11-01
python collectors/build_policy_db.py --snapshots data/raw/policy_snapshots data/raw/policy_snapshots_refresh_2026-11-01 --output data/raw/policy_evidence.sqlite
npm run build
npm run check
```

`data/reviewed-policy-evidence.json`은 사이트에 제공할 검토 문장 목록이다. 각 문장의 원문 구절(`anchor`), 위치(`locator`), 수집본 해시, 점검일을 기록한다. 빌드가 `src/policy-evidence.mjs`와 `dist/policy-evidence.js`를 생성한다. 정책 질문은 Worker가 정책 이름을 확인한 뒤 질문과 맞는 근거 문장을 고른다. 답변에는 선택한 원문 대조 문장만 쓰고 문장마다 공식 링크와 원문 위치를 붙인다. 질문에 없는 조건을 묻거나 관련 근거가 없으면 자격을 추정하지 않고 확인할 자료가 없다고 답한다. 정책 질문에는 AI 재서술을 사용하지 않는다. 일반 재무 설명도 완성한 계획이 없으면 생성하지 않으며, AI 응답에 입력값에 없는 숫자나 정책·법률 조건이 나오면 그대로 표시하지 않는다.

검토 단계는 `수집 → 원문 구절 대조 → 시행일·요건 검토 → 금융 담당 승인`이다. 지금의 `source_excerpt_checked`는 두 번째 단계다. 첫만남이용권 페이지는 사용기간의 일반 문장과 2024년 이후 출생아 예외가 함께 있어 사용기간 문장을 답변에서 제외했다. 개인별 수급 자격, 대출 가능 여부, 세액공제액을 자동 판정하지 않는다. 신청 전에는 기관 원문에서 시행일과 현재 조건을 다시 확인해야 한다.

## 다음 확장 기준

정책별 발효일·종료일·지역·소득·연령·가구 조건을 담당자가 검토하고 승인하면, `claim`과 별개로 버전이 있는 `rule` 테이블을 추가한다. 수집본 갱신이 잦거나 운영 중 서버에서 즉시 조회해야 할 때 Cloudflare D1로 이전한다. 현재는 28개 검토 정책의 정적 검색 인덱스를 Worker에 포함하므로 원격 DB 연결 없이도 같은 근거를 배포할 수 있다. 신혼부부 특별공급은 신청할 단지와 모집공고가 정해지면 그 공고를 별도 수집본으로 저장해 검토한다.

## 담당자 검토 자료

`review_task`는 29개 정책의 시행기간·자격 범위·예외·고객 자료 대조 여부를 모두 미검토로 기록한다. 근거 문장 검토와 금융 담당 승인 상태는 구분된다. 다음 명령으로 원문 URL·SHA-256·검토 문장 수와 남은 확인 작업을 CSV로 내보낸다.

```powershell
python collectors/export_policy_review.py --database data/raw/policy_evidence.sqlite --output data/raw/policy_review_packet.csv
```

CSV의 담당자·검토일·판정·메모 칸은 비워 두었다. 담당자가 작성한 파일은 별도 이름으로 보관한다. 내보내기 스크립트는 기존 파일을 덮어쓰지 않으며, 검토 내용을 버리고 다시 만들 때만 `--overwrite`를 사용한다.

신혼부부 특별공급은 신청할 단지의 LH·청약홈 모집공고 URL을 받은 뒤 `collectors/policies/collect_special_supply_notice.py`로 원문을 별도 보관한다. 일반 안내만으로 자격 요건을 확정하거나 챗봇 규칙으로 승격하지 않는다.
