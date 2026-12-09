-- Strengths summarised from a professional's submitted resume, cached on the user row.
alter table public.users add column if not exists resume_strengths jsonb;
alter table public.users add column if not exists resume_strengths_at timestamptz;
