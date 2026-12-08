// 속성 기반 테스트 — U5 변경 5 (business-logic-model §13.3, P-C5-U5-1)
// P-C5-U5-2(pickSources)는 src/server/feed/__tests__/change5.pbt.test.ts
import { fc, test } from "@fast-check/vitest";
import { expect } from "vitest";
import { CAPITAL_SIGUNGU } from "../../domain/regions.ts";
import { MSG_C5 } from "../../eligibility/messages.ts";
import { residenceShortNote } from "../../eligibility/residence-note.ts";

const sigunguArb = fc.constantFrom(...CAPITAL_SIGUNGU["경기"], ...CAPITAL_SIGUNGU["서울"], ...CAPITAL_SIGUNGU["인천"]);

test.prop([fc.uniqueArray(sigunguArb, { minLength: 1, maxLength: 4 }), fc.boolean()])(
  "P-C5-U5-1 U2 거주 조건 문장을 짧은 말로 바꾸면 시·군 이름이 모두 들어 있고 틀 말이 맞다",
  (names, workOrSchool) => {
    const short = residenceShortNote(MSG_C5.residenceSigungu(names, workOrSchool));
    expect(short).toBe(`${names.join("·")} ${workOrSchool ? "거주·직장·재학자만" : "거주자만"}`);
    for (const n of names) expect(short).toContain(n);
  },
);
