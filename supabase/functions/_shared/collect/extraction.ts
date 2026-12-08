// Gemini 응답 검증 (BR-U3-63·64): 어떤 JSON이 와도 예외 없이 검증 결과 또는 null
import { type Requirements, validateRequirements } from "../domain/requirements.ts";
import { findSido, normalizeSido } from "../domain/profile.ts";
import { type CapitalSido, CAPITAL_SIDO, isCapitalSido } from "../domain/regions.ts";
import { matchCapitalSigungu } from "./regions.ts";
import { parseSourceDate } from "./dates.ts";
import { type NoticeAudience, parseAudiences } from "../domain/audiences.ts";
import { SCHEDULE_KEYS, type ExtractedUnit, type NoticeExtraction, type Schedule } from "./types.ts";

export const SUMMARY_MAX_CHARS = 600;
const MAX_UNITS = 40;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : null;
const int = (v: unknown, min: number, max: number): number | null => {
  const n = num(v, min, max);
  return n !== null && Number.isInteger(n) ? n : null;
};
const str = (v: unknown, max = 200): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim().slice(0, max) : null);

/** 자녀 가산: 두 값이 모두 0~100일 때만 (변경 5 BR-U3-F62) */
function childBonusOf(one: unknown, twoPlus: unknown): { one: number; twoPlus: number } | null {
  const a = num(one, 0, 100);
  const b = num(twoPlus, 0, 100);
  return a !== null && b !== null ? { one: a, twoPlus: b } : null;
}

/** 수도권 시·군 이름이 한 시도에만 있으면 그 시도 ("안양시" → 경기). 여럿·없음이면 null */
function uniqueCapitalSido(text: string): CapitalSido | null {
  const hits = CAPITAL_SIDO.filter((sido) => matchCapitalSigungu(sido, text) !== null);
  return hits.length === 1 ? hits[0]! : null;
}

/**
 * 거주 시·군 표기 → (시도, 시·군) (변경 5 BR-U3-F61). 시도 = 표기 안의 시도 → 거주 시도가 하나면 그것 → 이름이 한 시도에만 있으면 그것.
 * 공용 목록에 못 맞춘 값은 버린다
 */
function residenceSigunguOf(value: unknown, sidoIn: readonly string[]): { sido: string; sigungu: string }[] {
  if (!Array.isArray(value)) return [];
  const capitalSidoIn = [...new Set(sidoIn.map(normalizeSido))].filter(isCapitalSido);
  const out: { sido: string; sigungu: string }[] = [];
  for (const v of value) {
    if (typeof v !== "string" || v.trim() === "" || v.length > 40) continue;
    const name = v.replace(/[(（][^)）]*[)）]/g, " ").trim(); // "안양시(거주지·직장)" → "안양시"
    // "광주시"(경기)는 시도 찾기에서 광주광역시로 읽히므로 수도권 밖으로 읽히면 아래 방법으로 다시 (시·군은 이름이 정확히 같아야 맞음)
    const named = findSido(name);
    const namedSido = named ? normalizeSido(named) : null;
    const sido = isCapitalSido(namedSido) ? namedSido : capitalSidoIn.length === 1 ? capitalSidoIn[0]! : uniqueCapitalSido(name);
    if (!isCapitalSido(sido)) continue;
    const sigungu = matchCapitalSigungu(sido, name, name);
    if (sigungu && !out.some((p) => p.sido === sido && p.sigungu === sigungu)) out.push({ sido, sigungu });
  }
  return out;
}

/** Gemini의 납작한 요건 필드 → U2 Requirements (형식 검증 실패 시 null) */
export function flatToRequirements(flat: unknown): Requirements | null {
  if (!isObject(flat)) return null;
  const out: Record<string, unknown> = {};

  const minAge = int(flat.minAge, 0, 120);
  if (minAge !== null) out.age = { minAge, who: flat.ageBasis === "head" ? "head" : "member" };

  if (flat.homelessRequired === true) out.homeless = { minYears: int(flat.homelessMinYears, 1, 100) };

  const basis = flat.incomeBasis === "urban_worker" || flat.incomeBasis === "median" ? flat.incomeBasis : null;
  const percent = num(flat.incomePercent, 1, 500);
  if (basis && percent !== null) {
    const income: Record<string, unknown> = { basis, percent };
    const bySize: Record<string, number> = {};
    const p1 = num(flat.incomePercentFor1, 1, 500);
    const p2 = num(flat.incomePercentFor2, 1, 500);
    if (p1 !== null) bySize["1"] = p1;
    if (p2 !== null) bySize["2"] = p2;
    if (Object.keys(bySize).length > 0) income.percentBySize = bySize;
    const dual = num(flat.incomeDualPercent, 1, 500);
    if (dual !== null) income.dualIncomePercent = dual;
    if (Array.isArray(flat.incomeAmounts)) {
      const amounts: Record<string, number> = {};
      for (const row of flat.incomeAmounts) {
        if (!isObject(row)) continue;
        const size = int(row.householdSize, 1, 8);
        const won = int(row.amountWon, 1, 1_000_000_000);
        if (size !== null && won !== null) amounts[String(size)] = won;
      }
      if (Object.keys(amounts).length > 0) income.amountsWon = amounts;
    }
    const areaMax = num(flat.incomeAppliesToAreaMaxM2, 1, 1000);
    if (areaMax !== null) income.appliesToAreaMaxM2 = areaMax;
    // 변경 3 BR-U3-D12: 우선공급·추첨
    const priority = num(flat.incomePriorityPercent, 1, 500);
    if (priority !== null) income.priorityPercent = priority;
    const priorityDual = num(flat.incomePriorityDualPercent, 1, 500);
    if (priorityDual !== null) income.priorityDualIncomePercent = priorityDual;
    const lottery = int(flat.lotteryRealEstateMaxManwon, 0, 10_000_000);
    if (lottery !== null) income.overLottery = { realEstateMaxManwon: lottery };
    // 변경 5 BR-U3-F60·F62: 맞벌이 크기별, 자녀 가산
    const dualBySize: Record<string, number> = {};
    const d1 = num(flat.incomeDualPercentFor1, 1, 500);
    const d2 = num(flat.incomeDualPercentFor2, 1, 500);
    if (d1 !== null) dualBySize["1"] = d1;
    if (d2 !== null) dualBySize["2"] = d2;
    if (Object.keys(dualBySize).length > 0) income.dualIncomePercentBySize = dualBySize;
    const incomeBonus = childBonusOf(flat.incomeChildBonusOne, flat.incomeChildBonusTwoPlus);
    if (incomeBonus) income.childBonus = incomeBonus;
    out.income = income;
  }

  const asset = int(flat.assetMaxManwon, 0, 10_000_000);
  if (asset !== null) {
    const assetBonus = childBonusOf(flat.assetChildBonusOne, flat.assetChildBonusTwoPlus);
    out.asset = assetBonus ? { maxManwon: asset, childBonus: assetBonus } : { maxManwon: asset };
  }
  const car = int(flat.carMaxManwon, 0, 10_000_000);
  if (car !== null) out.car = { maxManwon: car };

  const months = int(flat.savingsMinMonths, 0, 600);
  if (months !== null) {
    const savings: Record<string, unknown> = { minMonths: months };
    const payments = int(flat.savingsMinPayments, 0, 600);
    if (payments !== null) savings.minPayments = payments;
    const deposit = int(flat.savingsMinDepositManwon, 0, 100_000);
    if (deposit !== null) savings.minDepositManwon = deposit;
    out.savings = savings;
  }

  const sidoIn = Array.isArray(flat.residenceSido)
    ? flat.residenceSido.filter((s): s is string => typeof s === "string" && s.trim() !== "")
    : [];
  // 변경 5 BR-U3-F61: 시·군 단위 거주 조건
  const sigunguIn = residenceSigunguOf(flat.residenceSigungu, sidoIn);
  if (sigunguIn.length > 0) {
    const sidos = new Set(sidoIn.map(normalizeSido));
    const residence: Record<string, unknown> = {
      sidoIn: [...sidoIn, ...[...new Set(sigunguIn.map((p) => p.sido))].filter((s) => !sidos.has(s))],
      sigunguIn,
    };
    if (typeof flat.residenceWorkOrSchool === "boolean") residence.workOrSchoolAllowed = flat.residenceWorkOrSchool;
    out.residence = residence;
  } else if (sidoIn.length > 0) out.residence = { sidoIn };
  if (flat.headRequired === true) out.household = { headRequired: true };
  // 변경 3 BR-U3-D12: 혼인·예비신혼, 생애최초
  const marriageYears = int(flat.marriageMaxYears, 1, 30);
  if (marriageYears !== null) {
    out.marriage = { maxYears: marriageYears, engagedAllowed: typeof flat.preNewlywedAllowed === "boolean" ? flat.preNewlywedAllowed : "unknown" };
  }
  const taxYears = int(flat.firstTimeIncomeTaxYears, 0, 30);
  if (taxYears !== null) out.firstTime = { neverOwned: true, incomeTaxYears: taxYears, marriedOrChildRequired: true };
  if (Array.isArray(flat.welfareAnyOf)) {
    const anyOf = flat.welfareAnyOf.filter((k) => k === "livelihood_or_medical" || k === "near_poverty" || k === "other_priority");
    if (anyOf.length > 0) out.welfare = { anyOf };
  }

  return validateRequirements(out);
}

function parseSchedule(v: unknown): Schedule {
  const src = isObject(v) ? v : {};
  const out = {} as Schedule;
  for (const key of SCHEDULE_KEYS) out[key] = parseSourceDate(src[key]);
  return out;
}

function parseUnit(v: unknown): ExtractedUnit | null {
  if (!isObject(v)) return null;
  const supplyTypeText = str(v.supplyTypeText);
  if (!supplyTypeText) return null;
  return {
    label: str(v.label, 40),
    supplyTypeText,
    exclusiveAreaM2: num(v.exclusiveAreaM2, 1, 1000),
    supplyCount: int(v.supplyCount, 0, 100_000),
    requirements: flatToRequirements(v.requirements),
  };
}

function parseSummary(v: unknown): NoticeExtraction["summary"] {
  if (!isObject(v)) return null;
  const a = str(v.eligibilityPlain, SUMMARY_MAX_CHARS);
  const b = str(v.forSeniorCouple, SUMMARY_MAX_CHARS);
  if (!a || !b) return null;
  // 변경 3 BR-U3-D21: 신혼부부가 볼 점은 선택 — 틀리거나 비어도 나머지는 살린다
  const c = str(v.forNewlywed, SUMMARY_MAX_CHARS);
  return c ? { eligibilityPlain: a, forSeniorCouple: b, forNewlywed: c } : { eligibilityPlain: a, forSeniorCouple: b };
}

/** 공급 위치: 문자열 최대 10개, 각 40자 (판별은 regions.ts가 공용 목록으로) */
function parseSupplySigungu(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const out = v.slice(0, 10).map((s) => str(s, 40)).filter((s): s is string => s !== null);
  return out.length > 0 ? out : null;
}

/** 신청 대상 (변경 4 BR-U3-E22): 배열이 아니면 null(모름), 형식이 틀린 값은 버린다 */
function parseAudienceList(v: unknown): NoticeAudience[] | null {
  return Array.isArray(v) ? parseAudiences(v) : null;
}

/** 응답 전체 검증. 최상위 형식이 틀리면 null (실패로 셈) */
export function parseExtraction(json: unknown): NoticeExtraction | null {
  if (!isObject(json) || typeof json.isNotice !== "boolean") return null;
  if (!json.isNotice) return { isNotice: false, schedule: parseSchedule(null), units: [], summary: null };
  const units = Array.isArray(json.units)
    ? json.units.slice(0, MAX_UNITS).map(parseUnit).filter((u): u is ExtractedUnit => u !== null)
    : [];
  return { isNotice: true, schedule: parseSchedule(json.schedule), units, summary: parseSummary(json.summary),
    supplySigungu: parseSupplySigungu(json.supplySigungu),
    audiences: parseAudienceList(json.audiences),
  };
}
