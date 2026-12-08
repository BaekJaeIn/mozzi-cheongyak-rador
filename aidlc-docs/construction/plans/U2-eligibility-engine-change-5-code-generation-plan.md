# U2 eligibility-engine — 변경 요청 5 코드 생성 계획

> 근거: U2 기능 설계 변경 5 (domain-entities "변경 요청 5", business-rules §13 BR-U2-F1~F31, business-logic-model §9, 2026-12-08 승인)
> 원칙: 새 칸(`sigunguIn`·`workOrSchoolAllowed`·`dualIncomePercentBySize`·`childBonus`)이 없는 요건은 결과가 변경 4와 같다(BR-U2-F30) — 새 칸을 지운 요건과 비교하는 속성으로 확인. 새 칸을 채우는 일(공고문 AI 추출)은 U3. 이 Unit만 배포해도 앱이 깨지지 않는다(새 칸은 모두 선택).
> 스토리: US-03(자격 판정)·US-07(피드) 안의 보완. DB 마이그레이션 없음(요건은 기존 JSON 칸에 저장).

## 코드 위치 (기존 구조, 수정만)

| 파일 | 바뀌는 것 |
|---|---|
| `supabase/functions/_shared/domain/regions.ts` | `withoutSpecialCity` 옮김(공용) — `collect/regions.ts`는 이것을 가져다 씀 |
| `supabase/functions/_shared/domain/requirements.ts` | 형식·검증 |
| `supabase/functions/_shared/eligibility/criteria/simple.ts` | 거주 시·군 분기, 자산 자녀 가산 |
| `supabase/functions/_shared/eligibility/criteria/income.ts` | 맞벌이 크기별, 자녀 가산 |
| `supabase/functions/_shared/eligibility/messages.ts` | 사유·행동 문구 |
| `supabase/functions/_shared/eligibility/residence-note.ts` (새) | `residenceNoteOf(judgement)` — 조건 한 줄(BR-U2-F9) |

## 단계

- [x] **Step 1 — 시·군 이름 정리 공용화** `domain/regions.ts`에 `withoutSpecialCity` 옮기고 `collect/regions.ts`는 다시 내보내기만(동작 같음, 기존 테스트로 확인)
- [x] **Step 2 — 요건 형식·검증** `domain/requirements.ts`
  - `ResidenceRequirement`(`sigunguIn?`, `workOrSchoolAllowed?`), `IncomeRequirement`(`dualIncomePercentBySize?`, `childBonus?`), `asset.childBonus?`
  - `validateRequirements`: `sigunguIn` 1개 이상, 각 시도는 `sidoIn` 안(줄임 이름), 시·군 1~20자·특례시 정리, `workOrSchoolAllowed` boolean 또는 "unknown", `dualIncomePercentBySize` 크기 1~8·1~500, `childBonus` 0~100
- [x] **Step 3 — 거주 판정** `criteria/simple.ts` `evaluateResidence`
  - `sigunguIn` 없음 → 지금 그대로(F1). 있음 → F3~F7 표(미충족 없음), 코드 `residence_sigungu_ok`·`_unknown`·`_work`·`_outside`
  - `messages.ts`: 사유 F8("안양시에 살거나 일하거나 학교에 다니는 분만…" / "안양시에 사는 분만…", 여러 시·군은 "·"), 행동 문구 F5~F7
- [x] **Step 4 — 소득** `criteria/income.ts` `judgeIncome`
  - 맞벌이 % = `dualIncomePercentBySize[size] ?? dualIncomePercent`(F10·F11), 사유 문구의 맞벌이 한도도 같은 값
  - 자녀 가산(F20·F21·F24): 기준을 넘고 가산 한도 안 → `income_child_bonus` 확인 필요. 이 판단은 `over()` 앞에서
- [x] **Step 5 — 자산** `criteria/simple.ts` `evaluateMax("asset")` 자녀 가산(F22) → `asset_child_bonus`. 자동차는 그대로
- [x] **Step 6 — 조건 한 줄** `eligibility/residence-note.ts` `residenceNoteOf(judgement)`: 주택형 판정 중 `residence_sigungu_*` 조건의 사유를 중복 없이(같으면 하나). 저장 형식(`NoticeJudgement`)은 바꾸지 않고 저장된 조건 사유에서 읽는다 → 이미 저장된 판정에도 쓸 수 있고 U5(Node)도 같은 함수 사용 (BR-U2-F9 구현 방식)
- [x] **Step 7 — 화면 호환 (최소)** `src/features/notice/model/judgement.ts`·`display.ts`: 새 결과 코드가 기존 조건 키(`residence`·`income`·`asset`)라 표시 그룹은 그대로 — 새 코드의 행동 문구가 "설정에서…" 링크 규칙(BR-U5-89)에 잘못 걸리지 않는지 확인만
- [x] **Step 8 — 테스트**
  - 예시 `eligibility/__tests__/change5.test.ts`: business-logic-model §9.3 네 가구(안양 281 요건), 시·군 여럿 사유, 특례시 정리, 사는 시·군 없음, 다른 시도(서울) + 시·군 조건 → 확인 필요, 맞벌이 2인 125%(변경 4 규칙이면 미충족 → 이제 충족), 자녀 1명·2명 가산 경계, 가산으로도 넘음 → 미충족, `overLottery`와 함께
  - 형식 `domain/__tests__/domain.test.ts`에 검증 사례(시도 밖 시·군 → null 등)
  - PBT `eligibility/__tests__/change5.pbt.test.ts`: P-C5-1~6 (요건 생성기에 새 칸 추가)
- [x] **Step 9 — 검증과 문서**
  - typecheck·lint·`deno check`·단위(seed 3회)·pgTAP(바뀐 것 없음, 회귀만)
  - `aidlc-docs/construction/U2-eligibility-engine/code/code-summary-change-5.md`, 로컬 커밋 (운영 반영은 Build and Test)

## 다른 Unit과의 약속

- U3: 공고문 AI 추출에서 새 칸을 채운다(`residenceSigungu`·`residenceWorkOrSchool`·맞벌이 크기별·자녀 가산 → `extraction.ts`가 이 형식으로 변환). 시·군은 `matchCapitalSigungu`로 맞춘 뒤 넘긴다
- U5: `residenceNoteOf`로 카드·상세의 조건 한 줄을 그린다
