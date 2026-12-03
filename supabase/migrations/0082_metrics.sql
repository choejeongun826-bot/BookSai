create function public.admin_dashboard() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare metrics jsonb;
begin
 if not public.is_admin() then raise exception '관리자 권한이 필요합니다'; end if;
 select jsonb_build_object(
 'members',(select count(*) from public.profiles),'verified',(select count(*) from public.school_verifications),
 'schools',(select coalesce(jsonb_agg(s),'[]'::jsonb) from (
   select u.name,count(p.id) as members from public.universities u left join public.profiles p on p.university_id=u.id group by u.id,u.name order by u.name) s),
 'listings',(select count(*) from public.book_listings),
 'advertising',(select coalesce(sum(fee),0) from public.advertisements where active and starts_on <= (now() at time zone 'Asia/Seoul')::date),
 'trades',(select jsonb_agg(stats) from (
   select mode.mock, count(t.id) as requests, count(t.id) filter(where t.status in ('RENTING','RETURN_PENDING','BUYOUT_REQUESTED','BUYOUT_APPROVED')) as ongoing,
   count(t.id) filter(where t.return_due < (now() at time zone 'Asia/Seoul')::date and t.status in ('RENTING','RETURN_PENDING','BUYOUT_REQUESTED','BUYOUT_APPROVED')) as late,
   count(t.id) filter(where t.outcome in ('returned','bought_out')) as completed,
   count(t.id) filter(where t.outcome='returned' and t.return_due <= (now() at time zone 'Asia/Seoul')::date and (select max(c.created_at) at time zone 'Asia/Seoul' from public.return_confirmations c where c.transaction_id=t.id)::date <= t.return_due) as returned,
   count(t.id) filter(where t.outcome is distinct from 'bought_out' and handed.total=2 and t.return_due <= (now() at time zone 'Asia/Seoul')::date) as return_base,
   count(t.id) filter(where handed.total=2 and paid.success) as handed_over,
   count(t.id) filter(where paid.success) as paid,
   count(distinct t.listing_id) filter(where handed.total=2 and paid.success) as traded_listings,
   coalesce((select sum(p.amount) from public.payments p join public.rental_transactions x on x.id=p.transaction_id where x.is_mock=mode.mock and p.status='success'),0) as gross,
   coalesce((select sum(r.amount) from public.refunds r join public.rental_transactions x on x.id=r.transaction_id where x.is_mock=mode.mock),0) as refunds,
   coalesce((select sum(x.platform_fee) from public.payments p join public.rental_transactions x on x.id=p.transaction_id where x.is_mock=mode.mock and p.status='success' and p.purpose='rental'),0)-
   coalesce((select sum(r.platform_amount) from public.refunds r join public.rental_transactions x on x.id=r.transaction_id where x.is_mock=mode.mock),0) as fees,
   coalesce((select sum(x.operating_fee) from public.payments p join public.rental_transactions x on x.id=p.transaction_id where x.is_mock=mode.mock and p.status='success' and p.purpose='rental'),0)-
   coalesce((select sum(r.operating_amount) from public.refunds r join public.rental_transactions x on x.id=r.transaction_id where x.is_mock=mode.mock),0) as costs,
   coalesce((select sum(s.amount) from public.settlements s join public.rental_transactions x on x.id=s.transaction_id where x.is_mock=mode.mock and s.status='pending'),0) as pending,
   coalesce((select sum(s.amount) from public.settlements s join public.rental_transactions x on x.id=s.transaction_id where x.is_mock=mode.mock and s.status='paid'),0) as settled
   from (values (false),(true)) mode(mock) left join public.rental_transactions t on t.is_mock=mode.mock
   cross join lateral (select count(*) total from public.handover_confirmations c where c.transaction_id=t.id) handed
   cross join lateral (select exists(select from public.payments p where p.transaction_id=t.id and p.purpose='rental' and p.status='success') success) paid
   group by mode.mock order by mode.mock
 ) stats)) into metrics;
 return metrics;
end $$;
revoke all on function public.admin_dashboard() from public,anon;
grant execute on function public.admin_dashboard() to authenticated;

create function public.audit_trade_admin_change() returns trigger language plpgsql security definer set search_path='' as $$
declare previous jsonb; updated jsonb:=to_jsonb(new);
begin
 if public.is_admin() then
   if tg_op='UPDATE' then previous:=to_jsonb(old); end if;
   insert into public.admin_audit_logs(actor_id,action,subject,reason,before_data,after_data)
   values(auth.uid(),tg_table_name||' '||tg_op,coalesce(updated->>'id',updated->>'transaction_id',updated->>'singleton'),
   coalesce(nullif(current_setting('booksai.admin_reason',true),''),nullif(updated->>'decision',''),nullif(updated->>'reply',''),tg_table_name||' 상태 처리'),previous,updated);
 end if;
 return new;
end $$;
revoke all on function public.audit_trade_admin_change() from public,anon,authenticated;
do $$declare rel text; begin
 foreach rel in array array['settlements','refunds','reports','appeals','trade_settings','penalties'] loop
 execute format('create trigger audit_staff_change after insert or update on public.%I for each row execute function public.audit_trade_admin_change()',rel);
 end loop;
end $$;
