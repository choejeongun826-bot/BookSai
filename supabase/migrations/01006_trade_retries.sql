-- The listing row is the serialization point for reservations. A new generation invalidates
-- older applications even if the price and status eventually return to their old values.
alter table public.book_listings add column rental_generation bigint not null default 1;
alter table public.rental_transactions add column applied_generation bigint not null default 1;
create function public.bump_listing_generation() returns trigger language plpgsql set search_path='' as $$
begin
 if (new.status='reserved' and old.status is distinct from new.status)
    or (new.owner_id,new.rental_price,new.return_due,new.available_at,new.location,new.allow_buyout)
       is distinct from (old.owner_id,old.rental_price,old.return_due,old.available_at,old.location,old.allow_buyout) then
   new.rental_generation:=old.rental_generation+1;
 end if;
 return new;
end $$;
create trigger bump_generation before update on public.book_listings for each row execute function public.bump_listing_generation();
create function public.snapshot_listing_generation() returns trigger language plpgsql set search_path='' as $$
begin
 select rental_generation into strict new.applied_generation from public.book_listings where id=new.listing_id for update;
 return new;
end $$;
create trigger snapshot_generation before insert on public.rental_transactions for each row execute function public.snapshot_listing_generation();
create function public.check_payment_window() returns trigger language plpgsql set search_path='' as $$
declare t public.rental_transactions; l public.book_listings;
begin
 if new.purpose<>'rental' then return new;end if;
 select * into strict t from public.rental_transactions where id=new.transaction_id;
 -- Local fixture imports restore already settled payment history via a privileged seed function.
 -- Student payment attempts only reach this trigger from PAYMENT_PENDING.
 if t.status<>'PAYMENT_PENDING' then return new;end if;
 select * into strict l from public.book_listings where id=t.listing_id for update;
 if t.applied_generation<>l.rental_generation then raise exception '매물 조건이 바뀌었습니다. 교재 상세에서 다시 신청하세요.';end if;
 if t.payment_until is null or t.payment_until<=clock_timestamp() then raise exception '결제 시간이 만료되었습니다. 일정을 다시 제안하세요.';end if;
 if not exists(select 1 from public.appointment_proposals a where a.transaction_id=t.id and a.version=t.proposal_version and a.purpose='handover' and a.accepted_at is not null and a.scheduled_at>clock_timestamp()) then
   raise exception '최신 인계 일정에 양측 동의가 필요합니다.';end if;
 return new;
end $$;
create trigger check_rental_window before insert on public.payments for each row execute function public.check_payment_window();
revoke all on function public.bump_listing_generation(),public.snapshot_listing_generation(),public.check_payment_window() from public,anon,authenticated;

alter function public.request_rental(uuid) rename to open_rental_request;
revoke all on function public.open_rental_request(uuid) from public,anon,authenticated;
create function public.request_rental(p_listing uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions; l public.book_listings;
begin
 -- Lock the applicant's pending transaction before its listing, the same order used in checkout.
 select * into t from public.rental_transactions where listing_id=p_listing and borrower_id=auth.uid() and status in('REQUESTED','NEGOTIATING','PAYMENT_PENDING') for update;
 select * into l from public.book_listings where id=p_listing for update;
 if l.university_id is distinct from public.current_university() or auth.uid() is null then raise exception '학교 인증이 필요합니다.';end if;
 if t.id is not null and t.applied_generation<>l.rental_generation then
  update public.rental_transactions set status='CANCELLED' where id=t.id;
  perform public.trade_event(t.id,'cancelled','매물 조건이 갱신되어 이전 신청을 종료했습니다.');
 end if;
 return public.open_rental_request(p_listing);
end $$;
revoke all on function public.request_rental(uuid) from public,anon;
grant execute on function public.request_rental(uuid) to authenticated;
create or replace function public.relist_returned_book(p_trade uuid,p_at timestamptz,p_due date,p_location text)
returns void language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions; l public.book_listings;
begin
 select * into t from public.rental_transactions where id=p_trade;
 if not found or auth.uid() is distinct from t.owner_id or public.current_university() is distinct from t.university_id or t.outcome is distinct from 'returned' then
   raise exception '본인의 정상 반납 거래를 선택하세요.';end if;
 select * into strict l from public.book_listings where id=t.listing_id for update;
 if l.status<>'available' or auth.uid() is distinct from l.owner_id or p_at is null or p_due is null or p_at<=clock_timestamp()
   or p_due<=(p_at at time zone 'Asia/Seoul')::date or coalesce(length(trim(p_location)),0) not between 1 and 100 then raise exception '다음 대여 일정을 확인하세요.';end if;
 if exists(select 1 from public.rental_transactions where listing_id=l.id and applied_generation=l.rental_generation and status not in ('COMPLETED','SETTLEMENT_PENDING','CANCELLED','REFUNDED')) then
   raise exception '현재 대여 일정에 대한 신청이 있어 변경할 수 없습니다.';end if;
 update public.book_listings set available_at=p_at,return_due=p_due,location=trim(p_location) where id=l.id;
end $$;

alter function public.confirm_trade(uuid,text,int) rename to record_trade_confirmation;
revoke all on function public.record_trade_confirmation(uuid,text,int) from public,anon,authenticated;
create function public.confirm_trade(p_trade uuid,p_kind text,p_version int) returns void language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions;
begin
 select * into t from public.rental_transactions where id=p_trade for update;
 if not found or auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) or t.university_id is distinct from public.current_university() then raise exception '접근할 수 없습니다.';end if;
 if p_kind='handover' and exists(select 1 from public.handover_confirmations where transaction_id=t.id and user_id=auth.uid() and proposal_version=p_version) then return;end if;
 if p_kind='return' and exists(select 1 from public.return_confirmations where transaction_id=t.id and user_id=auth.uid() and proposal_version=p_version) then return;end if;
 perform public.record_trade_confirmation(p_trade,p_kind,p_version);
end $$;
revoke all on function public.confirm_trade(uuid,text,int) from public,anon;
grant execute on function public.confirm_trade(uuid,text,int) to authenticated;
