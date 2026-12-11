-- Cropped images: keep the shrunk original (source) and the crop next to the
-- 16:9 output, so an admin can re-crop without uploading again. All three
-- live in the public 'thumbnails' bucket. The source can be up to a few MB,
-- so the bucket limit goes from 2 MB to 5 MB.

alter table public.courses
  add column thumbnail_source_path text,
  add column thumbnail_crop jsonb;

alter table public.lessons
  add column thumbnail_source_path text,
  add column thumbnail_crop jsonb;

alter table public.resources
  add column cover_source_path text,
  add column cover_crop jsonb;

update storage.buckets set file_size_limit = 5242880 where id = 'thumbnails';
