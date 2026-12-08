# U2 eligibility-engine — 변경 요청 5 코드 요약

> 계획: `plans/U2-eligibility-engine-change-5-code-generation-plan.md` · 설계: business-rules §13 (BR-U2-F1~F31), business-logic-model §9

## 바뀐 파일

| 구분 | 파일 | 내용 |
|---|---|---|
| 수정 | `supabase/functions/_shared/domain/regions.ts` | `withoutSpecialCity`(특례시 → 시) 옮겨 옴 — 판정·수집 공용 |
| 수정 | `supabase/functions/_shared/collect/regions.ts` | 위 함수를 가져다 다시 내보냄(동작 같음) |
| 수정 | `supabase/functions/_shared/domain/requirements.ts` | `ResidenceRequirement`(`sigunguIn`·`workOrSchoolAllowed`), `IncomeRequirement.dualIncomePercentBySize`·`childBonus`, `asset.childBonus`, `ChildBonus`. 검증: 시·군의 시도는 `sidoIn` 안, 이름 정리(시도 줄임·시·군 공백·특례시) |
| 수정 | `supabase/functions/_shared/eligibility/criteria/simple.ts` | `evaluateResidence` 시·군 분기(F2~F8, 미충족 없음), 자산 자녀 가산(F22) |
| 수정 | `supabase/functions/_shared/eligibility/criteria/income.ts` | 맞벌이 크기별(F10·F11), 자녀 가산(F21·F24) — `over(적용 기준 %)` 앞에서 가산 한도 확인 |
| 수정 | `supabase/functions/_shared/eligibility/criteria/common.ts` | `childBonusPercent(bonus, profile)` (F20) |
| 수정 | `supabase/functions/_shared/eligibility/messages.ts` | `MSG_C5` 사유·행동 문구 |
| 새 파일 | `supabase/functions/_shared/eligibility/residence-note.ts` | `residenceNoteOf`·`residenceNotesOf` — 저장된 조건 사유에서 조건 한 줄(F9). 저장 형식 그대로 |
| 새 파일 | `eligibility/__tests__/change5.test.ts` | 예시 23개 (§9.3 네 가구, 시·군·형식·맞벌이·자녀 가산 경계) |
| 새 파일 | `eligibility/__tests__/change5.pbt.test.ts` | P-C5-1~6 (7개 속성) |
| 새 파일 | `eligibility/__tests__/legacy/change4/criteria/{simple,income}.ts` | 변경 전 고정본(테스트 전용, P-C5-5 비교) |

## 설계와 다르게 정한 것

- BR-U2-F3: 시·군 조건에서 사는 시도를 모를 때 코드를 `residence_unknown` 대신 `residence_sigungu_unknown`으로 — 조건 한 줄이 결과 코드만으로 모이게(business-rules·domain-entities 함께 고침)
- BR-U2-F9: 판정 결과에 칸을 더하지 않고 `residenceNoteOf`가 저장된 조건 사유에서 읽는다(계획 Step 6)
- 맞벌이 여부를 모를 때(`spouseEarns = null`) 자녀 가산은 맞벌이·일반 중 큰 기준에 더해 본다(놓치지 않기, 결과는 확인 필요만)

## 화면 영향

- 새 결과 코드는 기존 조건 키(`residence`·`income`·`asset`) 안 → 표시 그룹 그대로. "설정에서 사는 시·군을…"만 거주 설정 링크가 붙고 나머지 새 행동 문구는 링크 없음(BR-U5-89)

## 검증 (2026-12-08)

- typecheck·lint·`deno check` 통과
- 단위 83파일 959개 — seed 3번(1655439688, 2012815313, 1337372449) 모두 통과 (변경 전 929)
- pgTAP: 이번 Unit은 DB 변경 없음. 로컬 Docker가 꺼져 있어 Build and Test에서 회귀로 돌린다
