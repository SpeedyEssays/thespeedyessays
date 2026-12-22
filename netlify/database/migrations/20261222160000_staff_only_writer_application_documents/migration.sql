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
          and a.essay_submitted_at is not null and a.documents_submitted_at is null and a.declined_at is null
      );
    end if;
    -- Writers may upload during admission but never read application files.
    return false;
  end if;
  return writer_state in ('active', 'restricted') or (writer_state = 'pending' and exists (
    select 1 from public.writer_assessments a where a.writer_id = owner_user
      and a.essay_submitted_at is not null and a.declined_at is null
  ));
end;
$$;
