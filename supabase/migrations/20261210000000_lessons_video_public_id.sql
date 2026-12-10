-- Lesson videos moved from Bunny Stream to Cloudinary. The column holds the
-- Cloudinary public id of a private (`authenticated`) video, for example
-- `learn/lessons/<uuid>`. The unique constraint carries over with the rename.
alter table public.lessons rename column bunny_video_id to video_public_id;
