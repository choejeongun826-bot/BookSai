alter table public.rental_transactions add column outcome text check(outcome in ('returned','bought_out','borrower_no_show','owner_no_show','agreed_cancel'));
create table public.payments(
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.rental_transactions,
  request_key uuid not null unique, purpose text not null check(purpose in ('rental','buyout')),
  provider text not null default 'mock' check(provider='mock'), status text not null check(status in ('success','failed','cancelled')),
  amount integer not null check(amount>=0), created_at timestamptz not null default now()
);
create unique index one_successful_payment on public.payments(transaction_id,purpose) where status='success';
create table public.payment_events (
  id uuid primary key default gen_random_uuid(),transaction_id uuid not null references public.rental_transactions,
  payment_id uuid unique not null references public.payments, provider_event_id uuid not null unique,
  status text not null, created_at timestamptz not null default now()
);
create table public.refunds (
  id uuid primary key default gen_random_uuid(),transaction_id uuid not null references public.rental_transactions,
  payment_id uuid unique not null references public.payments, amount integer not null check(amount>=0),
  rental_amount integer not null check(rental_amount>=0),platform_amount integer not null check(platform_amount>=0),
  operating_amount integer not null check(operating_amount>=0), reason text not null,
  created_at timestamptz not null default now(),check(amount=rental_amount+platform_amount+operating_amount)
);
create table public.settlements(
  transaction_id uuid primary key references public.rental_transactions,owner_id uuid not null references public.profiles,
  amount integer not null check(amount>=0),status text not null default 'pending' check(status in ('pending','paid')),
  created_at timestamptz not null default now(),paid_at timestamptz
);
create table public.handover_confirmations(
  transaction_id uuid not null references public.rental_transactions,user_id uuid not null references public.profiles,
  proposal_version integer not null,created_at timestamptz not null default now(),primary key(transaction_id,user_id)
);
create table public.return_confirmations(
  transaction_id uuid not null references public.rental_transactions,user_id uuid not null references public.profiles,
  proposal_version integer not null,created_at timestamptz not null default now(),primary key(transaction_id,user_id)
);
create table public.buyout_requests(
  id uuid primary key default gen_random_uuid(),transaction_id uuid not null references public.rental_transactions,
  amount integer not null check(amount between 0 and 10000000),terms text not null check(length(terms) between 1 and 1000),
  previous_status text not null,status text not null default 'requested' check(status in ('requested','approved','declined','paid')),
  created_at timestamptz not null default now()
);
create unique index pending_buyout on public.buyout_requests(transaction_id) where status in ('requested','approved');
create table public.ownership_history(
  id uuid primary key default gen_random_uuid(),transaction_id uuid not null unique references public.rental_transactions,
  listing_id uuid not null references public.book_listings,from_user uuid not null references public.profiles,to_user uuid not null references public.profiles,
  created_at timestamptz not null default now()
);
create table public.cancellation_consents(
  transaction_id uuid not null references public.rental_transactions,user_id uuid not null references public.profiles,
  created_at timestamptz not null default now(),primary key(transaction_id,user_id)
);
do $$
declare tbl text;
begin
  foreach tbl in array array['payments','payment_events','refunds','settlements','handover_confirmations','return_confirmations','buyout_requests','ownership_history','cancellation_consents'] loop
    execute format('alter table public.%I enable row level security',tbl);
    execute format('revoke all on public.%I from public,anon,authenticated',tbl);
    execute format('grant select on public.%I to authenticated',tbl);
    execute format('create policy read_trade on public.%I for select to authenticated using (public.can_read_trade(transaction_id))',tbl);
  end loop;
end $$;
-- Checks the server-side mock switch for every attempted payment, including direct RPC calls.
create function public.expected_rental_price(p_trade uuid,p_listed_price integer) returns integer
language sql stable set search_path='' as $$ select p_listed_price $$;
revoke all on function public.expected_rental_price(uuid,integer) from public,anon,authenticated;
create function public.mock_trade_payment(p_trade uuid,p_purpose text,p_result text,p_key uuid) returns uuid language plpgsql security definer set search_path=''
as $$
declare t public.rental_transactions;b public.buyout_requests;l public.book_listings;old public.payments;pay_id uuid;total integer;
begin
  select * into t from public.rental_transactions where id=p_trade for update;
  if not found or auth.uid() is distinct from t.borrower_id or public.current_university() is distinct from t.university_id then raise exception '결제 권한이 없습니다.'; end if;
  if not (select mock_enabled from public.trade_settings) or not t.is_mock then raise exception '이 환경에서 모의 결제가 비활성 상태입니다.'; end if;
  if p_key is null or p_result not in ('success','failed','cancelled') or p_result is null then raise exception '잘못된 결제 요청입니다.'; end if;
  select * into old from public.payments where request_key=p_key;
  if found then
    if old.transaction_id=t.id and old.purpose=p_purpose and old.status=p_result then return old.id; end if;
    raise exception '다른 결제 요청에 사용된 식별자입니다.';
  end if;
  select * into strict l from public.book_listings where id=t.listing_id for update;
  if p_purpose='rental' and t.status='PAYMENT_PENDING' then
    if t.payment_until<=now() or t.payment_until is null then raise exception '결제 시간이 만료되었습니다. 일정을 다시 제안하세요.'; end if;
    if l.status<>'available' or l.owner_id<>t.owner_id or public.expected_rental_price(t.id,l.rental_price) is distinct from t.rental_price or l.return_due<>t.return_due then raise exception '교재 상태 또는 조건이 변경되었습니다. 다시 신청하세요.'; end if;
    total:=t.rental_price+t.platform_fee+t.operating_fee;
  elsif p_purpose='buyout' and t.status='BUYOUT_APPROVED' then
    select * into strict b from public.buyout_requests where transaction_id=t.id and status='approved';
    total:=b.amount;
  else raise exception '현재 단계에서는 결제할 수 없습니다.'; end if;
  insert into public.payments(transaction_id,request_key,purpose,status,amount) values(t.id,p_key,p_purpose,p_result,total) returning id into pay_id;
  insert into public.payment_events(transaction_id,payment_id,provider_event_id,status) values(t.id,pay_id,p_key,p_result);
  if p_result='success' and p_purpose='rental' then
    update public.book_listings set status='reserved' where id=l.id;
    update public.rental_transactions set status='RESERVED' where id=t.id;
  elsif p_result='success' and p_purpose='buyout' then
    update public.buyout_requests set status='paid' where id=b.id;
    update public.book_listings set owner_id=t.borrower_id,status='transferred' where id=l.id;
    insert into public.ownership_history(transaction_id,listing_id,from_user,to_user) values(t.id,l.id,t.owner_id,t.borrower_id);
    insert into public.settlements(transaction_id,owner_id,amount) values(t.id,t.owner_id,t.rental_price+total);
    update public.rental_transactions set status='SETTLEMENT_PENDING',outcome='bought_out' where id=t.id;
  end if;
  perform public.trade_event(t.id,'payment_'||p_result,case p_result when 'success' then '모의 결제가 완료되었습니다.' when 'failed' then '모의 결제가 실패했습니다.' else '모의 결제 시도를 취소했습니다.' end);
  return pay_id;
end $$;
create function public.confirm_trade(p_trade uuid,p_kind text,p_version int) returns void language plpgsql security definer set search_path=''
as $$
declare t public.rental_transactions; a public.appointment_proposals; n int;
begin
  select * into t from public.rental_transactions where id=p_trade for update;
  if not found or auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) or public.current_university() is distinct from t.university_id then raise exception '접근할 수 없습니다.'; end if;
  if t.proposal_version is distinct from p_version then raise exception '최신 일정을 확인하세요.'; end if;
  select * into strict a from public.appointment_proposals where transaction_id=t.id and version=p_version;
  if a.purpose is distinct from p_kind or a.accepted_at is null then raise exception '양측의 일정 합의가 필요합니다.'; end if;
  if p_kind='handover' and t.status in ('RESERVED','HANDOVER_PENDING') then
    insert into public.handover_confirmations(transaction_id,user_id,proposal_version) values(t.id,auth.uid(),p_version) on conflict do nothing;
    if not found then return; end if;
    select count(*) into n from public.handover_confirmations where transaction_id=t.id;
    update public.rental_transactions set status=case n when 2 then 'RENTING' else 'HANDOVER_PENDING' end where id=t.id;
    if n=2 then update public.book_listings set status='rented' where id=t.listing_id; end if;
  elsif p_kind='return' and t.status='RETURN_PENDING' then
    insert into public.return_confirmations(transaction_id,user_id,proposal_version) values(t.id,auth.uid(),p_version) on conflict do nothing;
    if not found then return; end if;
    select count(*) into n from public.return_confirmations where transaction_id=t.id and proposal_version=p_version;
    if n=2 then
      insert into public.settlements(transaction_id,owner_id,amount) values(t.id,t.owner_id,t.rental_price);
      update public.rental_transactions set status='SETTLEMENT_PENDING',outcome='returned' where id=t.id;
      update public.book_listings set status='available' where id=t.listing_id;
    end if;
  else raise exception '확인할 수 없는 단계입니다.'; end if;
  perform public.trade_event(t.id,'confirmed_'||p_kind,case p_kind when 'handover' then '인계' else '반납' end||' 확인이 기록되었습니다 ('||n||'/2).');
end $$;
create function public.guard_return_version() returns trigger language plpgsql set search_path='' as $$
begin
  if new.proposal_version<>old.proposal_version and exists(select 1 from public.return_confirmations where transaction_id=new.id) then
    raise exception '이미 반납 확인이 진행 중입니다.'; end if;
  return new;
end $$;
create trigger guard_return_version before update of proposal_version on public.rental_transactions for each row execute function public.guard_return_version();
create function public.trade_buyout(p_trade uuid,p_action text,p_amount int default null,p_terms text default null) returns void language plpgsql security definer set search_path=''
as $$
declare t public.rental_transactions; b public.buyout_requests;
begin
  select * into t from public.rental_transactions where id=p_trade for update;
  if not found or auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) or public.current_university() is distinct from t.university_id then raise exception '접근할 수 없습니다.'; end if;
  if p_action='request' and t.status in ('RENTING','RETURN_PENDING') and t.allow_buyout and auth.uid()=t.borrower_id then
    if exists(select 1 from public.return_confirmations where transaction_id=t.id) then raise exception '반납 확인이 진행 중입니다.'; end if;
    insert into public.buyout_requests(transaction_id,amount,terms,previous_status) values(t.id,p_amount,trim(p_terms),t.status);
    update public.rental_transactions set status='BUYOUT_REQUESTED' where id=t.id;
  elsif t.status in ('BUYOUT_REQUESTED','BUYOUT_APPROVED') then
    select * into strict b from public.buyout_requests where transaction_id=t.id and status in ('approved','requested');
    if p_action='approve' and auth.uid()=t.owner_id and t.status='BUYOUT_REQUESTED' then
      update public.buyout_requests set status='approved' where id=b.id;
      update public.rental_transactions set status='BUYOUT_APPROVED' where id=t.id;
    elsif p_action='decline' then
      update public.buyout_requests set status='declined' where id=b.id;
      update public.rental_transactions set status=b.previous_status where id=t.id;
    else raise exception '인수안을 처리할 권한이 없습니다.';end if;
  else raise exception '현재 단계에서는 인수안을 처리할 수 없습니다.';end if;
  perform public.trade_event(t.id,'buyout_'||p_action,case p_action when 'request' then '교재 인수가 제안되었습니다.' when 'approve' then '인수안이 승인되었습니다.' else '인수 제안이 종료되었습니다.' end);
end $$;
create function public.settle_mock_trade(p_trade uuid) returns void language plpgsql security definer set search_path=''
as $$
declare t public.rental_transactions;
begin
  if not public.is_admin() or not(select mock_enabled from public.trade_settings) then raise exception '모의 정산 권한이 없습니다.'; end if;
  select * into t from public.rental_transactions where id=p_trade for update;
  if t.status is distinct from 'SETTLEMENT_PENDING' or not t.is_mock then raise exception '정산할 수 없는 거래입니다.'; end if;
  update public.settlements set status='paid',paid_at=now() where transaction_id=t.id and status='pending';
  if not found then raise exception '정산 원장이 없습니다.'; end if;
  update public.rental_transactions set status='COMPLETED' where id=t.id;
  perform public.trade_event(t.id,'settled','운영자가 모의 정산을 완료했습니다.');
end $$;
create function public.consent_cancel(p_trade uuid) returns void language plpgsql security definer set search_path=''
as $$
declare t public.rental_transactions;pay public.payments;
begin
  select * into t from public.rental_transactions where id=p_trade for update;
  if not found or auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) or t.status<>'RESERVED' or t.university_id is distinct from public.current_university() then raise exception '취소 동의를 기록할 수 없습니다.'; end if;
  insert into public.cancellation_consents(transaction_id,user_id) values(t.id,auth.uid()) on conflict do nothing;
  if not found then return; end if;
  if (select count(*) from public.cancellation_consents where transaction_id=t.id)=2 then
    select * into strict pay from public.payments where transaction_id=t.id and purpose='rental' and status='success';
    insert into public.refunds(transaction_id,payment_id,amount,rental_amount,platform_amount,operating_amount,reason) values(t.id,pay.id,pay.amount,t.rental_price,t.platform_fee,t.operating_fee,'agreed_cancel');
    update public.rental_transactions set status='REFUNDED',outcome='agreed_cancel' where id=t.id;
    update public.book_listings set status='available' where id=t.listing_id;
  end if;
  perform public.trade_event(t.id,'consent_cancel','인계 전 취소 동의가 기록되었습니다.');
end $$;
create function public.relist_returned_book(p_trade uuid,p_at timestamptz,p_due date,p_location text)
returns void language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions; l public.book_listings;
begin
  select * into t from public.rental_transactions where id=p_trade;
  if not found or auth.uid() is distinct from t.owner_id or public.current_university() is distinct from t.university_id or t.outcome is distinct from 'returned' then
    raise exception '본인의 정상 반납 거래를 선택하세요.'; end if;
  select * into strict l from public.book_listings where id=t.listing_id for update;
  if l.status<>'available' or auth.uid() is distinct from l.owner_id or p_at<=now() or p_due<=(p_at at time zone 'Asia/Seoul')::date or length(trim(p_location)) not between 1 and 100 then
    raise exception '다음 대여 일정을 확인하세요.'; end if;
  if exists(select 1 from public.rental_transactions where listing_id=l.id and status not in ('COMPLETED','SETTLEMENT_PENDING','CANCELLED','REFUNDED')) then
    raise exception '진행 중인 신청이 있어 일정을 변경할 수 없습니다.'; end if;
  update public.book_listings set available_at=p_at,return_due=p_due,location=trim(p_location) where id=l.id;
end $$;
revoke all on function public.relist_returned_book(uuid,timestamptz,date,text) from public,anon;
grant execute on function public.relist_returned_book(uuid,timestamptz,date,text) to authenticated;
do $$
declare fn regprocedure;
begin
  foreach fn in array array['public.mock_trade_payment(uuid,text,text,uuid)'::regprocedure,'public.confirm_trade(uuid,text,integer)'::regprocedure,'public.trade_buyout(uuid,text,integer,text)'::regprocedure,'public.settle_mock_trade(uuid)'::regprocedure,'public.consent_cancel(uuid)'::regprocedure] loop
    execute format('revoke all on function %s from public,anon',fn);
    execute format('grant execute on function %s to authenticated',fn);
  end loop;
end $$;
