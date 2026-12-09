-- Cached strengths, gaps and skills for one person against one job (shown on Jobs and Refer).
-- source = 'resume' when built from the person's own resume (seeker view),
-- source = 'card' when built from their anonymous profile card (giver view).
create table if not exists public.referral_fit_notes (
  candidate_id uuid not null references public.users(id) on delete cascade,
  job_id uuid not null references public.scraped_jobs(id) on delete cascade,
  source text not null check (source in ('resume', 'card')),
  notes jsonb not null,
  requested_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (candidate_id, job_id, source)
);

create index if not exists referral_fit_notes_requested_idx on public.referral_fit_notes (requested_by, created_at);

alter table public.referral_fit_notes enable row level security;
