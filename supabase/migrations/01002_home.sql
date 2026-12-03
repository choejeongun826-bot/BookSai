-- Return only public-to-campus listing details; popularity is computed without disclosing individual favorites.
create function public.popular_campus_listings() returns setof public.catalog language sql stable security definer set search_path='' as $$
 select c.* from public.catalog c join lateral (
   select count(*) as saves from public.favorites f where f.listing_id=c.id
 ) popularity on popularity.saves>0
 where c.university_id=public.current_university() and c.status='available'
 order by popularity.saves desc,c.created_at desc limit 4
$$;
revoke all on function public.popular_campus_listings() from public,anon;
grant execute on function public.popular_campus_listings() to authenticated;
