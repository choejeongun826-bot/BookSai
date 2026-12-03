create table public.reports (
 id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.rental_transactions,
 reporter_id uuid not null references public.profiles, kind text not null check(kind in ('handover_no_show','return_no_show','damage','loss','overdue','chat')),
 details text not null check(length(trim(details)) between 1 and 2000), confirmation_evidence jsonb not null default '[]',
 previous_status text not null, status text not null default 'open' check(status in ('open','closed')),
 decision text, resolution text, decided_by uuid references public.profiles,decided_at timestamptz,
 created_at timestamptz not null default now()
);
create unique index one_open_dispute on public.reports(transaction_id) where status='open';
create table public.penalties (
 id uuid primary key default gen_random_uuid(),transaction_id uuid not null references public.rental_transactions,report_id uuid unique not null references public.reports,
 user_id uuid not null references public.profiles,kind text not null check(kind in ('owner_no_show','return_no_show')),created_at timestamptz not null default now()
);
create index warnings_per_member on public.penalties(user_id,kind);
create table public.appeals (
 id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.rental_transactions,
 report_id uuid not null references public.reports, user_id uuid not null references public.profiles,
 reason text not null check(length(trim(reason)) between 1 and 2000), reply text check(length(trim(reply)) between 1 and 2000),
 replied_by uuid references public.profiles,replied_at timestamptz,created_at timestamptz not null default now(),unique(report_id,user_id)
);
create table public.rerental_offers (
 transaction_id uuid primary key references public.rental_transactions,
 scheduled_at timestamptz not null,location text not null check(length(trim(location)) between 1 and 160), listed_price integer not null,
 rental_price integer not null check(rental_price>=0),created_at timestamptz not null default now(),
 new_transaction uuid unique references public.rental_transactions,accepted_at timestamptz
);
do $$declare tbl text;begin
 foreach tbl in array array['reports','penalties','appeals','rerental_offers'] loop
  execute format('alter table public.%I enable row level security',tbl);
  execute format('revoke all on public.%I from public,anon,authenticated',tbl);
  execute format('grant select on public.%I to authenticated',tbl);
  execute format('create policy read_parties on public.%I for select to authenticated using(public.can_read_trade(transaction_id))',tbl);
 end loop;
end $$;
create function public.file_report(p_trade uuid,p_kind text,p_details text) returns uuid
language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions; a public.appointment_proposals; rid uuid;
begin
 select * into t from public.rental_transactions where id=p_trade for update;
 if not found or auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) or t.university_id is distinct from public.current_university() then raise exception '신고 권한이 없습니다.';end if;
 if t.status in ('COMPLETED','CANCELLED','REFUNDED','DISPUTED') then raise exception '접수할 수 없는 상태입니다.';end if;
 if p_kind in ('handover_no_show','return_no_show') then
   select * into strict a from public.appointment_proposals where transaction_id=t.id and version=t.proposal_version;
   if (p_kind='handover_no_show' and (a.purpose<>'handover' or t.status not in ('RESERVED','HANDOVER_PENDING')))
    or (p_kind='return_no_show' and (a.purpose<>'return' or t.status<>'RETURN_PENDING')) or a.accepted_at is null then raise exception '확정된 약속을 확인하세요.';end if;
   if now()<a.scheduled_at+interval '7 minutes' then raise exception '확정 약속 7분 후 신고할 수 있습니다.';end if;
 elsif p_kind='overdue' and (t.return_due >= (now() at time zone 'Asia/Seoul')::date or t.status not in ('RENTING','RETURN_PENDING','BUYOUT_APPROVED','BUYOUT_REQUESTED')) then
   raise exception '반납 기한이 지난 대여만 신고할 수 있습니다.';
 end if;
 if exists(select 1 from public.reports where transaction_id=t.id and reporter_id=auth.uid() and created_at>now()-interval '1 minute') then raise exception '최근 신고의 처리 결과를 먼저 확인하세요.';end if;
 insert into public.reports(transaction_id,reporter_id,kind,details,previous_status,confirmation_evidence)
 values(t.id,auth.uid(),p_kind,trim(p_details),t.status,coalesce((select jsonb_agg(to_jsonb(c)) from public.return_confirmations c where c.transaction_id=t.id),'[]'::jsonb)) returning id into rid;
 update public.rental_transactions set status='DISPUTED' where id=t.id;
 perform public.trade_event(t.id,'reported','거래 신고가 접수되었습니다. 운영자 검토 중입니다.');
 return rid;
end $$;
create function public.decide_report(p_report uuid,p_resolution text,p_reason text) returns void
language plpgsql security definer set search_path='' as $$
declare r public.reports;t public.rental_transactions; pay public.payments; rent integer; operating integer; target uuid; next_status text;
begin
 if not public.is_admin() or coalesce(length(trim(p_reason)),0) not between 1 and 2000 then raise exception '운영자 권한과 판단 사유가 필요합니다.';end if;
 select * into strict r from public.reports where id=p_report for update;
 select * into strict t from public.rental_transactions where id=r.transaction_id for update;
 if t.status<>'DISPUTED' or r.status<>'open' then raise exception '이미 처리된 신고입니다.';end if;
 next_status:=r.previous_status;
 if p_resolution in ('borrower_no_show','owner_no_show') and r.kind='handover_no_show' then
   if not t.is_mock or not (select mock_enabled from public.trade_settings) then raise exception '모의 환불 환경에서만 처리할 수 있습니다.';end if;
   select * into strict pay from public.payments where transaction_id=t.id and purpose='rental' and status='success';
   operating:=case when p_resolution='owner_no_show' or (select refund_operating_fee from public.trade_settings) then t.operating_fee else 0 end;
   rent:=case p_resolution when 'owner_no_show' then t.rental_price else round(t.rental_price*0.8)::int end;
   insert into public.refunds(transaction_id,payment_id,amount,rental_amount,platform_amount,operating_amount,reason)
    values(t.id,pay.id,rent+t.platform_fee+operating,rent,t.platform_fee,operating,p_resolution);
   next_status:='REFUNDED';
   if p_resolution='owner_no_show' then
     insert into public.penalties(transaction_id,report_id,user_id,kind) values(t.id,r.id,t.owner_id,'owner_no_show');
   else
     next_status:='SETTLEMENT_PENDING';
     insert into public.settlements(transaction_id,owner_id,amount) values(t.id,t.owner_id,t.rental_price-rent);
   end if;
   update public.rental_transactions set outcome=p_resolution where id=t.id;
   update public.book_listings set status='available' where id=t.listing_id;
 elsif p_resolution in ('return_owner_warning','return_borrower_warning') and r.kind='return_no_show' then
   target:=case p_resolution when 'return_owner_warning' then t.owner_id else t.borrower_id end;
   insert into public.penalties(transaction_id,report_id,user_id,kind) values(t.id,r.id,target,'return_no_show');
   -- The replacement appointment needs fresh confirmations from both participants.
   delete from public.return_confirmations where transaction_id=t.id;
   next_status:='RENTING';
 elsif p_resolution is distinct from 'resume' then
   raise exception '이 신고에 맞는 처리 방법을 선택하세요.';
 end if;
 update public.reports set status='closed',resolution=p_resolution,decision=trim(p_reason),decided_by=auth.uid(),decided_at=now() where id=r.id;
 update public.rental_transactions set status=next_status where id=t.id;
 perform public.trade_event(t.id,'report_decided','운영자가 신고를 처리했습니다. '||trim(p_reason));
end $$;
create function public.guard_owner_warnings() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if (select count(*) from public.penalties where user_id=new.owner_id and kind='owner_no_show')>=2 then raise exception '첫 인계 노쇼 경고 2회로 신규 교재 등록이 제한됩니다.';end if;
 return new;
end $$;
revoke all on function public.guard_owner_warnings() from public,anon,authenticated;
create trigger enforce_no_show_limit before insert on public.book_listings for each row execute function public.guard_owner_warnings();
create function public.appeal_report(p_report uuid,p_reason text) returns void language plpgsql security definer set search_path='' as $$
declare r public.reports;t public.rental_transactions;
begin
 select * into strict r from public.reports where id=p_report;
 select * into strict t from public.rental_transactions where id=r.transaction_id;
 if r.status<>'closed' or auth.uid() is null or auth.uid() not in(t.borrower_id,t.owner_id) or t.university_id is distinct from public.current_university() then raise exception '처리된 본인 거래에 이의를 제기할 수 있습니다.';end if;
 insert into public.appeals(transaction_id,report_id,user_id,reason) values(t.id,r.id,auth.uid(),trim(p_reason));
 perform public.trade_event(t.id,'appealed','신고 처리에 대한 이의가 접수되었습니다.');
end $$;
create function public.reply_appeal(p_appeal uuid,p_reply text) returns void language plpgsql security definer set search_path='' as $$
declare tid uuid;
begin
 if not public.is_admin() or p_reply is null then raise exception '운영자 답변이 필요합니다.';end if;
 update public.appeals set reply=trim(p_reply),replied_by=auth.uid(),replied_at=now() where id=p_appeal and reply is null returning transaction_id into tid;
 if not found then raise exception '처리할 수 없는 이의입니다.';end if;
 perform public.trade_event(tid,'appeal_answered','이의 제기에 운영자 답변이 등록되었습니다.');
end $$;
create or replace function public.expected_rental_price(p_trade uuid,p_listed_price integer) returns integer language sql stable set search_path='' as $$
 select case when exists(select 1 from public.rerental_offers where new_transaction=p_trade and listed_price=p_listed_price) then round(p_listed_price*0.8)::integer else p_listed_price end
$$;
create function public.rerental_offer(p_trade uuid,p_action text,p_at timestamptz default null,p_location text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions;l public.book_listings;o public.rerental_offers;s public.trade_settings;tid uuid;
begin
 select * into strict t from public.rental_transactions where id=p_trade for update;
 if t.outcome is distinct from 'owner_no_show' or t.status<>'REFUNDED' or t.university_id is distinct from public.current_university() or auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) then raise exception '재대여 할인을 적용할 수 없습니다.';end if;
 select * into strict l from public.book_listings where id=t.listing_id for update;
 if l.status<>'available' or l.owner_id<>t.owner_id then raise exception '대여 가능 매물을 확인하세요.';end if;
 if p_action='offer' and auth.uid()=t.owner_id then
   if p_at<=now() or (p_at at time zone 'Asia/Seoul')::date>=l.return_due then raise exception '반납 기한 이전의 약속을 선택하세요.';end if;
   insert into public.rerental_offers(transaction_id,scheduled_at,location,listed_price,rental_price) values(t.id,p_at,trim(p_location),l.rental_price,round(l.rental_price*0.8));
   perform public.trade_event(t.id,'discount_offered','소유자가 대여료 20% 할인 재대여를 제안했습니다.');
   return t.id;
 elsif p_action='accept' and auth.uid()=t.borrower_id then
   select * into strict o from public.rerental_offers where transaction_id=t.id;
   if o.new_transaction is not null then return o.new_transaction;end if;
   if o.scheduled_at<=now() or l.rental_price<>o.listed_price then raise exception '할인 제안의 조건이 변경되었습니다.';end if;
   select * into strict s from public.trade_settings;
   insert into public.rental_transactions(listing_id,university_id,owner_id,borrower_id,title,status,rental_price,platform_fee,operating_fee,return_due,allow_buyout,payment_until)
    values(l.id,t.university_id,t.owner_id,t.borrower_id,t.title,'PAYMENT_PENDING',o.rental_price,s.platform_fee,s.operating_fee,l.return_due,l.allow_buyout,least(o.scheduled_at,now()+s.payment_minutes*interval '1 minute')) returning id into tid;
   insert into public.appointment_proposals(transaction_id,version,purpose,proposed_by,scheduled_at,location,accepted_by,accepted_at)
    values(tid,1,'handover',t.owner_id,o.scheduled_at,o.location,t.borrower_id,now());
   update public.rerental_offers set new_transaction=tid,accepted_at=now() where transaction_id=t.id;
   insert into public.chat_rooms(transaction_id) values(tid);
   perform public.trade_event(tid,'accepted','양측이 할인 재대여 조건과 약속에 동의했습니다.');
   return tid;
 end if;
 raise exception '재대여 제안 권한을 확인하세요.';
end $$;
do $$declare fn regprocedure;begin
 foreach fn in array array['public.file_report(uuid,text,text)'::regprocedure,'public.decide_report(uuid,text,text)'::regprocedure,'public.appeal_report(uuid,text)'::regprocedure,'public.reply_appeal(uuid,text)'::regprocedure,'public.rerental_offer(uuid,text,timestamptz,text)'::regprocedure] loop
   execute format('revoke all on function %s from public,anon',fn); execute format('grant execute on function %s to authenticated',fn);
 end loop;
end $$;
