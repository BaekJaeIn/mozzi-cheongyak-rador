// 시·군 거주 조건 한 줄 (변경 5 BR-U2-F9) — 저장된 판정의 조건 사유에서 읽는다(저장 형식은 그대로).
// 카드·상세(U5)가 쓴다. 이미 저장된 판정에도 쓸 수 있다.
import type { CriterionResult, UnitJudgement } from "./types.ts";

/** 시·군 거주 조건 결과 코드 (BR-U2-F4~F7) */
export const RESIDENCE_SIGUNGU_CODES: ReadonlySet<string> = new Set([
  "residence_sigungu_ok",
  "residence_sigungu_unknown",
  "residence_sigungu_work",
  "residence_sigungu_outside",
]);

type UnitLike = Pick<UnitJudgement, "criteria" | "routes">;

/** 주택형·신청 방법의 조건 중 시·군 거주 조건 사유를 중복 없이 모은다. 없으면 [] */
export function residenceNotesOf(units: readonly UnitLike[]): string[] {
  const notes = new Set<string>();
  const visit = (criteria: readonly CriterionResult[]) => {
    for (const c of criteria) {
      if (c.key === "residence" && RESIDENCE_SIGUNGU_CODES.has(c.code)) notes.add(c.reason);
    }
  };
  for (const u of units) {
    visit(u.criteria);
    for (const r of u.routes ?? []) visit(r.criteria);
  }
  return [...notes];
}

/** 공고 하나의 조건 한 줄 — 여럿이면 앞의 것 (주택형마다 같으면 하나, BR-U2-F9) */
export function residenceNoteOf(units: readonly UnitLike[]): string | null {
  return residenceNotesOf(units)[0] ?? null;
}
