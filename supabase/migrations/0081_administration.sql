create table public.listing_restrictions(
 user_id uuid primary key references public.profiles on delete cascade, reason text not null, created_at timestamptz not null default now()
);
alter table public.listing_restrictions enable row level security;
revoke all on public.listing_restrictions from anon,authenticated;
grant select on public.listing_restrictions to authenticated;
create policy view_restriction on public.listing_restrictions for select to authenticated using(user_id=auth.uid() or public.is_admin());

create function public.enforce_listing_restriction() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.listing_restrictions where user_id=new.owner_id) then raise exception '교재 등록이 제한된 계정입니다'; end if;
 return new;
end $$;
revoke all on function public.enforce_listing_restriction() from public,anon,authenticated;
create trigger check_listing_restriction before insert on public.book_listings for each row execute function public.enforce_listing_restriction();

create function public.admin_manage(p_kind text,p_data jsonb,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare subject text; member uuid; book uuid; school uuid; prior jsonb; updated jsonb;
begin
 if not public.is_admin() or nullif(trim(p_reason),'') is null then raise exception '관리자 권한과 사유가 필요합니다'; end if;
 case p_kind
 when 'restrict','unrestrict','verify' then
  member:=(p_data->>'member')::uuid; subject:=member::text;
  select university_id into strict school from public.profiles where id=member for update;
  if p_kind='verify' then
   school:=coalesce(nullif(p_data->>'school','')::uuid,school);
   if school is null then raise exception '소속 학교를 지정하세요'; end if;
   select to_jsonb(v) into prior from public.school_verifications v where user_id=member;
   update public.profiles set university_id=school where id=member;
   insert into public.school_verifications(user_id,university_id,method) values(member,school,'manual')
   on conflict(user_id) do update set university_id=excluded.university_id,method='manual',verified_at=now();
   select to_jsonb(v) into updated from public.school_verifications v where user_id=member;
  else
   select to_jsonb(r) into prior from public.listing_restrictions r where user_id=member;
   if p_kind='restrict' then
    insert into public.listing_restrictions(user_id,reason) values(member,p_reason)
    on conflict(user_id) do update set reason=excluded.reason,created_at=now();
   else delete from public.listing_restrictions where user_id=member; end if;
   select to_jsonb(r) into updated from public.listing_restrictions r where user_id=member;
  end if;
 when 'price','sample' then
  book:=(p_data->>'book')::uuid;subject:=book::text;
  perform 1 from public.books where id=book for update;
  if not found then raise exception '교재를 찾을 수 없습니다'; end if;
  if (p_data->>'price')::int<=0 then raise exception '가격을 확인하세요'; end if;
  if p_kind='price' then
   select to_jsonb(r) into prior from public.book_price_reviews r where book_id=book;
   insert into public.book_price_reviews(book_id,reference_price,reason,reviewed_by,reviewed_at)
   values(book,(p_data->>'price')::int,p_reason,auth.uid(),now())
   on conflict(book_id) do update set reference_price=excluded.reference_price,reason=excluded.reason,reviewed_by=auth.uid(),reviewed_at=now();
   select to_jsonb(r) into updated from public.book_price_reviews r where book_id=book;
  else
   insert into public.book_price_samples(book_id,source,source_ref,observed_on,price_type,price)
   values(book,trim(p_data->>'source'),trim(p_data->>'source_ref'),(p_data->>'observed_on')::date,p_data->>'price_type',(p_data->>'price')::int)
   returning to_jsonb(book_price_samples.*) into updated;
  end if;
 when 'pricing_settings' then
  select to_jsonb(s) into prior from public.trade_settings s where singleton for update;
  if (p_data->>'operating_fee')::int not between 0 and 50000 then raise exception '결제 운영원가를 확인하세요'; end if;
  perform set_config('booksai.admin_reason',p_reason,true);
  update public.trade_settings set operating_fee=(p_data->>'operating_fee')::int,
    payment_minutes=(p_data->>'payment_minutes')::int,refund_operating_fee=coalesce(p_data->>'refund_cost','')='on' where singleton
    returning to_jsonb(trade_settings.*) into updated;
  return; -- The trade_settings audit trigger records this change with the operator's reason.
 when 'hide_listing','restore_listing' then
  subject:=p_data->>'listing';
  select to_jsonb(l) into strict prior from public.book_listings l where id=subject::uuid for update;
  if p_kind='hide_listing' and prior->>'status' in ('available','price_review') then
    update public.book_listings set status='hidden' where id=subject::uuid;
  elsif p_kind='restore_listing' and prior->>'status'='hidden' then
    update public.book_listings set status=case when reference_price>0 then 'available' else 'price_review' end where id=subject::uuid;
  else raise exception '거래 중인 교재나 이미 처리한 매물입니다'; end if;
  select to_jsonb(l) into updated from public.book_listings l where id=subject::uuid;
 when 'domain','location','remove_domain' then
  school:=(p_data->>'school')::uuid;subject:=school::text;
  if p_kind='domain' then
   if lower(trim(p_data->>'value')) !~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' then raise exception '이메일 도메인을 확인하세요'; end if;
   insert into public.university_domains(university_id,domain) values(school,lower(trim(p_data->>'value')))
   returning to_jsonb(university_domains.*) into updated;
  elsif p_kind='remove_domain' then
   delete from public.university_domains where university_id=school and domain=lower(trim(p_data->>'value')) returning to_jsonb(university_domains.*) into prior;
   if not found then raise exception '도메인을 찾을 수 없습니다'; end if;
  else
   insert into public.campus_locations(university_id,name) values(school,trim(p_data->>'value'))
   returning to_jsonb(campus_locations.*) into updated;
  end if;
 else raise exception '지원하지 않는 작업입니다';
 end case;
 insert into public.admin_audit_logs(actor_id,action,subject,reason,before_data,after_data) values(auth.uid(),p_kind,subject,p_reason,prior,updated);
end $$;

alter policy campus_books on public.book_listings using(
 public.is_admin() or (university_id=public.current_university() and (status not in ('hidden','price_review') or owner_id=auth.uid()))
);
revoke all on function public.admin_manage(text,jsonb,text) from public,anon;
grant execute on function public.admin_manage(text,jsonb,text) to authenticated;

revoke insert,update,delete on public.university_domains,public.campus_locations,public.book_price_samples,public.book_price_reviews from authenticated;

-- Read access for cross-campus staff is enforced again by the database, including APIs outside the web UI.
do $$declare rel text; begin
 foreach rel in array array['profiles','school_verifications','books','book_listings','reports','appeals','rental_transactions','university_domains','book_price_reviews','book_images','penalties'] loop
 execute format('create policy ops_staff_read on public.%I for select to authenticated using(public.is_admin())',rel);
 execute format('grant select on public.%I to authenticated',rel);
 end loop;
end $$;
