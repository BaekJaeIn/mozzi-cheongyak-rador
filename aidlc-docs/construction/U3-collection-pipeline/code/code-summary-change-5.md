# U3 collection-pipeline — 변경 요청 5 코드 요약

> 계획: `construction/plans/U3-collection-pipeline-change-5-code-generation-plan.md` · 설계: 기능 설계 변경 5 (domain-entities "변경 요청 5", business-rules §13, business-logic-model "변경 요청 5")

## 새 파일

| 파일 | 내용 |
|---|---|
| `collect/parsers/city-corp.ts` | 안양도시공사·광명도시공사(같은 업체 시스템) 파서: 사이트 표, 목록(F1·F2), 모집·정정 고르기(F10·F11), 정정의 원래 글 찾기(F30), 상세(작성일·접수 기간 세 형식·첨부·대상주택 주소·신청대상 줄, F21~F25), 120일 지난 글(F21), 원재료 변환(원문 = 공고문 PDF, 없으면 상세 주소 — Q1=A) |
| `supabase/migrations/0017_city_corp_sources.sql` | `notices.primary_source`·`source_notices.source`·`collect_runs.source` 검사 제약에 `anyang_uc`·`gwangmyeong_uc`, 다시 분석 판 < 4 |
| `supabase/tests/city-corp.test.sql` | pgTAP 9개 (두 값 저장, 모르는 값 거부, 판 3은 다시 분석 대상·판 4는 아님, anon 거부) |
| `collect/__tests__/city-corp.test.ts` | 예시 28개 — 실제 화면 사본(안양 목록·281, 광명 목록 1·2쪽·154·121·110), 제목 166개 고르기 표(F12), 접수 기간 형식, 정규화(지역·대상), 정정 묶기, 수집기 흐름(가짜 HTTP), 281 공고문 추출 변환 = U2 예시 요건 |
| `collect/__tests__/change5.pbt.test.ts` | P-C5-U3-1~5 (7개) |
| fixtures `real-anyang-*`·`real-gwangmyeong-*`·`city-corp-titles.json` | 2026-12-08 실제 화면 사본(스크립트·스타일 지움, 전화번호 가림), 두 사이트 제목 166개와 기대 결과 |

## 바뀐 파일

| 파일 | 바뀐 것 |
|---|---|
| `collect/types.ts`·`db/types.ts` | 소스 값 두 개, `RawNotice.supersedes`·`audiences`, `NormalizedNotice.supersedes` |
| `src/server/feed/build.ts` | 소스 이름 "안양도시공사"·"광명도시공사", 순서(GH 다음) |
| `collect/collectors.ts` | `cityCorpCollector(site, deps)`: 목록 1~2쪽 → 고르기 → 정정 원래 글(목록 + 저장 제목) → 같은 실행의 원래 글·옛 정정 빼기(F32·F34) → 저장 글 건너뜀(F20) → 상세 최대 5건·1초 간격·시간 확인(F50) → 120일 지난 글 버림. `mockCollectorSet`은 `COLLECT_SOURCES` 전부 |
| `_lib/deps.ts` | 두 사이트 수집기 연결 (GH·SH 다음) |
| `collect/collect-orchestrator.ts` | 소스 예산 15초씩, 크롤 묶음에 두 소스, 저장 제목 읽는 소스에 두 소스 |
| `collect/grouping.ts` | 우선순위 표, `supersedes`가 있으면 키 = `{source}:{원래 번호}`, 같은 소스 정정은 큰 글번호가 대표 (F31·F34, Q2=B) |
| `collect/normalize.ts` | 원재료 대상(`audiences`)을 합침 — 안양 "청년임대주택" → 청년·신혼부부(C5-D4), `supersedes` 그대로 |
| `collect/audience-words.ts` | 저소득 낱말에 "주거급여" (광명 신청대상 줄) |
| `collect/prompt.ts`·`extraction.ts` | 공고문 AI 추출: 거주 시·군, 근무·재학 인정, 맞벌이 1·2인 기준, 소득·자산 자녀 가산 → U2 요건 (F60~F62). 시·군 표기는 공용 목록에 맞춘 것만 |
| `collect/analyze-orchestrator.ts` | `ANALYSIS_VERSION = 4` — 기존 분석 공고도 하루 한도 안에서 한 번 다시 분석 (F63) |
| `collect/mock-data.ts` | 목업 공고 2건 |

## 코드 중 찾은 것

- **"광주시"(경기)**: 거주 시·군 표기 "광주시"를 시도 찾기가 광주광역시로 읽어 버리던 문제 → 수도권 밖으로 읽히면 거주 시도·이름으로 다시 맞춤(시·군 이름은 정확히 같아야 해 "광주광역시 북구"는 여전히 빠짐). 예시 테스트로 고정.
- 상세 본문 앞에 여는 태그 조각(`class="board-view-con">`)이 붙던 것 고침.

## 검증 (2026-12-08)

| 항목 | 결과 |
|---|---|
| typecheck · deno check | 통과 |
| lint | 오류 0 (경고 4는 이 변경과 무관한 `.github/modernize` 파일) |
| 단위 (vitest, seed 1 · 20261208 · 424242) | 85개 파일 · 994개 테스트 모두 통과. 기존 테스트 기대값 수정 없음 |
| pgTAP | Docker가 꺼져 있어 못 돌림 → Build and Test에서 (`0017` 반영 전후) |
| 실제 사이트 시험 수집 (로컬 Node, 실제 HTTP, 저장 없음) | 안양: 요청 4회·3.2초, **281번** 1건 — 접수 2026-12-14~12-18, 경기 안양시, 대상 청년·신혼부부, 원문 = 공고문 PDF. 광명: 요청 5회·4.2초, 모집 3건 모두 120일 지남 → 0건(정상) |

## 운영 반영 순서 (Build and Test에서)

`0017` 마이그레이션 → 함수 배포(collect·analyze) → 수집 실행(281 저장) → 분석(공고문 PDF) → 피드·푸시 확인. 마이그레이션 전에 함수를 올리면 새 소스 저장이 검사 제약에 막힌다.
