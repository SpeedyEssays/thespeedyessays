create table public.chat_typing (
  scope text not null constraint chat_typing_scope_valid check (scope in ('order', 'website')),
  thread_id text not null,
  side text not null constraint chat_typing_side_valid check (side in ('customer', 'support')),
  composer_id uuid not null,
  expires_at timestamptz not null,
  primary key (scope, thread_id, side)
);

alter table public.chat_typing enable row level security;
revoke all on public.chat_typing from public;

do $$
declare
  api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role')
  loop
    execute format('revoke all on public.chat_typing from %I', api_role);
  end loop;
end;
$$;
