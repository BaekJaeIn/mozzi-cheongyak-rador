// 시 도시공사 청약 사이트 파서 — 안양도시공사·광명도시공사 (U3 변경 5 BR-U3-F1~F41)
// 2026-12-08 실제 화면(real-anyang-*·real-gwangmyeong-*.html)으로 확인. 두 사이트는 같은 업체 시스템:
// - 목록: GET /jsp/guser/notice_list.jsp?pagenum=N&Noticecategory= — 행마다 notice_view('글번호')와 제목, 날짜 칸 없음
// - 상세: GET /jsp/guser/notice_view.jsp?Noticeid=N — 작성 일시 "2026-11-30 15:15", 본문, 첨부 file_download('파일','상세파일')
// - 첨부: GET /jsp/admin/fileDownload.jsp?file_id=…&detail_file_id=… (PDF 확인)
import type { NoticeAudience } from "../../domain/audiences.ts";
import { addDays, type IsoDate, isIsoDate } from "../../domain/dates.ts";
import { pickNoticePdf } from "../pdf-locator.ts";
import type { Attachment, RawNotice } from "../types.ts";
import { htmlToText } from "./html.ts";

export type CityCorpSource = "anyang_uc" | "gwangmyeong_uc";

export interface CityCorpSite {
  source: CityCorpSource;
  base: string;
  provider: string;
  sigungu: string;
  /** 제목에 "청년임대주택"이 있으면 정하는 대상 (C5-D4). 없으면 본문 신청대상 줄만 */
  youthRentalAudiences?: readonly NoticeAudience[];
}

export const CITY_CORP_SITES: Readonly<Record<CityCorpSource, CityCorpSite>> = {
  anyang_uc: {
    source: "anyang_uc",
    base: "https://auchome.auc.or.kr",
    provider: "안양도시공사",
    sigungu: "안양시",
    youthRentalAudiences: ["youth", "newlywed"],
  },
  gwangmyeong_uc: { source: "gwangmyeong_uc", base: "https://house.gmuc.co.kr", provider: "광명도시공사", sigungu: "광명시" },
};

/** BR-U3-F50·F4 */
export const CITY_CORP_LIST_PAGES = 2;
export const CITY_CORP_DETAIL_MAX = 5;
/** 공고일 뒤 이 기간이 지난 글은 버린다 (BR-U3-F21, SH_STALE_DAYS와 같음) */
export const CITY_CORP_STALE_DAYS = 120;

export const cityCorpListUrl = (site: CityCorpSite, page: number) => `${site.base}/jsp/guser/notice_list.jsp?pagenum=${page}&Noticecategory=`;
export const cityCorpViewUrl = (site: CityCorpSite, no: string) => `${site.base}/jsp/guser/notice_view.jsp?Noticeid=${encodeURIComponent(no)}`;
export const cityCorpFileUrl = (site: CityCorpSite, fileId: string, detailId: string) =>
  `${site.base}/jsp/admin/fileDownload.jsp?file_id=${encodeURIComponent(fileId)}&detail_file_id=${encodeURIComponent(detailId)}`;

// ---------- 목록 (BR-U3-F1·F2) ----------

export interface CityCorpCard {
  no: string;
  title: string;
}

/** 목록 틀(board-list)이 있으면 정상 화면 — 빈 쪽도 틀은 있다. 대기열·차단·오류 화면이면 false */
export function isCityCorpListPage(html: string): boolean {
  return /class="[^"]*\bboard-list\b/.test(html);
}

export function parseCityCorpList(html: string): CityCorpCard[] {
  const out: CityCorpCard[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/notice_view\('(\d+)'\)[^>]*>([\s\S]*?)<\/a>/g)) {
    const no = m[1]!;
    const title = htmlToText(m[2]!);
    if (!title || seen.has(no)) continue;
    seen.add(no);
    out.push({ no, title });
  }
  return out;
}

// ---------- 모집·정정 고르기 (BR-U3-F10·F11) ----------

const compact = (s: string) => s.normalize("NFC").replace(/\s+/g, "");
/** 모집 공고가 아닌 글의 낱말 (F10) */
const NOT_RECRUITMENT = /결과|대상자|발표|추첨|당첨|계약|갱신|서류|안내|연기|변경|홍보|공지|수정|정정|접수결과/;
const CORRECTION_PREFIX = /^\s*(?:\[\s*정정\s*(?:공고)?\s*\]|\(\s*정정\s*(?:공고)?\s*\)|정정\s*공고)\s*/;

export function isRecruitmentTitle(title: string): boolean {
  const t = compact(title);
  return t.includes("모집") && !NOT_RECRUITMENT.test(t);
}

/** 정정 공고면 정정 말을 뗀 제목, 아니면 null (F11) */
export function correctionBase(title: string): string | null {
  if (!CORRECTION_PREFIX.test(title)) return null;
  const rest = title.replace(CORRECTION_PREFIX, "").trim();
  return isRecruitmentTitle(rest) ? rest : null;
}

/** 제목 비교 키: 띄어쓰기·괄호 종류·따옴표 무시 (F30) */
export function titleKey(title: string): string {
  return compact(title)
    .replace(/[[\]【】〔〕{}]/g, "(")
    .replace(/[()]/g, "")
    .replace(/[‘’'"“”]/g, "");
}

/**
 * 정정 공고의 원래 글 (F30): 정정 말을 뗀 제목과 같은 모집 공고 중 글번호가 정정보다 작고 가장 큰 것.
 * `candidates` = 읽은 목록 + 저장된 글(번호 → 제목)
 */
export function findOriginal(correction: CityCorpCard, candidates: readonly CityCorpCard[]): string | null {
  const base = correctionBase(correction.title);
  if (base === null) return null;
  const key = titleKey(base);
  const me = Number(correction.no);
  let best: number | null = null;
  for (const c of candidates) {
    const n = Number(c.no);
    if (!(n < me) || correctionBase(c.title) !== null || !isRecruitmentTitle(c.title) || titleKey(c.title) !== key) continue;
    if (best === null || n > best) best = n;
  }
  return best === null ? null : String(best);
}

// ---------- 상세 (BR-U3-F21~F25) ----------

export interface CityCorpDetail {
  writtenAt: IsoDate | null;
  applyStart: IsoDate | null;
  applyEnd: IsoDate | null;
  attachments: Attachment[];
  /** 대상주택 줄의 주소 (F25) */
  address: string | null;
  /** 신청대상·공급대상 줄의 값 (F41) */
  targetLine: string | null;
  /** 본문 평문 (앞 2,000자, raw에 남김) */
  body: string;
}

/** 본문 HTML → 줄 (줄바꿈 태그 기준, 각 줄은 평문) */
export function htmlToLines(html: string): string[] {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:div|p|li|tr|h\d)>/gi, "\n")
    .split("\n")
    .map((l) => htmlToText(l))
    .filter((l) => l !== "");
}

const BULLET = /^[\s\d.○●◦⦁·•\-*※▪■□]+/;
const APPLY_LABEL = /^(?:청약\s*접수|청약\s*신청\s*기간|접수\s*기간|신청\s*기간|청약\s*기간)\s*[:：]\s*(.+)$/;

/** 접수 기간 줄의 값 (F22). 방문 접수 줄은 쓰지 않는다 */
export function applyPeriodText(lines: readonly string[]): string | null {
  for (const line of lines) {
    if (/방문/.test(line)) continue;
    const m = APPLY_LABEL.exec(line.replace(BULLET, "").trim());
    if (m) return m[1]!.trim();
  }
  return null;
}

const WITH_YEAR = /(?:(\d{4})|[`'‘’]\s*(\d{2}))\s*[.\-년]\s*(\d{1,2})\s*[.\-월]\s*(\d{1,2})/;
const WITHOUT_YEAR = /(\d{1,2})\s*[.월]\s*(\d{1,2})/;

function isoOf(y: number, m: number, d: number): IsoDate | null {
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isIsoDate(iso) ? iso : null;
}

/**
 * 접수 기간 글 → [시작, 끝] (F22). 형식:
 * "2026.12.14.(월)~12.18.(금)" (끝 연도 없음 → 시작 연도, 끝 월이 작으면 다음 해),
 * "`26. 7. 6.(월) 10:00 ~ `26. 7. 8.(수) 17:00" (두 자리 연도), "2026. 3. 9.(월) ~ 2026. 3. 11.(수)"
 */
export function parseApplyPeriod(text: string | null): [IsoDate | null, IsoDate | null] {
  if (!text) return [null, null];
  const [left, right] = text.split(/[~∼〜]/);
  const s = WITH_YEAR.exec(left ?? "");
  if (!s) return [null, null];
  const sy = s[1] ? Number(s[1]) : 2000 + Number(s[2]);
  const sm = Number(s[3]);
  const start = isoOf(sy, sm, Number(s[4]));
  if (!start || right === undefined) return [start, null];
  const e = WITH_YEAR.exec(right);
  if (e) return [start, isoOf(e[1] ? Number(e[1]) : 2000 + Number(e[2]), Number(e[3]), Number(e[4]))];
  const w = WITHOUT_YEAR.exec(right);
  if (!w) return [start, null];
  const em = Number(w[1]);
  return [start, isoOf(em < sm ? sy + 1 : sy, em, Number(w[2]))];
}

/** 첨부 (F23): 이름 끝 " : 숫자"(크기)를 지운다 */
export function parseCityCorpAttachments(site: CityCorpSite, html: string): Attachment[] {
  const out: Attachment[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/file_download\(\s*'(\d+)'\s*,\s*'(\d+)'\s*\)[^>]*>([\s\S]*?)<\/a>/g)) {
    const url = cityCorpFileUrl(site, m[1]!, m[2]!);
    if (seen.has(url)) continue;
    const name = htmlToText(m[3]!).replace(/\s*:\s*\d+\s*$/, "").trim();
    if (!name) continue;
    seen.add(url);
    out.push({ name, url });
  }
  return out;
}

function section(html: string, cls: string): string {
  const i = html.indexOf(`class="${cls}"`);
  if (i === -1) return "";
  const end = html.indexOf(">", i);
  return end === -1 ? "" : html.slice(end + 1); // 여는 태그 다음부터
}

export function parseCityCorpDetail(site: CityCorpSite, html: string): CityCorpDetail {
  const top = section(html, "board-view-top");
  const written = /(\d{4}-\d{2}-\d{2})\s+\d{1,2}:\d{2}/.exec(top || html);
  const bodyHtml = section(html, "board-view-con") || html;
  const lines = htmlToLines(bodyHtml);
  const [applyStart, applyEnd] = parseApplyPeriod(applyPeriodText(lines));
  let address: string | null = null;
  let targetLine: string | null = null;
  for (const raw of lines) {
    const line = raw.replace(BULLET, "").trim();
    const house = /^대상\s*주택\s*[:：]\s*(.+)$/.exec(line);
    if (house && address === null) {
      // "광명센트럴아이파크(경기도 광명시 광명2동 88-14번지 일원)" → 괄호 안, "경기도 광명시 소하동 1342-5번지, THE+광명(…)" → 쉼표 앞
      const inner = /\(([^()]*(?:시|군|구|동|로|길)[^()]*)\)/.exec(house[1]!);
      address = (inner ? inner[1]! : house[1]!.split(",")[0]!).trim() || null;
    }
    // "(신청대상) 대학생, 청년, …" / "신청대상 : …" — 같은 줄의 값만 (F41)
    const target = /^\(?\s*(?:신청|공급)\s*대상\s*\)?\s*[:：]?\s*(.*)$/.exec(line);
    if (target && targetLine === null && target[1]!.trim() !== "" && !/^및\s*자격/.test(target[1]!.trim())) targetLine = target[1]!.trim();
  }
  return {
    writtenAt: written && isIsoDate(written[1]!) ? (written[1] as IsoDate) : null,
    applyStart,
    applyEnd,
    attachments: parseCityCorpAttachments(site, html),
    address,
    targetLine,
    body: lines.join("\n").slice(0, 2000),
  };
}

/** 공고일이 오늘보다 STALE_DAYS 넘게 지났는지 (F21). 모르면 false */
export function isStaleCityCorp(writtenAt: IsoDate | null, today: IsoDate): boolean {
  return writtenAt !== null && writtenAt < addDays(today, -CITY_CORP_STALE_DAYS);
}

/** 상세 → 원재료 (F24·F25·F40·F41) */
export function cityCorpToRaw(site: CityCorpSite, card: CityCorpCard, detail: CityCorpDetail, supersedes?: string): RawNotice {
  const pdf = pickNoticePdf(detail.attachments);
  const audiences = site.youthRentalAudiences && compact(card.title).includes("청년임대주택") ? [...site.youthRentalAudiences] : undefined;
  return {
    source: site.source,
    sourceNoticeNo: card.no,
    title: card.title,
    complexName: null,
    // 시도를 찾을 수 있게 주소가 없으면 사이트 시·군으로 (F40)
    location: detail.address ?? `경기도 ${site.sigungu}`,
    sigungu: site.sigungu,
    provider: site.provider,
    supplyTypeText: null,
    tenureHint: "rent",
    dates: {
      announcedAt: detail.writtenAt,
      applyStart: detail.applyStart,
      applyEnd: detail.applyEnd,
      resultAt: null,
      contractStart: null,
      contractEnd: null,
    },
    originalUrl: pdf?.url ?? cityCorpViewUrl(site, card.no), // Q1=A
    attachments: detail.attachments,
    raw: { noticeId: card.no, title: card.title, writtenAt: detail.writtenAt, body: detail.body, ...(supersedes ? { supersedes } : {}) },
    ...(detail.address ? { locationTexts: [detail.address] } : {}),
    ...(detail.targetLine ? { hintTexts: [`(신청대상) ${detail.targetLine}`] } : {}),
    ...(audiences ? { audiences } : {}),
    ...(supersedes ? { supersedes } : {}),
  };
}
