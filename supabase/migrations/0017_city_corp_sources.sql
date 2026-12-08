-- 변경 요청 5 (U3): 도시공사 공고 소스 두 개(안양도시공사·광명도시공사), 공고문 다시 분석 판 4
-- domain-entities 변경 요청 5 (소스 값), BR-U3-F63 (판 4 미만 다시 분석)

-- ---------- 소스 값: anyang_uc, gwangmyeong_uc ----------
alter table public.notices drop constraint if exists notices_primary_source_check;
alter table public.notices add constraint notices_primary_source_check
  check (primary_source in ('applyhome', 'lh_rental', 'myhome_complex', 'sh', 'gh', 'anyang_uc', 'gwangmyeong_uc'));

alter table public.source_notices drop constraint if exists source_notices_source_check;
alter table public.source_notices add constraint source_notices_source_check
  check (source in ('applyhome', 'lh_rental', 'myhome_complex', 'sh', 'gh', 'anyang_uc', 'gwangmyeong_uc'));

alter table public.collect_runs drop constraint if exists collect_runs_source_check;
alter table public.collect_runs add constraint collect_runs_source_check
  check (source in ('applyhome', 'lh_rental', 'myhome_complex', 'sh', 'gh', 'anyang_uc', 'gwangmyeong_uc', 'all',
                    'cleanup_devices', 'cleanup_notices', 'dispatch'));

-- ---------- 다시 분석 대상: 판 4 미만 (BR-U3-F63) ----------
-- 0016 정의에서 판 조건만 3 → 4
create or replace function public.claim_notices_for_reanalysis(p_limit integer, p_now timestamptz)
returns setof uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_today date := (p_now at time zone 'Asia/Seoul')::date;
  v_used integer;
begin
  select count(*) into v_used from public.notices
  where reanalyzed_at is not null and (reanalyzed_at at time zone 'Asia/Seoul')::date = v_today;
  return query
  with picked as (
    select n.id
    from public.notices n
    where n.summary_status = 'done'
      and n.analysis_version < 4
      and n.reanalysis_attempts < 3
      and (n.reanalyzed_at is null or (n.reanalyzed_at at time zone 'Asia/Seoul')::date < v_today) -- 같은 공고는 하루 한 번 (AI 호출 수 = 오늘 예약 수)
      and (n.ai_claimed_at is null or n.ai_claimed_at < p_now - interval '10 minutes')
      and coalesce(n.apply_end, '9999-12-31'::date) >= v_today
      and public.notice_in_any_interest(n.id, p_now - interval '90 days')
    order by n.apply_end nulls last, n.first_seen_at, n.id
    limit greatest(least(p_limit, 5 - v_used), 0)
    for update skip locked
  )
  update public.notices n set ai_claimed_at = p_now, reanalyzed_at = p_now
  from picked
  where n.id = picked.id
  returning n.id;
end;
$$;

revoke all on function public.claim_notices_for_reanalysis(integer, timestamptz) from public, anon, authenticated;
grant execute on function public.claim_notices_for_reanalysis(integer, timestamptz) to service_role;
