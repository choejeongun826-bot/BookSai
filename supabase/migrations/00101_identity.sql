create table public.universities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check(length(name) between 1 and 100),
  created_at timestamptz not null default now()
);
create table public.university_domains (
  domain text primary key check(domain = lower(domain) and domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  university_id uuid not null references public.universities,
  created_at timestamptz not null default now()
);
create table public.departments (
  id uuid primary key default gen_random_uuid(), university_id uuid not null references public.universities,
  name text not null, unique(university_id,name)
);
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  university_id uuid references public.universities,
  nickname text not null check(length(nickname) between 1 and 32),
  department text not null default '' check(length(department)<=80),
  terms_accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index profiles_campus on public.profiles(university_id);
create table public.school_verifications (
  user_id uuid primary key references public.profiles on delete cascade,
  university_id uuid not null references public.universities,
  method text not null check(method in ('email','manual')),
  verified_at timestamptz not null default now()
);
create table public.user_roles (
  user_id uuid not null references public.profiles on delete cascade,
  role text not null check(role in ('admin','student')), primary key(user_id,role)
);
create function public.is_admin() returns boolean language sql stable security definer
set search_path='' as $$ select exists(select 1 from public.user_roles where user_id=(select auth.uid()) and role='admin') $$;
create function public.current_university() returns uuid language sql stable security definer set search_path='' as $$
  select v.university_id from public.school_verifications v
  join public.profiles p on p.id=v.user_id and p.terms_accepted_at is not null
  join auth.users u on u.id=p.id
  where v.user_id=(select auth.uid()) and
    (v.method='manual' or (u.email_confirmed_at is not null and exists(
      select 1 from public.university_domains d where d.university_id=v.university_id and d.domain=lower(split_part(u.email,'@',2))
    )))
$$;
revoke all on function public.is_admin(), public.current_university() from public, anon;
grant execute on function public.is_admin(), public.current_university() to authenticated;
create function public.sync_student_identity() returns trigger language plpgsql security definer set search_path='' as $$
declare campus uuid;
begin
  select university_id into campus from public.university_domains where domain=lower(split_part(new.email,'@',2));
  insert into public.profiles(id,nickname,department,university_id,terms_accepted_at)
    values(new.id, coalesce(nullif(left(trim(new.raw_user_meta_data->>'nickname'),32),''),'학생'),
      left(coalesce(new.raw_user_meta_data->>'department',''),80),campus,
      case when new.raw_user_meta_data->>'terms'='true' then now() end)
    on conflict(id) do update set university_id=excluded.university_id;
  if campus is not null and new.email_confirmed_at is not null then
    insert into public.school_verifications(user_id,university_id,method) values(new.id,campus,'email')
      on conflict(user_id) do update set university_id=excluded.university_id,method='email',verified_at=now();
  else
    delete from public.school_verifications where user_id=new.id and method='email';
  end if;
  return new;
end $$;
revoke all on function public.sync_student_identity() from public,anon,authenticated;
create trigger sync_student after insert or update of email,email_confirmed_at on auth.users for each row execute function public.sync_student_identity();

alter table public.universities enable row level security;
alter table public.university_domains enable row level security;
alter table public.departments enable row level security;
alter table public.profiles enable row level security;
alter table public.school_verifications enable row level security;
alter table public.user_roles enable row level security;
revoke all on public.universities,public.university_domains,public.departments,public.profiles,public.school_verifications,public.user_roles from anon,authenticated;
grant select on public.universities,public.university_domains,public.departments to anon,authenticated;
grant select on public.profiles,public.school_verifications,public.user_roles to authenticated;
grant insert,update,delete on public.university_domains,public.departments to authenticated;
create policy universities_read on public.universities for select using(true);
create policy domains_read on public.university_domains for select using(true);
create policy domains_admin on public.university_domains for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy departments_read on public.departments for select using(true);
create policy departments_admin on public.departments for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy profile_read on public.profiles for select to authenticated using(id=auth.uid() or public.is_admin());
create policy verification_read on public.school_verifications for select to authenticated using(user_id=auth.uid() or public.is_admin());
create policy roles_read on public.user_roles for select to authenticated using(user_id=auth.uid() or public.is_admin());
insert into public.universities(id,name) values('00000000-0000-4000-8000-000000000001','삼육대학교');
-- 삼육대학교 2025년 신·편입생 정보서비스 이용 안내, 17~20쪽.
insert into public.university_domains(domain,university_id) values('syuin.ac.kr','00000000-0000-4000-8000-000000000001');
