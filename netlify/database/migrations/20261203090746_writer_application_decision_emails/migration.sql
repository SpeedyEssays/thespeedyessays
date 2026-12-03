-- A recorded application decision is the durable email queue. The legacy
-- approval_email_queued_at still identifies approvals handed to the old sender.
alter table public.writer_assessments
  add column decision_email_sent_at timestamptz,
  add column decision_email_next_attempt_at timestamptz not null default now(),
  add column decision_email_lease_id uuid,
  add column decision_email_uncertain_since timestamptz,
  add column decision_email_failure text;

create index writer_assessments_pending_decision_email_idx
  on public.writer_assessments (decision_email_next_attempt_at, writer_id)
  where essay_submitted_at is not null
    and approval_email_queued_at is null
    and decision_email_sent_at is null;
