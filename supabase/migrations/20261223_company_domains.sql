-- Extra work-email domains for a company (hsbc.com plus hsbc.co.in). The primary domain stays on companies.domain.
-- name_key matches companies.name_key.
create table if not exists public.company_domains (
  domain text primary key,
  name_key text not null,
  created_at timestamptz not null default now()
);

create index if not exists company_domains_name_key_idx on public.company_domains (name_key);

alter table public.company_domains enable row level security;
-- No policies: only the service role reads and writes this table.
