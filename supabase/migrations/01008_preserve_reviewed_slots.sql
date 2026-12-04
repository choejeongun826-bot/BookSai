-- Initial price approval advances the listing generation, but an unchanged owner schedule remains valid.
create function public.carry_slots_on_price_approval() returns trigger language plpgsql security definer set search_path='' as $$
begin
  update public.listing_availability
     set generation=new.rental_generation
   where listing_id=new.id and generation=old.rental_generation;
  return new;
end $$;
revoke all on function public.carry_slots_on_price_approval() from public,anon,authenticated;
create trigger keep_approved_schedule after update on public.book_listings for each row
when (old.status='price_review' and new.status='available' and old.reference_price=0 and new.reference_price>0
  and new.rental_generation<>old.rental_generation
  and (old.owner_id,old.university_id,old.book_id,old.available_at,old.location,old.return_due,old.allow_buyout)
      is not distinct from (new.owner_id,new.university_id,new.book_id,new.available_at,new.location,new.return_due,new.allow_buyout))
execute function public.carry_slots_on_price_approval();
