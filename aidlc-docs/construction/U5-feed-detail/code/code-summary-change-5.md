# U5 feed-detail — 변경 요청 5 코드 요약

> 계획: `construction/plans/U5-feed-detail-change-5-code-generation-plan.md` · 설계: business-rules §19, domain-entities §10, frontend-components §11, business-logic-model §13 (Q1~Q3 = A)

## 바뀐 파일

| 파일 | 바뀐 것 |
|---|---|
| `_shared/eligibility/residence-note.ts` | `residenceShortNote` — U2 문장 두 틀 → "안양시 거주·직장·재학자만" / "안양시 거주자만", 틀 밖이면 `null` (BR-U5-F3) |
| `_shared/feed/visible.ts` | `FeedItem.residenceNote?` — 판정의 시·군 거주 조건 사유를 짧은 말로(틀 밖이면 문장 그대로). 조건이 없으면 키 없음 (F1·F3) |
| `src/features/notice/model/api-types.ts` | `JudgementView.residenceNote`, `SourceLink.pdf?`·`pageUrl?` |
| `src/server/feed/types.ts`·`src/server/db/feed-repository.ts` | `SourceRow.sourceNoticeNo` (`source_notices.source_notice_no`를 더 읽음, DB 바꿈 없음) |
| `src/server/feed/build.ts` | `cityCorpPdfLink` — 도시공사 + `/jsp/admin/fileDownload.jsp` → `pdf`, 숫자 글번호면 같은 사이트 공고 글 주소. `pickSources`에 붙임. `toJudgementView`에 `residenceNote` (F5·F20~F23) |
| `src/features/notice/model/display.ts` | `originalButtonText` — "공고문 보기 (PDF)" / "원문 보기" |
| `src/features/feed/FeedView.tsx` | 카드: 공급 유형 아래 `text-body font-bold text-danger` 조건 한 줄 (F4) |
| `src/features/notice/NoticeDetailView.tsx` | 머리 카드 조건 칸(`bg-danger-soft`, 원문 버튼 위), 원문 버튼 글, "{출처} 공고 글 보기" 링크, AI 요약 보조 버튼 글 (F5·F20·F24·F25) |
| `e2e/helpers.ts`·`e2e/feed.spec.ts` | 안양 공고 시드(신혼부부 몫 줄에 안양시 거주·직장·재학 조건, 원문 PDF) + 카드·상세·원문 확인 2개 |

## 새 테스트

| 파일 | 내용 |
|---|---|
| `_shared/feed/__tests__/change5.test.ts` | 예시 5개 — 짧은 말 틀, 카드 한 줄(충족·확인 필요 모두), 시도 조건·조건 없음은 키 없음, 신청 방법 안의 조건, 틀 밖 문장 |
| `_shared/feed/__tests__/change5.pbt.test.ts` | P-C5-U5-1 |
| `src/server/feed/__tests__/change5.test.ts` | 예시 4개(도시공사 PDF·PDF 아님·다른 출처·숫자 아닌 글번호, 상세 조건 문장) + P-C5-U5-2 |
| 기존 `build.test.ts`·`feed.test.ts`·`feed-repository.test.ts` | 출처 행에 `sourceNoticeNo` (기대값만) |

## 확인한 것 — 신혼 가구에서 조건이 보이는 길

신혼 가구는 행복주택(`happy_unknown`) 주택형을 **신혼부부 몫 임대 표준 요건**으로 판정한다(변경 4 BR-U2-E22) — 주택형의 공고문 요건(거주 시·군 등)은 쓰지 않는다. 시·군 거주 조건이 신혼 가구 판정에 들어오려면 공고문 AI가 신혼부부 몫을 **따로 줄**(`rental_newlywed_supply`)로 뽑아야 한다(변경 3 추출 규칙, 그 줄의 요건이 표준을 덮어씀). U2 281 예시도 이 경우를 가정한다. → **Build and Test에서 실제 281 분석 결과로 확인**(신혼부부 줄이 나오는지, 그 줄에 `sigunguIn`이 있는지). 노부부 가구 판정(`own_type`)은 주택형 요건을 그대로 쓰므로 조건이 들어온다(다만 281은 대상이 청년·신혼이라 노부부에게는 숨는다).

## 검증 (2026-12-08)

| 항목 | 결과 |
|---|---|
| typecheck(e2e 포함) · deno check · next build | 통과 |
| lint | 오류 0 (경고 4는 이 변경과 무관한 `.github/modernize` 파일) |
| 단위 (vitest, seed 1 · 20261208 · 424242) | 88개 파일 · 1,005개 테스트 모두 통과 |
| E2E | Docker가 꺼져 있어 못 돌림 → Build and Test에서 (로컬 Supabase + 0017) |
