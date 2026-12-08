// 예시 기반 테스트 — 변경 5 시 도시공사(안양·광명) 실제 화면 사본 real-anyang-*·real-gwangmyeong-* (2026-12-08) + 수집기 흐름(가짜 HTTP)
// 사이트 화면이 바뀌어 실제 수집이 깨지면: 다시 받아 사본을 고치고(전화번호 가림) 기대값을 맞춘다. business-rules §13 BR-U3-F1~F63
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateRequirements } from "../../domain/requirements.ts";
import { DISTRICTS } from "../../eligibility/reference-data.ts";
import { cityCorpCollector } from "../collectors.ts";
import { flatToRequirements } from "../extraction.ts";
import { groupNotices } from "../grouping.ts";
import { normalizeWithoutHash } from "../normalize.ts";
import {
  applyPeriodText,
  CITY_CORP_DETAIL_MAX,
  CITY_CORP_SITES,
  cityCorpToRaw,
  correctionBase,
  findOriginal,
  isCityCorpListPage,
  isRecruitmentTitle,
  isStaleCityCorp,
  parseApplyPeriod,
  parseCityCorpAttachments,
  parseCityCorpDetail,
  parseCityCorpList,
} from "../parsers/city-corp.ts";
import type { NormalizedNotice, RawNotice } from "../types.ts";

const real = (name: string) => readFileSync(new URL(`../../__tests__/fixtures/collect/${name}`, import.meta.url), "utf8");
const ANYANG = CITY_CORP_SITES.anyang_uc;
const GM = CITY_CORP_SITES.gwangmyeong_uc;

type Kind = "recruit" | "correction" | "other";
const kindOf = (title: string): Kind => (correctionBase(title) !== null ? "correction" : isRecruitmentTitle(title) ? "recruit" : "other");

describe("실제 목록 화면 (BR-U3-F1·F2)", () => {
  it("안양 목록 1쪽: 12행, 첫 글은 281번 청년임대주택 모집 공고", () => {
    const html = real("real-anyang-list.html");
    expect(isCityCorpListPage(html)).toBe(true);
    const cards = parseCityCorpList(html);
    expect(cards).toHaveLength(12);
    expect(cards[0]).toEqual({ no: "281", title: "청년임대주택(행복주택) 예비입주자(우선공급) 모집 공고(삼신6차, 비산초교 주변)" });
    expect(cards.filter((c) => kindOf(c.title) !== "other").map((c) => c.no)).toEqual(["281"]);
  });

  it("광명 목록 1·2쪽: 12행씩, 154·153·147은 모집 공고", () => {
    const cards = [...parseCityCorpList(real("real-gwangmyeong-list-1.html")), ...parseCityCorpList(real("real-gwangmyeong-list-2.html"))];
    expect(cards).toHaveLength(24);
    expect(new Set(cards.map((c) => c.no)).size).toBe(24);
    expect(cards.filter((c) => kindOf(c.title) === "recruit").map((c) => c.no)).toEqual(["154", "153", "147"]);
  });

  it("대기열·오류 화면은 목록으로 보지 않는다", () => {
    expect(isCityCorpListPage("<html><body>잠시 후 다시 시도해 주세요</body></html>")).toBe(false);
    expect(isCityCorpListPage('<div class="board-list"><table><tbody></tbody></table></div>')).toBe(true);
  });
});

describe("모집·정정 고르기 표 — 두 사이트 제목 166개 (BR-U3-F10~F12)", () => {
  const table = JSON.parse(real("city-corp-titles.json")) as { sites: Record<"anyang_uc" | "gwangmyeong_uc", { no: string; title: string; kind: Kind }[]> };

  it("제목마다 기대 결과와 같다", () => {
    for (const rows of Object.values(table.sites)) {
      for (const row of rows) expect([row.no, kindOf(row.title)]).toEqual([row.no, row.kind]);
    }
  });

  it("고르는 글: 안양 5건, 광명 12건 + 정정 1건 (F12)", () => {
    const picked = (rows: { no: string; title: string }[]) => rows.filter((r) => kindOf(r.title) !== "other").map((r) => r.no);
    expect(picked(table.sites.anyang_uc)).toEqual(["281", "247", "207", "198", "184"]);
    expect(picked(table.sites.gwangmyeong_uc)).toEqual(["154", "153", "147", "121", "117", "114", "110", "108", "73", "62", "53", "33", "6"]);
  });

  it("정정 121번의 원래 글은 110번 (띄어쓰기·머리말 무시, 더 작은 번호 중 가장 큰 것) (F30)", () => {
    const rows = table.sites.gwangmyeong_uc;
    const correction = rows.find((r) => r.no === "121")!;
    expect(findOriginal(correction, rows)).toBe("110");
  });

  it("결과·안내·계약 글은 고르지 않는다, \"모집\"이 없으면 고르지 않는다", () => {
    expect(isRecruitmentTitle("청년임대주택 예비입주자 모집 서류심사 대상자 발표")).toBe(false);
    expect(isRecruitmentTitle("청년임대주택 갱신계약 체결 안내")).toBe(false);
    expect(isRecruitmentTitle("광명소하 행복주택 입주예정시기 안내")).toBe(false);
    expect(isRecruitmentTitle("광명소하 행복주택 입주자 모 집 공고")).toBe(true);
    expect(correctionBase("[정정공고] 광명소하 행복주택 입주자 모집공고")).toBe("광명소하 행복주택 입주자 모집공고");
    expect(correctionBase("[정정공고] 광명소하 행복주택 당첨자 발표")).toBeNull();
  });
});

describe("실제 상세 화면 (BR-U3-F21~F25)", () => {
  it("안양 281: 작성일 2026-11-30, 청약접수 2026-12-14~12-18, 공고문 PDF", () => {
    const d = parseCityCorpDetail(ANYANG, real("real-anyang-detail-281.html"));
    expect(d).toMatchObject({ writtenAt: "2026-11-30", applyStart: "2026-12-14", applyEnd: "2026-12-18", address: null, targetLine: null });
    expect(d.attachments).toEqual([
      {
        name: "청년임대주택 예비입주자 모집공고문(삼신6차,비산초교).pdf",
        url: "https://auchome.auc.or.kr/jsp/admin/fileDownload.jsp?file_id=209&detail_file_id=466",
      },
    ]);
    expect(d.body.startsWith("안양도시공사 공고 제 2026 - 92호")).toBe(true);
  });

  it("광명 154: 두 자리 연도 접수, 대상주택 주소(괄호 안), 신청대상 줄", () => {
    const d = parseCityCorpDetail(GM, real("real-gwangmyeong-detail-154.html"));
    expect(d).toMatchObject({
      writtenAt: "2026-06-26",
      applyStart: "2026-07-06",
      applyEnd: "2026-07-08",
      address: "경기도 광명시 광명2동 88-14번지 일원",
      targetLine: "대학생, 청년, 고령자, 주거급여수급자 계층",
    });
    expect(d.attachments.map((a) => a.name)).toEqual(["1-2 4R 입주자 모집공고.pdf", "2-2 4R현장접수 신청서.hwp", "3-2 4R 서류제출 별첨서류.hwp"]);
  });

  it("광명 121(정정)·110(원래): 같은 접수 기간, 주소는 쉼표 앞, 첨부는 hwp뿐", () => {
    for (const [file, writtenAt] of [["real-gwangmyeong-detail-121.html", "2026-01-29"], ["real-gwangmyeong-detail-110.html", "2025-12-30"]] as const) {
      const d = parseCityCorpDetail(GM, real(file));
      expect(d).toMatchObject({ writtenAt, applyStart: "2026-03-09", applyEnd: "2026-03-11", address: "경기도 광명시 소하동 1342-5번지", targetLine: null });
      expect(d.attachments.every((a) => a.name.endsWith(".hwp"))).toBe(true);
    }
  });

  it("첨부 이름 끝의 \" : 3722\"(크기)는 지운다 (F23)", () => {
    const html = `<a href="#" onclick="file_download('9' ,'12'); return false;">모집공고문.pdf : 3722</a>`;
    expect(parseCityCorpAttachments(GM, html)).toEqual([
      { name: "모집공고문.pdf", url: "https://house.gmuc.co.kr/jsp/admin/fileDownload.jsp?file_id=9&detail_file_id=12" },
    ]);
  });

  it("접수 기간 세 형식, 방문 접수 줄은 쓰지 않는다 (F22)", () => {
    expect(parseApplyPeriod("2026.12.14.(월)~12.18.(금)")).toEqual(["2026-12-14", "2026-12-18"]);
    expect(parseApplyPeriod("2026.12.30.(수)~1.4.(월)")).toEqual(["2026-12-30", "2027-01-04"]);
    expect(parseApplyPeriod("`26. 7. 6.(월) 10:00 ~ `26. 7. 8.(수) 17:00")).toEqual(["2026-07-06", "2026-07-08"]);
    expect(parseApplyPeriod("2026. 3. 9.(월) ~ 2026. 3. 11.(수)")).toEqual(["2026-03-09", "2026-03-11"]);
    expect(parseApplyPeriod("추후 안내")).toEqual([null, null]);
    expect(applyPeriodText(["- 방문접수 기간 : 2026.12.20.~12.21.", "1. 청약접수 : 2026.12.14.(월)~12.18.(금)"])).toBe("2026.12.14.(월)~12.18.(금)");
  });

  it("공고일 뒤 120일이 지나면 오래된 글 (F21)", () => {
    expect(isStaleCityCorp("2026-06-26", "2026-12-08")).toBe(true); // 광명 154
    expect(isStaleCityCorp("2026-11-30", "2026-12-08")).toBe(false); // 안양 281
    expect(isStaleCityCorp(null, "2026-12-08")).toBe(false);
  });
});

describe("원재료·정규화 (BR-U3-F24·F25·F40·F41)", () => {
  const card281 = { no: "281", title: "청년임대주택(행복주택) 예비입주자(우선공급) 모집 공고(삼신6차, 비산초교 주변)" };

  it("안양 281: 원문 = 공고문 PDF, 지역 경기 안양시, 대상 청년·신혼부부", () => {
    const raw = cityCorpToRaw(ANYANG, card281, parseCityCorpDetail(ANYANG, real("real-anyang-detail-281.html")));
    expect(raw).toMatchObject({
      source: "anyang_uc",
      sourceNoticeNo: "281",
      provider: "안양도시공사",
      location: "경기도 안양시",
      sigungu: "안양시",
      tenureHint: "rent",
      originalUrl: "https://auchome.auc.or.kr/jsp/admin/fileDownload.jsp?file_id=209&detail_file_id=466",
      audiences: ["youth", "newlywed"],
    });
    expect(raw.dates).toMatchObject({ announcedAt: "2026-11-30", applyStart: "2026-12-14", applyEnd: "2026-12-18" });
    const n = normalizeWithoutHash(raw, DISTRICTS)!;
    expect(n.regions).toEqual([{ sido: "경기", sigungu: "안양시" }]);
    expect(n.audiences).toEqual(expect.arrayContaining(["youth", "newlywed"]));
    expect(n.tenure).toBe("rent");
    expect(n.supplyType).toBe("happy_unknown"); // 제목의 "행복주택" — 계층은 공고문 확인
  });

  it("광명 154: 대상주택 주소·신청대상 줄 → 지역 광명시, 대상 청년·고령자·저소득", () => {
    const card = { no: "154", title: "광명제4R구역 재개발 임대주택(행복주택) 일반공급 입주자 모집 공고" };
    const raw = cityCorpToRaw(GM, card, parseCityCorpDetail(GM, real("real-gwangmyeong-detail-154.html")));
    expect(raw.location).toBe("경기도 광명시 광명2동 88-14번지 일원");
    expect(raw.hintTexts).toEqual(["(신청대상) 대학생, 청년, 고령자, 주거급여수급자 계층"]);
    expect(raw.audiences).toBeUndefined(); // 광명은 제목으로 대상을 정하지 않는다
    const n = normalizeWithoutHash(raw, DISTRICTS)!;
    expect(n.regions).toEqual([{ sido: "경기", sigungu: "광명시" }]);
    expect(n.audiences).toEqual(expect.arrayContaining(["youth", "senior", "low_income"]));
  });

  it("광명 121(정정, hwp뿐): 원문 = 상세 주소, 원래 글 110을 대신함", () => {
    const card = { no: "121", title: "[정정공고] 광명소하 행복주택(일자리연계형 지원주택) 입주자 모집 공고" };
    const raw = cityCorpToRaw(GM, card, parseCityCorpDetail(GM, real("real-gwangmyeong-detail-121.html")), "110");
    expect(raw.originalUrl).toBe("https://house.gmuc.co.kr/jsp/guser/notice_view.jsp?Noticeid=121");
    expect(raw.supersedes).toBe("110");
    expect(normalizeWithoutHash(raw, DISTRICTS)!.supersedes).toBe("110");
  });
});

describe("정정 공고 묶기 (BR-U3-F31·F34)", () => {
  const norm = (no: string, supersedes?: string): NormalizedNotice => {
    const raw: RawNotice = {
      ...cityCorpToRaw(GM, { no, title: "광명소하 행복주택 입주자 모집 공고" }, parseCityCorpDetail(GM, real("real-gwangmyeong-detail-110.html")), supersedes),
    };
    return { ...normalizeWithoutHash(raw, DISTRICTS)!, contentHash: `h${no}` };
  };

  it("원래 110 + 정정 121 → 한 묶음(키 gwangmyeong_uc:110), 대표는 정정", () => {
    for (const input of [[norm("110"), norm("121", "110")], [norm("121", "110"), norm("110")]]) {
      const groups = groupNotices(input);
      expect(groups).toHaveLength(1);
      expect(groups[0]!.dedupKey).toBe("gwangmyeong_uc:110");
      expect(groups[0]!.members.map((m) => m.sourceNoticeNo)).toEqual(["121", "110"]);
    }
  });

  it("정정만 들어와도 원래 공고의 키 — 저장된 원래 공고를 갱신한다", () => {
    expect(groupNotices([norm("121", "110")])[0]!.dedupKey).toBe("gwangmyeong_uc:110");
  });
});

/** 가짜 HTTP: 주소별 응답, 요청 순서 기록 */
function fakeHttp(routes: (url: string) => string) {
  const calls: string[] = [];
  return { calls, http: { getText: async (url: string) => (calls.push(url), routes(url)) } };
}
const ROW = (no: string, title: string) => `<tr><td>1</td><td class="tit"><a href="javascript:notice_view('${no}')">${title}</a></td></tr>`;
const listPage = (...rows: string[]) => `<div class="board-list"><table><tbody>${rows.join("")}</tbody></table></div>`;
const detail = (written: string, period = "2026.12.14.(월)~12.18.(금)") =>
  `<div class="board-view-top"><span>${written} 10:00</span></div><div class="board-view-con"><p>1. 청약접수 : ${period}</p></div>`;

describe("수집기 흐름 (BR-U3-F20·F21·F30~F34·F50)", () => {
  const ctx = (known?: Map<string, string>) => ({ today: "2026-12-08" as const, deadline: Date.now() + 15_000, ...(known ? { knownTitles: known } : {}) });

  it("모집 공고만 상세를 읽고, 저장된 같은 제목 글은 건너뛰며, 120일 지난 글은 버린다", async () => {
    const { calls, http } = fakeHttp((url) => {
      if (url.includes("pagenum=1"))
        return listPage(
          ROW("30", "청년임대주택 예비입주자 모집 공고(새 단지)"),
          ROW("29", "청년임대주택 갱신계약 체결 안내"),
          ROW("28", "청년임대주택 예비입주자 모집 공고(삼신6차)"),
          ROW("27", "행복주택 입주자 모집 공고(오래됨)"),
        );
      if (url.includes("pagenum=2")) return listPage();
      if (url.endsWith("Noticeid=27")) return detail("2026-06-01");
      return detail("2026-11-30");
    });
    const r = await cityCorpCollector(ANYANG, { http, nowMs: Date.now, sleep: async () => {} }).collect(
      ctx(new Map([["28", "청년임대주택 예비입주자 모집 공고(삼신6차)"]])),
    );
    expect(r.notices.map((n) => n.sourceNoticeNo)).toEqual(["30"]);
    expect(r.notices[0]!.audiences).toEqual(["youth", "newlywed"]);
    expect(calls.filter((u) => u.includes("notice_view")).map((u) => u.split("=").pop())).toEqual(["30", "27"]);
    expect(r.warnings.join()).toContain("모집공고 3건(저장된 글 1건 건너뜀, 120일 지난 글 1건 버림)");
  });

  it("상세는 큰 글번호부터 최대 5건, 넘치면 다음 실행으로 — 요청 사이 1초", async () => {
    const rows = Array.from({ length: 8 }, (_, i) => ROW(String(100 + i), `행복주택 입주자 모집 공고 ${i}`));
    const { calls, http } = fakeHttp((url) => (url.includes("pagenum=1") ? listPage(...rows) : url.includes("pagenum") ? listPage() : detail("2026-12-01")));
    const gaps: number[] = [];
    const r = await cityCorpCollector(GM, { http, nowMs: Date.now, sleep: async (ms) => void gaps.push(ms) }).collect(ctx());
    expect(r.notices.map((n) => n.sourceNoticeNo)).toEqual(["107", "106", "105", "104", "103"]);
    expect(r.notices).toHaveLength(CITY_CORP_DETAIL_MAX);
    expect(r.warnings.join()).toContain("상세 3건은 다음 실행에");
    expect(gaps).toHaveLength(calls.length - 1);
    expect(gaps.every((ms) => ms === 1_000)).toBe(true);
  });

  it("정정 공고: 같은 실행의 원래 글은 빼고 정정만, 원래 글번호를 단다", async () => {
    const { calls, http } = fakeHttp((url) =>
      url.includes("pagenum=1")
        ? listPage(ROW("121", "[정정공고] 광명소하 행복주택 입주자 모집 공고"), ROW("110", "광명소하 행복주택 입주자 모집공고"))
        : url.includes("pagenum")
          ? listPage()
          : detail("2026-11-29"),
    );
    const r = await cityCorpCollector(GM, { http, nowMs: Date.now, sleep: async () => {} }).collect(ctx());
    expect(r.notices.map((n) => [n.sourceNoticeNo, n.supersedes])).toEqual([["121", "110"]]);
    expect(calls.some((u) => u.endsWith("Noticeid=110"))).toBe(false);
  });

  it("정정 공고의 원래 글을 저장된 제목에서 찾는다 (목록에 없어도)", async () => {
    const { http } = fakeHttp((url) =>
      url.includes("pagenum=1") ? listPage(ROW("121", "(정정) 광명소하 행복주택 입주자 모집 공고")) : url.includes("pagenum") ? listPage() : detail("2026-11-29"),
    );
    const r = await cityCorpCollector(GM, { http, nowMs: Date.now, sleep: async () => {} }).collect(
      ctx(new Map([["110", "광명소하 행복주택 입주자 모집공고"]])),
    );
    expect(r.notices.map((n) => n.supersedes)).toEqual(["110"]);
  });

  it("원래 글을 못 찾으면 경고하고 정정 공고를 따로 낸다 (F33)", async () => {
    const { http } = fakeHttp((url) =>
      url.includes("pagenum=1") ? listPage(ROW("121", "[정정] 광명소하 행복주택 입주자 모집 공고")) : url.includes("pagenum") ? listPage() : detail("2026-11-29"),
    );
    const r = await cityCorpCollector(GM, { http, nowMs: Date.now, sleep: async () => {} }).collect(ctx());
    expect(r.notices).toHaveLength(1);
    expect(r.notices[0]!.supersedes).toBeUndefined();
    expect(r.warnings.join()).toContain("정정 공고의 원래 공고를 못 찾음");
  });

  it("목록 1쪽이 정상 화면이 아니면 소스 실패, 2쪽만 이상하면 경고 (F2)", async () => {
    const bad = fakeHttp(() => "<html>잠시 후 다시 시도해 주세요</html>");
    await expect(cityCorpCollector(ANYANG, { http: bad.http, nowMs: Date.now, sleep: async () => {} }).collect(ctx())).rejects.toThrow("정상 화면이 아님");
    const half = fakeHttp((url) => (url.includes("pagenum=1") ? listPage(ROW("5", "행복주택 입주자 모집 공고")) : url.includes("pagenum") ? "<html>점검 중</html>" : detail("2026-12-01")));
    const r = await cityCorpCollector(ANYANG, { http: half.http, nowMs: Date.now, sleep: async () => {} }).collect(ctx());
    expect(r.notices).toHaveLength(1);
    expect(r.warnings.join()).toContain("목록 2쪽이 정상 화면이 아님");
  });

  it("목록이 비면 화면 구조 변경 의심 경고 (F3)", async () => {
    const { http } = fakeHttp(() => listPage());
    const r = await cityCorpCollector(ANYANG, { http, nowMs: Date.now, sleep: async () => {} }).collect(ctx());
    expect(r.notices).toEqual([]);
    expect(r.warnings.join()).toContain("0건 — 화면 구조 변경 의심");
  });
});

describe("공고문 AI 추출 변환 — 안양 281 신혼부부 몫 (BR-U3-F60~F62, U2 §9.3)", () => {
  const flat = {
    homelessRequired: true,
    incomeBasis: "urban_worker",
    incomePercent: 100,
    incomePercentFor2: 110,
    incomeDualPercent: 120,
    incomeDualPercentFor2: 130,
    incomeChildBonusOne: 10,
    incomeChildBonusTwoPlus: 20,
    assetMaxManwon: 34_500,
    assetChildBonusOne: 10,
    assetChildBonusTwoPlus: 20,
    carMaxManwon: 4_542,
    residenceSido: ["경기"],
    residenceSigungu: ["안양시"],
    residenceWorkOrSchool: true,
    marriageMaxYears: 7,
    preNewlywedAllowed: true,
  };

  it("U2 예시(eligibility change5.test.ts REQ_281)와 같은 요건", () => {
    const req = flatToRequirements(flat);
    expect(req).toEqual({
      residence: { sidoIn: ["경기"], sigunguIn: [{ sido: "경기", sigungu: "안양시" }], workOrSchoolAllowed: true },
      homeless: { minYears: null },
      income: {
        basis: "urban_worker",
        percent: 100,
        percentBySize: { 2: 110 },
        dualIncomePercent: 120,
        dualIncomePercentBySize: { 2: 130 },
        childBonus: { one: 10, twoPlus: 20 },
      },
      asset: { maxManwon: 34_500, childBonus: { one: 10, twoPlus: 20 } },
      car: { maxManwon: 4_542 },
      marriage: { maxYears: 7, engagedAllowed: true },
    });
    expect(validateRequirements(req)).toEqual(req);
  });

  it("시·군 표기: 시도가 없어도 거주 시도·이름으로 맞추고, 못 맞춘 이름은 버린다", () => {
    const res = (residenceSido: string[], residenceSigungu: unknown) => flatToRequirements({ residenceSido, residenceSigungu })?.residence;
    expect(res([], ["경기도 안양시", "군포시", "없는시"])).toEqual({
      sidoIn: ["경기"],
      sigunguIn: [{ sido: "경기", sigungu: "안양시" }, { sido: "경기", sigungu: "군포시" }],
    });
    expect(res(["경기"], ["광주시", "화성특례시"])).toMatchObject({ sigunguIn: [{ sido: "경기", sigungu: "광주시" }, { sido: "경기", sigungu: "화성시" }] });
    expect(res(["경기"], ["광주광역시 북구"])).toEqual({ sidoIn: ["경기"] });
    expect(res(["경기"], "안양시")).toEqual({ sidoIn: ["경기"] });
  });

  it("자녀 가산은 두 값이 다 있을 때만", () => {
    const income = flatToRequirements({ incomeBasis: "urban_worker", incomePercent: 100, incomeChildBonusOne: 10 })!.income!;
    expect(income).not.toHaveProperty("childBonus");
  });
});

describe("Build and Test 보완 — 281 운영 분석에서 찾은 것 (BR-U3-F64·F65)", () => {
  it("임대 공고의 '신혼부부' 줄은 신혼부부 몫 임대, 분양 공고는 그대로 신혼 특공 (F64)", async () => {
    const { unitSupplyType } = await import("../bundle.ts");
    const rent = { supplyType: "happy_unknown" as const, tenure: "rent" as const };
    expect(unitSupplyType(rent, "59형 신혼부부·한부모가족")).toBe("rental_newlywed_supply");
    expect(unitSupplyType(rent, "행복주택 신혼부부·한부모가족")).toBe("rental_newlywed_supply");
    expect(unitSupplyType(rent, "59형 청년")).toBe("happy_unknown");
    expect(unitSupplyType({ supplyType: "public_sale_general", tenure: "sale" }, "59형 신혼부부")).toBe("newlywed_special_supply");
  });

  it("거주 시·군 표기의 괄호 설명은 빼고 맞춘다", () => {
    expect(flatToRequirements({ residenceSido: ["경기"], residenceSigungu: ["안양시(거주지·재학·직장)"] })?.residence).toEqual({
      sidoIn: ["경기"],
      sigunguIn: [{ sido: "경기", sigungu: "안양시" }],
    });
  });

  it("지시문: 공고문 값만, 절 머리 조건은 계층 줄마다, 나이는 공고문 값 (F65)", async () => {
    const { buildUserPrompt } = await import("../prompt.ts");
    const text = buildUserPrompt({ title: "청년임대주택(행복주택) 예비입주자 모집 공고", supplyTypeHint: "행복주택" });
    expect(text).toContain("모든 값은 이 공고문에 적힌 것만");
    expect(text).toContain("절 머리에 한 번 적힌 조건");
    expect(text).toContain("고령자 대상 unit이 아니면 65를 넣지 않는다");
    expect(text).toContain("\"행복주택 신혼부부·한부모가족\"");
  });
});
