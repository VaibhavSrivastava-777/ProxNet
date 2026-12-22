-- Referral chat tables are read and written only by the server (service role), which checks that the
-- caller is in the thread. Block direct access with the public anon key. Safe to re-run.
do $$
declare
  t text;
  p record;
begin
  foreach t in array array['job_threads', 'job_participants', 'job_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    -- No policy on these tables is legitimate: nothing in the app reads them from the browser.
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- The chat loads one thread in time order, and checks who is in it, on every refresh.
create index if not exists idx_job_messages_thread_created on public.job_messages (thread_id, created_at);
create index if not exists idx_job_participants_thread_user on public.job_participants (thread_id, user_id);
