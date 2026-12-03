alter table public.profiles add column closed_at timestamptz;
alter table public.rental_transactions add column reference_at_request integer check(reference_at_request>=0);
update public.rental_transactions t set reference_at_request=l.reference_price
from public.book_listings l where t.listing_id=l.id;
create function public.lock_trade_accounts() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform id from public.profiles where id in(new.owner_id,new.borrower_id) order by id for share;
 if exists(select 1 from public.profiles where id in(new.owner_id,new.borrower_id) and closed_at is not null)
 then raise exception '탈퇴한 회원과의 거래는 신청할 수 없습니다.'; end if;
 select reference_price into strict new.reference_at_request from public.book_listings where id=new.listing_id;
 return new;
end $$;
revoke all on function public.lock_trade_accounts() from public,anon,authenticated;
create trigger check_participants before insert on public.rental_transactions for each row execute function public.lock_trade_accounts();

create function public.account_open() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles where id=auth.uid() and closed_at is null)
$$;
revoke all on function public.account_open() from public,anon;
grant execute on function public.account_open() to authenticated;
-- Access tokens issued before closure can persist briefly. Apply the account status on every RLS table read/write.
do $$ declare tbl text; begin
 for tbl in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and c.relkind='r' and c.relrowsecurity loop
   execute format('create policy open_member_account on public.%I as restrictive for all to authenticated using(public.account_open()) with check(public.account_open())',tbl);
 end loop;
end $$;
create policy open_member_storage on storage.objects as restrictive for all to authenticated
using(bucket_id not in ('book-photos','trade-media','campus-ads') or public.account_open())
with check(bucket_id not in ('book-photos','trade-media','campus-ads') or public.account_open());
create function public.guard_account_write() returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid;
begin
 if tg_table_name='book_listings' then actor:=new.owner_id; else actor:=new.user_id; end if;
 perform 1 from public.profiles where id=actor and closed_at is null for share;
 if not found then raise exception '탈퇴한 계정입니다.'; end if;
 return new;
end $$;
revoke all on function public.guard_account_write() from public,anon,authenticated;
create trigger only_open_listing_owner before insert on public.book_listings for each row execute function public.guard_account_write();
create trigger only_open_ticket_creator before insert on public.support_requests for each row execute function public.guard_account_write();
create function public.edit_profile(p_nickname text,p_department text) returns void language plpgsql security definer set search_path='' as $$
begin
 if coalesce(length(trim(p_nickname)),0) not between 1 and 32 or coalesce(length(trim(p_department)),0) not between 1 and 80 then
 raise exception '닉네임과 학과를 확인해 주세요.'; end if;
 update public.profiles set nickname=trim(p_nickname),department=trim(p_department) where id=auth.uid() and closed_at is null;
 if not found then raise exception '로그인 상태를 확인해 주세요.'; end if;
end $$;
create function public.closure_blocker(target uuid) returns text language sql stable security definer set search_path='' as $$
 select case
 when exists(select 1 from public.user_roles where user_id=target and role='admin') then '관리 권한을 먼저 이관해 주세요.'
 when exists(select 1 from public.rental_transactions where target in(owner_id,borrower_id) and status not in ('COMPLETED','CANCELLED','REFUNDED')) then '진행 중인 거래와 정산을 마친 뒤 탈퇴할 수 있습니다.'
 when exists(select 1 from public.appeals a join public.rental_transactions t on t.id=a.transaction_id where target in(t.owner_id,t.borrower_id) and a.replied_at is null) then '이의 제기 처리가 끝난 뒤 탈퇴할 수 있습니다.'
 else null end
$$;
revoke all on function public.closure_blocker(uuid) from public,anon,authenticated;
create function public.my_closure_blocker() returns text language sql stable security definer set search_path='' as $$select public.closure_blocker(auth.uid())$$;
revoke all on function public.my_closure_blocker(),public.edit_profile(text,text) from public,anon;
grant execute on function public.my_closure_blocker(),public.edit_profile(text,text) to authenticated;
-- GoTrue's Admin API soft-deletes credentials in its own transaction. If a trade is active the transaction rolls back.
create function public.archive_closed_student() returns trigger language plpgsql security definer set search_path='' as $$
declare reason text;
begin
 if (to_jsonb(new)->>'deleted_at') is null or (to_jsonb(old)->>'deleted_at') is not null then return new; end if;
 perform 1 from public.profiles where id=new.id for update;
 reason:=public.closure_blocker(new.id); if reason is not null then raise exception '%',reason; end if;
 update public.profiles set closed_at=now(),nickname='탈퇴한 학생',department='',university_id=null,terms_accepted_at=null where id=new.id;
 update public.book_listings set status='hidden',notes='' where owner_id=new.id;
 delete from public.school_verifications where user_id=new.id;delete from public.user_roles where user_id=new.id;
 delete from public.favorites where user_id=new.id;delete from public.push_subscriptions where user_id=new.id;
 delete from public.notification_preferences where user_id=new.id;delete from public.notifications where user_id=new.id;
 delete from public.support_requests where user_id=new.id;
 return new;
end $$;
revoke all on function public.archive_closed_student() from public,anon,authenticated;
create trigger archive_student_after_auth_change after update on auth.users for each row execute function public.archive_closed_student();

create function public.my_finances() returns table(mock boolean,savings bigint,rental_earnings bigint,awaiting bigint,paid bigint)
language sql stable security invoker set search_path='' as $$
 select modes.mock,
 coalesce((select sum(greatest(0,t.reference_at_request-(t.rental_price+t.platform_fee+t.operating_fee)))
 from public.rental_transactions t where t.borrower_id=auth.uid() and t.is_mock=modes.mock and t.outcome='returned' and t.status='COMPLETED'),0)::bigint,
 coalesce((select sum(t.rental_price) from public.rental_transactions t where t.owner_id=auth.uid() and t.is_mock=modes.mock and t.outcome in ('returned','bought_out') and t.status='COMPLETED'),0)::bigint,
 coalesce((select sum(s.amount) from public.settlements s join public.rental_transactions t on t.id=s.transaction_id where s.owner_id=auth.uid() and t.is_mock=modes.mock and s.status='pending'),0)::bigint,
 coalesce((select sum(s.amount) from public.settlements s join public.rental_transactions t on t.id=s.transaction_id where s.owner_id=auth.uid() and t.is_mock=modes.mock and s.status='paid'),0)::bigint
 from (values(false),(true)) modes(mock)
$$;
revoke all on function public.my_finances() from public,anon; grant execute on function public.my_finances() to authenticated;
