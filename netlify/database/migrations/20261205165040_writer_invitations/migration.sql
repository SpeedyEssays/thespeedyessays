alter table public.writer_assessments
  add column invited_at timestamptz,
  alter column quiz_started_at drop not null,
  drop constraint writer_assessment_documents_after_essay,
  drop constraint writer_assessments_review_valid,
  add constraint writer_assessments_admission_path check (
    (invited_at is null and quiz_started_at is not null)
    or (invited_at is not null and quiz_started_at is null
      and quiz_submitted_at is null and essay_started_at is null)
  ),
  add constraint writer_assessment_documents_ready check (
    documents_submitted_at is null or
      (coalesce(essay_submitted_at, invited_at) is not null
        and documents_submitted_at >= coalesce(essay_submitted_at, invited_at))
  ),
  add constraint writer_assessments_review_valid check (
    (declined_at is null or coalesce(essay_submitted_at, documents_submitted_at) is not null)
    and (approval_email_queued_at is null or
      (coalesce(essay_submitted_at, documents_submitted_at) is not null and declined_at is null))
  );

drop index public.writer_assessments_pending_decision_email_idx;
create index writer_assessments_pending_decision_email_idx
  on public.writer_assessments (decision_email_next_attempt_at, writer_id)
  where coalesce(essay_submitted_at, documents_submitted_at) is not null
    and approval_email_queued_at is null
    and decision_email_sent_at is null;

create function writerswave_private.start_invited_writer_assessment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.raw_app_meta_data->'roles' ? 'writer'
    and not (new.raw_app_meta_data->'roles' ? 'admin')
    and new.email_confirmed_at is null
    and coalesce(new.encrypted_password, '') = ''
  then
    insert into public.writer_assessments (writer_id, invited_at)
    values (new.id::text, new.invited_at)
    on conflict (writer_id) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function writerswave_private.start_invited_writer_assessment() from public;

-- Supabase sets invited_at when its Auth Admin invitation is issued.
-- Self-service profile metadata cannot write this Auth column.
create trigger writerswave_record_invitation after update of invited_at on auth.users
  for each row when (old.invited_at is null and new.invited_at is not null)
  execute function writerswave_private.start_invited_writer_assessment();

create function public.writer_invitation_available(recipient text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (
    select 1 from auth.users u
    left join public.writer_assessments a on a.writer_id = u.id::text
    where lower(u.email) = lower(btrim(recipient)) and u.deleted_at is null
      and not (
        a.invited_at is not null and u.email_confirmed_at is null
        and coalesce(u.encrypted_password, '') = ''
        and (u.banned_until is null or u.banned_until <= statement_timestamp())
        and coalesce(u.raw_app_meta_data->'roles' ? 'writer', false)
        and not (u.raw_app_meta_data->'roles' ? 'admin')
      )
  );
$$;
revoke all on function public.writer_invitation_available(text) from public, anon, authenticated;
grant execute on function public.writer_invitation_available(text) to service_role;

create or replace function writerswave_private.require_submitted_assessment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.writer_assessments
    where writer_id = new.user_id and documents_submitted_at is not null
      and declined_at is null
  ) then
    raise exception 'This writer must submit application documents before approval.';
  end if;
  return new;
end;
$$;

create or replace function writerswave_private.can_access_writer_private_file(object_name text, uploading boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer_id uuid := (select auth.uid());
  owner_user text := split_part(object_name, '/', 1);
  purpose text := split_part(object_name, '/', 2);
  object_id uuid;
  roles jsonb;
  writer_state text;
begin
  if viewer_id is null or object_name !~
    '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/(application|chat)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  then
    return false;
  end if;
  object_id := split_part(object_name, '/', 3)::uuid;

  select coalesce(u.raw_app_meta_data->'roles', '[]'::jsonb) into roles
  from auth.users u where u.id = viewer_id and u.deleted_at is null and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until <= statement_timestamp())
    and u.raw_app_meta_data->'staff_portal_blocked' is distinct from 'true'::jsonb;
  if not found then return false; end if;

  if roles ? 'admin' and not (roles ? 'writer') then
    if uploading then return false; end if;
    if purpose = 'application' then
      return exists (
        select 1 from public.writer_application_documents d
        join public.writer_assessments a on a.writer_id = d.writer_id
        where d.id = object_id and d.writer_id = owner_user and a.documents_submitted_at is not null
      );
    end if;
    return exists (
      select 1 from public.writer_messages m
      join public.writer_assignments a on a.id = m.assignment_id
      where m.attachment_id = object_id and m.channel = 'team' and m.sender = 'writer'
        and m.removed_at is null and a.writer_id = owner_user
    ) or exists (
      select 1 from public.writer_ticket_messages m
      join public.writer_support_tickets t on t.id = m.ticket_id
      where m.attachment_id = object_id and m.sender = 'writer'
        and m.removed_at is null and t.writer_id = owner_user
    );
  end if;

  if not (roles ? 'writer') or roles ? 'admin' or owner_user <> viewer_id::text then return false; end if;
  select w.status into writer_state from public.writer_profiles w where w.user_id = owner_user;
  if purpose = 'application' then
    if uploading then
      return writer_state = 'pending' and exists (
        select 1 from public.writer_assessments a where a.writer_id = owner_user
          and coalesce(a.essay_submitted_at, a.invited_at) is not null
          and a.documents_submitted_at is null and a.declined_at is null
      );
    end if;
    return writer_state = 'active' and exists (
      select 1 from public.writer_application_documents d where d.id = object_id and d.writer_id = owner_user
    );
  end if;
  return writer_state in ('active', 'restricted') or (writer_state = 'pending' and exists (
    select 1 from public.writer_assessments a where a.writer_id = owner_user
      and coalesce(a.essay_submitted_at, a.documents_submitted_at) is not null and a.declined_at is null
  ));
end;
$$;
