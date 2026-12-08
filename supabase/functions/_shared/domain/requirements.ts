// 주택형 요건 (U2 domain-entities §2). 키가 없으면 조건 없음, "unknown"이면 조건은 있으나 내용을 모름.
import { normalizeSido } from "./profile.ts";
import { withoutSpecialCity } from "./regions.ts";

export type Unknown = "unknown";
export type IncomeBasis = "urban_worker" | "median";
export type WelfareKind = "livelihood_or_medical" | "near_poverty" | "other_priority";

export interface IncomeRequirement {
  basis: IncomeBasis;
  percent: number;
  percentBySize?: Record<number, number>;
  dualIncomePercent?: number;
  amountsWon?: Record<number, number>;
  appliesToAreaMaxM2?: number;
  /** 기준을 넘어도 부동산 가액이 이하면 추첨 — 넘으면 미충족 대신 확인 필요 (변경 3 BR-U2-D24) */
  overLottery?: { realEstateMaxManwon: number };
  /** 우선공급 기준 (안내만, BR-U2-D25) — 예: 100%, 배우자 소득 있으면 120% */
  priorityPercent?: number;
  priorityDualIncomePercent?: number;
  /** 맞벌이 크기별 기준 (변경 5 BR-U2-F10) — 없는 크기는 dualIncomePercent */
  dualIncomePercentBySize?: Record<number, number>;
  /** 자녀 가산 %p (변경 5 BR-U2-F21) — 넘어도 가산 안이면 확인 필요 */
  childBonus?: ChildBonus;
}

/** 자녀 가산: 1명 one, 2명 이상 twoPlus (변경 5 domain-entities) */
export interface ChildBonus {
  one: number;
  twoPlus: number;
}

/** 거주 (BR-U2-51, 변경 5 BR-U2-F1~F8) */
export interface ResidenceRequirement {
  sidoIn: string[];
  /** 시·군 단위 조건. 있으면 미충족을 내지 않는다 (BR-U2-F2) */
  sigunguIn?: { sido: string; sigungu: string }[];
  /** 직장(소득 근거지)·재학 대학 소재지도 인정하는지. 없음 = "unknown" */
  workOrSchoolAllowed?: boolean | Unknown;
}

/** 혼인 (변경 3 BR-U2-D20~22) */
export interface MarriageRequirement {
  maxYears: number;
  /** 예비신혼부부를 받는지. "unknown" = 공고문에서 확인 */
  engagedAllowed: boolean | Unknown;
}

/** 생애최초 (변경 3 BR-U2-D35) */
export interface FirstTimeRequirement {
  neverOwned: true;
  incomeTaxYears: number;
  marriedOrChildRequired: boolean;
}

export interface SavingsRequirement {
  minMonths: number;
  minPayments?: number;
  depositRule?: "private_by_region_area";
  minDepositManwon?: number;
}

export interface WelfareRequirement {
  anyOf: WelfareKind[];
  orIncome?: IncomeRequirement;
}

export interface Requirements {
  unclassified?: true;
  age?: { minAge: number; who: "member" | "head" } | Unknown;
  homeless?: { minYears: number | null } | Unknown;
  income?: IncomeRequirement | Unknown;
  asset?: { maxManwon: number; childBonus?: ChildBonus } | Unknown;
  car?: { maxManwon: number } | Unknown;
  savings?: SavingsRequirement | Unknown;
  residence?: ResidenceRequirement | Unknown;
  household?: { headRequired: boolean } | Unknown;
  welfare?: WelfareRequirement | Unknown;
  marriage?: MarriageRequirement | Unknown;
  firstTime?: FirstTimeRequirement | Unknown;
}

export type RequirementKey = Exclude<keyof Requirements, "unclassified">;
export const REQUIREMENT_KEYS: readonly RequirementKey[] = [
  "age",
  "homeless",
  "income",
  "asset",
  "car",
  "savings",
  "residence",
  "household",
  "welfare",
  "marriage",
  "firstTime",
];
/** 구조 조건 (BR-U2-23·24) — 그 밖은 금액·기간 조건 (BR-U2-25) */
export const STRUCTURAL_KEYS: ReadonlySet<RequirementKey> = new Set(["age", "homeless", "residence", "household", "welfare", "marriage", "firstTime"]);

// ---------- 형식 검증 (AI 추출 결과 등 바깥 JSON) ----------

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown, min: number, max: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
const isInt = (v: unknown, min: number, max: number): v is number => isNum(v, min, max) && Number.isInteger(v);

function isSizeMap(v: unknown, min: number, max: number, integer: boolean): boolean {
  if (!isObject(v)) return false;
  return Object.entries(v).every(
    ([k, val]) => /^[1-8]$/.test(k) && (integer ? isInt(val, min, max) : isNum(val, min, max)),
  );
}

function isIncome(v: unknown): v is IncomeRequirement {
  if (!isObject(v)) return false;
  return (
    (v.basis === "urban_worker" || v.basis === "median") &&
    isNum(v.percent, 1, 500) &&
    (v.percentBySize === undefined || isSizeMap(v.percentBySize, 1, 500, false)) &&
    (v.dualIncomePercent === undefined || isNum(v.dualIncomePercent, 1, 500)) &&
    (v.amountsWon === undefined || isSizeMap(v.amountsWon, 1, 1_000_000_000, true)) &&
    (v.appliesToAreaMaxM2 === undefined || isNum(v.appliesToAreaMaxM2, 1, 1000)) &&
    (v.overLottery === undefined || (isObject(v.overLottery) && isInt(v.overLottery.realEstateMaxManwon, 0, 10_000_000))) &&
    (v.priorityPercent === undefined || isNum(v.priorityPercent, 1, 500)) &&
    (v.priorityDualIncomePercent === undefined || isNum(v.priorityDualIncomePercent, 1, 500)) &&
    (v.dualIncomePercentBySize === undefined || isSizeMap(v.dualIncomePercentBySize, 1, 500, false)) &&
    (v.childBonus === undefined || isChildBonus(v.childBonus))
  );
}

function isChildBonus(v: unknown): v is ChildBonus {
  return isObject(v) && isNum(v.one, 0, 100) && isNum(v.twoPlus, 0, 100);
}

function isResidence(v: unknown): boolean {
  if (!isObject(v) || !Array.isArray(v.sidoIn) || v.sidoIn.length === 0) return false;
  if (!v.sidoIn.every((s) => typeof s === "string" && s.length > 0 && s.length <= 20)) return false;
  if (v.workOrSchoolAllowed !== undefined && typeof v.workOrSchoolAllowed !== "boolean" && v.workOrSchoolAllowed !== "unknown") return false;
  if (v.sigunguIn === undefined) return true;
  const sidos = new Set((v.sidoIn as string[]).map(normalizeSido));
  return (
    Array.isArray(v.sigunguIn) &&
    v.sigunguIn.length > 0 &&
    v.sigunguIn.every(
      (p) =>
        isObject(p) &&
        typeof p.sido === "string" &&
        sidos.has(normalizeSido(p.sido)) &&
        typeof p.sigungu === "string" &&
        p.sigungu.trim().length > 0 &&
        p.sigungu.trim().length <= 20,
    )
  );
}

/** 거주 요건 이름 정리: 시도 줄임 이름, 시·군 공백·특례시 정리 (변경 5) */
function normalizeResidence(v: ResidenceRequirement): ResidenceRequirement {
  const out: ResidenceRequirement = { sidoIn: v.sidoIn.map(normalizeSido) };
  if (v.sigunguIn !== undefined) {
    out.sigunguIn = v.sigunguIn.map((p) => ({ sido: normalizeSido(p.sido), sigungu: withoutSpecialCity(p.sigungu.normalize("NFC").replace(/\s+/g, "")) }));
  }
  if (v.workOrSchoolAllowed !== undefined) out.workOrSchoolAllowed = v.workOrSchoolAllowed;
  return out;
}

const WELFARE_KINDS: readonly WelfareKind[] = ["livelihood_or_medical", "near_poverty", "other_priority"];

const VALIDATORS: Record<RequirementKey, (v: unknown) => boolean> = {
  age: (v) => isObject(v) && isInt(v.minAge, 0, 120) && (v.who === "member" || v.who === "head"),
  homeless: (v) => isObject(v) && (v.minYears === null || isInt(v.minYears, 0, 100)),
  income: isIncome,
  asset: (v) => isObject(v) && isInt(v.maxManwon, 0, 10_000_000) && (v.childBonus === undefined || isChildBonus(v.childBonus)),
  car: (v) => isObject(v) && isInt(v.maxManwon, 0, 10_000_000),
  savings: (v) =>
    isObject(v) &&
    isInt(v.minMonths, 0, 600) &&
    (v.minPayments === undefined || isInt(v.minPayments, 0, 600)) &&
    (v.depositRule === undefined || v.depositRule === "private_by_region_area") &&
    (v.minDepositManwon === undefined || isInt(v.minDepositManwon, 0, 100_000)),
  residence: isResidence,
  household: (v) => isObject(v) && typeof v.headRequired === "boolean",
  welfare: (v) =>
    isObject(v) &&
    Array.isArray(v.anyOf) &&
    v.anyOf.every((k) => WELFARE_KINDS.includes(k as WelfareKind)) &&
    (v.orIncome === undefined || isIncome(v.orIncome)),
  marriage: (v) =>
    isObject(v) && isInt(v.maxYears, 1, 30) && (typeof v.engagedAllowed === "boolean" || v.engagedAllowed === "unknown"),
  firstTime: (v) =>
    isObject(v) && v.neverOwned === true && isInt(v.incomeTaxYears, 0, 30) && typeof v.marriedOrChildRequired === "boolean",
};

/**
 * 바깥 JSON을 요건으로 검증한다. 하나라도 형식이 틀리면 null (추출 결과 전체를 믿지 않음).
 * 거주 시도 이름은 줄임 이름으로 맞춘다.
 */
export function validateRequirements(input: unknown): Requirements | null {
  if (!isObject(input)) return null;
  const out: Requirements = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "unclassified") {
      if (value !== true) return null;
      out.unclassified = true;
      continue;
    }
    if (!(REQUIREMENT_KEYS as readonly string[]).includes(key)) return null;
    const k = key as RequirementKey;
    if (value === "unknown") {
      (out as Record<string, unknown>)[k] = "unknown";
      continue;
    }
    if (!VALIDATORS[k](value)) return null;
    (out as Record<string, unknown>)[k] =
      k === "residence" ? normalizeResidence(value as ResidenceRequirement) : value;
  }
  return out;
}
