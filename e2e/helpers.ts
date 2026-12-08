// E2E 공용 — 저장된 프로필을 미리 넣어 두기 (서버에는 보내지 않은 상태: synced로 표시)
import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";

/** 변경 2 이후 저장 형식(v2) — 업데이트 안내가 뜨지 않는다. 변경 3 뒤에도 일부러 v2: 지금 부모님 휴대폰 상태(옮겨 읽기 회귀 확인) */
export const SAMPLE_PROFILE = {
  schemaVersion: 2,
  self: { birthDate: "1960-03-02" },
  spouse: { birthDate: "1963-07-01" },
  householdType: "couple",
  householdSize: 2,
  householdHead: "self",
  residence: { sido: "경기", sigungu: "하남시", years: 5 },
  housing: { homeless: true, homelessYears: 10, ownedCount: 0 },
  savings: { has: false, owner: null, kind: null, months: null, paymentCount: null, depositManwon: null },
  money: { monthlyIncome: 450, totalAsset: 20000, carValue: 1500, spouseEarns: true },
  welfare: "none",
  prefs: { districtIds: ["wangsuk", "gyosan", "changneung", "daejang", "gyeyang", "gwangmyeong_siheung"], regions: [], areaBands: ["s"], tenure: "rent", lowFloor: false },
};

/** 변경 2 전에 저장한 형식(v1, 통장 "없음") — 엄마 휴대폰처럼 업데이트 안내가 뜬다 (US-21) */
export const SAMPLE_PROFILE_V1 = {
  ...SAMPLE_PROFILE,
  schemaVersion: 1,
  savings: { has: false, kind: null, months: null, paymentCount: null, depositManwon: null },
  prefs: { districtIds: SAMPLE_PROFILE.prefs.districtIds, areaBands: ["s"], tenure: "rent", lowFloor: false },
};

/** 휴대폰 뒤로 버튼: CloseWatcher가 있으면 앱이 받는다(Esc와 같은 신호), 없으면 방문 기록 */
export async function pressBack(page: Page) {
  if (await page.evaluate(() => "CloseWatcher" in window)) await page.keyboard.press("Escape");
  else await page.goBack();
}

/** 다음 페이지 열기부터 기기에 프로필이 저장된 상태로 만든다 */
export async function seedStoredProfile(page: Page, sample: object = SAMPLE_PROFILE) {
  await page.addInitScript((profile) => {
    if (window.localStorage.getItem("mz.profile") === null) {
      window.localStorage.setItem(
        "mz.profile",
        JSON.stringify({ version: 1, profile, savedAt: "2026-10-15T00:00:00.000Z", sync: { state: "synced", at: "2026-10-15T00:00:00.000Z" } }),
      );
    }
  }, sample);
}

// ---------- 기기 등록 한도 (U1 register_device: 최근 1시간 신규 20대) ----------
// E2E는 테스트마다 새 기기를 등록해서 한도를 넘는다. 한도 자체는 보안 장치라 그대로 두고,
// **로컬 Supabase일 때만** 테스트 기기의 created_at을 2시간 전으로 옮겨 한도 계산에서 뺀다.
// (기기를 지우지 않으므로 다른 테스트가 쓰는 기기에 영향이 없다)
function localEnv(): { url: string; key: string } | null {
  let url = process.env.SUPABASE_URL;
  let key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    try {
      for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
        const m = /^\s*(SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)\s*=\s*(.*?)\s*$/.exec(line);
        if (m?.[1] === "SUPABASE_URL") url ??= m[2];
        if (m?.[1] === "SUPABASE_SERVICE_ROLE_KEY") key ??= m[2];
      }
    } catch {
      return null;
    }
  }
  if (!url || !key) return null;
  const host = new URL(url).hostname;
  return host === "127.0.0.1" || host === "localhost" ? { url, key } : null; // 운영 DB는 절대 건드리지 않는다
}

export async function releaseRegistrationLimit(): Promise<void> {
  const env = localEnv();
  if (!env) return;
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
  const res = await fetch(`${env.url}/rest/v1/devices?created_at=gt.${encodeURIComponent(hourAgo)}`, {
    method: "PATCH",
    headers: { apikey: env.key, authorization: `Bearer ${env.key}`, "content-type": "application/json", prefer: "return=minimal" },
    body: JSON.stringify({ created_at: twoHoursAgo }),
  });
  if (!res.ok) throw new Error(`기기 등록 한도 풀기 실패: ${res.status}`);
}

// ---------- U5 피드 공고 (로컬 Supabase 전용) ----------
// 공고·주택형·지구·출처를 직접 넣고, 판정은 화면에서 프로필을 저장해 **실제 U2 재계산**으로 만든다.
// 운영 DB 주소면 아무것도 넣지 않는다(hasLocalDb() = false → 테스트를 건너뜀).

export function hasLocalDb(): boolean {
  return localEnv() !== null;
}

async function rest(path: string, init: RequestInit & { prefer?: string } = {}): Promise<unknown> {
  const env = localEnv();
  if (!env) throw new Error("로컬 Supabase가 아니면 공고를 넣지 않는다");
  const res = await fetch(`${env.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: env.key,
      authorization: `Bearer ${env.key}`,
      "content-type": "application/json",
      prefer: init.prefer ?? "return=minimal",
    },
  });
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} 실패: ${res.status} ${await res.text()}`);
  return res.status === 204 || init.prefer !== "return=representation" ? null : res.json();
}

/** 한국 날짜 + n일 */
export function kstDate(offsetDays = 0): string {
  return new Date(Date.now() + 9 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

export interface SeededNotice {
  id: string;
  name: string;
  url: string;
}

export interface FeedFixture {
  open: SeededNotice; // 충족, 접수 중, 마감 D-2, 요약 있음
  upcoming: SeededNotice; // 확인 필요(소득 기준 모름), 접수 예정 D-5, 요약 준비 중
  ineligible: SeededNotice; // 미충족(사는 곳), 접수 중 → 피드에 없음
  closed: SeededNotice; // 충족이지만 마감 → 피드에 없음
}

const OK_REQ = {
  age: { minAge: 65, who: "member" },
  homeless: { minYears: null },
  income: { basis: "urban_worker", percent: 100, amountsWon: { "2": 5866270 } },
};

/** tag: 프로젝트마다 다르게 (android·iphone이 동시에 돌아도 이름이 겹치지 않게) */
export async function seedFeedNotices(tag: string): Promise<FeedFixture> {
  await cleanupFeedNotices(tag);
  const spec = [
    { key: "open", name: `E2E 교산 A2 어르신 임대 ${tag}`, start: -2, end: 2, req: OK_REQ, summary: true },
    { key: "upcoming", name: `E2E 교산 B1 신혼 ${tag}`, start: 5, end: 7, req: { income: "unknown" }, summary: false },
    { key: "ineligible", name: `E2E 교산 C3 부산 ${tag}`, start: -1, end: 3, req: { residence: { sidoIn: ["부산"] } }, summary: false },
    { key: "closed", name: `E2E 교산 D4 마감 ${tag}`, start: -10, end: -5, req: OK_REQ, summary: false },
  ] as const;

  const notices = (await rest("notices", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify(
      spec.map((s) => ({
        dedup_key: `e2e:${tag}:${s.key}`,
        title: `${s.name} 입주자 모집공고`,
        complex_name: s.name,
        location: "경기도 하남시 교산동",
        sido: "경기",
        sigungu: "하남시",
        provider: "LH",
        primary_source: "lh_rental",
        tenure: "rent",
        announced_at: kstDate(s.start - 7),
        apply_start: kstDate(s.start),
        apply_end: kstDate(s.end),
        result_at: kstDate(s.end + 14),
        summary: s.summary ? { eligibilityPlain: "만 65세 이상 무주택 세대가 신청할 수 있어요.", forSeniorCouple: "부부 두 분 중 한 분만 만 65세 이상이어도 돼요." } : null,
        summary_status: s.summary ? "done" : "pending",
      })),
    ),
  })) as { id: string; dedup_key: string }[];
  const idOf = (key: string) => notices.find((n) => n.dedup_key === `e2e:${tag}:${key}`)!.id;

  await rest("notice_districts", { method: "POST", body: JSON.stringify(spec.map((s) => ({ notice_id: idOf(s.key), district_id: "gyosan" }))) });
  await rest("housing_units", {
    method: "POST",
    body: JSON.stringify(
      spec.flatMap((s) => [
        { notice_id: idOf(s.key), label: "46A", supply_type: "national_rental_senior", exclusive_area_m2: 46, supply_count: 120, requirements: s.req },
        { notice_id: idOf(s.key), label: "59A", supply_type: "national_rental_senior", exclusive_area_m2: 59, supply_count: null, requirements: s.req },
      ]),
    ),
  });
  await rest("source_notices", {
    method: "POST",
    body: JSON.stringify(
      spec.map((s) => ({
        source: "lh_rental",
        source_notice_no: `e2e-${tag}-${s.key}`,
        notice_id: idOf(s.key),
        original_url: `https://apply.lh.or.kr/e2e/${tag}/${s.key}`,
        content_hash: "e2e",
      })),
    ),
  });

  const pick = (key: (typeof spec)[number]["key"]): SeededNotice => {
    const s = spec.find((x) => x.key === key)!;
    return { id: idOf(key), name: s.name, url: `https://apply.lh.or.kr/e2e/${tag}/${key}` };
  };
  return { open: pick("open"), upcoming: pick("upcoming"), ineligible: pick("ineligible"), closed: pick("closed") };
}

/** 넣은 공고 지우기 (주택형·지구·출처·판정은 함께 지워진다) */
export async function cleanupFeedNotices(tag: string): Promise<void> {
  if (!hasLocalDb()) return;
  await rest(`notices?dedup_key=like.${encodeURIComponent(`e2e:${tag}:*`)}`, { method: "DELETE" });
}

// ---------- U6 구독 확인 (로컬 Supabase 전용) ----------
export async function subscriptionCount(deviceId: string): Promise<number> {
  const rows = (await rest(`push_subscriptions?select=endpoint&device_id=eq.${deviceId}`, { method: "GET", prefer: "return=representation" })) as unknown[];
  return rows.length;
}

// ---------- 변경 2: 지구가 없는 지역 공고 (로컬 Supabase 전용) ----------
export interface RegionFixture {
  gangseo: SeededNotice; // 서울 강서구, 요약 있음 — 강서구를 고른 프로필에 보인다
  mapo: SeededNotice; // 서울 마포구, 요약 없음 — 관심 지역 밖
}

/** dedup_key는 e2e:{tag}:… 라서 cleanupFeedNotices(tag)가 함께 지운다 */
export async function seedRegionNotices(tag: string): Promise<RegionFixture> {
  const spec = [
    { key: "region-gangseo", name: `E2E 강서 행복주택 ${tag}`, sigungu: "강서구", summary: true },
    { key: "region-mapo", name: `E2E 마포 행복주택 ${tag}`, sigungu: "마포구", summary: false },
  ] as const;
  const notices = (await rest("notices", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify(
      spec.map((s) => ({
        dedup_key: `e2e:${tag}:${s.key}`,
        title: `${s.name} 입주자 모집공고`,
        complex_name: s.name,
        location: `서울특별시 ${s.sigungu}`,
        sido: "서울",
        sigungu: s.sigungu,
        regions: [{ sido: "서울", sigungu: s.sigungu }],
        provider: "SH",
        primary_source: "sh",
        tenure: "rent",
        announced_at: kstDate(-9),
        apply_start: kstDate(-2),
        apply_end: kstDate(4),
        summary: s.summary ? { eligibilityPlain: "서울에 사는 무주택 세대가 신청할 수 있어요.", forSeniorCouple: "만 65세 이상이면 먼저 뽑아요." } : null,
        summary_status: s.summary ? "done" : "pending",
      })),
    ),
  })) as { id: string; dedup_key: string }[];
  const idOf = (key: string) => notices.find((n) => n.dedup_key === `e2e:${tag}:${key}`)!.id;
  await rest("housing_units", {
    method: "POST",
    body: JSON.stringify(
      spec.map((s) => ({ notice_id: idOf(s.key), label: "36A", supply_type: "national_rental_senior", exclusive_area_m2: 36, supply_count: 30, requirements: OK_REQ })),
    ),
  });
  await rest("source_notices", {
    method: "POST",
    body: JSON.stringify(
      spec.map((s) => ({ source: "sh", source_notice_no: `e2e-${tag}-${s.key}`, notice_id: idOf(s.key), original_url: `https://www.i-sh.co.kr/e2e/${tag}/${s.key}`, content_hash: "e2e" })),
    ),
  });
  const pick = (key: (typeof spec)[number]["key"]): SeededNotice => {
    const s = spec.find((x) => x.key === key)!;
    return { id: idOf(key), name: s.name, url: `https://www.i-sh.co.kr/e2e/${tag}/${key}` };
  };
  return { gangseo: pick("region-gangseo"), mapo: pick("region-mapo") };
}

/** 관심 지역에 서울 강서구를 고른 프로필 (v2) */
export const SAMPLE_PROFILE_GANGSEO = { ...SAMPLE_PROFILE, prefs: { ...SAMPLE_PROFILE.prefs, regions: [{ sido: "서울", sigungu: "강서구" }] } };

// ---------- 변경 3: 신혼 가구 ----------

/** 신혼 가구 프로필 (v3) — 예비신혼, 경기 안양시, 맞벌이, 통장 두 분, 자녀 1명. 관심 지역 = 3기 신도시 교산 */
export const SAMPLE_NEWLYWED_PROFILE = {
  schemaVersion: 3,
  householdKind: "newlywed",
  self: { birthDate: "1996-04-12" },
  spouse: { birthDate: "1997-09-03" },
  householdType: "couple",
  householdSize: 3,
  householdHead: "self",
  residence: { sido: "경기", sigungu: "안양시", years: 2 },
  housing: { homeless: true, homelessYears: 0, ownedCount: 0 },
  savings: { has: true, owner: "self", kind: "comprehensive", months: 24, paymentCount: 24, depositManwon: 600 },
  money: { monthlyIncome: 550, spouseMonthlyIncome: 250, totalAsset: 8000, carValue: 0, spouseEarns: true },
  welfare: null,
  newlywed: {
    marriage: "engaged",
    marriageDate: "2027-03-01",
    children: 1,
    neverOwnedHome: true,
    incomeTax5y: true,
    spouseSavings: { has: true, owner: "spouse", kind: "comprehensive", months: 60, paymentCount: 60, depositManwon: 1200 },
  },
  prefs: { districtIds: ["gyosan"], regions: [], areaBands: [], tenure: "both", lowFloor: false },
};

/** 공공분양 공고 1건 (교산, 접수 중, 신혼부부가 볼 점 있음) — 신혼 가구는 신혼 특공·생애최초·일반공급으로 판정된다 */
export async function seedNewlywedNotice(tag: string): Promise<SeededNotice> {
  const name = `E2E 교산 공공분양 신혼 ${tag}`;
  const [notice] = (await rest("notices", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify({
      dedup_key: `e2e:${tag}:newlywed-sale`,
      title: `${name} 입주자 모집공고`,
      complex_name: name,
      location: "경기도 하남시 교산동",
      sido: "경기",
      sigungu: "하남시",
      provider: "LH",
      primary_source: "applyhome",
      tenure: "sale",
      announced_at: kstDate(-9),
      apply_start: kstDate(-1),
      apply_end: kstDate(5),
      summary: {
        eligibilityPlain: "무주택 세대구성원이 신청할 수 있어요.",
        forSeniorCouple: "노부부 가구는 일반공급으로 신청해요.",
        forNewlywed: "예비신혼부부도 신혼부부 특별공급을 신청할 수 있어요.",
      },
      summary_status: "done",
    }),
  })) as { id: string }[];
  const id = notice!.id;
  await rest("notice_districts", { method: "POST", body: JSON.stringify({ notice_id: id, district_id: "gyosan" }) });
  await rest("housing_units", {
    method: "POST",
    body: JSON.stringify({ notice_id: id, label: "59A", supply_type: "public_sale_general", exclusive_area_m2: 59, supply_count: 200, requirements: { homeless: { minYears: null } } }),
  });
  const url = `https://apply.lh.or.kr/e2e/${tag}/newlywed-sale`;
  await rest("source_notices", {
    method: "POST",
    body: JSON.stringify({ source: "applyhome", source_notice_no: `e2e-${tag}-newlywed-sale`, notice_id: id, original_url: url, content_hash: "e2e" }),
  });
  return { id, name, url };
}

// ---------- 변경 5: 안양도시공사 청년임대주택 (시·군 거주 조건, 공고문 PDF 원문) ----------

/** 신혼 가구 프로필 — 관심 지역 경기 안양시, 신혼부부 몫 임대 소득 안 (변경 5 E2E) */
export const SAMPLE_NEWLYWED_ANYANG_PROFILE = {
  ...SAMPLE_NEWLYWED_PROFILE,
  money: { monthlyIncome: 250, spouseMonthlyIncome: 100, totalAsset: 8000, carValue: 0, spouseEarns: true },
  prefs: { ...SAMPLE_NEWLYWED_PROFILE.prefs, districtIds: [], regions: [{ sido: "경기", sigungu: "안양시" }] },
};

export interface CityCorpFixture extends SeededNotice {
  pageUrl: string;
}

/** 안양 청년임대주택 1건: 신혼부부 몫 줄에 "안양시 거주·직장·재학" 조건, 원문 = 공고문 PDF 주소 */
export async function seedCityCorpNotice(tag: string): Promise<CityCorpFixture> {
  const name = `E2E 안양 청년임대주택 ${tag} 예비입주자 모집 공고`;
  const no = String(90_000 + [...tag].reduce((a, c) => a + c.charCodeAt(0), 0)); // 공고 글 주소는 숫자 글번호만
  const [notice] = (await rest("notices", {
    method: "POST",
    prefer: "return=representation",
    body: JSON.stringify({
      dedup_key: `e2e:${tag}:city-corp`,
      title: name,
      complex_name: null,
      location: "경기도 안양시",
      sido: "경기",
      sigungu: "안양시",
      regions: [{ sido: "경기", sigungu: "안양시" }],
      audiences: ["youth", "newlywed"],
      provider: "안양도시공사",
      primary_source: "anyang_uc",
      tenure: "rent",
      announced_at: kstDate(-8),
      apply_start: kstDate(6),
      apply_end: kstDate(10),
      summary_status: "pending",
    }),
  })) as { id: string }[];
  const id = notice!.id;
  await rest("housing_units", {
    method: "POST",
    body: JSON.stringify({
      notice_id: id,
      label: "신혼부부",
      supply_type: "rental_newlywed_supply",
      exclusive_area_m2: 36,
      supply_count: 10,
      requirements: {
        residence: { sidoIn: ["경기"], sigunguIn: [{ sido: "경기", sigungu: "안양시" }], workOrSchoolAllowed: true },
        homeless: { minYears: null },
      },
    }),
  });
  const url = "https://auchome.auc.or.kr/jsp/admin/fileDownload.jsp?file_id=209&detail_file_id=466";
  await rest("source_notices", {
    method: "POST",
    body: JSON.stringify({ source: "anyang_uc", source_notice_no: no, notice_id: id, original_url: url, content_hash: "e2e" }),
  });
  return { id, name, url, pageUrl: `https://auchome.auc.or.kr/jsp/guser/notice_view.jsp?Noticeid=${no}` };
}

// ---------- 변경 3 U6: 서버의 관심 공고 ID (로컬 Supabase 전용) ----------
export async function serverBookmarks(deviceId: string): Promise<string[]> {
  const rows = (await rest(`device_bookmarks?select=notice_id&device_id=eq.${deviceId}`, { method: "GET", prefer: "return=representation" })) as { notice_id: string }[];
  return rows.map((r) => r.notice_id).sort();
}

export async function deadlineSetting(deviceId: string): Promise<boolean | null> {
  const rows = (await rest(`devices?select=deadline_enabled&id=eq.${deviceId}`, { method: "GET", prefer: "return=representation" })) as { deadline_enabled: boolean }[];
  return rows[0]?.deadline_enabled ?? null;
}
