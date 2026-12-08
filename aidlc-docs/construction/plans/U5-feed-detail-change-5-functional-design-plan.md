# U5 feed-detail — 변경 요청 5 기능 설계 계획 (작게: 거주 조건 한 줄, 도시공사 원문)

> 근거: requirements.md §12 (C5-D5, FR-C5-6·12), change-5-execution-plan.md, U2 BR-U2-F9(`residenceNoteOf`), U3 BR-U3-F24(원문 = 공고문 PDF, Q1=A)·F70(출처 이름)

## 지금 구조 (코드 분석)

- **카드**(`FeedView.tsx` `NoticeCard`): 판정 배지·D-day → 단지/제목 → 공급유형 → (신혼) 신청 방법 한 줄 → 위치·접수 기간. 값은 서버 `buildFeed`가 판정 상세(`detail.units`)에서 만든 `FeedItem`
- **상세**(`NoticeDetailView.tsx`): 머리 카드(기관·임대/분양·제목·위치·공급유형) → **[원문 보기]** → 관심·달력 → 판정 요약 → 일정 → 주택형 → 판정 이유 → AI 요약
- 시·군 거주 조건은 지금도 상세 **판정 이유** 목록 안에 한 줄로 나온다(U2가 만든 사유). 카드에는 없다
- U2 `residenceNoteOf(units)`: 판정 상세에서 시·군 거주 조건 사유 하나 — 예: "안양시에 살거나 일하거나 학교에 다니는 분만 신청할 수 있어요". 시·군 조건이 없는 공고는 `null`
- 조건 값은 **공고문 AI 분석 뒤**에 생긴다(U3 F60). 분석 전에는 한 줄이 없다
- 원문 버튼: 출처마다 주소 하나(`source_notices.original_url`). 도시공사는 공고문 PDF 내려받기 주소(PDF가 없으면 공고 글 주소). 버튼 글은 "원문 보기", 화면 읽기용 이름에 "안양도시공사"
- 출처 이름 "안양도시공사"·"광명도시공사"는 U3에서 이미 넣음(`SOURCE_LABELS`)

## 이번에 바꾸는 것 (초안 — 질문 답에 따라 확정)

1. `FeedItem`에 `residenceNote`(있을 때만): 서버가 `residenceNoteOf(판정 units)`로 채운다
2. 카드에 조건 한 줄 (Q1)
3. 상세에 조건 한 줄 (Q2) — 판정이 있을 때만(`judgement.units`)
4. 도시공사 원문 버튼 (Q3)
5. 관심 공고 목록(저장한 요약)에는 넣지 않는다 — 저장 당시 요약이라 조건이 늦게 생기면 맞지 않는다. 상세로 들어가면 보인다

## 단계

- [x] Step 1 — 지금 코드 분석 (위)
- [x] Step 2 — 질문 답 받기 (Q1~Q3)
- [x] Step 3 — business-rules.md §19 (조건 한 줄·원문 버튼 규칙)
- [x] Step 4 — domain-entities.md §10 (`FeedItem.residenceNote`, 원문 링크 값)
- [x] Step 5 — frontend-components.md §11 (카드·상세 배치)
- [x] Step 6 — business-logic-model.md §13 (흐름, 281 예시, 테스트 방향)

---

## Question 1 — 피드 카드에 거주 조건을 어떻게 보여 줄까요?

281번 예: 판정 사유 문장은 "안양시에 살거나 일하거나 학교에 다니는 분만 신청할 수 있어요" (휴대폰에서 두 줄쯤).

A) **짧은 말로 한 줄** — "안양시 거주·직장·재학자만" (조건이 거주만이면 "안양시 거주자만"). 눈에 띄는 색(주의 색), 공급유형 아래. 상세에서는 긴 문장 (권장)

B) 판정 사유 문장 그대로 — 카드와 상세가 같은 문장, 카드에서 두 줄

C) 카드에는 넣지 않고 상세에만

X) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 2 — 상세 화면에서는 어디에 보여 줄까요?

A) **머리 카드 안, 제목·위치 바로 아래** — 원문 보기 버튼 위, 눈에 띄는 칸으로. 판정 이유 목록에도 지금처럼 남는다 (권장)

B) 판정 요약("신청할 수 있어 보여요/확인이 필요해요") 칸 안

C) 지금처럼 판정 이유 목록에만 (바꾸지 않음)

X) Other (please describe after [Answer]: tag below)

[Answer]: A

## Question 3 — 도시공사 공고의 원문 버튼

원문 주소가 공고문 PDF 내려받기 주소라, 휴대폰에서 누르면 페이지가 아니라 **PDF 파일을 내려받아** 엽니다. 공고 글(본문·첨부 목록) 주소는 글번호로 만들 수 있습니다.

A) **큰 버튼 "공고문 보기 (PDF)" + 아래 작은 링크 "안양도시공사 공고 글 보기"** — 다른 출처는 지금 그대로 "원문 보기" (권장)

B) 지금 그대로 "원문 보기" 하나 (PDF)

C) 큰 버튼을 공고 글로, PDF는 작은 링크로

X) Other (please describe after [Answer]: tag below)

[Answer]: A
