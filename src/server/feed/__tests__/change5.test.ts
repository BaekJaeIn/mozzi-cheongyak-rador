// 도시공사 원문 링크·상세 거주 조건 예시 (U5 변경 5, business-rules §19 BR-U5-F5·F20~F25)
import { fc, test } from "@fast-check/vitest";
import { describe, expect, it } from "vitest";
import { MSG_C5 } from "@shared/eligibility/messages.ts";
import type { SourceCode } from "@shared/db/types.ts";
import { originalButtonText } from "@/features/notice/model/display";
import { cityCorpPdfLink, pickSources, toJudgementView } from "../build";
import type { SourceRow } from "../types";

const AT = "2026-12-08T00:00:00Z";
const PDF_281 = "https://auchome.auc.or.kr/jsp/admin/fileDownload.jsp?file_id=209&detail_file_id=466";
const row = (source: SourceCode, originalUrl: string, sourceNoticeNo = "281"): SourceRow => ({ source, sourceNoticeNo, originalUrl, lastSeenAt: AT });

describe("도시공사 원문 버튼 (BR-U5-F20~F24)", () => {
  it("안양 공고문 PDF → pdf + 같은 사이트 공고 글 주소, 버튼 글 '공고문 보기 (PDF)'", () => {
    const [main] = pickSources([row("anyang_uc", PDF_281)], "anyang_uc");
    expect(main).toEqual({
      source: "anyang_uc",
      label: "안양도시공사",
      url: PDF_281,
      primary: true,
      pdf: true,
      pageUrl: "https://auchome.auc.or.kr/jsp/guser/notice_view.jsp?Noticeid=281",
    });
    expect(originalButtonText(main!)).toBe("공고문 보기 (PDF)");
  });

  it("PDF가 없어 공고 글 주소가 원문이면 지금처럼 '원문 보기' 하나 (F22)", () => {
    const [main] = pickSources([row("gwangmyeong_uc", "https://house.gmuc.co.kr/jsp/guser/notice_view.jsp?Noticeid=121", "121")], "gwangmyeong_uc");
    expect(main).toEqual({ source: "gwangmyeong_uc", label: "광명도시공사", url: "https://house.gmuc.co.kr/jsp/guser/notice_view.jsp?Noticeid=121", primary: true });
    expect(originalButtonText(main!)).toBe("원문 보기");
  });

  it("다른 출처는 같은 경로라도 바꾸지 않는다, 글번호가 숫자가 아니면 공고 글 링크 없음 (F21·F23)", () => {
    expect(cityCorpPdfLink(row("gh", "https://gh.or.kr/jsp/admin/fileDownload.jsp?file_id=1"))).toBeNull();
    expect(cityCorpPdfLink(row("anyang_uc", PDF_281, "MOCK-AUC-1"))).toEqual({ pdf: true });
    const [lh] = pickSources([row("lh_rental", "https://apply.lh.or.kr/x", "2026-1")], "lh_rental");
    expect(lh).not.toHaveProperty("pdf");
    expect(originalButtonText(lh!)).toBe("원문 보기");
  });
});

describe("상세 판정 거주 조건 문장 (BR-U5-F5)", () => {
  it("시·군 거주 조건 사유가 있으면 긴 문장, 없으면 null", () => {
    const note = MSG_C5.residenceSigungu(["안양시"], true);
    const units = [{ unitId: "u1", supplyType: "happy_unknown", verdict: "unknown", criteria: [{ key: "residence", verdict: "unknown", code: "residence_sigungu_work", reason: note }] }];
    const v = toJudgementView({ verdict: "unknown", inDistrict: true, detail: { baseDate: "2026-12-08", units }, profileVersion: 1 }, "upcoming", 1);
    expect(v.residenceNote).toBe(note);
    const none = toJudgementView({ verdict: "eligible", inDistrict: true, detail: { baseDate: "2026-12-08", units: [] }, profileVersion: 1 }, "open", 1);
    expect(none.residenceNote).toBeNull();
  });
});

const sourceArb = fc.constantFrom<SourceCode>("applyhome", "lh_rental", "myhome_complex", "sh", "gh", "anyang_uc", "gwangmyeong_uc");
const urlArb = fc.oneof(
  fc.webUrl(),
  fc.constantFrom("https://auchome.auc.or.kr", "https://house.gmuc.co.kr", "https://x.example").chain((o) =>
    fc.constantFrom(`${o}/jsp/admin/fileDownload.jsp?file_id=1&detail_file_id=2`, `${o}/jsp/guser/notice_view.jsp?Noticeid=3`),
  ),
);
const noArb = fc.oneof(fc.nat({ max: 9999 }).map(String), fc.string({ maxLength: 6 }));

test.prop([fc.array(fc.tuple(sourceArb, urlArb, noArb), { maxLength: 5 }), sourceArb])(
  "P-C5-U5-2 pageUrl은 pdf일 때만 있고, 원문과 같은 사이트의 공고 글 주소다",
  (rows, primary) => {
    for (const link of pickSources(rows.map(([s, u, n]) => row(s, u, n)), primary)) {
      if (link.pageUrl !== undefined) {
        expect(link.pdf).toBe(true);
        expect(new URL(link.pageUrl).origin).toBe(new URL(link.url).origin);
        expect(new URL(link.pageUrl).pathname).toBe("/jsp/guser/notice_view.jsp");
      }
      if (link.pdf) expect(["anyang_uc", "gwangmyeong_uc"]).toContain(link.source);
      expect(originalButtonText(link)).toBe(link.pdf ? "공고문 보기 (PDF)" : "원문 보기");
    }
  },
);
