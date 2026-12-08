// 속성 기반 테스트 — U3 변경 5 시 도시공사 (business-logic-model "변경 요청 5", P-C5-U3-1~5)
import { fc, test } from "@fast-check/vitest";
import { expect } from "vitest";
import { addDays } from "../../domain/dates.ts";
import { validateRequirements } from "../../domain/requirements.ts";
import { CAPITAL_SIGUNGU, type CapitalSido } from "../../domain/regions.ts";
import { DISTRICTS } from "../../eligibility/reference-data.ts";
import { flatToRequirements } from "../extraction.ts";
import { groupNotices } from "../grouping.ts";
import { normalizeWithoutHash } from "../normalize.ts";
import {
  applyPeriodText,
  CITY_CORP_SITES,
  cityCorpToRaw,
  correctionBase,
  findOriginal,
  isRecruitmentTitle,
  parseApplyPeriod,
} from "../parsers/city-corp.ts";
import type { NormalizedNotice } from "../types.ts";

/** 뺄 낱말·"모집"과 겹치지 않는 낱말로 만든 모집 공고 제목 */
const safeWordArb = fc.constantFrom("청년임대주택", "행복주택", "(삼신6차)", "예비입주자", "입주자", "우선공급", "광명소하", "2026년", "일반공급", " ");
const recruitTitleArb = fc
  .tuple(fc.array(safeWordArb, { maxLength: 4 }), fc.constantFrom("모집", "모집 공고", "모집공고", "입주자 모집"), fc.array(safeWordArb, { maxLength: 3 }))
  .map(([a, m, b]) => [...a, m, ...b].join(" ").replace(/\s+/g, " ").trim());
const blockWordArb = fc.constantFrom("결과", "대상자", "발표", "추첨", "당첨", "계약", "갱신", "서류", "안내", "연기", "변경", "홍보", "공지", "수정", "접수결과");

test.prop([recruitTitleArb])("P-C5-U3-1a 만든 제목은 모집 공고", (title) => {
  expect(isRecruitmentTitle(title)).toBe(true);
});

test.prop([recruitTitleArb, blockWordArb, fc.nat()])("P-C5-U3-1 뺄 낱말을 제목 어디에 넣어도 고르지 않는다", (title, word, at) => {
  const i = at % (title.length + 1);
  expect(isRecruitmentTitle(`${title.slice(0, i)}${word}${title.slice(i)}`)).toBe(false);
});

test.prop([fc.array(safeWordArb, { maxLength: 6 })])("P-C5-U3-1b \"모집\"이 없는 제목은 고르지 않는다", (words) => {
  expect(isRecruitmentTitle(words.join(""))).toBe(false);
});

/** 글자 사이에 띄어쓰기를 넣거나 뺀다 */
const respaced = (title: string, mask: readonly boolean[]) =>
  [...title.replace(/\s+/g, "")].map((ch, i) => (mask[i % Math.max(mask.length, 1)] ? `${ch} ` : ch)).join("").trim();

test.prop([
  recruitTitleArb,
  fc.constantFrom("[정정공고] ", "[정정] ", "(정정) ", "(정정공고)", "정정공고 "),
  fc.array(fc.boolean(), { maxLength: 8 }),
  fc.integer({ min: 1, max: 500 }),
  fc.integer({ min: 1, max: 50 }),
])("P-C5-U3-2 정정 머리말을 붙이면 정정으로 고르고, 원래 글 찾기가 원래 번호를 돌려준다", (title, prefix, mask, origNo, gap) => {
  const correction = { no: String(origNo + gap), title: `${prefix}${respaced(title, mask)}` };
  expect(isRecruitmentTitle(correction.title)).toBe(false);
  expect(correctionBase(correction.title)).not.toBeNull();
  const candidates = [
    { no: String(origNo), title },
    { no: String(origNo - 1), title }, // 같은 제목의 더 오래된 글 — 가장 큰 번호를 고른다
    { no: String(origNo + gap + 1), title }, // 정정보다 나중 글은 원래 글이 아니다
    { no: String(origNo + gap - 1 > origNo ? origNo + gap - 1 : origNo - 2), title: `${title} 결과 안내` }, // 모집 공고 아님
  ];
  expect(findOriginal(correction, candidates)).toBe(String(origNo));
});

const DAY0 = "2015-01-01";
const dateArb = fc.integer({ min: 0, max: 365 * 20 }).map((d) => addDays(DAY0, d));
const ymd = (iso: string) => iso.split("-").map(Number) as [number, number, number];

test.prop([dateArb, fc.integer({ min: 0, max: 60 }), fc.constantFrom("full", "noEndYear", "twoDigit")])(
  "P-C5-U3-3 시작·끝 날짜를 본문 형식으로 써서 읽으면 같은 날짜 (연도 생략·두 자리 연도·해 넘김)",
  (start, len, format) => {
    const end = addDays(start, len);
    const [sy, sm, sd] = ymd(start);
    const [ey, em, ed] = ymd(end);
    const text =
      format === "full"
        ? `${sy}. ${sm}. ${sd}.(월) ~ ${ey}. ${em}. ${ed}.(수)`
        : format === "noEndYear"
          ? `${sy}.${sm}.${sd}.(월)~${em}.${ed}.(금)`
          : `\`${String(sy).slice(2)}. ${sm}. ${sd}.(월) 10:00 ~ \`${String(ey).slice(2)}. ${em}. ${ed}.(수) 17:00`;
    expect(parseApplyPeriod(applyPeriodText([`1. 청약접수 : ${text}`]))).toEqual([start, end]);
  },
);

const GM = CITY_CORP_SITES.gwangmyeong_uc;
const normalized = (no: string, supersedes?: string): NormalizedNotice => {
  const detail = { writtenAt: "2026-11-30", applyStart: null, applyEnd: null, attachments: [], address: null, targetLine: null, body: "" };
  const raw = cityCorpToRaw(GM, { no, title: "광명소하 행복주택 입주자 모집 공고" }, detail, supersedes);
  return { ...normalizeWithoutHash(raw, DISTRICTS)!, contentHash: `h${no}` };
};

test.prop([
  fc.integer({ min: 1, max: 1000 }),
  fc.uniqueArray(fc.integer({ min: 1, max: 100 }), { minLength: 1, maxLength: 3 }),
  fc.boolean(),
  fc.nat(),
])("P-C5-U3-4 정정과 원래 공고를 어떤 순서로 넣어도 한 묶음, 대표는 가장 큰 글번호", (orig, gaps, withOriginal, seed) => {
  const members = [...(withOriginal ? [normalized(String(orig))] : []), ...gaps.map((g) => normalized(String(orig + g), String(orig)))];
  const shuffled = [...members].sort((a, b) => ((Number(a.sourceNoticeNo) * 7919 + seed) % 101) - ((Number(b.sourceNoticeNo) * 7919 + seed) % 101));
  const groups = groupNotices(shuffled);
  expect(groups).toHaveLength(1);
  expect(groups[0]!.dedupKey).toBe(`gwangmyeong_uc:${orig}`);
  expect(groups[0]!.members[0]!.sourceNoticeNo).toBe(String(orig + Math.max(...gaps)));
});

const gyeonggiArb = fc.constantFrom(...CAPITAL_SIGUNGU["경기"]);
const sigunguTextArb = fc.oneof(
  gyeonggiArb,
  gyeonggiArb.map((s) => `경기도 ${s}`),
  gyeonggiArb.map((s) => s.replace(/시$/, "특례시")),
  fc.string({ maxLength: 12 }),
  fc.constantFrom("서울특별시 강서구", "인천 부평구", "부산 해운대구", "광주광역시 북구"),
);
const anyNumArb = fc.oneof(fc.integer({ min: -10, max: 600 }), fc.double({ noNaN: false }), fc.constant(null), fc.string({ maxLength: 3 }));

test.prop([
  fc.array(sigunguTextArb, { maxLength: 6 }),
  fc.subarray(["경기", "서울", "인천", "부산"]),
  fc.option(fc.boolean(), { nil: undefined }),
  anyNumArb,
  anyNumArb,
  anyNumArb,
  anyNumArb,
])("P-C5-U3-5 새 추출 칸을 변환한 요건은 U2 검증을 통과하고, 못 맞춘 시·군은 빠진다", (sigungu, sidoIn, workOrSchool, d2, c1, c2, a1) => {
  const req = flatToRequirements({
    incomeBasis: "urban_worker",
    incomePercent: 100,
    incomeDualPercentFor2: d2,
    incomeChildBonusOne: c1,
    incomeChildBonusTwoPlus: c2,
    assetMaxManwon: 30_000,
    assetChildBonusOne: a1,
    assetChildBonusTwoPlus: c2,
    residenceSido: sidoIn,
    residenceSigungu: sigungu,
    residenceWorkOrSchool: workOrSchool,
  });
  expect(req).not.toBeNull();
  expect(validateRequirements(req)).toEqual(req);
  const residence = req!.residence === "unknown" ? undefined : req!.residence;
  for (const p of residence?.sigunguIn ?? []) expect(CAPITAL_SIGUNGU[p.sido as CapitalSido]).toContain(p.sigungu);
  // 시도가 경기 하나뿐이면 경기 시·군 이름은 모두 남는다
  if (sidoIn.length === 1 && sidoIn[0] === "경기") {
    const names = sigungu.filter((s): s is string => CAPITAL_SIGUNGU["경기"].includes(s));
    for (const s of names) expect(residence?.sigunguIn).toContainEqual({ sido: "경기", sigungu: s });
  }
});
