-- Student writes go through authenticated RPCs. Amounts and participants are taken from the listing.
create table public.trade_settings (
  singleton boolean primary key default true check (singleton),
  platform_fee integer not null default 500 check (platform_fee >= 0),
  operating_fee integer not null default 400 check (operating_fee >= 0),
  payment_minutes integer not null default 30 check (payment_minutes between 1 and 1440),
  refund_operating_fee boolean not null default true,
  mock_enabled boolean not null default false
);
insert into public.trade_settings default values;
create table public.rental_transactions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.book_listings,
  university_id uuid not null references public.universities,
  owner_id uuid not null references public.profiles,
  borrower_id uuid not null references public.profiles check (borrower_id <> owner_id),
  title text not null,
  status text not null default 'REQUESTED' check (status in ('REQUESTED','NEGOTIATING','PAYMENT_PENDING','RESERVED','HANDOVER_PENDING','RENTING','RETURN_PENDING','BUYOUT_REQUESTED','BUYOUT_APPROVED','SETTLEMENT_PENDING','COMPLETED','CANCELLED','DISPUTED','REFUNDED')),
  rental_price integer not null check (rental_price >= 0),
  platform_fee integer not null check (platform_fee >= 0),
  operating_fee integer not null check (operating_fee >= 0),
  return_due date not null,
  allow_buyout boolean not null,
  proposal_version integer not null default 1,
  payment_until timestamptz,
  is_mock boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index one_application on public.rental_transactions(listing_id,borrower_id)
  where status not in ('CANCELLED','REFUNDED','COMPLETED');
create index rental_owner on public.rental_transactions(owner_id,updated_at desc);
create index rental_borrower on public.rental_transactions(borrower_id,updated_at desc);
create table public.appointment_proposals (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references public.rental_transactions,
  version integer not null,
  purpose text not null check (purpose in ('handover','return')),
  proposed_by uuid not null references public.profiles,
  scheduled_at timestamptz not null,
  location text not null check (length(location) between 1 and 160),
  accepted_by uuid references public.profiles,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique(transaction_id, version)
);
create table public.transaction_events (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.rental_transactions,
  actor_id uuid references public.profiles, kind text not null, body text not null, created_at timestamptz not null default now()
);
create table public.chat_rooms (
  transaction_id uuid primary key references public.rental_transactions, created_at timestamptz not null default now()
);
create table public.chat_messages (
  id uuid primary key default gen_random_uuid(), transaction_id uuid not null references public.chat_rooms,
  sender_id uuid not null references public.profiles, body text not null check(length(body)<=2000),
  image_path text, created_at timestamptz not null default now()
);
create index chat_order on public.chat_messages(transaction_id,created_at);
create index event_order on public.transaction_events(transaction_id,created_at);
create table public.chat_reads (
  transaction_id uuid references public.chat_rooms, user_id uuid references public.profiles,
  read_at timestamptz not null default now(), primary key(transaction_id,user_id)
);
create function public.can_read_trade(p_trade uuid) returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.rental_transactions t where t.id=p_trade and
  ((auth.uid() in(t.owner_id,t.borrower_id) and public.current_university()=t.university_id) or public.is_admin())) $$;
revoke all on function public.can_read_trade(uuid) from public,anon;
grant execute on function public.can_read_trade(uuid) to authenticated;
do $$
declare tbl text;
begin
  foreach tbl in array array['trade_settings','rental_transactions','appointment_proposals','transaction_events','chat_rooms','chat_messages','chat_reads'] loop
    execute format('alter table public.%I enable row level security',tbl);
    execute format('revoke all on public.%I from public,anon,authenticated',tbl);
    execute format('grant select on public.%I to authenticated',tbl);
    if tbl='trade_settings' then execute 'create policy read_settings on public.trade_settings for select to authenticated using (true)';
    elsif tbl='rental_transactions' then execute 'create policy read_trade on public.rental_transactions for select to authenticated using (public.can_read_trade(id))';
    else execute format('create policy read_trade on public.%I for select to authenticated using (public.can_read_trade(transaction_id))',tbl);
    end if;
  end loop;
end $$;
create function public.trade_event(p_trade uuid,p_kind text,p_body text) returns void language sql security definer set search_path=''
as $$ insert into public.transaction_events(transaction_id,actor_id,kind,body) values(p_trade,auth.uid(),p_kind,p_body);
  update public.rental_transactions set updated_at=now() where id=p_trade $$;
revoke all on function public.trade_event(uuid,text,text) from public,anon,authenticated;
create function public.request_rental(p_listing uuid) returns uuid language plpgsql security definer set search_path=''
as $$
declare l public.book_listings; s public.trade_settings; tid uuid; book_title text;
begin
  select * into l from public.book_listings where id=p_listing for update;
  if not found or l.university_id is distinct from public.current_university() or l.owner_id=auth.uid() or l.status<>'available'
    or l.rental_price is null or l.available_at <= now() or l.return_due < (now() at time zone 'Asia/Seoul')::date then
    raise exception '신청할 수 없는 교재입니다.'; end if;
  select * into s from public.trade_settings;
  select title into book_title from public.books where id=l.book_id;
  select id into tid from public.rental_transactions where listing_id=l.id and borrower_id=auth.uid() and status not in ('CANCELLED','REFUNDED','COMPLETED');
  if found then return tid; end if;
  insert into public.rental_transactions(listing_id,university_id,owner_id,borrower_id,title,rental_price,platform_fee,operating_fee,return_due,allow_buyout)
    values(l.id,l.university_id,l.owner_id,auth.uid(),book_title,l.rental_price,s.platform_fee,s.operating_fee,l.return_due,l.allow_buyout) returning id into tid;
  insert into public.appointment_proposals(transaction_id,version,purpose,proposed_by,scheduled_at,location)
    values(tid,1,'handover',auth.uid(),l.available_at,l.location);
  insert into public.chat_rooms(transaction_id) values(tid);
  perform public.trade_event(tid,'requested','교재 대여를 신청했습니다.');
  return tid;
end $$;
create function public.trade_schedule(p_trade uuid,p_action text,p_version integer,p_at timestamptz default null,p_location text default null)
returns void language plpgsql security definer set search_path=''
as $$
declare t public.rental_transactions; a public.appointment_proposals; purpose text;
begin
  select * into t from public.rental_transactions where id=p_trade for update;
  if not found or auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) or t.university_id is distinct from public.current_university() then raise exception '접근할 수 없습니다.'; end if;
  if t.proposal_version is distinct from p_version then raise exception '일정이 변경되었습니다. 최신 일정을 확인하세요.'; end if;
  select * into strict a from public.appointment_proposals where transaction_id=t.id and version=t.proposal_version;
  if p_action='cancel' and t.status in ('REQUESTED','NEGOTIATING','PAYMENT_PENDING') then
    update public.rental_transactions set status='CANCELLED' where id=t.id;
    perform public.trade_event(t.id,'cancelled','결제 전 거래가 취소되었습니다.');
  elsif p_action='approve' and auth.uid()=t.owner_id and t.status='REQUESTED' then
    update public.rental_transactions set status='NEGOTIATING' where id=t.id;
    perform public.trade_event(t.id,'approved','신청이 승인되었습니다. 인계 일정을 확인하세요.');
  elsif p_action='propose' and t.status in ('NEGOTIATING','PAYMENT_PENDING','RENTING','RETURN_PENDING') then
    purpose:=case when t.status in ('RENTING','RETURN_PENDING') then 'return' else 'handover' end;
    if p_at is null or p_at<=now() or (p_at at time zone 'Asia/Seoul')::date>t.return_due or coalesce(length(trim(p_location)),0) not between 1 and 160 then raise exception '반납 기한 안의 시간과 장소를 입력하세요.'; end if;
    insert into public.appointment_proposals(transaction_id,version,purpose,proposed_by,scheduled_at,location)
      values(t.id,p_version+1,purpose,auth.uid(),p_at,trim(p_location));
    update public.rental_transactions set proposal_version=p_version+1,status=case when purpose='return' then 'RENTING' else 'NEGOTIATING' end,payment_until=null where id=t.id;
    perform public.trade_event(t.id,'proposed','새로운 일정이 제안되었습니다.');
  elsif p_action='accept' and a.proposed_by<>auth.uid() and a.accepted_at is null and a.scheduled_at>now() and
    ((t.status='NEGOTIATING' and a.purpose='handover') or (t.status='RENTING' and a.purpose='return')) then
    update public.appointment_proposals set accepted_by=auth.uid(),accepted_at=now() where id=a.id;
    update public.rental_transactions set status=case a.purpose when 'return' then 'RETURN_PENDING' else 'PAYMENT_PENDING' end,
      payment_until=case when a.purpose='handover' then least(a.scheduled_at,now()+(select payment_minutes from public.trade_settings)*interval '1 minute') end where id=t.id;
    perform public.trade_event(t.id,'accepted','양측이 일정에 동의했습니다.');
  else raise exception '현재 단계에서는 처리할 수 없습니다.'; end if;
end $$;
create function public.send_trade_message(p_trade uuid,p_body text,p_image text default null) returns void language plpgsql security definer set search_path=''
as $$
declare t public.rental_transactions;
begin
  select * into t from public.rental_transactions where id=p_trade for update;
  if not found or auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) or public.current_university() is distinct from t.university_id then raise exception '접근할 수 없습니다.'; end if;
  if length(coalesce(trim(p_body),''))>2000 or (coalesce(trim(p_body),'')='' and p_image is null) then raise exception '메시지를 확인하세요.'; end if;
  if p_image is not null and (split_part(p_image,'/',1)<>p_trade::text or split_part(p_image,'/',2)<>auth.uid()::text or not exists
    (select 1 from storage.objects where bucket_id='trade-media' and name=p_image)) then raise exception '첨부를 확인하세요.'; end if;
  if (select count(*) from public.chat_messages where transaction_id=t.id and sender_id=auth.uid() and created_at>now()-interval '1 minute')>=30 then raise exception '잠시 후 다시 보내주세요.'; end if;
  insert into public.chat_messages(transaction_id,sender_id,body,image_path) values(t.id,auth.uid(),coalesce(trim(p_body),''),p_image);
end $$;
create function public.read_trade_chat(p_trade uuid) returns void language sql security definer set search_path=''
as $$ insert into public.chat_reads(transaction_id,user_id) select id,auth.uid() from public.rental_transactions
   where id=p_trade and auth.uid() in(owner_id,borrower_id) and public.current_university()=university_id
   on conflict(transaction_id,user_id) do update set read_at=now() $$;
do $$
declare fn regprocedure;
begin
  foreach fn in array array['public.request_rental(uuid)'::regprocedure,'public.trade_schedule(uuid,text,integer,timestamptz,text)'::regprocedure,'public.send_trade_message(uuid,text,text)'::regprocedure,'public.read_trade_chat(uuid)'::regprocedure] loop
    execute format('revoke all on function %s from public,anon',fn);
    execute format('grant execute on function %s to authenticated',fn);
  end loop;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('trade-media','trade-media',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy trade_media_read on storage.objects for select to authenticated using (
  bucket_id='trade-media' and exists(select 1 from public.rental_transactions t where t.id::text=split_part(name,'/',1)));
create policy trade_media_insert on storage.objects for insert to authenticated with check (
  bucket_id='trade-media' and split_part(name,'/',2)=auth.uid()::text and exists
  (select 1 from public.rental_transactions t where t.id::text=split_part(name,'/',1) and auth.uid() in(t.owner_id,t.borrower_id)));
alter publication supabase_realtime add table public.chat_messages,public.transaction_events,public.rental_transactions;
