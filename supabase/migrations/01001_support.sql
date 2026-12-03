-- Requests remain available to operations until pending trades, evidence and retention obligations are reviewed.
create table public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles,
  kind text not null check(kind in ('support','withdrawal')),
  body text not null check(char_length(trim(body)) between 1 and 2000),
  answer text check(char_length(answer)<=2000),
  created_at timestamptz not null default now(), answered_at timestamptz
);
create index support_inbox on public.support_requests(user_id,created_at desc);
create unique index support_open_withdrawal on public.support_requests(user_id) where kind='withdrawal' and answered_at is null;
alter table public.support_requests enable row level security;
revoke all on public.support_requests from anon,authenticated;
grant select on public.support_requests to authenticated;
create policy read_support on public.support_requests for select to authenticated using(user_id=auth.uid() or public.is_admin());
create function public.submit_support(p_kind text,p_body text) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception '로그인이 필요합니다.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,1));
 if exists(select 1 from public.support_requests where user_id=auth.uid() and created_at>now()-interval '30 seconds') then raise exception '잠시 후 다시 요청해 주세요.'; end if;
 insert into public.support_requests(user_id,kind,body) values(auth.uid(),p_kind,trim(p_body));
end $$;
create function public.answer_support(p_id uuid,p_answer text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_admin() or nullif(trim(p_answer),'') is null then raise exception '답변을 처리할 수 없습니다.'; end if;
 update public.support_requests set answer=trim(p_answer),answered_at=now() where id=p_id and answered_at is null;
 if not found then raise exception '이미 처리했거나 없는 요청입니다.'; end if;
end $$;
revoke all on function public.submit_support(text,text),public.answer_support(uuid,text) from public,anon;
grant execute on function public.submit_support(text,text),public.answer_support(uuid,text) to authenticated;
