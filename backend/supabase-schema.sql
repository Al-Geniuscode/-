-- Al-Genius PostgreSQL schema for Supabase
-- Run this once in Supabase SQL Editor.
create table if not exists public.users (
  id bigserial primary key,
  name text not null,
  email text not null unique,
  password_hash text not null,
  role text not null default 'user' check (role in ('user','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.conversations (
  id bigserial primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id bigserial primary key,
  conversation_id bigint not null references public.conversations(id) on delete cascade,
  sender_id bigint not null references public.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.password_resets (
  id bigserial primary key,
  user_id bigint not null references public.users(id) on delete cascade,
  token_hash text not null unique,
  expires_at bigint not null,
  used integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_conversation on public.messages(conversation_id, id);
create index if not exists idx_conversations_user on public.conversations(user_id);
create index if not exists idx_password_resets_user on public.password_resets(user_id);

-- The Express backend connects with the private PostgreSQL connection string.
-- Do not expose the database password or connection string in frontend files.
