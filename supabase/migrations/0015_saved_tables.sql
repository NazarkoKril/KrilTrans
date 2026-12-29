-- Конструктор таблиць: шаблони й історія зроблених Excel і PDF. Окремо для кожного кабінету.
-- Запустіть цей файл один раз після 0014: Supabase → SQL Editor → вставити → Run. Повторний запуск нічого не зламає.

create table if not exists saved_tables (
  id text primary key default gen_random_uuid()::text,
  org_id text not null default 'main',
  kind text not null check (kind in ('template', 'history')),
  name text not null,
  note text,
  -- налаштування: які дані, стовпці, порядок, відбір
  query text not null,
  month text,
  formats text,
  row_count int,
  -- готова таблиця такою, якою вона була того дня (лише для історії)
  snapshot jsonb,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists saved_tables_org on saved_tables (org_id);

alter table saved_tables enable row level security;
drop policy if exists "admins_all" on saved_tables;
create policy "admins_all" on saved_tables for all to authenticated using (is_admin()) with check (is_admin());
-- Партнер бачить лише свої таблиці. Водії не бачать нічого.
drop policy if exists "partner_own" on saved_tables;
create policy "partner_own" on saved_tables for all to authenticated using (org_id = (select my_org())) with check (org_id = (select my_org()));

grant select, insert, update, delete on saved_tables to authenticated, service_role;

notify pgrst, 'reload schema';
