-- Storage clean-up (2026-12-03). Safe to run more than once.
-- 1) Outsiders could ask for the full list of file names in both photo buckets.
--    Photos still show on the website (public buckets serve files by link without these rules);
--    only staff may list the folders now.
alter policy "Public can view product images" on storage.objects using (bucket_id = 'product-images' and public.is_staff());
alter policy "Public can view portfolio files" on storage.objects using (bucket_id = 'portfolio' and public.is_staff());
-- 2) Product photos: images only, at most 10 MB each (the portfolio bucket already has limits).
update storage.buckets set file_size_limit = 10485760, allowed_mime_types = array['image/*'] where id = 'product-images';
