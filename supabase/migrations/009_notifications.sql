create table public.notification_preferences (
 user_id uuid primary key references public.profiles on delete cascade,
 chat boolean not null default true, reminders boolean not null default true
);
create table public.notifications (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references public.profiles on delete cascade,
 transaction_id uuid not null references public.rental_transactions, event_key text not null, category text not null,
 body text not null, created_at timestamptz not null default now(), read_at timestamptz, unique(user_id,event_key)
);
create index notification_inbox on public.notifications(user_id,created_at desc);
alter table public.notification_preferences enable row level security;
alter table public.notifications enable row level security;
revoke all on public.notification_preferences,public.notifications from public,anon,authenticated;
grant select on public.notifications,public.notification_preferences to authenticated;
grant insert,update on public.notification_preferences to authenticated;
create policy read_own_notifications on public.notifications for select to authenticated using(user_id=auth.uid());
create policy own_preferences on public.notification_preferences for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
create function public.read_notification(p_id uuid) returns void language sql security definer set search_path='' as $$
 update public.notifications set read_at=now() where (p_id is null or id=p_id) and user_id=auth.uid() and read_at is null
$$;
revoke all on function public.read_notification(uuid) from public,anon;
grant execute on function public.read_notification(uuid) to authenticated;

create function public.notify_trade_members() returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid; category text; body text;
begin
 if tg_table_name='chat_messages' then actor:=new.sender_id;category:='chat';body:='새 채팅 메시지가 도착했습니다.';
 else actor:=new.actor_id;category:=new.kind;body:=new.body; end if;
 insert into public.notifications(user_id,transaction_id,event_key,category,body)
 select m.id,t.id,tg_table_name||':'||new.id::text,category,body
 from public.rental_transactions t cross join lateral(values(t.owner_id),(t.borrower_id)) m(id)
 left join public.notification_preferences prefs on prefs.user_id=m.id
 where t.id=new.transaction_id and (m.id is distinct from actor or category in ('settled','payment_success'))
 and (category<>'chat' or coalesce(prefs.chat,true)) on conflict do nothing;
 return new;
end $$;
revoke all on function public.notify_trade_members() from public,anon,authenticated;
create trigger trade_alert after insert on public.transaction_events for each row execute function public.notify_trade_members();
create trigger chat_alert after insert on public.chat_messages for each row execute function public.notify_trade_members();
create function public.generate_reminders() returns integer language plpgsql security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Seoul')::date; inserted int; count_handover int;
begin
 insert into public.notifications(user_id,transaction_id,event_key,category,body)
 select m.id,t.id,'due:'||t.id||':'||t.return_due||':'||(t.return_due-today),'return_due',
 t.title||case t.return_due-today when 0 then ' · 오늘이 반납일입니다.' else ' · 반납까지 '||(t.return_due-today)||'일 남았습니다.' end
 from public.rental_transactions t cross join lateral (values(t.owner_id),(t.borrower_id)) m(id)
 left join public.notification_preferences p on p.user_id=m.id
 where t.status in ('RENTING','RETURN_PENDING','BUYOUT_REQUESTED','BUYOUT_APPROVED') and t.return_due-today in (7,1,0) and coalesce(p.reminders,true)
 on conflict do nothing;
 get diagnostics inserted=row_count;
 insert into public.notifications(user_id,transaction_id,event_key,category,body)
 select m.id,t.id,'handover:'||t.id||':'||a.version,'handover_due',t.title||' · 오늘 교내 인계 일정이 있습니다.'
 from public.rental_transactions t join public.appointment_proposals a on a.transaction_id=t.id and a.version=t.proposal_version
 cross join lateral (values(t.owner_id),(t.borrower_id)) m(id)
 left join public.notification_preferences p on p.user_id=m.id
 where t.status='RESERVED' and a.purpose='handover' and a.accepted_at is not null and (a.scheduled_at at time zone 'Asia/Seoul')::date=today and coalesce(p.reminders,true)
 on conflict do nothing;
 get diagnostics count_handover=row_count;
 return count_handover+inserted;
end $$;
revoke all on function public.generate_reminders() from public,anon,authenticated;
grant execute on function public.generate_reminders() to service_role;
alter publication supabase_realtime add table public.notifications;

create table public.push_subscriptions(
 id uuid primary key default gen_random_uuid(),user_id uuid not null references public.profiles on delete cascade,
 endpoint text not null unique check(length(endpoint)<=2000 and endpoint ~ '^https://(fcm[.]googleapis[.]com|([a-z0-9-]+[.])*push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*notify[.]windows[.]com|([a-z0-9-]+[.])*push[.]apple[.]com)/'),
 auth_key text not null check(auth_key ~ '^[A-Za-z0-9_-]{22}={0,2}$'),
 p256dh text not null check(p256dh ~ '^[A-Za-z0-9_-]{87}=?$'),created_at timestamptz not null default now()
);
create index push_owner on public.push_subscriptions(user_id);
create table public.push_deliveries(
 notification_id uuid references public.notifications on delete cascade,subscription_id uuid references public.push_subscriptions on delete cascade,
 attempts int not null default 0, available_at timestamptz not null default now(), primary key(notification_id,subscription_id)
);
alter table public.push_subscriptions enable row level security;
alter table public.push_deliveries enable row level security;
revoke all on public.push_subscriptions,public.push_deliveries from public,anon,authenticated;
grant select,delete on public.push_deliveries,public.push_subscriptions to service_role;
create function public.configure_push(p_endpoint text,p_auth text default null,p_key text default null) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception '로그인이 필요합니다'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,2));
 if p_auth is null then delete from public.push_subscriptions where user_id=auth.uid() and endpoint=p_endpoint; return; end if;
 if exists(select from public.push_subscriptions where endpoint=p_endpoint and user_id<>auth.uid()) then raise exception '다른 계정에서 이미 사용하는 기기입니다'; end if;
 if (select count(*) from public.push_subscriptions where user_id=auth.uid() and endpoint<>p_endpoint)>=5 then raise exception '기기 등록 한도에 도달했습니다'; end if;
 insert into public.push_subscriptions(user_id,endpoint,auth_key,p256dh) values(auth.uid(),p_endpoint,p_auth,p_key)
 on conflict(endpoint) do update set auth_key=excluded.auth_key,p256dh=excluded.p256dh where push_subscriptions.user_id=auth.uid();
end $$;
create function public.enqueue_push() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.push_deliveries(notification_id,subscription_id)
 select new.id,s.id from public.push_subscriptions s where s.user_id=new.user_id on conflict do nothing;
 return new;
end
$$;
create trigger notification_push after insert on public.notifications for each row execute function public.enqueue_push();
create function public.claim_push_batch() returns table(notification_id uuid,subscription_id uuid,endpoint text,auth_key text,p256dh text)
language sql security definer set search_path='' as $$
 with batch as (
 select d.notification_id,d.subscription_id from public.push_deliveries d join public.notifications n on n.id=d.notification_id
 where n.read_at is null and n.created_at>now()-interval '3 days' and d.available_at<=now() and d.attempts<5
 order by d.available_at limit 60 for update of d skip locked
 ), claimed as (
 update public.push_deliveries d set attempts=d.attempts+1,available_at=now()+interval '5 minutes' from batch b
 where d.notification_id=b.notification_id and d.subscription_id=b.subscription_id returning d.notification_id,d.subscription_id)
 select c.notification_id,c.subscription_id,s.endpoint,s.auth_key,s.p256dh from claimed c join public.push_subscriptions s on s.id=c.subscription_id
$$;
revoke all on function public.enqueue_push(),public.configure_push(text,text,text),public.claim_push_batch() from public,anon,authenticated;
grant execute on function public.configure_push(text,text,text) to authenticated;
grant execute on function public.claim_push_batch() to service_role;
