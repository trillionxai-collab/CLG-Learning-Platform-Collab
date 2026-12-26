-- The Bunny video id of a lesson is for the server only: it signs the player
-- link after checking access. The app reads it with the service role, so the
-- API roles keep every other column. A new column on `lessons` has to be
-- granted by name, as here, before a signed-in user can read it.
revoke select on public.lessons from anon, authenticated;
grant select (
  id, course_id, position, title, description, duration_seconds, thumbnail_path,
  status, is_free_preview, created_at, updated_at, thumbnail_source_path, thumbnail_crop
) on public.lessons to anon, authenticated;
