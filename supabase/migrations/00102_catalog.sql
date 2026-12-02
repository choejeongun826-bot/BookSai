create function public.valid_isbn13(code text) returns boolean language sql immutable strict set search_path='' as $$
  select case when code ~ '^97[89][0-9]{10}$' then
    (select sum(substr(code,i,1)::int * case when i%2=0 then 3 else 1 end)%10=0 from generate_series(1,13) i)
  else false end
$$;
create table public.books (
  id uuid primary key default gen_random_uuid(), isbn text not null unique check(public.valid_isbn13(isbn)),
  title text not null check(length(trim(title)) between 1 and 240),
  author text not null check(length(trim(author)) between 1 and 160),
  publisher text not null check(length(trim(publisher)) between 1 and 160),
  edition text not null check(length(trim(edition)) between 1 and 80), created_at timestamptz not null default now()
);
create table public.campus_locations (
  id uuid primary key default gen_random_uuid(), university_id uuid not null references public.universities,
  name text not null check(length(trim(name)) between 1 and 100), unique(university_id,name)
);
insert into public.campus_locations(university_id,name)
select '00000000-0000-4000-8000-000000000001',unnest(array['중앙도서관 앞','학생회관','정문','학과 건물 앞']);
create table public.book_price_samples (
  id uuid primary key default gen_random_uuid(), book_id uuid not null references public.books,
  source text not null check(length(trim(source))>0), source_ref text not null check(length(trim(source_ref))>0),
  observed_on date not null, price_type text not null check(price_type in ('sold','asking')),
  price integer not null check(price between 1 and 10000000), unique(book_id,source,source_ref)
);
create table public.book_price_reviews (
  book_id uuid primary key references public.books, reference_price integer not null check(reference_price between 1 and 10000000),
  reason text not null check(length(trim(reason))>0), reviewed_by uuid references public.profiles, reviewed_at timestamptz not null default now()
);
create table public.book_listings (
  id uuid primary key default gen_random_uuid(), book_id uuid not null references public.books,
  university_id uuid not null references public.universities, owner_id uuid not null references public.profiles,
  status text not null default 'available' check(length(status)>0),
  reference_price integer not null check(reference_price>=0), rental_price integer not null check(rental_price>=0),
  price_basis jsonb not null default '{}', return_due date not null, available_at timestamptz not null,
  location text not null, allow_buyout boolean not null default false,
  condition text not null default 'good' check(condition in ('new','good','used')),
  course text not null default '' check(length(course)<=100), department text not null default '' check(length(department)<=80),
  notes text not null default '' check(length(notes)<=1500), created_at timestamptz not null default now()
);
create index listings_search on public.book_listings(university_id,status,created_at desc);
create index listings_book on public.book_listings(book_id);
create index listings_owner on public.book_listings(owner_id);
create table public.book_images (
  id uuid primary key default gen_random_uuid(), listing_id uuid not null references public.book_listings on delete cascade,
  path text not null unique, created_at timestamptz not null default now()
);
create index images_listing on public.book_images(listing_id);
create table public.favorites (
  user_id uuid not null references public.profiles on delete cascade,
  listing_id uuid not null references public.book_listings on delete cascade,
  created_at timestamptz not null default now(), primary key(user_id,listing_id)
);

alter table public.books enable row level security;
alter table public.book_listings enable row level security;
alter table public.book_images enable row level security;
alter table public.favorites enable row level security;
alter table public.campus_locations enable row level security;
alter table public.book_price_samples enable row level security;
alter table public.book_price_reviews enable row level security;
revoke all on public.books,public.book_listings,public.book_images,public.favorites,public.campus_locations,public.book_price_samples,public.book_price_reviews from anon,authenticated;
grant select on public.books,public.book_listings,public.book_images,public.favorites,public.campus_locations,public.book_price_samples,public.book_price_reviews to authenticated;
grant insert,update,delete on public.book_price_samples,public.book_price_reviews, public.campus_locations to authenticated;
grant insert,delete on public.favorites to authenticated;
create policy bibliography on public.books for select to authenticated using(public.current_university() is not null or public.is_admin());
create policy campus_books on public.book_listings for select to authenticated using(
  public.is_admin() or (university_id=public.current_university() and (status<>'price_review' or owner_id=auth.uid()))
);
create policy campus_images on public.book_images for select to authenticated using(exists(select 1 from public.book_listings where id=listing_id));
create policy campus_favorites on public.favorites for all to authenticated using(user_id=auth.uid())
  with check(user_id=auth.uid() and exists(select 1 from public.book_listings where id=listing_id));
create policy campus_locations_read on public.campus_locations for select to authenticated using(university_id=public.current_university());
create policy locations_admin on public.campus_locations for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy samples_admin on public.book_price_samples for all to authenticated using(public.is_admin()) with check(public.is_admin());
create policy reviews_admin on public.book_price_reviews for all to authenticated using(public.is_admin()) with check(public.is_admin());

create function public.quote_book(target uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare evidence jsonb; manual public.book_price_reviews; average integer; n int; kind text;
begin
  if public.current_university() is null and not public.is_admin() then raise exception '학교 인증이 필요합니다.'; end if;
  -- Discard observations outside Tukey fences within each price type. Independent references may share the same price.
  with samples as (select * from public.book_price_samples where book_id=target and observed_on<=current_date),
  quartiles as (select price_type,percentile_cont(.25) within group(order by price) q1,
      percentile_cont(.75) within group(order by price) q3 from samples group by price_type),
  valid as (select s.* from samples s join quartiles q using(price_type)
      where s.price between q.q1-1.5*(q.q3-q.q1) and q.q3+1.5*(q.q3-q.q1))
  select count(*)::int,round(avg(price))::int,price_type,
      jsonb_agg(jsonb_build_object('source',source,'date',observed_on,'price',price,'id',id) order by observed_on,id)
    into n,average,kind,evidence from valid group by price_type
    order by (count(*)>=5) desc,(price_type='sold') desc limit 1;
  select * into manual from public.book_price_reviews where book_id=target;
  if manual.book_id is not null then
    return jsonb_build_object('reference',manual.reference_price,'type','manual','count',coalesce(n,0),'reason',manual.reason,'date',manual.reviewed_at);
  end if;
  return jsonb_build_object('reference',case when n>=5 then average end,'type',coalesce(kind,'review'),'count',coalesce(n,0),'samples',coalesce(evidence,'[]'::jsonb),'date',current_date);
end $$;
revoke all on function public.quote_book(uuid) from public,anon;
grant execute on function public.quote_book(uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('book-photos','book-photos',false,2097152,array['image/jpeg','image/png','image/webp']);
create policy upload_own_book_image on storage.objects for insert to authenticated with check(
  bucket_id='book-photos' and public.current_university() is not null and split_part(name,'/',1)=auth.uid()::text
  and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
);
create policy read_book_image on storage.objects for select to authenticated using(
  bucket_id='book-photos' and (split_part(name,'/',1)=auth.uid()::text or exists(select 1 from public.book_images where path=name))
);
create policy remove_unused_book_photo on storage.objects for delete to authenticated using(
  bucket_id='book-photos' and split_part(name,'/',1)=auth.uid()::text and not exists(select 1 from public.book_images where path=name)
);
create function public.register_listing(payload jsonb, photo_path text) returns uuid
language plpgsql security definer set search_path='' as $$
declare campus uuid:=public.current_university(); actor uuid:=auth.uid(); book uuid; result uuid; shelf public.books; quote jsonb;
  amount integer; meetup text; start_time timestamptz; due_date date;
begin
  if campus is null then raise exception '학교 인증이 필요합니다.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,0));
  if (select count(*) from public.book_listings where owner_id=actor and created_at>now()-interval '1 hour')>=20 then
    raise exception '한 시간 후에 다시 등록해 주세요.'; end if;
  if not exists(select 1 from storage.objects where bucket_id='book-photos' and name=photo_path and split_part(name,'/',1)=actor::text) then
    raise exception '본인이 업로드한 교재 사진이 필요합니다.'; end if;
  start_time:=(payload->>'available_at')::timestamptz; due_date:=(payload->>'return_due')::date;
  if start_time<=now() or due_date<=(start_time at time zone 'Asia/Seoul')::date then raise exception '인계 및 반납 일정을 확인해 주세요.'; end if;
  select name into meetup from public.campus_locations where university_id=campus and id=(payload->>'location_id')::uuid;
  if meetup is null then raise exception '등록된 교내 인계 장소를 선택해 주세요.'; end if;
  insert into public.books(isbn,title,author,publisher,edition)
    values(payload->>'isbn',payload->>'title',payload->>'author',payload->>'publisher',payload->>'edition') on conflict(isbn) do nothing;
  select * into strict shelf from public.books where isbn=payload->>'isbn';
  if shelf.edition is distinct from payload->>'edition' then raise exception '이 ISBN의 등록 판본을 확인해 주세요.'; end if;
  book:=shelf.id; quote:=public.quote_book(book); amount:=(quote->>'reference')::int;
  insert into public.book_listings(book_id,owner_id,university_id,status,rental_price,reference_price,price_basis,available_at,return_due,location,condition,course,department,notes,allow_buyout)
    values(book,actor,campus,case when amount is null then 'price_review' else 'available' end,
    coalesce(round(amount/2.0)::int,0),coalesce(amount,0),quote,start_time,due_date,meetup,payload->>'condition',
    payload->>'course',payload->>'department',coalesce(payload->>'notes',''),coalesce((payload->>'allow_buyout')::boolean,false)) returning id into result;
  insert into public.book_images(listing_id,path) values(result,photo_path);
  return result;
end $$;
revoke all on function public.register_listing(jsonb,text) from public,anon;
grant execute on function public.register_listing(jsonb,text) to authenticated;

create function public.release_reviewed_listings() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.book_listings set reference_price=new.reference_price,rental_price=round(new.reference_price/2.0)::int,
    price_basis=jsonb_build_object('type','manual','reference',new.reference_price,'date',new.reviewed_at,'reason',new.reason),
    status='available' where book_id=new.book_id and status='price_review';
  return new;
end $$;
revoke all on function public.release_reviewed_listings() from public,anon,authenticated;
create trigger release_reviewed after insert or update on public.book_price_reviews for each row execute function public.release_reviewed_listings();

-- This invoker view preserves the underlying RLS filters for listing and book access.
create view public.catalog with (security_invoker=true) as
select l.*,b.title,b.author,b.publisher,b.isbn,b.edition,
  concat_ws(' ',b.title,b.isbn,b.author,b.publisher,l.course,l.department) search_text
from public.book_listings l join public.books b on b.id=l.book_id;
grant select on public.catalog to authenticated;
create function public.listing_owner_name(target uuid) returns text language sql stable security definer set search_path='' as $$
  select p.nickname from public.book_listings l join public.profiles p on l.owner_id=p.id
  where l.id=target and (public.is_admin() or (l.university_id=public.current_university() and (l.status<>'price_review' or l.owner_id=auth.uid())))
$$;
revoke all on function public.listing_owner_name(uuid) from public,anon;
grant execute on function public.listing_owner_name(uuid) to authenticated;
