alter table public.writer_support_tickets
  drop constraint writer_support_tickets_category_check,
  add constraint writer_support_tickets_category_check
    check (category in ('payout', 'order', 'account', 'other', 'application-review'));

alter table public.writer_messages add column overdue_deadline_at timestamptz;
create unique index writer_messages_overdue_once
  on public.writer_messages (assignment_id, overdue_deadline_at)
  where overdue_deadline_at is not null;
create index writer_assignments_open_deadline_idx
  on public.writer_assignments (due_at)
  where released_at is null and decision = 'accepted';

create function writerswave_private.post_overdue_order_messages()
returns integer
language sql
set search_path = ''
as $$
  with inserted as (
    insert into public.writer_messages (
      assignment_id, channel, sender, body, support_name, overdue_deadline_at
    )
    select a.id, 'team', 'staff',
      E'Dear Writer,\nYour order is overdue. Kindly submit the completed paper within the next 20 minutes to avoid any late delivery penalties.\nThank you!',
      'WritersWave', a.due_at
    from public.writer_assignments a
    join public.writer_profiles w on w.user_id = a.writer_id
    join public.orders o on o.id = a.order_id
    where a.released_at is null
      and a.decision = 'accepted'
      and a.due_at <= statement_timestamp()
      and w.status = 'active'
      and o.status in ('awaiting-payment', 'paid', 'writer-assigned', 'in-progress', 'draft-ready', 'revision')
      and not exists (
        select 1 from public.writer_files f
        where f.assignment_id = a.id and f.kind = 'final'
          and (o.status <> 'revision' or f.created_at >= coalesce(a.revision_started_at, o.updated_at))
      )
      and not exists (
        select 1 from public.writer_messages m
        where m.assignment_id = a.id and m.overdue_deadline_at = a.due_at
      )
    on conflict (assignment_id, overdue_deadline_at) where overdue_deadline_at is not null
      do nothing
    returning id
  )
  select count(*)::integer from inserted;
$$;
revoke all on function writerswave_private.post_overdue_order_messages() from public;

-- Supabase supplies pg_cron. Local Postgres-compatible test databases can run the function directly.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule(
      'writerswave-overdue-order-messages',
      '* * * * *',
      'select writerswave_private.post_overdue_order_messages()'
    );
  end if;
end
$$;
