-- Record when a website chat ends and identify Ava handoffs so retries can reuse the same message.
alter table public.chat_conversations add column closed_at timestamptz;
--> statement-breakpoint
alter table public.chat_messages
  add column ava_handoff_id uuid unique,
  add column ava_topic text;
