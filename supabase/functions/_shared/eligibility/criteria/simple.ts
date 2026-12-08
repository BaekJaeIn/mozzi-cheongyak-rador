// 무주택·자산·자동차·거주·세대주 (BR-U2-40·41·50·51·52)
import { type HouseholdProfile, normalizeSido } from "../../domain/profile.ts";
import { withoutSpecialCity } from "../../domain/regions.ts";
import type { Requirements, ResidenceRequirement } from "../../domain/requirements.ts";
import { ACTION, MSG, MSG_C5 } from "../messages.ts";
import type { CriterionResult } from "../types.ts";
import { childBonusPercent, type CriterionContext, result, unknownRequirement } from "./common.ts";

export function evaluateHomeless(req: Requirements["homeless"], ctx: CriterionContext): CriterionResult | null {
  if (req === undefined) return null;
  if (req === "unknown") return unknownRequirement("homeless");
  const { homeless, homelessYears } = ctx.profile.housing;
  const reason = req.minYears ? `${MSG.homelessRequired}, ${MSG.homelessYears(req.minYears)}` : MSG.homelessRequired;
  const enter = { action: ACTION.enterInSettings("집 보유 여부") };
  if (homeless === null) return result("homeless", "unknown", "homeless_unknown", reason, enter);
  if (!homeless) return result("homeless", "ineligible", "homeless_owner", reason);
  if (req.minYears) {
    if (homelessYears === null) return result("homeless", "unknown", "homeless_years_unknown", reason, { action: ACTION.enterInSettings("무주택 기간") });
    if (homelessYears < req.minYears) return result("homeless", "ineligible", "homeless_years_short", reason);
  }
  return result("homeless", "eligible", "homeless_ok", reason);
}

function evaluateMax(
  key: "asset" | "car",
  req: Requirements["asset"],
  value: number | null,
  profile: HouseholdProfile | null = null,
): CriterionResult | null {
  if (req === undefined) return null;
  if (req === "unknown") return unknownRequirement(key);
  const reason = key === "asset" ? MSG.asset(req.maxManwon) : MSG.car(req.maxManwon);
  const userValue = key === "asset" ? ("totalAsset" as const) : ("carValue" as const);
  if (value === null) {
    return result(key, "unknown", `${key}_unknown`, reason, {
      action: ACTION.enterInSettings(key === "asset" ? "총자산" : "자동차 가액"),
      userValue,
    });
  }
  if (value <= req.maxManwon) return result(key, "eligible", `${key}_ok`, reason, { userValue });
  // 변경 5 BR-U2-F22: 자산 자녀 가산 안이면 확인 필요 (자동차는 가산 없음)
  const bonus = key === "asset" && profile !== null ? childBonusPercent(req.childBonus, profile) : 0;
  if (bonus > 0 && value <= req.maxManwon * (1 + bonus / 100)) {
    return result(key, "unknown", `${key}_child_bonus`, reason, { action: MSG_C5.childBonusAction(bonus), userValue });
  }
  return result(key, "ineligible", `${key}_over`, reason, { userValue });
}

export const evaluateAsset = (req: Requirements["asset"], ctx: CriterionContext) =>
  evaluateMax("asset", req, ctx.profile.money.totalAsset, ctx.profile);
export const evaluateCar = (req: Requirements["car"], ctx: CriterionContext) =>
  evaluateMax("car", req, ctx.profile.money.carValue);

export function evaluateResidence(req: Requirements["residence"], ctx: CriterionContext): CriterionResult | null {
  if (req === undefined) return null;
  if (req === "unknown") return unknownRequirement("residence");
  if (req.sigunguIn !== undefined) return evaluateResidenceSigungu(req, req.sigunguIn, ctx);
  const allowed = req.sidoIn.map(normalizeSido);
  const reason = MSG.residence(allowed);
  const sido = ctx.profile.residence.sido;
  if (sido === null) return result("residence", "unknown", "residence_unknown", reason, { action: ACTION.enterInSettings("사는 곳") });
  return allowed.includes(normalizeSido(sido))
    ? result("residence", "eligible", "residence_ok", reason)
    : result("residence", "ineligible", "residence_outside", reason);
}

/** 시·군 단위 거주 조건 (변경 5 BR-U2-F2~F8) — 미충족을 내지 않는다 */
function evaluateResidenceSigungu(
  req: ResidenceRequirement,
  sigunguIn: NonNullable<ResidenceRequirement["sigunguIn"]>,
  ctx: CriterionContext,
): CriterionResult {
  const pairs = sigunguIn.map((p) => ({ sido: normalizeSido(p.sido), sigungu: withoutSpecialCity(p.sigungu) }));
  const names = [...new Set(pairs.map((p) => p.sigungu))];
  const workOrSchool = req.workOrSchoolAllowed === true;
  const reason = MSG_C5.residenceSigungu(names, workOrSchool);
  const { sido, sigungu } = ctx.profile.residence;
  if (sido === null) return result("residence", "unknown", "residence_sigungu_unknown", reason, { action: ACTION.enterInSettings("사는 곳") }); // F3
  const mySido = normalizeSido(sido);
  const mySigungu = sigungu === null ? null : withoutSpecialCity(sigungu.trim());
  if (mySigungu !== null && pairs.some((p) => p.sido === mySido && p.sigungu === mySigungu)) {
    return result("residence", "eligible", "residence_sigungu_ok", reason); // F4
  }
  if (mySigungu === null && pairs.some((p) => p.sido === mySido)) {
    return result("residence", "unknown", "residence_sigungu_unknown", reason, { action: ACTION.enterInSettings("사는 시·군") }); // F5
  }
  return workOrSchool
    ? result("residence", "unknown", "residence_sigungu_work", reason, { action: MSG_C5.residenceWorkAction(names) }) // F6
    : result("residence", "unknown", "residence_sigungu_outside", reason, { action: MSG_C5.residenceCheckAction }); // F7
}

export function evaluateHousehold(req: Requirements["household"], ctx: CriterionContext): CriterionResult | null {
  if (req === undefined) return null;
  if (req === "unknown") return unknownRequirement("household");
  if (!req.headRequired) return null;
  const head = ctx.profile.householdHead;
  if (head === null) return result("household", "unknown", "household_head_unknown", MSG.headRequired, { action: ACTION.enterInSettings("세대주") });
  return head === "other"
    ? result("household", "ineligible", "household_head_other", MSG.headRequired)
    : result("household", "eligible", "household_head_ok", MSG.headRequired);
}

