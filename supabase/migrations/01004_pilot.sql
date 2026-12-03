create table public.reuse_surveys(
 user_id uuid not null references public.profiles,is_mock boolean not null,
 transaction_id uuid not null references public.rental_transactions,
 would_reuse boolean not null,answered_at timestamptz not null default now(), primary key(user_id,is_mock)
);
create table public.advertiser_interest(
 advertiser_id uuid primary key references public.advertisers, university_id uuid not null references public.universities,
 fee integer not null check(fee>0),duration_days integer not null check(duration_days between 1 and 366),
 willing boolean not null, observed_on date not null, recorded_by uuid not null references public.profiles
);
alter table public.reuse_surveys enable row level security;
alter table public.advertiser_interest enable row level security;
revoke all on public.reuse_surveys,public.advertiser_interest from public,anon,authenticated;
grant select on public.reuse_surveys,public.advertiser_interest to authenticated;
create policy my_survey on public.reuse_surveys for select to authenticated using(user_id=auth.uid());
create policy staff_ad_intent on public.advertiser_interest for select to authenticated using(public.is_admin());
create function public.survey_reuse(p_trade uuid,p_answer boolean) returns void language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions;
begin
 select * into strict t from public.rental_transactions where id=p_trade;
 if auth.uid() is null or auth.uid() not in(t.borrower_id,t.owner_id) or public.current_university() is distinct from t.university_id
 or t.outcome is null or t.outcome not in ('returned','bought_out') then raise exception '반납 또는 인수를 마친 본인 거래만 응답할 수 있습니다'; end if;
 insert into public.reuse_surveys(user_id,is_mock,transaction_id,would_reuse) values(auth.uid(),t.is_mock,t.id,p_answer)
 on conflict(user_id,is_mock) do update set transaction_id=excluded.transaction_id,would_reuse=excluded.would_reuse,answered_at=now();
end $$;
create function public.record_ad_interest(p_name text,p_school uuid,p_fee int,p_duration int,p_willing boolean,p_date date,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare advertiser uuid; old_row jsonb; new_row jsonb;
begin
 if not public.is_admin() or nullif(trim(p_reason),'') is null or p_date>(now() at time zone 'Asia/Seoul')::date then raise exception '관리 권한과 확인 일자·사유를 확인하세요'; end if;
 insert into public.advertisers(name) values(trim(p_name)) on conflict(name) do update set name=excluded.name returning id into advertiser;
 select to_jsonb(i) into old_row from public.advertiser_interest i where i.advertiser_id=advertiser for update;
 insert into public.advertiser_interest(advertiser_id,university_id,fee,duration_days,willing,observed_on,recorded_by)
 values(advertiser,p_school,p_fee,p_duration,p_willing,p_date,auth.uid())
 on conflict(advertiser_id) do update set university_id=excluded.university_id,fee=excluded.fee,duration_days=excluded.duration_days,
 willing=excluded.willing,observed_on=excluded.observed_on,recorded_by=excluded.recorded_by returning to_jsonb(advertiser_interest.*) into new_row;
 insert into public.admin_audit_logs(actor_id,action,subject,reason,before_data,after_data) values(auth.uid(),'광고 참여 의향',advertiser::text,p_reason,old_row,new_row);
end $$;
create function public.pilot_feedback() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception '관리 권한이 필요합니다'; end if;
 return jsonb_build_object(
 'survey',(select jsonb_agg(s) from (select m.mock,count(r.user_id) as responses,count(r.user_id) filter(where would_reuse) as positive
 from (values(true),(false)) m(mock) left join public.reuse_surveys r on r.is_mock=m.mock group by m.mock order by m.mock)s),
 'advertisers',(select count(*) from public.advertiser_interest where willing),
 'contacted',(select count(*) from public.advertiser_interest));
end $$;
revoke all on function public.survey_reuse(uuid,boolean),public.record_ad_interest(text,uuid,int,int,boolean,date,text),public.pilot_feedback() from public,anon;
grant execute on function public.survey_reuse(uuid,boolean),public.record_ad_interest(text,uuid,int,int,boolean,date,text),public.pilot_feedback() to authenticated;
