// 거주 조건 한 줄 예시 (U5 변경 5, business-rules §19.1 BR-U5-F1~F4, business-logic-model §13)
import { describe, expect, it } from "vitest";
import { residenceShortNote } from "../../eligibility/residence-note.ts";
import { MSG_C5 } from "../../eligibility/messages.ts";
import type { CriterionResult, UnitJudgement } from "../../eligibility/types.ts";
import { buildFeed, type FeedRow, type TypeLabels } from "../visible.ts";

const TODAY = "2026-12-08";
const LABELS: TypeLabels = new Map([["happy_unknown", { plain: "행복주택", formal: "행복주택" }]]);
const ANYANG_NOTE = MSG_C5.residenceSigungu(["안양시"], true);

const residence = (code: string, reason: string, verdict: CriterionResult["verdict"] = "unknown"): CriterionResult => ({ key: "residence", verdict, code, reason });
const unit = (criteria: CriterionResult[], verdict: UnitJudgement["verdict"] = "unknown"): UnitJudgement => ({ unitId: "u1", supplyType: "happy_unknown", verdict, criteria });

function row(units: UnitJudgement[]): FeedRow {
  return {
    verdict: "unknown",
    inDistrict: true,
    score: 1,
    detail: { baseDate: TODAY, units },
    notice: { id: "n281", title: "청년임대주택 모집 공고", complexName: null, tenure: "rent", applyStart: "2026-12-14", applyEnd: "2026-12-18", firstSeenAt: "2026-12-08T00:00:00Z" },
    districts: [],
  };
}

describe("카드용 짧은 말 (BR-U5-F3)", () => {
  it("두 틀 → 짧은 말, 시·군 여럿, 틀 밖이면 null", () => {
    expect(residenceShortNote(ANYANG_NOTE)).toBe("안양시 거주·직장·재학자만");
    expect(residenceShortNote(MSG_C5.residenceSigungu(["안양시"], false))).toBe("안양시 거주자만");
    expect(residenceShortNote(MSG_C5.residenceSigungu(["안양시", "군포시"], false))).toBe("안양시·군포시 거주자만");
    expect(residenceShortNote("공고문에서 거주 조건을 확인해 주세요")).toBeNull();
    expect(residenceShortNote("에 사는 분만 신청할 수 있어요")).toBeNull();
  });
});

describe("피드 카드 조건 한 줄 (BR-U5-F1·F3)", () => {
  it("시·군 거주 조건이 있으면 짧은 말 — 판정 결과(충족·확인 필요)와 상관없이", () => {
    for (const [code, verdict] of [["residence_sigungu_work", "unknown"], ["residence_sigungu_ok", "eligible"]] as const) {
      const [item] = buildFeed([row([unit([residence(code, ANYANG_NOTE, verdict)])])], TODAY, LABELS, []);
      expect(item!.residenceNote).toBe("안양시 거주·직장·재학자만");
    }
  });

  it("시도 거주 조건·조건 없음 → 키 없음 (다른 공고 카드는 그대로)", () => {
    const [plain] = buildFeed([row([unit([residence("residence_ok", "경기에 사는 분", "eligible")], "eligible")])], TODAY, LABELS, []);
    expect(plain).not.toHaveProperty("residenceNote");
    const [none] = buildFeed([row([unit([])])], TODAY, LABELS, []);
    expect(none).not.toHaveProperty("residenceNote");
  });

  it("주택형 여럿·신청 방법 안의 조건도 하나로", () => {
    const u2 = { ...unit([]), unitId: "u2", routes: [{ route: "general", verdict: "unknown", criteria: [residence("residence_sigungu_outside", MSG_C5.residenceSigungu(["광명시"], false))] }] } as UnitJudgement;
    const [item] = buildFeed([row([unit([]), u2])], TODAY, LABELS, []);
    expect(item!.residenceNote).toBe("광명시 거주자만");
  });

  it("틀 밖 문장은 그대로", () => {
    const [item] = buildFeed([row([unit([residence("residence_sigungu_unknown", "안양시 주민만")])])], TODAY, LABELS, []);
    expect(item!.residenceNote).toBe("안양시 주민만");
  });
});
