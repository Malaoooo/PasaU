-- Run on staging after enabling pg_cron, pg_net and Vault and deploying with JWT checks enabled.
-- project_url = project URL, anon_jwt = legacy anon JWT, push_dispatch_secret = PUSH_DISPATCH_SECRET.
-- The worker accepts only the additional secret supplied by this job. No service key in the queue.
select cron.schedule('pasau-push','* * * * *',$job$
  select net.http_post(
    url:=(select decrypted_secret from vault.decrypted_secrets where name='project_url')||'/functions/v1/push-alerts',
    headers:=jsonb_build_object(
      'Content-Type','application/json',
      'Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='anon_jwt'),
      'x-pasau-worker',(select decrypted_secret from vault.decrypted_secrets where name='push_dispatch_secret')),
    body:='{}'::jsonb,timeout_milliseconds:=45000);
$job$);
