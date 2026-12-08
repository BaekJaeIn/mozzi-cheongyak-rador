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

// ---------- 카드용 짧은 말 (변경 5 U5 BR-U5-F3) ----------
// U2 MSG_C5.residenceSigungu 두 틀의 역. 문구를 바꾸면 여기도 함께 (P-C5-U5-1이 잡는다)
const WORK_OR_SCHOOL_TAIL = "에 살거나 일하거나 학교에 다니는 분만 신청할 수 있어요";
const RESIDENT_TAIL = "에 사는 분만 신청할 수 있어요";

/** "안양시에 살거나 일하거나 학교에 다니는 분만…" → "안양시 거주·직장·재학자만", "안양시에 사는 분만…" → "안양시 거주자만". 틀이 아니면 null */
export function residenceShortNote(note: string): string | null {
  for (const [tail, short] of [
    [WORK_OR_SCHOOL_TAIL, "거주·직장·재학자만"],
    [RESIDENT_TAIL, "거주자만"],
  ] as const) {
    if (!note.endsWith(tail)) continue;
    const names = note.slice(0, -tail.length).trim();
    return names === "" ? null : `${names} ${short}`;
  }
  return null;
}
