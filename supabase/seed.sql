-- Installed by the local seed step. None of these fixtures run during db push.
create or replace function public.prepare_local_demo() returns void language plpgsql security definer set search_path='' as $$
begin
 insert into public.universities(id,name) values('00000000-0000-4000-8000-000000000002','테스트대학교') on conflict(id) do nothing;
 insert into public.university_domains(domain,university_id)
 values('booksai.test','00000000-0000-4000-8000-000000000001'),('other-booksai.test','00000000-0000-4000-8000-000000000002') on conflict(domain) do nothing;
 update public.trade_settings set mock_enabled=true where singleton;
end $$;
revoke all on function public.prepare_local_demo() from public,anon,authenticated;
grant execute on function public.prepare_local_demo() to service_role;

create or replace function public.load_local_books() returns void language plpgsql security definer set search_path='' as $$
declare
 owner_student uuid; borrower_student uuid; admin_user uuid;
 school constant uuid:='00000000-0000-4000-8000-000000000001';
 subjects text[]:=array['경제학','일반생물학','자료구조','현대디자인','대학 글쓰기','미분적분학','교육심리학','건강과 간호'];
 departments text[]:=array['경영학과','생명과학과','컴퓨터공학부','아트앤디자인학과','자유전공학부','수학과','상담심리학과','간호학과'];
 owners text[]:=array['김가람','이하늘','박나래','한지수','서도윤','정예린','송다온','윤서현'];
 n int; b int; idx int; edition int; base text; isbn text; checksum int; ref_price int;
 title text; book_id uuid; listing_id uuid; trade_id uuid; pay_id uuid; due date; meetup timestamptz; trade_state text;
begin
 perform pg_advisory_xact_lock(hashtextextended('booksai local demo',0));
 select id into strict owner_student from auth.users where email='owner@booksai.test' and raw_app_meta_data->>'booksai_fixture'='1';
 select id into strict borrower_student from auth.users where email='borrower@booksai.test' and raw_app_meta_data->>'booksai_fixture'='1';
 select id into strict admin_user from auth.users where email='admin@booksai.test' and raw_app_meta_data->>'booksai_fixture'='1';
 insert into public.user_roles(user_id,role) values(admin_user,'admin') on conflict do nothing;
 for n in 1..36 loop
  b:=case when n<=32 then n else n-32 end;
  idx:=(b-1)%8+1;edition:=(b-1)/8+1;title:=subjects[idx]||'의 이해';
  base:='979999'||lpad(b::text,6,'0');
  select (10-sum(substr(base,i,1)::int*case when i%2=0 then 3 else 1 end)%10)%10 into checksum from generate_series(1,12)i;
  isbn:=base||checksum;ref_price:=18000+idx*2000;
  book_id:=('10000000-0000-4000-8000-'||lpad(b::text,12,'0'))::uuid;
  listing_id:=('20000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
  insert into public.books(id,isbn,title,author,publisher,edition)
   values(book_id,isbn,title,owners[idx],'책사이 가상출판',edition||'판') on conflict(id) do nothing;
  insert into public.book_price_samples(book_id,source,source_ref,observed_on,price_type,price)
   select book_id,'로컬 가상 표본','demo-'||i,current_date-i,'sold',ref_price+(i-3)*500 from generate_series(1,5)i on conflict do nothing;
  due:=(now() at time zone 'Asia/Seoul')::date+case when n=36 then 7 else 90 end;
  meetup:=case when n=36 then now()-interval '3 days' else now()+ make_interval(days=>1+(n%5)) end;
  insert into public.book_listings(id,university_id,book_id,owner_id,status,reference_price,rental_price,price_basis,available_at,return_due,location,allow_buyout,condition,course,department,created_at,notes)
   values(listing_id,school,book_id,owner_student,case n when 35 then 'reserved' when 36 then 'rented' else 'available' end,
   ref_price,ref_price/2,jsonb_build_object('type','sold','count',5,'reference',ref_price,'source','로컬 가상 표본'),meetup,due,
   case when n%2=0 then '학생회관' else '중앙도서관 앞' end,true,(array['new','good','used'])[1+(n%3)],subjects[idx],departments[idx],now()-make_interval(days=>1+n/8,mins=>n),
   case when n%2=0 then '가상 테스트 교재 · 연필 밑줄이 있습니다.' else '가상 테스트 교재 · 깨끗하게 보관했습니다.' end) on conflict(id) do nothing;
  insert into public.book_images(listing_id,path) values(listing_id,owner_student||'/'||listing_id||'.png') on conflict(path) do nothing;
  if n>=33 then
   trade_id:=('30000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid;
   trade_state:=(array['REQUESTED','PAYMENT_PENDING','RESERVED','RENTING'])[n-32];
   insert into public.rental_transactions(id,listing_id,university_id,owner_id,borrower_id,title,status,rental_price,platform_fee,operating_fee,return_due,allow_buyout,payment_until)
    values(trade_id,listing_id,school,owner_student,borrower_student,title,trade_state,ref_price/2,500,400,due,true,case when n=34 then now()+interval '30 minutes' end)
    on conflict(id) do nothing;
   if found then
    insert into public.chat_rooms(transaction_id) values(trade_id);
    insert into public.appointment_proposals(transaction_id,version,purpose,proposed_by,scheduled_at,location,accepted_by,accepted_at)
    values(trade_id,1,'handover',borrower_student,meetup,'학생회관',case when n>33 then owner_student end,case when n>33 then now()-interval '4 days' end);
    if n>=35 then
     insert into public.payments(transaction_id,request_key,purpose,status,amount) values(trade_id,gen_random_uuid(),'rental','success',ref_price/2+900) returning id into pay_id;
     insert into public.payment_events(transaction_id,payment_id,provider_event_id,status) values(trade_id,pay_id,gen_random_uuid(),'success');
    end if;
    if n=36 then
     insert into public.handover_confirmations(transaction_id,user_id,proposal_version,created_at) values(trade_id,owner_student,1,meetup),(trade_id,borrower_student,1,meetup);
    end if;
    perform public.trade_event(trade_id,'demo','로컬 시연용 거래를 생성했습니다.');
   end if;
  end if;
 end loop;
end $$;
revoke all on function public.load_local_books() from public,anon,authenticated;
grant execute on function public.load_local_books() to service_role;
