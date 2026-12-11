-- Back to Bunny Stream: the client chose Bunny after all. Undoes the rename
-- in 20261210000000 (which already ran in production, so it stays in the
-- history). The column holds the Bunny video id again; the unique constraint
-- carries over with the rename.
alter table public.lessons rename column video_public_id to bunny_video_id;
