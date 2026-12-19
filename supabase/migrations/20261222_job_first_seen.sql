-- First time the scraper saw each posting. Used to age out undated postings:
-- careers pages often show no posting date, and purging them at 30 days would
-- otherwise let the same old job re-enter as "new" on the next scrape.
create table if not exists public.job_first_seen (
  company_key text not null,
  url_key text not null,
  first_seen_at timestamptz not null default now(),
  primary key (company_key, url_key)
);

alter table public.job_first_seen enable row level security;
-- No policies: only the service role (scrapers) reads and writes this table.
