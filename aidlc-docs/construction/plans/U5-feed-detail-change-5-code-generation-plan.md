# U5 feed-detail — 변경 요청 5 코드 생성 계획

> 근거: U5 기능 설계 변경 5 (business-rules §19 BR-U5-F1~F25, domain-entities §10, frontend-components §11, business-logic-model §13, 2026-12-08 승인, Q1~Q3 = A), U2 `residenceNoteOf`(커밋 3fd5bea), U3 원문 = 공고문 PDF(커밋 a85f89f)
> 원칙: 시·군 거주 조건이 없는 공고·도시공사가 아닌 출처의 화면은 바뀌지 않는다. 새 API 칸은 선택(옛 피드 캐시도 읽힘). DB 바꿈 없음(이미 있는 `source_notice_no`만 더 읽음).
> 스토리: US-06(맞춤 공고 피드)·US-07(공고 상세) 안의 표시 추가.

## 코드 위치 (기존 구조)

| 파일 | 바뀌는 것 |
|---|---|
| `supabase/functions/_shared/eligibility/residence-note.ts` | `residenceShortNote(note)` — U2 문장 두 틀의 역 (BR-U5-F3) |
| `supabase/functions/_shared/feed/visible.ts` | `FeedItem.residenceNote?`, `buildFeed`에서 채움 (F1·F3) |
| `src/features/notice/model/api-types.ts` | `JudgementView.residenceNote`, `SourceLink.pdf?`·`pageUrl?` |
| `src/server/feed/types.ts`·`src/server/db/feed-repository.ts` | `SourceRow.sourceNoticeNo` (select에 `source_notice_no`) |
| `src/server/feed/build.ts` | `toJudgementView`에 `residenceNote`, `pickSources`에 도시공사 PDF·공고 글 주소 (F20~F22) |
| `src/features/notice/model/display.ts` | `originalButtonText(link)` (F20·F24) |
| `src/features/feed/FeedView.tsx` | `NoticeCard` 조건 한 줄 (F4) |
| `src/features/notice/NoticeDetailView.tsx` | 머리 카드 조건 칸(F5), `OriginalLink` 버튼 글·공고 글 링크(F20·F25), `AiSummary` 보조 버튼 글(F24) |
| `e2e/helpers.ts`·`e2e/feed.spec.ts` | 도시공사 공고 시드 + 카드·상세 확인 |

## 단계

- [x] **Step 1 — 짧은 말** `residence-note.ts` `residenceShortNote`: "{이름들}에 살거나 일하거나 학교에 다니는 분만 신청할 수 있어요" → "{이름들} 거주·직장·재학자만", "{이름들}에 사는 분만 신청할 수 있어요" → "{이름들} 거주자만", 그 밖 → `null`
- [x] **Step 2 — 피드** `visible.ts`: `FeedItem.residenceNote?` = `residenceShortNote(note) ?? note` (`note = residenceNoteOf(units)`, 없으면 키 없음)
- [x] **Step 3 — 상세 판정·원문 링크** `api-types.ts`·`types.ts`·`feed-repository.ts`·`build.ts`:
  - `toJudgementView` → `residenceNote: residenceNoteOf(detail.units)`
  - `SourceRow.sourceNoticeNo`
  - `pickSources`: 출처가 `anyang_uc`·`gwangmyeong_uc`이고 주소 경로가 `/jsp/admin/fileDownload.jsp`면 `pdf: true`, 글번호가 숫자면 `pageUrl = {같은 origin}/jsp/guser/notice_view.jsp?Noticeid={번호}`
- [x] **Step 4 — 화면** `display.ts` `originalButtonText`, `FeedView.tsx` 카드 한 줄(공급 유형 아래, 신청 방법 위, `text-body font-bold text-danger`), `NoticeDetailView.tsx` 머리 칸(`bg-danger-soft`, `OriginalLink` 위)·원문 버튼 글·"{출처} 공고 글 보기" 링크·AI 요약 보조 버튼 글, 화면 읽기 글(F25)
- [x] **Step 5 — 테스트**
  - 예시 `src/server/feed/__tests__/change5.test.ts`(`pickSources` 도시공사 PDF·공고 글 주소·PDF 아님·다른 출처·숫자 아닌 글번호, `originalButtonText`, `toJudgementView`), `_shared/feed/__tests__/change5.test.ts`(`buildFeed` 조건 있음/없음/여러 주택형·신청 방법 안, `residenceShortNote` 예시) — 코드 중: 원문 버튼 글 테스트를 `pickSources`와 같은 파일에 모음
  - PBT P-C5-U5-1 `_shared/feed/__tests__/change5.pbt.test.ts`(임의 시·군 목록·근무재학 → U2 문장 → 짧은 말), P-C5-U5-2 `src/server/feed/__tests__/change5.test.ts`(`pageUrl`은 `pdf`일 때만, 같은 origin)
  - `feed-repository.test.ts` 행 변환 기대값에 `sourceNoticeNo`
  - E2E `e2e/feed.spec.ts`: 안양 도시공사 공고(시·군 거주 조건 요건, 공고문 PDF 원문) 시드 → 카드 "안양시 거주·직장·재학자만", 상세 조건 칸·"공고문 보기 (PDF)"·"안양도시공사 공고 글 보기" 주소. 기존 "원문 보기" 확인은 그대로
- [x] **Step 6 — 검증과 문서**
  - typecheck·lint·`deno check`·단위(seed 3회)·next build
  - E2E는 로컬 Supabase가 필요(Docker) — 켜지면 실행, 안 되면 Build and Test로
  - `aidlc-docs/construction/U5-feed-detail/code/code-summary-change-5.md`, 로컬 커밋

## 다른 Unit과의 약속

- U2: `residenceNoteOf`·`MSG_C5.residenceSigungu` 문구 — 문구를 바꾸면 `residenceShortNote`도 같이(PBT가 잡는다)
- U3: 도시공사 `original_url` = 공고문 PDF 주소 또는 공고 글 주소, `source_notice_no` = 글번호
- U6(알림): `buildFeed`를 함께 쓰지만 새 칸은 알림 문구에 쓰지 않는다
