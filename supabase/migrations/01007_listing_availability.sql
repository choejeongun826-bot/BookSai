-- Keep the required primary appointment on book_listings for legacy clients and existing data.
create table public.listing_availability (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.book_listings on delete cascade,
  generation bigint not null,
  available_at timestamptz not null,
  location text not null check(length(trim(location)) between 1 and 100),
  created_at timestamptz not null default now(),
  unique(listing_id,generation,available_at,location)
);
alter table public.listing_availability enable row level security;
revoke all on public.listing_availability from public,anon,authenticated;
grant select on public.listing_availability to authenticated;
create policy visible_listing_slots on public.listing_availability for select to authenticated using (
  exists(select 1 from public.book_listings l where l.id=listing_id and l.rental_generation=generation)
);
create function public.available_handover_slots(p_listing uuid)
returns table(id uuid,available_at timestamptz,location text) language sql stable security invoker set search_path='' as $$
 select q.id,q.available_at,q.location from (
   select null::uuid id,l.available_at,l.location from public.book_listings l where l.id=p_listing
   union all
   select s.id,s.available_at,s.location from public.listing_availability s where s.listing_id=p_listing
 ) q where q.available_at>now() order by (q.id is not null),q.available_at
$$;
revoke all on function public.available_handover_slots(uuid) from public,anon;
grant execute on function public.available_handover_slots(uuid) to authenticated;
alter function public.register_listing(jsonb,text) rename to register_primary_listing;
revoke all on function public.register_primary_listing(jsonb,text) from public,anon,authenticated;
create function public.register_listing(payload jsonb,photo_path text) returns uuid language plpgsql security definer set search_path='' as $$
declare alternatives jsonb:=coalesce(payload->'alternatives','[]'::jsonb);
 candidate jsonb; listing public.book_listings; at_time timestamptz; place text; listing_id uuid;
begin
 if jsonb_typeof(alternatives)<>'array' or jsonb_array_length(alternatives)>4 then
   raise exception '추가 인계 후보는 최대 4개입니다.';end if;
 listing_id:=public.register_primary_listing(payload,photo_path);
 select * into strict listing from public.book_listings where id=listing_id;
 for candidate in select value from jsonb_array_elements(alternatives) loop
   at_time:=(candidate->>'available_at')::timestamptz;
   select name into place from public.campus_locations where id=(candidate->>'location_id')::uuid and university_id=listing.university_id;
   if place is null or at_time is null or at_time<=clock_timestamp() or (at_time at time zone 'Asia/Seoul')::date>=listing.return_due then
     raise exception '추가 인계 후보의 시간과 교내 장소를 확인해 주세요.';end if;
   if (at_time,place)=(listing.available_at,listing.location) then raise exception '동일한 인계 후보를 두 번 등록할 수 없습니다.';end if;
   insert into public.listing_availability(listing_id,generation,available_at,location)
      values(listing.id,listing.rental_generation,at_time,place);
 end loop;
 return listing.id;
end $$;
revoke all on function public.register_listing(jsonb,text) from public,anon;
grant execute on function public.register_listing(jsonb,text) to authenticated;

create function public.request_rental(p_listing uuid,p_slot uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare listing public.book_listings; current_trade public.rental_transactions; fees public.trade_settings;
 at_time timestamptz;place text;title_text text;result uuid;
begin
 select * into current_trade from public.rental_transactions where listing_id=p_listing and borrower_id=auth.uid() and
 status in('REQUESTED','NEGOTIATING','PAYMENT_PENDING') for update;
 select * into listing from public.book_listings where id=p_listing for update;
 if not found or auth.uid() is null or public.current_university() is distinct from listing.university_id or
    auth.uid()=listing.owner_id or listing.status<>'available' or listing.return_due<(now() at time zone 'Asia/Seoul')::date then
    raise exception '신청할 수 없는 매물입니다.';end if;
 if p_slot is null then at_time:=listing.available_at;place:=listing.location;
 else
   select s.available_at,s.location into at_time,place from public.listing_availability s
   where s.id=p_slot and s.listing_id=listing.id and s.generation=listing.rental_generation;
 end if;
 if at_time is null or at_time<=clock_timestamp() then raise exception '현재 선택할 수 없는 인계 일정입니다.';end if;
 if current_trade.id is not null and current_trade.applied_generation<>listing.rental_generation then
   update public.rental_transactions set status='CANCELLED' where id=current_trade.id;
   perform public.trade_event(current_trade.id,'cancelled','매물 조건이 갱신되어 이전 신청을 종료했습니다.');
 end if;
 -- A competing click might have inserted a request while this transaction waited on the listing lock.
 select id into result from public.rental_transactions where listing_id=p_listing and borrower_id=auth.uid() and status not in('CANCELLED','REFUNDED','COMPLETED');
 if found then return result;end if;
 select * into strict fees from public.trade_settings where singleton;
 select title into strict title_text from public.books where id=listing.book_id;
 insert into public.rental_transactions(listing_id,university_id,owner_id,borrower_id,title,rental_price,platform_fee,operating_fee,return_due,allow_buyout)
 values(listing.id,listing.university_id,listing.owner_id,auth.uid(),title_text,listing.rental_price,fees.platform_fee,fees.operating_fee,listing.return_due,listing.allow_buyout) returning id into result;
 insert into public.appointment_proposals(transaction_id,version,purpose,proposed_by,scheduled_at,location)
 values(result,1,'handover',auth.uid(),at_time,place);
 insert into public.chat_rooms(transaction_id) values(result);
 perform public.trade_event(result,'requested','교재 대여를 신청했습니다.');
 return result;
end $$;
create or replace function public.request_rental(p_listing uuid) returns uuid language sql security definer set search_path='' as $$
 select public.request_rental(p_listing,null::uuid)
$$;
revoke all on function public.request_rental(uuid,uuid) from public,anon;
grant execute on function public.request_rental(uuid,uuid) to authenticated;
