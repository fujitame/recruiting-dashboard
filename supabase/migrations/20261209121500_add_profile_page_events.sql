CREATE TABLE public.profile_page_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL DEFAULT '47e7c1a9-a806-4f65-b5ed-2b9b124ef337'::uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  session_id text NOT NULL CHECK (char_length(session_id) BETWEEN 1 AND 128),
  tracking_token text CHECK (tracking_token IS NULL OR char_length(tracking_token) <= 128),
  campaign_delivery_id uuid REFERENCES public.recruiting_campaign_deliveries(id) ON DELETE SET NULL,
  university_id integer REFERENCES public.recruiting_universities(id) ON DELETE SET NULL,
  contact_id uuid REFERENCES public.recruiting_contacts(id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (
    event_type IN (
      'page_view',
      'engaged_3s',
      'scroll_50',
      'youtube_click',
      'resume_click',
      'contact_click',
      'page_leave'
    )
  ),
  target_label text CHECK (target_label IS NULL OR char_length(target_label) <= 200),
  target_url text CHECK (target_url IS NULL OR char_length(target_url) <= 500),
  dwell_ms integer CHECK (dwell_ms IS NULL OR (dwell_ms >= 0 AND dwell_ms <= 86400000)),
  referrer text CHECK (referrer IS NULL OR char_length(referrer) <= 500),
  user_agent text CHECK (user_agent IS NULL OR char_length(user_agent) <= 500),
  utm_source text CHECK (utm_source IS NULL OR char_length(utm_source) <= 120),
  utm_campaign text CHECK (utm_campaign IS NULL OR char_length(utm_campaign) <= 120),
  is_likely_human boolean NOT NULL DEFAULT false
);

CREATE INDEX idx_profile_page_events_owner_created
  ON public.profile_page_events (owner_user_id, created_at DESC);

CREATE INDEX idx_profile_page_events_session_created
  ON public.profile_page_events (session_id, created_at DESC);

CREATE INDEX idx_profile_page_events_university_contact
  ON public.profile_page_events (university_id, contact_id, created_at DESC)
  WHERE university_id IS NOT NULL;

CREATE INDEX idx_profile_page_events_campaign_delivery
  ON public.profile_page_events (campaign_delivery_id)
  WHERE campaign_delivery_id IS NOT NULL;

CREATE INDEX idx_profile_page_events_tracking_token
  ON public.profile_page_events (tracking_token)
  WHERE tracking_token IS NOT NULL;

ALTER TABLE public.profile_page_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.profile_page_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.profile_page_events TO authenticated;
GRANT ALL ON TABLE public.profile_page_events TO service_role;

CREATE POLICY profile_page_events_owner_select
  ON public.profile_page_events
  FOR SELECT
  TO authenticated
  USING (owner_user_id = (select auth.uid()));

CREATE POLICY profile_page_events_owner_delete
  ON public.profile_page_events
  FOR DELETE
  TO authenticated
  USING (owner_user_id = (select auth.uid()));
