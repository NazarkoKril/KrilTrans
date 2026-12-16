-- Telegram-бот: хто прив'язаний, де людина в розмові, повідомлення з кнопками для адмінів.
-- Бот працює з сервісним ключем (SUPABASE_SERVICE_ROLE_KEY), тож водіям доступу до цих таблиць не треба.
create table if not exists tg_links (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('admin', 'driver')),
  code text unique,
  chat_id text,
  tg_user_id text,
  tg_username text,
  driver_id uuid references drivers(id) on delete cascade,
  name text not null,
  email text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  linked_at timestamptz
);
create index if not exists tg_links_chat on tg_links (chat_id);

create table if not exists tg_sessions (
  id text primary key,
  state jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists tg_notices (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  chat_id text not null,
  message_id bigint not null,
  photo boolean not null default false,
  text text not null,
  created_at timestamptz not null default now()
);
create index if not exists tg_notices_key on tg_notices (key);

alter table tg_links enable row level security;
alter table tg_sessions enable row level security;
alter table tg_notices enable row level security;
create policy "admins_all" on tg_links for all to authenticated using (not is_driver()) with check (not is_driver());
create policy "admins_all" on tg_sessions for all to authenticated using (not is_driver()) with check (not is_driver());
create policy "admins_all" on tg_notices for all to authenticated using (not is_driver()) with check (not is_driver());
