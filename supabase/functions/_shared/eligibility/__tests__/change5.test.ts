// 변경 요청 5 예시 — 시·군 거주 조건, 맞벌이 크기별, 자녀 가산, 조건 한 줄 (business-rules §13, business-logic-model §9.3)
import { describe, expect, it } from "vitest";
import type { HouseholdProfile, NewlywedInfo } from "../../domain/profile.ts";
import type { Requirements } from "../../domain/requirements.ts";
import { validateRequirements } from "../../domain/requirements.ts";
import { makeNotice, makeProfile, makeUnit, REFERENCE_2026 } from "../../__tests__/fixtures.ts";
import type { CriterionContext } from "../criteria/common.ts";
import { judgeIncome } from "../criteria/income.ts";
import { evaluateAsset, evaluateCar, evaluateResidence } from "../criteria/simple.ts";
import { judgeNotice } from "../engine.ts";
import { incomeLimitWon } from "../income-table.ts";
import { residenceNoteOf, residenceNotesOf } from "../residence-note.ts";
import type { UnitForJudgement } from "../types.ts";

const BASE = "2026-11-30";
const YEAR = 2026;

/** 2인 신혼 가구. income = 가구 월소득(만원) */
function newlywed(
  over: { residence?: Partial<HouseholdProfile["residence"]>; money?: Partial<HouseholdProfile["money"]>; newlywed?: Partial<NewlywedInfo> } = {},
): HouseholdProfile {
  const base = makeProfile({ self: { birthDate: "1994-05-01" }, spouse: { birthDate: "1995-08-01" } });
  return {
    ...base,
    householdKind: "newlywed",
    residence: { sido: "경기", sigungu: "부천시", years: 3, ...over.residence },
    housing: { homeless: true, homelessYears: 5, ownedCount: 0 },
    money: { ...base.money, monthlyIncome: 500, spouseMonthlyIncome: 200, spouseEarns: true, totalAsset: 20_000, carValue: 1_000, ...over.money },
    newlywed: {
      marriage: "married",
      marriageDate: "2024-05-01",
      children: 0,
      neverOwnedHome: true,
      incomeTax5y: true,
      spouseSavings: null,
      ...over.newlywed,
    },
  };
}

const ctx = (profile: HouseholdProfile): CriterionContext => ({
  profile,
  baseDate: BASE,
  year: YEAR,
  areaM2: 59,
  incomeTable: REFERENCE_2026.incomeTable,
  headRequired: false,
});

/** 2인 도시근로자 p% 한도의 x배 가구 소득(만원, 내림) */
const incomeAt = (percent: number) => Math.floor(incomeLimitWon(REFERENCE_2026.incomeTable, YEAR, "urban_worker", 2, percent)! / 10_000);

/** 안양 281번 신혼부부 몫 요건 (공고문 2026-11-30) */
const RES_281: Requirements["residence"] = { sidoIn: ["경기"], sigunguIn: [{ sido: "경기", sigungu: "안양시" }], workOrSchoolAllowed: true };
const INCOME_281 = {
  basis: "urban_worker" as const,
  percent: 100,
  percentBySize: { 2: 110 },
  dualIncomePercent: 120,
  dualIncomePercentBySize: { 2: 130 },
  childBonus: { one: 10, twoPlus: 20 },
};
const REQ_281: Requirements = {
  residence: RES_281,
  homeless: { minYears: null },
  income: INCOME_281,
  asset: { maxManwon: 34_500, childBonus: { one: 10, twoPlus: 20 } },
  car: { maxManwon: 4_542 },
  marriage: { maxYears: 7, engagedAllowed: true },
};

describe("시·군 거주 조건 (BR-U2-F1~F8)", () => {
  it("같은 시·군이면 충족", () => {
    const r = evaluateResidence(RES_281, ctx(newlywed({ residence: { sigungu: "안양시" } })));
    expect(r).toMatchObject({ verdict: "eligible", code: "residence_sigungu_ok", reason: "안양시에 살거나 일하거나 학교에 다니는 분만 신청할 수 있어요" });
  });

  it("다른 시·군 + 직장·재학 인정 → 확인 필요, 일하거나 학교에 다니면 된다는 안내", () => {
    const r = evaluateResidence(RES_281, ctx(newlywed()));
    expect(r).toMatchObject({ verdict: "unknown", code: "residence_sigungu_work", action: "안양시에서 일하거나 학교에 다니면 신청할 수 있어요" });
  });

  it("다른 시·군 + 거주만·모름 → 확인 필요(미충족 아님, Q1=A)", () => {
    for (const workOrSchoolAllowed of [false, "unknown" as const, undefined]) {
      const r = evaluateResidence({ sidoIn: ["경기"], sigunguIn: [{ sido: "경기", sigungu: "안양시" }], workOrSchoolAllowed }, ctx(newlywed()));
      expect(r).toMatchObject({ verdict: "unknown", code: "residence_sigungu_outside", reason: "안양시에 사는 분만 신청할 수 있어요", action: "공고문에서 거주 조건을 확인해 주세요" });
    }
  });

  it("다른 시도(서울)도 확인 필요", () => {
    const r = evaluateResidence(RES_281, ctx(newlywed({ residence: { sido: "서울특별시", sigungu: "강서구" } })));
    expect(r?.verdict).toBe("unknown");
  });

  it("사는 시·군 또는 시도를 모르면 확인 필요 + 설정 안내", () => {
    expect(evaluateResidence(RES_281, ctx(newlywed({ residence: { sigungu: null } })))).toMatchObject({
      verdict: "unknown",
      code: "residence_sigungu_unknown",
      action: "설정에서 사는 시·군을(를) 입력하면 정확히 알려 드려요",
    });
    expect(evaluateResidence(RES_281, ctx(newlywed({ residence: { sido: null, sigungu: null } })))).toMatchObject({
      verdict: "unknown",
      code: "residence_sigungu_unknown",
    });
  });

  it("특례시 이름을 맞추고, 시·군이 여럿이면 ·로 잇는다", () => {
    const req = { sidoIn: ["경기"], sigunguIn: [{ sido: "경기", sigungu: "화성특례시" }, { sido: "경기", sigungu: "군포시" }], workOrSchoolAllowed: true };
    expect(evaluateResidence(req, ctx(newlywed({ residence: { sigungu: "화성시" } })))).toMatchObject({
      verdict: "eligible",
      reason: "화성시·군포시에 살거나 일하거나 학교에 다니는 분만 신청할 수 있어요",
    });
  });

  it("시·군 조건이 없으면 지금 규칙(시도 밖 → 미충족, BR-U2-F1)", () => {
    const r = evaluateResidence({ sidoIn: ["경기"] }, ctx(newlywed({ residence: { sido: "서울", sigungu: "강서구" } })));
    expect(r).toMatchObject({ verdict: "ineligible", code: "residence_outside" });
  });
});

describe("요건 형식 (domain-entities 변경 5)", () => {
  it("이름을 정리한다", () => {
    const v = validateRequirements({
      residence: { sidoIn: ["경기도"], sigunguIn: [{ sido: "경기도", sigungu: "화성 특례시" }], workOrSchoolAllowed: "unknown" },
      income: INCOME_281,
      asset: { maxManwon: 34_500, childBonus: { one: 10, twoPlus: 20 } },
    });
    expect(v?.residence).toEqual({ sidoIn: ["경기"], sigunguIn: [{ sido: "경기", sigungu: "화성시" }], workOrSchoolAllowed: "unknown" });
    expect(v?.income).toEqual(INCOME_281);
  });

  it("틀린 형식이면 전체를 믿지 않는다", () => {
    const bad: unknown[] = [
      { residence: { sidoIn: ["경기"], sigunguIn: [{ sido: "서울", sigungu: "강서구" }] } }, // 시도가 sidoIn 밖
      { residence: { sidoIn: ["경기"], sigunguIn: [] } },
      { residence: { sidoIn: ["경기"], sigunguIn: [{ sido: "경기", sigungu: " " }] } },
      { residence: { sidoIn: ["경기"], workOrSchoolAllowed: "maybe" } },
      { income: { ...INCOME_281, dualIncomePercentBySize: { 9: 130 } } },
      { income: { ...INCOME_281, childBonus: { one: 10, twoPlus: 150 } } },
      { asset: { maxManwon: 34_500, childBonus: { one: -1, twoPlus: 20 } } },
    ];
    for (const b of bad) expect(validateRequirements(b)).toBeNull();
  });
});

describe("맞벌이 크기별 기준 (BR-U2-F10·F11)", () => {
  it("2인 맞벌이 125%: 크기별 130%로 충족 — 크기별 값이 없으면 120%로 미충족(변경 4 결과)", () => {
    const p = newlywed({ money: { monthlyIncome: incomeAt(125) } });
    expect(judgeIncome(INCOME_281, ctx(p))).toMatchObject({ verdict: "eligible", code: "income_ok_dual" });
    const change4Shape = { basis: INCOME_281.basis, percent: 100, percentBySize: { 2: 110 }, dualIncomePercent: 120 };
    expect(judgeIncome(change4Shape, ctx(p))).toMatchObject({ verdict: "ineligible", code: "income_over" });
  });

  it("사유 문구의 맞벌이 한도도 크기별 값", () => {
    const p = newlywed({ money: { monthlyIncome: incomeAt(100) } });
    const dual130 = incomeLimitWon(REFERENCE_2026.incomeTable, YEAR, "urban_worker", 2, 130)!;
    expect(judgeIncome(INCOME_281, ctx(p)).reason).toContain(`맞벌이 ${Math.floor(dual130 / 10_000).toLocaleString("ko-KR")}`);
  });

  it("크기별 값만 있고 그 크기가 없으면 맞벌이 기준 없음 (F11)", () => {
    const req = { basis: "urban_worker" as const, percent: 100, dualIncomePercentBySize: { 3: 120 } };
    const p = newlywed({ money: { monthlyIncome: incomeAt(105) } });
    expect(judgeIncome(req, ctx(p))).toMatchObject({ verdict: "ineligible", code: "income_over" });
  });
});

describe("자녀 가산 (BR-U2-F20~F24)", () => {
  const single = (income: number, children: number) =>
    newlywed({ money: { monthlyIncome: income, spouseMonthlyIncome: 0, spouseEarns: false }, newlywed: { children } });

  it("외벌이 2인 115%(기준 110%): 자녀 1명이면 확인 필요, 없으면 미충족", () => {
    expect(judgeIncome(INCOME_281, ctx(single(incomeAt(115), 1)))).toMatchObject({
      verdict: "unknown",
      code: "income_child_bonus",
      action: "자녀가 있어 기준이 10% 올라가면 신청할 수 있어요. 공고문에서 확인해 주세요",
    });
    expect(judgeIncome(INCOME_281, ctx(single(incomeAt(115), 0)))).toMatchObject({ verdict: "ineligible" });
  });

  it("125%: 자녀 2명(+20 → 130%)은 확인 필요, 1명(+10 → 120%)은 미충족", () => {
    expect(judgeIncome(INCOME_281, ctx(single(incomeAt(125), 2))).code).toBe("income_child_bonus");
    expect(judgeIncome(INCOME_281, ctx(single(incomeAt(125), 1))).verdict).toBe("ineligible");
  });

  it("맞벌이 2인 135%(맞벌이 130%): 자녀 1명이면 140% 안 → 확인 필요", () => {
    const p = newlywed({ money: { monthlyIncome: incomeAt(135) }, newlywed: { children: 1 } });
    expect(judgeIncome(INCOME_281, ctx(p)).code).toBe("income_child_bonus");
  });

  it("가산으로도 넘으면 추첨 칸이 있으면 지금처럼 추첨 확인 필요", () => {
    const req = { ...INCOME_281, overLottery: { realEstateMaxManwon: 33_100 } };
    expect(judgeIncome(req, ctx(single(incomeAt(140), 1))).code).toBe("income_over_lottery");
  });

  it("자녀 수를 모르면 0명으로 본다", () => {
    expect(judgeIncome(INCOME_281, ctx(single(incomeAt(115), null as unknown as number))).verdict).toBe("ineligible");
  });

  it("자산: 가산 안이면 확인 필요, 자동차는 가산 없음", () => {
    const p = newlywed({ money: { totalAsset: 36_000, carValue: 4_800 }, newlywed: { children: 1 } });
    expect(evaluateAsset(REQ_281.asset, ctx(p))).toMatchObject({ verdict: "unknown", code: "asset_child_bonus" });
    expect(evaluateAsset(REQ_281.asset, ctx({ ...p, newlywed: { ...p.newlywed!, children: 0 } }))).toMatchObject({ verdict: "ineligible" });
    expect(evaluateCar(REQ_281.car, ctx(p))).toMatchObject({ verdict: "ineligible", code: "car_over" });
  });
});

describe("안양 281번 예시 (business-logic-model §9.3)", () => {
  const unit: UnitForJudgement = { ...makeUnit("happy_unknown", 59), routeRequirements: { rental_newlywed: REQ_281 } };
  const notice = makeNotice([unit], { announcedAt: BASE, applyStart: "2026-12-14", applyEnd: "2026-12-18", audiences: ["youth", "newlywed"], districtIds: [] });
  const judge = (p: HouseholdProfile) => judgeNotice(p, notice, REFERENCE_2026, BASE);

  it("부천 거주 2인 맞벌이 125% → 확인 필요 (거주), 조건 한 줄", () => {
    const j = judge(newlywed({ money: { monthlyIncome: incomeAt(125) } }));
    expect(j.verdict).toBe("unknown");
    const unknowns = j.units[0]!.criteria.filter((c) => c.verdict !== "eligible").map((c) => c.code);
    expect(unknowns).toEqual(["residence_sigungu_work"]);
    expect(j.units[0]!.criteria.find((c) => c.key === "income")?.code).toBe("income_ok_dual");
    expect(residenceNoteOf(j.units)).toBe("안양시에 살거나 일하거나 학교에 다니는 분만 신청할 수 있어요");
  });

  it("안양 거주 외벌이 2인 115% + 자녀 1명 → 확인 필요 (자녀 가산)", () => {
    const j = judge(newlywed({ residence: { sigungu: "안양시" }, money: { monthlyIncome: incomeAt(115), spouseMonthlyIncome: 0, spouseEarns: false }, newlywed: { children: 1 } }));
    expect(j.verdict).toBe("unknown");
    expect(j.units[0]!.criteria.filter((c) => c.verdict !== "eligible").map((c) => c.code)).toEqual(["income_child_bonus"]);
  });

  it("부천 거주 맞벌이 140% 자녀 없음 → 미충족", () => {
    expect(judge(newlywed({ money: { monthlyIncome: incomeAt(140) } })).verdict).toBe("ineligible");
  });

  it("노부부 가구 → 대상(청년·신혼)으로 미충족", () => {
    expect(judge(makeProfile()).verdict).toBe("ineligible");
  });

  it("시·군 조건이 없는 공고는 조건 한 줄이 없다", () => {
    expect(residenceNotesOf(judge(makeProfile()).units)).toEqual([]);
    const plain = makeNotice([makeUnit("happy_unknown", 36)]);
    expect(residenceNoteOf(judgeNotice(newlywed(), plain, REFERENCE_2026, BASE).units)).toBeNull();
  });
});
