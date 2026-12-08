// 속성 기반 테스트 — 변경 요청 5 (business-logic-model §9.4, P-C5-1~6)
import { fc, test } from "@fast-check/vitest";
import { expect } from "vitest";
import { normalizeSido } from "../../domain/profile.ts";
import type { HouseholdProfile } from "../../domain/profile.ts";
import { CAPITAL_SIGUNGU, withoutSpecialCity } from "../../domain/regions.ts";
import type { ChildBonus, IncomeRequirement, Requirements, ResidenceRequirement } from "../../domain/requirements.ts";
import { validateRequirements } from "../../domain/requirements.ts";
import { incomeRequirementArb, newlywedProfileArb, profileArb } from "../../__tests__/arbitraries/eligibility.ts";
import { REFERENCE_2026 } from "../../__tests__/fixtures.ts";
import type { CriterionContext } from "../criteria/common.ts";
import { evaluateIncome } from "../criteria/income.ts";
import { evaluateAsset, evaluateCar, evaluateResidence } from "../criteria/simple.ts";
import type { CriterionResult, Verdict } from "../types.ts";
import { evaluateIncome as change4Income } from "./legacy/change4/criteria/income.ts";
import { evaluateAsset as change4Asset, evaluateCar as change4Car, evaluateResidence as change4Residence } from "./legacy/change4/criteria/simple.ts";

const anyProfileArb = fc.oneof(profileArb({ nullable: true }), newlywedProfileArb);
const ctxArb = (profile: fc.Arbitrary<HouseholdProfile>) =>
  fc.record({ profile, areaM2: fc.option(fc.integer({ min: 20, max: 130 }), { nil: null }) }).map(
    ({ profile, areaM2 }): CriterionContext => ({
      profile,
      baseDate: "2026-11-30",
      year: 2026,
      areaM2,
      incomeTable: REFERENCE_2026.incomeTable,
      headRequired: false,
    }),
  );

const SIDOS = ["서울", "경기", "인천"] as const;
const pairArb = fc.constantFrom(...SIDOS).chain((sido) =>
  fc.constantFrom(...CAPITAL_SIGUNGU[sido], "화성특례시", "하남시", "중구").map((sigungu) => ({ sido, sigungu })),
);
const sigunguResidenceArb: fc.Arbitrary<ResidenceRequirement & { sigunguIn: { sido: string; sigungu: string }[] }> = fc
  .record({
    pairs: fc.array(pairArb, { minLength: 1, maxLength: 3 }),
    extraSidos: fc.subarray(["서울", "경기", "인천", "부산"]),
    workOrSchoolAllowed: fc.constantFrom(true, false, "unknown" as const, undefined),
  })
  .map(({ pairs, extraSidos, workOrSchoolAllowed }) => ({
    sidoIn: [...new Set([...pairs.map((p) => p.sido), ...extraSidos])],
    sigunguIn: pairs,
    ...(workOrSchoolAllowed === undefined ? {} : { workOrSchoolAllowed }),
  }));

const RANK: Record<Verdict, number> = { ineligible: 0, unknown: 1, eligible: 2 };
const rank = (r: CriterionResult | null) => (r === null ? 2 : RANK[r.verdict]);

const childBonusArb: fc.Arbitrary<ChildBonus> = fc
  .tuple(fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }))
  .map(([a, b]) => ({ one: Math.min(a, b), twoPlus: Math.max(a, b) }));

test.prop([sigunguResidenceArb, ctxArb(anyProfileArb)])("P-C5-1 시·군 거주 조건은 미충족을 내지 않는다", (req, ctx) => {
  expect(evaluateResidence(req, ctx)?.verdict).not.toBe("ineligible");
});

test.prop([sigunguResidenceArb, ctxArb(anyProfileArb)])("P-C5-2 가구의 (시도, 시·군)을 더하면 충족", (req, ctx) => {
  const { sido, sigungu } = ctx.profile.residence;
  fc.pre(sido !== null && sigungu !== null);
  const mine = { sido: normalizeSido(sido!), sigungu: withoutSpecialCity(sigungu!) };
  const withMine = { ...req, sidoIn: [...new Set([...req.sidoIn, mine.sido])], sigunguIn: [...req.sigunguIn, mine] };
  expect(evaluateResidence(withMine, ctx)?.verdict).toBe("eligible");
});

const dualReqArb: fc.Arbitrary<IncomeRequirement> = fc
  .record({ base: incomeRequirementArb, bySize: fc.dictionary(fc.constantFrom("1", "2", "3", "4"), fc.integer({ min: 80, max: 200 })) })
  .map(({ base, bySize }) => ({ ...base, dualIncomePercentBySize: Object.fromEntries(Object.entries(bySize).map(([k, v]) => [Number(k), v])) }));

test.prop([dualReqArb, fc.integer({ min: 0, max: 60 }), ctxArb(anyProfileArb)])(
  "P-C5-3 맞벌이 크기별 기준을 올리면 소득 판정이 나빠지지 않는다",
  (req, raise, ctx) => {
    const size = ctx.profile.householdSize;
    const current = req.dualIncomePercentBySize?.[size] ?? req.dualIncomePercent ?? 100;
    const raised = { ...req, dualIncomePercentBySize: { ...req.dualIncomePercentBySize, [size]: current + raise } };
    const before = evaluateIncome(req, ctx);
    const after = evaluateIncome(raised, ctx);
    expect(rank(after)).toBeGreaterThanOrEqual(rank(before));
  },
);

test.prop([incomeRequirementArb, childBonusArb, fc.integer({ min: 0, max: 50_000 }), childBonusArb, ctxArb(anyProfileArb)])(
  "P-C5-4 자녀 가산이 있으면 없을 때보다 나쁘지 않고, 충족은 그대로",
  (income, bonus, maxManwon, assetBonus, ctx) => {
    const pairs: [CriterionResult | null, CriterionResult | null][] = [
      [evaluateIncome(income, ctx), evaluateIncome({ ...income, childBonus: bonus }, ctx)],
      [evaluateAsset({ maxManwon }, ctx), evaluateAsset({ maxManwon, childBonus: assetBonus }, ctx)],
    ];
    for (const [without, withBonus] of pairs) {
      expect(rank(withBonus)).toBeGreaterThanOrEqual(rank(without));
      if (without?.verdict === "eligible") expect(withBonus).toEqual(without);
    }
  },
);

const oldResidenceArb: fc.Arbitrary<Requirements["residence"]> = fc.oneof(
  fc.constant("unknown" as const),
  fc.record({ sidoIn: fc.subarray(["서울", "인천", "경기", "부산", "경기도"], { minLength: 1 }) }),
);
const oldAssetArb = fc.oneof(fc.constant("unknown" as const), fc.record({ maxManwon: fc.integer({ min: 0, max: 50_000 }) }));

test.prop([oldResidenceArb, fc.oneof(fc.constant("unknown" as const), incomeRequirementArb), oldAssetArb, oldAssetArb, ctxArb(anyProfileArb)])(
  "P-C5-5 새 칸이 없는 요건: 변경 5 판정 = 변경 4 판정",
  (residence, income, asset, car, ctx) => {
    expect(evaluateResidence(residence, ctx)).toEqual(change4Residence(residence, ctx));
    expect(evaluateIncome(income, ctx)).toEqual(change4Income(income, ctx));
    expect(evaluateAsset(asset, ctx)).toEqual(change4Asset(asset, ctx));
    expect(evaluateCar(car, ctx)).toEqual(change4Car(car, ctx));
  },
);

test.prop([sigunguResidenceArb, dualReqArb, childBonusArb])("P-C5-6 새 요건은 검증을 거쳐 정리된 같은 값으로 돌아온다", (residence, income, bonus) => {
  const input: Requirements = { residence, income: { ...income, childBonus: bonus }, asset: { maxManwon: 34_500, childBonus: bonus } };
  const out = validateRequirements(input);
  expect(out).not.toBeNull();
  expect(out!.residence).toEqual({
    ...residence,
    sidoIn: residence.sidoIn.map(normalizeSido),
    sigunguIn: residence.sigunguIn.map((p) => ({ sido: p.sido, sigungu: withoutSpecialCity(p.sigungu) })),
  });
  expect(out!.income).toEqual(input.income);
  expect(validateRequirements(out)).toEqual(out); // 멱등
});

test.prop([sigunguResidenceArb, fc.constantFrom("부산", "대전", "강원")])("P-C5-6 시·군의 시도가 sidoIn 밖이면 null", (residence, outside) => {
  const bad = { ...residence, sidoIn: residence.sidoIn.filter((s) => s !== outside), sigunguIn: [...residence.sigunguIn, { sido: outside, sigungu: "중구" }] };
  expect(validateRequirements({ residence: bad })).toBeNull();
});
