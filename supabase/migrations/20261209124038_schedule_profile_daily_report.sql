DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'profile-daily-report-jst-0800') THEN
    PERFORM cron.unschedule('profile-daily-report-jst-0800');
  END IF;
END $$;

SELECT cron.schedule(
  'profile-daily-report-jst-0800',
  '0 23 * * *',
  $$
  SELECT net.http_post(
    url := 'https://cjrabdfdtrufbpjmqddh.supabase.co/functions/v1/profile-daily-report',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-profile-report-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'followup_batch_worker_secret' LIMIT 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
