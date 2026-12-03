-- Free job-fit analyses. Stores only the result, not the raw job text or the resume.
create table if not exists public.job_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  company text not null,
  company_key text not null,
  job_title text,
  job_url text,
  analysis jsonb not null,
  insider_count integer not null default 0,
  insider_alerted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists job_analyses_created_at_idx on public.job_analyses (created_at);
create index if not exists job_analyses_company_key_idx on public.job_analyses (company_key);

alter table public.job_analyses enable row level security;
