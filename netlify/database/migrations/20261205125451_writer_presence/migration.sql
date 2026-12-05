create table public.writer_presence (
  writer_id text primary key references public.writer_profiles(user_id) on delete cascade,
  last_seen_at timestamptz not null
);

alter table public.writer_presence enable row level security;
revoke all on public.writer_presence from public, anon, authenticated;
