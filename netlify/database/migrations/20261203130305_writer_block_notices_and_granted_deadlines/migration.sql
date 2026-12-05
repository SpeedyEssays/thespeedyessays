alter table public.writer_extensions
  add column granted_due_at timestamptz;

create table public.writer_block_notices (
  writer_id text primary key references public.writer_profiles(user_id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  created_at timestamptz not null default now(),
  decision_email_sent_at timestamptz,
  decision_email_next_attempt_at timestamptz not null default now(),
  decision_email_lease_id uuid,
  decision_email_uncertain_since timestamptz,
  decision_email_failure text
);

create index writer_block_notices_pending_idx
  on public.writer_block_notices (decision_email_next_attempt_at, writer_id)
  where decision_email_sent_at is null;

alter table public.writer_block_notices enable row level security;
revoke all on public.writer_block_notices from public;
do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.writer_block_notices from %I', api_role);
  end loop;
end
$$;

create function writerswave_private.queue_writer_block_notice()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  explanation text := 'Your account no longer meets the WritersWave participation requirements.';
  verification_status text;
begin
  if old.status = 'restricted' then
    select v.status into verification_status
    from public.writer_verifications v
    where v.writer_id = new.user_id
    order by v.created_at desc, v.id desc
    limit 1;

    if verification_status = 'expired' then
      explanation := 'The requested account verification was not completed by the deadline.';
    elsif verification_status = 'blocked' then
      explanation := 'The account verification did not meet our requirements.';
    end if;
  end if;

  insert into public.writer_block_notices (writer_id, reason)
  values (new.user_id, explanation)
  on conflict (writer_id) do update
  set id = excluded.id,
      reason = excluded.reason,
      created_at = excluded.created_at,
      decision_email_sent_at = null,
      decision_email_next_attempt_at = excluded.decision_email_next_attempt_at,
      decision_email_lease_id = null,
      decision_email_uncertain_since = null,
      decision_email_failure = null;
  return new;
end
$$;

revoke all on function writerswave_private.queue_writer_block_notice() from public;
create trigger writerswave_notify_writer_blocked
  after update of status on public.writer_profiles
  for each row when (old.status <> 'blocked' and new.status = 'blocked')
  execute function writerswave_private.queue_writer_block_notice();
