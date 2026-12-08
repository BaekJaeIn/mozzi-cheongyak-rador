# U3 collection-pipeline — 변경 요청 5 코드 생성 계획

> 근거: U3 기능 설계 변경 5 (domain-entities "변경 요청 5", business-rules §13 BR-U3-F1~F70, business-logic-model "변경 요청 5", 2026-12-08 승인), U2 변경 5 (커밋 3fd5bea)
> 원칙: 기존 4개 소스의 수집·정규화·묶기 결과는 바뀌지 않는다(정정 묶기는 새 소스만). 실제 화면을 fixtures로 저장해 파서를 검사한다. 운영 반영은 Build and Test.
> 스토리: US-01(공고 자동 수집)·US-05(관심 지역) 안의 소스 추가.

## 코드 위치 (기존 구조)

| 파일 | 바뀌는 것 |
|---|---|
| `supabase/functions/_shared/collect/parsers/city-corp.ts` (새) | 사이트 표, 목록·상세 파서, 모집·정정 고르기, 접수 기간 읽기, 원래 글 찾기 |
| `supabase/functions/_shared/collect/collectors.ts` | `cityCorpCollector(site, deps)`, 목업 소스 목록 |
| `supabase/functions/_shared/collect/types.ts` | `CollectSource` 2개, `RawNotice`·`NormalizedNotice.supersedes` |
| `supabase/functions/_shared/collect/normalize.ts` | 사이트 시·군 지역, `supersedes` 넘기기 |
| `supabase/functions/_shared/collect/audience-words.ts` | low_income 낱말 "주거급여" |
| `supabase/functions/_shared/collect/grouping.ts` | 묶음 키(`supersedes`), 대표(정정 우선), 우선순위 표 |
| `supabase/functions/_shared/collect/collect-orchestrator.ts` | crawl 묶음·예산, 저장 제목(`sourceTitles`)을 새 소스에도 |
| `supabase/functions/_shared/collect/prompt.ts`·`extraction.ts` | 추출 칸 5종 → U2 변경 5 요건 |
| `supabase/functions/_shared/collect/analyze-orchestrator.ts` | `ANALYSIS_VERSION = 4` |
| `supabase/functions/_shared/collect/mock-data.ts` | 새 소스 목업 1건씩 |
| `supabase/functions/_lib/deps.ts` | 수집기 2개 연결 |
| `supabase/functions/_shared/db/types.ts`, `src/server/feed/build.ts` | `SourceCode` 2개, 출처 이름·순서 (BR-U3-F70) |
| `supabase/migrations/0017_city_corp_sources.sql` (새) | 검사 제약 3곳, `claim_notices_for_reanalysis` 판 < 4 |
| `supabase/tests/city-corp.test.sql` (새) | pgTAP |

## 단계

- [x] **Step 1 — 실제 화면 fixtures** `_shared/__tests__/fixtures/collect/`: `real-anyang-list.html`(1쪽), `real-anyang-detail-281.html`, `real-gwangmyeong-list-1.html`·`-2.html`, `real-gwangmyeong-detail-154.html`·`-121.html`, `city-corp-titles.json`(두 사이트 제목 166개와 기대 결과) + README 갱신
- [x] **Step 2 — 타입·소스 값** `types.ts`(`CollectSource`·`COLLECT_SOURCES`·`supersedes`), `db/types.ts`·`feed/build.ts`(`SourceCode`·이름·순서), `grouping.ts` 우선순위 표, `collect-orchestrator.ts` 예산(15초)·crawl 묶음
- [x] **Step 3 — 파서** `parsers/city-corp.ts`
  - `CITY_CORP_SITES`, `cityCorpListUrl`·`cityCorpViewUrl`·`cityCorpFileUrl`
  - `parseCityCorpList`(글번호·제목, 정상 화면 확인), `isRecruitmentTitle`(F10), `correctionBase`(F11), `findOriginal`(F30, 띄어쓰기·괄호 무시)
  - `parseCityCorpDetail`: 작성 일시(F21), 접수 기간 두 형식(F22), 첨부(F23, " : 숫자" 제거), 대상주택 주소(F25), 신청대상 줄(F41)
  - `cityCorpToRaw`(원문 = 공고문 PDF, 없으면 상세 주소 F24), `raw`
- [x] **Step 4 — 수집기** `collectors.ts` `cityCorpCollector(site, deps)`: 목록 1~2쪽(F1~F4) → 고르기 → 정정 원래 글 찾기(목록+저장 제목) → 같은 실행의 원래 글 빼기(F32) → 저장 글 건너뜀(F20) → 상세 최대 5건·1초·시간(F50) → 120일 지난 글 버림(F21) → 경고·기록 숫자. `_lib/deps.ts` 연결, `mockCollectorSet`에 2개
- [x] **Step 5 — 정규화·묶기** `normalize.ts`: 사이트 (경기, 시·군)을 지역에 더함(F40), `supersedes` 그대로. 대상: 안양 청년임대주택 → youth·newlywed, 광명 신청대상 줄(hintTexts) (F41), `audience-words.ts` low_income에 "주거급여". `grouping.ts`: `supersedes`가 있으면 키 `{source}:{원래 번호}`, 같은 소스 안에서는 큰 글번호(정정)가 대표(F31·F34)
- [x] **Step 6 — 공고문 AI 추출** `prompt.ts` 지시문·스키마 5종(F60), `extraction.ts` 변환(F61·F62, `findSido`·`matchCapitalSigungu`), `ANALYSIS_VERSION = 4`(F63)
- [x] **Step 7 — DB** `0017_city_corp_sources.sql`: `notices.primary_source`·`source_notices.source`·`collect_runs.source` 검사 제약에 두 값, `claim_notices_for_reanalysis`의 판 조건 < 4. pgTAP `city-corp.test.sql`(두 값 저장 가능, 모르는 값 거부, 판 3 공고가 다시 분석 대상)
- [x] **Step 8 — 테스트**
  - 예시 `collect/__tests__/city-corp.test.ts`: fixtures 파서(281 공고일·접수 2026-12-14~18·첨부 PDF 주소·원문 주소, 154 접수·대상주택·신청대상, 121 정정), 제목 166개 고르기 표(F12), 정상 아닌 화면 경고, 수집기 흐름(가짜 HTTP: 저장 글 건너뜀·120일·최대 5건·요청 간격·정정 원래 글을 저장 제목에서 찾음·같은 실행 원래 글 뺌·못 찾으면 경고), 정규화(지역·대상·공급유형 happy_unknown), 묶기(정정이 대표), 추출 변환(281 공고문 값 → U2 요건, 판정 §9.3과 같은 결과)
  - PBT `collect/__tests__/change5.pbt.test.ts`: P-C5-U3-1~5
  - 기존 테스트: 소스 목록·목업 개수 등 기대값만 정리
- [x] **Step 9 — 검증과 문서**
  - typecheck·lint·`deno check`·단위(seed 3회)·pgTAP(Docker 켜서, 안 되면 Build and Test로)
  - 운영 사이트에 실제로 한 번 수집기를 돌려 본다(로컬 Node에서 실제 HTTP, 저장 없이 결과만 출력) — 281번이 나오는지
  - `aidlc-docs/construction/U3-collection-pipeline/code/code-summary-change-5.md`, 로컬 커밋

## 다른 Unit과의 약속

- U2(완료): 요건 새 칸·`residenceNoteOf`
- U5: 출처 이름은 이 Unit에서 넣음(타입이 같이 바뀌어야 컴파일됨). 조건 한 줄 표시는 U5
- 운영(Build and Test): 0017 적용 → 함수 배포 → collect(crawl) 수동 실행 → analyze
