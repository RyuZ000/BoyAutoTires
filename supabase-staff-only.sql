-- Only the shop's staff accounts may change data.
-- Before this, every logged-in account counted as staff, so anyone who signed up
-- could edit or delete products, posts, portfolio and photos.
-- Safe to run more than once.

-- 1) list of staff accounts (nobody can read or change it from the website)
create table if not exists public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  note text
);
alter table public.staff enable row level security;

insert into public.staff (user_id, note) values
  ('3a069988-ac0b-4538-8e64-1c0d3ba5664b', 'staff@boyautotires.com'),
  ('81f51dca-75f6-4122-9224-61dd076dfacc', 'ryu.n@staff.auto')
on conflict (user_id) do nothing;
-- To add a new staff member later: create the account in Supabase > Authentication,
-- then add its user id here and run this file again.

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.staff where user_id = auth.uid()) $$;

-- 2) every "Staff can ..." rule now checks the staff list
alter policy "Staff can insert products" on public.products with check (public.is_staff());
alter policy "Staff can update products" on public.products using (public.is_staff());
alter policy "Staff can delete products" on public.products using (public.is_staff());

alter policy "Staff can insert site settings" on public.site_settings with check (public.is_staff());
alter policy "Staff can update site settings" on public.site_settings using (public.is_staff());

alter policy "Staff can insert portfolio" on public.portfolio_items with check (public.is_staff());
alter policy "Staff can update portfolio" on public.portfolio_items using (public.is_staff());
alter policy "Staff can delete portfolio" on public.portfolio_items using (public.is_staff());

alter policy "Staff can insert posts" on public.posts with check (public.is_staff());
alter policy "Staff can update posts" on public.posts using (public.is_staff());
alter policy "Staff can delete posts" on public.posts using (public.is_staff());

alter policy "Staff can upload product images" on storage.objects with check (bucket_id = 'product-images' and public.is_staff());
alter policy "Staff can update product images" on storage.objects using (bucket_id = 'product-images' and public.is_staff());
alter policy "Staff can delete product images" on storage.objects using (bucket_id = 'product-images' and public.is_staff());
alter policy "Staff can upload portfolio files" on storage.objects with check (bucket_id = 'portfolio' and public.is_staff());
alter policy "Staff can delete portfolio files" on storage.objects using (bucket_id = 'portfolio' and public.is_staff());
