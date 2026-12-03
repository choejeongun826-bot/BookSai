-- An overdue book still needs a mutually agreed return. Preserve the original deadline for reporting.
alter function public.trade_schedule(uuid,text,integer,timestamptz,text) rename to apply_on_time_schedule;
revoke all on function public.apply_on_time_schedule(uuid,text,integer,timestamptz,text) from authenticated,anon,public;
create function public.trade_schedule(p_trade uuid,p_action text,p_version integer,p_at timestamptz default null,p_location text default null)
returns void language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions;
begin
 select * into t from public.rental_transactions where id=p_trade for update;
 if p_action='propose' and t.status in ('RENTING','RETURN_PENDING') and t.return_due<(now() at time zone 'Asia/Seoul')::date then
   if auth.uid() is null or auth.uid() not in(t.owner_id,t.borrower_id) or t.university_id is distinct from public.current_university() then raise exception '접근할 수 없습니다.';end if;
   if p_version is distinct from t.proposal_version then raise exception '최신 일정을 확인하세요.';end if;
   if p_at is null or p_at<=now() or coalesce(length(trim(p_location)),0) not between 1 and 160 then raise exception '앞으로의 시간과 교내 장소를 선택하세요.';end if;
   insert into public.appointment_proposals(transaction_id,version,purpose,proposed_by,scheduled_at,location)
    values(t.id,p_version+1,'return',auth.uid(),p_at,trim(p_location));
   update public.rental_transactions set proposal_version=p_version+1,status='RENTING' where id=t.id;
   perform public.trade_event(t.id,'proposed','기한이 지난 교재의 새 반납 일정이 제안되었습니다.');
 else
   perform public.apply_on_time_schedule(p_trade,p_action,p_version,p_at,p_location);
 end if;
end $$;
create function public.trade_party_names(p_trade uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('owner',o.nickname,'borrower',b.nickname) from public.rental_transactions t
 join public.profiles o on o.id=t.owner_id join public.profiles b on b.id=t.borrower_id
 where t.id=p_trade and public.can_read_trade(t.id)
$$;
revoke all on function public.trade_schedule(uuid,text,integer,timestamptz,text),public.trade_party_names(uuid) from public,anon;
grant execute on function public.trade_schedule(uuid,text,integer,timestamptz,text),public.trade_party_names(uuid) to authenticated;
