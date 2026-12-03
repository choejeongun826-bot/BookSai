-- Only audited, authenticated staff RPCs may mutate operations data.
create table public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null, subject text, reason text not null,
  before_data jsonb, after_data jsonb, created_at timestamptz not null default now()
);
create table public.advertisers (
  id uuid primary key default gen_random_uuid(), name text not null unique check(length(name) between 1 and 100),
  created_at timestamptz not null default now()
);
create table public.advertisements (
  id uuid primary key default gen_random_uuid(),
  advertiser_id uuid not null references public.advertisers,
  university_id uuid not null references public.universities,
  title text not null check(length(title) between 1 and 100),
  image_path text not null check(image_path ~ '^[a-zA-Z0-9-]+\.(png|webp|jpg)$'),
  target_url text not null check(target_url ~ '^https://[^[:space:]/?#]+'),
  placement text not null check(placement in ('home','search','benefits')),
  starts_on date not null, ends_on date not null check(ends_on >= starts_on),
  fee integer not null check(fee>=0), active boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index advertisements_delivery on public.advertisements(university_id, placement, starts_on, ends_on) where active;
create table public.ad_impressions (
  ad_id uuid not null references public.advertisements, user_id uuid not null references auth.users on delete cascade,
  event_day date not null, created_at timestamptz not null default now(), primary key(ad_id,user_id,event_day)
);
create table public.ad_clicks (like public.ad_impressions including all);
alter table public.ad_clicks add foreign key(ad_id) references public.advertisements, add foreign key(user_id) references auth.users on delete cascade;

alter table public.admin_audit_logs enable row level security;
alter table public.advertisers enable row level security;
alter table public.advertisements enable row level security;
alter table public.ad_impressions enable row level security;
alter table public.ad_clicks enable row level security;

revoke all on public.admin_audit_logs,public.advertisers,public.advertisements,public.ad_impressions,public.ad_clicks from anon,authenticated;
grant select on public.admin_audit_logs,public.advertisers,public.advertisements to authenticated;
create policy staff_audit on public.admin_audit_logs for select to authenticated using(public.is_admin());
create policy staff_advertisers on public.advertisers for select to authenticated using(public.is_admin());
create policy staff_ads on public.advertisements for select to authenticated using(public.is_admin());

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('campus-ads','campus-ads',true,2097152,array['image/jpeg','image/png','image/webp']) on conflict(id) do nothing;
create policy staff_upload_ad_images on storage.objects for insert to authenticated
with check(bucket_id='campus-ads' and public.is_admin() and name ~ '^[a-zA-Z0-9-]+\.(png|webp|jpg)$');

create function public.active_campus_ads(p_placement text)
returns table(id uuid,title text,image_path text,target_url text)
language sql stable security definer set search_path = '' as $$
  select a.id,a.title,a.image_path,a.target_url from public.advertisements a
  where a.active and a.university_id=public.current_university() and a.placement=p_placement
  and (now() at time zone 'Asia/Seoul')::date between a.starts_on and a.ends_on
  order by a.starts_on desc,a.id limit 3
$$;

create function public.count_ad_event(p_ad uuid,p_kind text) returns void
language plpgsql security definer set search_path = '' as $$
declare day_key date := (now() at time zone 'Asia/Seoul')::date;
begin
  if auth.uid() is null or not exists(select from public.advertisements where id=p_ad and university_id=public.current_university()
    and active and day_key between starts_on and ends_on) then raise exception '광고를 찾을 수 없습니다'; end if;
  if p_kind='impression' then
    insert into public.ad_impressions(ad_id,user_id,event_day) values (p_ad,auth.uid(),day_key) on conflict do nothing;
  elsif p_kind='click' then
    insert into public.ad_impressions(ad_id,user_id,event_day) values (p_ad,auth.uid(),day_key) on conflict do nothing;
    insert into public.ad_clicks(ad_id,user_id,event_day) values (p_ad,auth.uid(),day_key) on conflict do nothing;
  else raise exception '지원하지 않는 이벤트입니다'; end if;
end $$;

create function public.admin_ad_stats() returns table(ad_id uuid,impressions bigint,clicks bigint,reach bigint)
language sql stable security definer set search_path='' as $$
 select a.id, (select count(*) from public.ad_impressions i where i.ad_id=a.id),
 (select count(*) from public.ad_clicks c where c.ad_id=a.id),
 (select count(distinct i.user_id) from public.ad_impressions i where i.ad_id=a.id)
 from public.advertisements a where public.is_admin()
$$;

create function public.admin_save_ad(p_data jsonb,p_reason text) returns uuid
language plpgsql security definer set search_path='' as $$
declare ad uuid:=nullif(p_data->>'id','')::uuid; advertiser uuid; previous jsonb; updated jsonb;
begin
 if not public.is_admin() or nullif(trim(p_reason),'') is null then raise exception '관리자 권한과 처리 사유가 필요합니다'; end if;
 if ad is not null then
   select to_jsonb(a) into strict previous from public.advertisements a where a.id=ad for update;
 end if;
 insert into public.advertisers(name) values(trim(p_data->>'advertiser'))
 on conflict(name) do update set name=excluded.name returning id into advertiser;
 insert into public.advertisements(id,advertiser_id,university_id,title,image_path,target_url,placement,starts_on,ends_on,fee,active)
 values(coalesce(ad,gen_random_uuid()),advertiser,(p_data->>'school')::uuid,trim(p_data->>'title'),
 coalesce(nullif(p_data->>'image',''),previous->>'image_path'),p_data->>'url',p_data->>'placement',
 (p_data->>'start')::date,(p_data->>'end')::date,(p_data->>'fee')::int,(p_data->>'active')::boolean)
 on conflict(id) do update set advertiser_id=excluded.advertiser_id,university_id=excluded.university_id,title=excluded.title,
 image_path=excluded.image_path,target_url=excluded.target_url,placement=excluded.placement,starts_on=excluded.starts_on,
 ends_on=excluded.ends_on,fee=excluded.fee,active=excluded.active,updated_at=now()
 returning id,to_jsonb(advertisements.*) into ad,updated;
 insert into public.admin_audit_logs(actor_id,action,subject,reason,before_data,after_data)
 values(auth.uid(),'광고 저장',ad::text,p_reason,previous,updated);
 return ad;
end $$;

revoke all on function public.active_campus_ads(text),public.count_ad_event(uuid,text),public.admin_ad_stats(),public.admin_save_ad(jsonb,text) from public,anon;
grant execute on function public.active_campus_ads(text),public.count_ad_event(uuid,text),public.admin_ad_stats(),public.admin_save_ad(jsonb,text) to authenticated;
