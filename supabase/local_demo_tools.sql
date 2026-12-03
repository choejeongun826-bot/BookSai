-- Local-only seed, never a production migration. Exercise regular payment and transaction RPCs.
create or replace function public.act_as_local_fixture(p_id uuid) returns void language plpgsql set search_path='' as $$
begin
 if not exists(select 1 from auth.users where id=p_id and raw_app_meta_data->>'booksai_fixture'='1') then raise exception '시연 계정만 사용할 수 있습니다'; end if;
 perform set_config('request.jwt.claim.sub',p_id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',p_id,'role','authenticated')::text,true);
end $$;
revoke all on function public.act_as_local_fixture(uuid) from public,anon,authenticated,service_role;
create or replace function public.run_local_scenario(p_trade uuid,p_action text) returns void language plpgsql security definer set search_path='' as $$
declare t public.rental_transactions; staff uuid:=auth.uid(); old_sub text:=current_setting('request.jwt.claim.sub',true);old_claims text:=current_setting('request.jwt.claims',true);
 next_version int; amount integer:=1000; mocked_id uuid; scheduled timestamptz:=now()+interval '10 minutes'; spot text;
begin
 if not public.is_admin() or not exists(select from auth.users where id=staff and raw_app_meta_data->>'booksai_fixture'='1')
 or not (select mock_enabled from public.trade_settings) then raise exception '시연 관리자만 사용할 수 있습니다'; end if;
 select * into strict t from public.rental_transactions where id=p_trade and is_mock for update;
 if (select count(*) from auth.users where id in(t.owner_id,t.borrower_id) and raw_app_meta_data->>'booksai_fixture'='1')<>2 then raise exception '양측 가상 계정 거래만 선택하세요'; end if;
 select location into spot from public.appointment_proposals where transaction_id=t.id and version=t.proposal_version;
 if p_action in ('pay_ok','pay_fail') then
   perform public.act_as_local_fixture(t.borrower_id);
   perform public.mock_trade_payment(t.id,'rental',case when p_action='pay_ok' then 'success' else 'failed' end,gen_random_uuid());
 elsif p_action='handover' then
   perform public.act_as_local_fixture(t.owner_id);perform public.confirm_trade(t.id,'handover',t.proposal_version);
   perform public.act_as_local_fixture(t.borrower_id);perform public.confirm_trade(t.id,'handover',t.proposal_version);
 elsif p_action in ('d7','d1','d0') and t.status in ('RENTING','RETURN_PENDING') then
   update public.rental_transactions set return_due=(now() at time zone 'Asia/Seoul')::date+case p_action when 'd7' then 7 when 'd1' then 1 else 0 end where id=t.id;
   perform public.generate_reminders();
 elsif p_action='no_show' and t.status='RESERVED' then
   update public.appointment_proposals set scheduled_at=now()-interval '8 minutes' where transaction_id=t.id and version=t.proposal_version;
   perform public.act_as_local_fixture(t.owner_id);
   mocked_id:=public.file_report(t.id,'handover_no_show','시연 · 대여자가 나타나지 않았습니다.');
   perform public.act_as_local_fixture(staff);
   perform public.decide_report(mocked_id,'borrower_no_show','시연용 양측 기록 검토 및 부분 환불');
 elsif p_action='return' and t.status in ('RENTING','RETURN_PENDING') then
   next_version:=t.proposal_version;
   if t.status='RENTING' then
    perform public.act_as_local_fixture(t.borrower_id);perform public.trade_schedule(t.id,'propose',next_version,scheduled,spot);
    next_version:=next_version+1;
    perform public.act_as_local_fixture(t.owner_id);perform public.trade_schedule(t.id,'accept',next_version);
   end if;
   perform public.act_as_local_fixture(t.owner_id);perform public.confirm_trade(t.id,'return',next_version);
   perform public.act_as_local_fixture(t.borrower_id);perform public.confirm_trade(t.id,'return',next_version);
 elsif p_action='buyout' and t.status in ('RENTING','RETURN_PENDING') then
   perform public.act_as_local_fixture(t.borrower_id);perform public.trade_buyout(t.id,'request',amount,'시연 · 합의 추가금 1,000원');
   perform public.act_as_local_fixture(t.owner_id);perform public.trade_buyout(t.id,'approve');
   perform public.act_as_local_fixture(t.borrower_id);perform public.mock_trade_payment(t.id,'buyout','success',gen_random_uuid());
 elsif p_action='settle' then perform public.settle_mock_trade(t.id);
 else raise exception '선택한 상태에서 실행할 수 없는 시나리오입니다'; end if;
 perform set_config('request.jwt.claim.sub',coalesce(old_sub,''),true);
 perform set_config('request.jwt.claims',coalesce(old_claims,''),true);
 insert into public.admin_audit_logs(actor_id,action,subject,reason,before_data,after_data)
  select staff,'시연 모드',t.id::text,p_action,to_jsonb(t),to_jsonb(r) from public.rental_transactions r where r.id=t.id;
end $$;
revoke all on function public.run_local_scenario(uuid,text) from public,anon;
grant execute on function public.run_local_scenario(uuid,text) to authenticated;
