ALTER TABLE public.profile_page_events
  ADD COLUMN IF NOT EXISTS client_timezone text,
  ADD COLUMN IF NOT EXISTS client_language text;
