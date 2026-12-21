DROP INDEX IF EXISTS public.recruiting_email_tracking_initial_once;
CREATE UNIQUE INDEX recruiting_email_tracking_initial_once
  ON public.recruiting_email_tracking USING btree (contact_id)
  WHERE (stage = 'initial'::text AND NOT is_test AND campaign_delivery_id IS NULL);

DROP INDEX IF EXISTS public.recruiting_email_tracking_regular_stage_idx;
CREATE UNIQUE INDEX recruiting_email_tracking_regular_stage_idx
  ON public.recruiting_email_tracking USING btree (contact_id, stage)
  WHERE (NOT is_test AND campaign_delivery_id IS NULL AND stage = ANY (ARRAY['follow_up_1'::text, 'follow_up_2'::text]));

DROP INDEX IF EXISTS public.recruiting_email_tracking_recipient_stage_idx;
CREATE UNIQUE INDEX recruiting_email_tracking_recipient_stage_idx
  ON public.recruiting_email_tracking USING btree (owner_user_id, university_id, lower(btrim(recipient_email)), stage)
  WHERE (NOT is_test AND campaign_delivery_id IS NULL AND stage = ANY (ARRAY['follow_up_1'::text, 'follow_up_2'::text]));

CREATE TABLE IF NOT EXISTS public.recruiting_campaign_ignored_gmail_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  university_id integer NOT NULL REFERENCES public.recruiting_universities(id) ON DELETE CASCADE,
  gmail_message_id text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_user_id, gmail_message_id)
);

CREATE INDEX IF NOT EXISTS recruiting_campaign_ignored_gmail_messages_owner_school_idx
  ON public.recruiting_campaign_ignored_gmail_messages (owner_user_id, university_id);

ALTER TABLE public.recruiting_campaign_ignored_gmail_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS recruiting_campaign_ignored_gmail_messages_owner_select
  ON public.recruiting_campaign_ignored_gmail_messages;
CREATE POLICY recruiting_campaign_ignored_gmail_messages_owner_select
  ON public.recruiting_campaign_ignored_gmail_messages
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS recruiting_campaign_ignored_gmail_messages_owner_insert
  ON public.recruiting_campaign_ignored_gmail_messages;
CREATE POLICY recruiting_campaign_ignored_gmail_messages_owner_insert
  ON public.recruiting_campaign_ignored_gmail_messages
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = owner_user_id);

DROP POLICY IF EXISTS recruiting_campaign_ignored_gmail_messages_owner_delete
  ON public.recruiting_campaign_ignored_gmail_messages;
CREATE POLICY recruiting_campaign_ignored_gmail_messages_owner_delete
  ON public.recruiting_campaign_ignored_gmail_messages
  FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = owner_user_id);
