alter table public.writer_profiles
  add column tier_revision integer not null default 0
  constraint writer_profiles_tier_revision_valid check (tier_revision >= 0);

alter table public.writer_applications
  add column tier_revision integer not null default 0
  constraint writer_applications_tier_revision_valid check (tier_revision >= 0);

create function writerswave_private.reset_writer_applications_on_tier_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Older applications stay on record and stop counting as current.
  new.tier_revision := old.tier_revision + 1;

  update public.writer_assignments
  set released_at = clock_timestamp()
  where writer_id = old.user_id and released_at is null and decision = 'offered';

  perform writerswave_private.notify_writer_finances(old.user_id);
  return new;
end;
$$;

revoke all on function writerswave_private.reset_writer_applications_on_tier_change() from public;

create trigger writerswave_reset_applications_on_tier_change
  before update of tier on public.writer_profiles
  for each row when (old.tier is distinct from new.tier)
  execute function writerswave_private.reset_writer_applications_on_tier_change();
