alter table public.writer_profiles
  drop constraint writer_profiles_status_valid,
  add constraint writer_profiles_status_valid
    check (status in ('pending', 'active', 'restricted', 'blocked'));

alter table public.writer_support_tickets
  drop constraint writer_support_tickets_category_check,
  add constraint writer_support_tickets_category_check
    check (category in ('payout', 'order', 'account', 'other', 'application-review', 'account-verification'));

create table public.writer_verifications (
  id uuid primary key default gen_random_uuid(),
  writer_id text not null references public.writer_profiles(user_id) on delete cascade,
  created_by text not null,
  reason text not null,
  evidence_kind text not null,
  instructions text not null,
  status text not null default 'requested',
  created_at timestamptz not null default now(),
  due_at timestamptz not null,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by text,
  constraint writer_verification_kind_valid check (evidence_kind in ('government-id', 'document', 'written')),
  constraint writer_verification_deadline_valid check (due_at > created_at),
  constraint writer_verification_submitted_on_time
    check (submitted_at is null or (submitted_at >= created_at and submitted_at < due_at)),
  constraint writer_verification_state_valid check (
    (status = 'requested' and submitted_at is null and reviewed_at is null and reviewed_by is null)
    or (status = 'submitted' and submitted_at is not null and reviewed_at is null and reviewed_by is null)
    or (status in ('cleared', 'blocked') and reviewed_at is not null and reviewed_by is not null)
    or (status = 'expired' and submitted_at is null and reviewed_at is not null and reviewed_by is null)
  )
);
create unique index writer_verifications_one_open
  on public.writer_verifications (writer_id) where status in ('requested', 'submitted');
create index writer_verifications_history_idx
  on public.writer_verifications (writer_id, created_at desc);
create index writer_verifications_due_idx
  on public.writer_verifications (due_at) where status = 'requested';

create table public.writer_verification_evidence (
  verification_id uuid primary key references public.writer_verifications(id) on delete cascade,
  note text not null,
  document_name text,
  document bytea,
  constraint writer_verification_document_valid check (
    (document is null and document_name is null)
    or (document is not null and document_name is not null and octet_length(document) between 5 and 5242880)
  )
);

alter table public.writer_verifications enable row level security;
alter table public.writer_verification_evidence enable row level security;
revoke all on public.writer_verifications, public.writer_verification_evidence from public;
do $$
declare api_role text;
begin
  for api_role in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.writer_verifications, public.writer_verification_evidence from %I', api_role);
  end loop;
end
$$;

create function writerswave_private.expire_writer_verifications(target_writer text default null)
returns integer
language sql
set search_path = ''
as $$
  with due_profiles as materialized (
    select w.user_id
    from public.writer_profiles w
    join public.writer_verifications v on v.writer_id = w.user_id
    where w.status = 'restricted'
      and v.status = 'requested'
      and v.due_at <= statement_timestamp()
      and (target_writer is null or w.user_id = target_writer)
    order by w.user_id
    for update of w
  ),
  expired as (
    update public.writer_verifications v
    set status = 'expired', reviewed_at = statement_timestamp()
    from due_profiles due
    where v.writer_id = due.user_id and v.status = 'requested'
      and v.due_at <= statement_timestamp()
    returning v.writer_id
  ),
  blocked as (
    update public.writer_profiles w set status = 'blocked'
    from expired
    where w.user_id = expired.writer_id
    returning w.user_id
  )
  select count(*)::integer from blocked;
$$;
revoke all on function writerswave_private.expire_writer_verifications(text) from public;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule(
      'writerswave-expire-account-verifications',
      '* * * * *',
      'select writerswave_private.expire_writer_verifications()'
    );
  end if;
end
$$;
