-- Small key/value store for admin-editable settings (e.g. daily digest recipients).
-- Accessed only through the service-role client, so RLS is enabled with no policies.
create table if not exists public.app_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.app_settings enable row level security;
