-- 변경 요청 5 U3 DB 테스트 (0017): 도시공사 소스 두 개 저장, 모르는 소스 거부, 판 3 공고 다시 분석 대상
-- 실행: npm run db:test (로컬 Supabase, Docker 필요)
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

create temp table t_today as select (now() at time zone 'Asia/Seoul')::date as d;
create or replace function pg_temp.bundle(p_key text, p_source text, p_extra jsonb default '{}'::jsonb)
returns jsonb language sql as $$
  select jsonb_build_object(
    'notice', jsonb_build_object('dedup_key', p_source || ':' || p_key, 'title', '청년임대주택 ' || p_key, 'provider', '도시공사',
      'primary_source', p_source, 'tenure', 'rent', 'apply_end', (select d from t_today) + 10,
      'regions', '[{"sido":"경기","sigungu":"안양시"}]'::jsonb),
    'sources', jsonb_build_array(jsonb_build_object('source', p_source, 'source_notice_no', p_key,
      'original_url', 'https://x/' || p_key, 'content_hash', 'h', 'attachments', '[]'::jsonb)),
    'units', '[]'::jsonb
  ) || p_extra;
$$;

-- 두 소스 값 저장
select lives_ok($$ select public.upsert_notice_bundle(pg_temp.bundle('281', 'anyang_uc')) $$, '안양도시공사 공고 저장');
select lives_ok($$ select public.upsert_notice_bundle(pg_temp.bundle('154', 'gwangmyeong_uc')) $$, '광명도시공사 공고 저장');
select is((select source from public.source_notices where source_notice_no = '281' and source = 'anyang_uc'), 'anyang_uc', '원문 소스 값 저장');
select lives_ok($$ insert into public.collect_runs (source, ok, started_at, finished_at) values ('anyang_uc', true, now(), now()), ('gwangmyeong_uc', true, now(), now()) $$, '수집 기록 소스 값');

-- 모르는 소스 값 거부
select throws_ok($$ select public.upsert_notice_bundle(pg_temp.bundle('1', 'suwon_uc')) $$, '23514', null, '모르는 소스는 공고 저장 거부');
select throws_ok($$ insert into public.collect_runs (source, ok, started_at, finished_at) values ('suwon_uc', true, now(), now()) $$, '23514', null, '모르는 소스는 수집 기록 거부');

-- 다시 분석: 판 3은 대상, 판 4는 아님 (관심 기기 하나만)
delete from public.device_profiles;
insert into public.devices (id, token_hash, last_seen_at) values ('eeeeeeee-0000-4000-8000-0000000000c5', repeat('c', 64), now());
insert into public.device_profiles (device_id, schema_version, data) values
  ('eeeeeeee-0000-4000-8000-0000000000c5', 3, '{"prefs":{"districtIds":[],"regions":[{"sido":"경기","sigungu":"안양시"}]}}');
update public.notices set summary_status = 'done', analysis_version = 3, reanalyzed_at = null, ai_claimed_at = null
where dedup_key = 'anyang_uc:281';
update public.notices set summary_status = 'done', analysis_version = 4, reanalyzed_at = null, ai_claimed_at = null
where dedup_key = 'gwangmyeong_uc:154';
-- 다른 로컬 공고는 이 트랜잭션 안에서만 대상에서 뺀다
update public.notices set analysis_version = 4, reanalyzed_at = null where dedup_key not in ('anyang_uc:281', 'gwangmyeong_uc:154');

create temp table t_claim as select id from public.claim_notices_for_reanalysis(5, now()) as id;
select ok(exists (select 1 from t_claim c join public.notices n on n.id = c.id where n.dedup_key = 'anyang_uc:281'), '판 3 공고는 다시 분석 대상');
select ok(not exists (select 1 from t_claim c join public.notices n on n.id = c.id where n.dedup_key = 'gwangmyeong_uc:154'), '판 4 공고는 대상 아님');

set local role anon;
select throws_ok($$select public.claim_notices_for_reanalysis(1, now())$$, '42501', null, 'anon: 다시 분석 예약 불가');
reset role;

select * from finish();
rollback;
