-- Dedicated scheduled queue for individual conversation follow-ups (responded threads).
-- Supports custom subject (e.g. Re: 🇯🇵 ...), optional CC, pre-send Gmail reply check,
-- and tracked Gmail delivery via recruiting-conversation-followup-worker.

create table if not exists public.recruiting_conversation_followup_schedules (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete cascade,
  university_id integer not null references public.recruiting_universities(id),
  contact_id uuid not null references public.recruiting_contacts(id) on delete cascade,
  recipient_email text not null,
  cc_emails text[] not null default '{}',
  gmail_thread_id text not null,
  subject text not null,
  body text not null,
  school_timezone text not null,
  scheduled_at timestamptz not null,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'processing', 'sent', 'held', 'send_unknown', 'cancelled')),
  processing_started_at timestamptz,
  transport_started_at timestamptz,
  sent_at timestamptz,
  gmail_message_id text,
  sent_thread_id text,
  tracking_id uuid,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists recruiting_conv_fu_sched_contact_time_idx
  on public.recruiting_conversation_followup_schedules (owner_user_id, contact_id, scheduled_at)
  where status in ('scheduled', 'processing', 'sent', 'send_unknown');

create index if not exists recruiting_conv_fu_sched_due_idx
  on public.recruiting_conversation_followup_schedules (status, scheduled_at)
  where status = 'scheduled';

alter table public.recruiting_conversation_followup_schedules enable row level security;

drop policy if exists recruiting_conv_fu_sched_owner_all
  on public.recruiting_conversation_followup_schedules;
create policy recruiting_conv_fu_sched_owner_all
  on public.recruiting_conversation_followup_schedules
  for all
  using ((select auth.uid()) = owner_user_id)
  with check ((select auth.uid()) = owner_user_id);

create or replace function public.claim_due_conversation_followup_schedules(p_limit integer default 5)
returns setof public.recruiting_conversation_followup_schedules
language sql
security definer
set search_path = public, pg_temp
as $$
  with due as (
    select id
    from public.recruiting_conversation_followup_schedules
    where status = 'scheduled'
      and scheduled_at <= now()
      and transport_started_at is null
    order by scheduled_at asc, created_at asc
    limit greatest(1, least(coalesce(p_limit, 5), 20))
    for update skip locked
  )
  update public.recruiting_conversation_followup_schedules s
  set status = 'processing',
      processing_started_at = now(),
      updated_at = now()
  from due
  where s.id = due.id
  returning s.*;
$$;

create or replace function public.mark_conversation_followup_transport_started(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  claimed_id uuid;
begin
  update public.recruiting_conversation_followup_schedules
  set transport_started_at = now(),
      updated_at = now()
  where id = p_id
    and status = 'processing'
    and transport_started_at is null
  returning id into claimed_id;

  return claimed_id is not null;
end;
$$;

revoke all on function public.claim_due_conversation_followup_schedules(integer) from public, anon, authenticated;
grant execute on function public.claim_due_conversation_followup_schedules(integer) to service_role;

revoke all on function public.mark_conversation_followup_transport_started(uuid) from public, anon, authenticated;
grant execute on function public.mark_conversation_followup_transport_started(uuid) to service_role;

create or replace function public.dispatch_conversation_followup_worker()
returns bigint
language plpgsql
set search_path = public, pg_temp
as $$
declare
  call_id uuid;
  call_token text;
  task_request_id bigint;
  request_body jsonb := '{}'::jsonb;
begin
  if not exists (
    select 1
    from public.recruiting_conversation_followup_schedules
    where status = 'scheduled'
      and scheduled_at <= now()
  ) then
    return null;
  end if;

  call_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into public.recruiting_campaign_worker_calls (token_hash, body_hash)
  values (
    encode(extensions.digest(call_token, 'sha256'), 'hex'),
    encode(extensions.digest(request_body::text, 'sha256'), 'hex')
  )
  returning id into call_id;

  select net.http_post(
    url := 'https://cjrabdfdtrufbpjmqddh.supabase.co/functions/v1/recruiting-conversation-followup-worker',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-campaign-call-id', call_id,
      'x-campaign-call-token', call_token
    ),
    body := request_body,
    timeout_milliseconds := 120000
  ) into task_request_id;

  update public.recruiting_campaign_worker_calls
  set request_id = task_request_id
  where id = call_id;

  return task_request_id;
end;
$$;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'recruiting-conversation-followup-worker-every-minute') then
    perform cron.unschedule('recruiting-conversation-followup-worker-every-minute');
  end if;
  perform cron.schedule(
    'recruiting-conversation-followup-worker-every-minute',
    '* * * * *',
    $cron$select public.dispatch_conversation_followup_worker();$cron$
  );
end $$;
