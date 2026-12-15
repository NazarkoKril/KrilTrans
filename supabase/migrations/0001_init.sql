-- KrilTrans: початкова схема бази даних (етап 1)
-- Запуск: Supabase Dashboard → SQL Editor → вставити цей файл → Run.

-- Напрямки роботи: Нова пошта, Європа. Кожна фура, рейс, витрата й дохід
-- належать рівно одному напрямку, тому дані не змішуються.
create table directions (
  id text primary key,                -- 'np', 'eu'
  name text not null,
  currency text not null default 'UAH',
  color text not null default '#dc2626',
  sort int not null default 0
);

insert into directions (id, name, currency, color, sort) values
  ('np', 'Нова пошта', 'UAH', '#dc2626', 1),
  ('eu', 'Європа', 'EUR', '#2563eb', 2);

create type vehicle_kind as enum ('truck', 'trailer');
create type vehicle_status as enum ('on_trip', 'rest', 'waiting', 'repair', 'inactive');
create type driver_status as enum ('working', 'rest', 'vacation', 'sick', 'inactive');

create table drivers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text,
  telegram_chat_id text,
  direction_id text references directions(id),
  status driver_status not null default 'working',
  pay_note text,                      -- як рахується зарплата (у кожного по-різному)
  notes text,
  created_at timestamptz not null default now()
);

create type coupling_type as enum ('turntable', 'drawbar', 'other');

-- Фури (БДФ) і причепи (БДФ-причепи) в одній таблиці: у них спільні документи,
-- ремонти, фото й історія. Поля, що стосуються лише одного виду, можуть бути порожні.
create table vehicles (
  id uuid primary key default gen_random_uuid(),
  plate text not null unique,         -- держномер, напр. 'BC 3031 HI'
  alias text,                         -- псевдонім, напр. '3031' або 'Біла'
  kind vehicle_kind not null default 'truck',
  make text,
  model text,
  year int,
  vin text,
  color text,
  direction_id text not null references directions(id),
  status vehicle_status not null default 'waiting',
  photo_path text,                    -- головне фото
  photos text[] not null default '{}', -- галерея
  notes text,
  -- лише для фур
  power_hp int,                       -- 480, 460, 440 ...
  adblue boolean,
  tank1_l int,
  tank2_l int,                        -- null = другого бака немає
  current_driver_id uuid references drivers(id) on delete set null,
  second_driver_id uuid references drivers(id) on delete set null,
  trailer_id uuid references vehicles(id) on delete set null,
  odometer_km int,
  next_service_km int,
  gps_source text,                    -- 'freetrack' | 'wialon'
  -- лише для причепів
  axles int,
  coupling coupling_type,
  created_at timestamptz not null default now()
);
create unique index vehicles_one_truck_per_trailer on vehicles (trailer_id) where trailer_id is not null;

-- Історія переходу фури між напрямками: стара історія лишається у старому напрямку.
create table vehicle_direction_history (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  direction_id text not null references directions(id),
  from_date date,                     -- може бути невідомо для машин, доданих до запуску програми
  to_date date
);

create type document_owner as enum ('vehicle', 'driver');

create table documents (
  id uuid primary key default gen_random_uuid(),
  owner_type document_owner not null,
  vehicle_id uuid references vehicles(id) on delete cascade,
  driver_id uuid references drivers(id) on delete cascade,
  doc_type text not null,             -- 'ОСЦПВ', 'Техогляд', 'Посвідчення водія' ...
  number text,
  issued_on date,
  expires_on date,
  file_path text,                     -- шлях у Supabase Storage (bucket 'documents')
  notes text,
  archived_at timestamptz,            -- заповнюється, коли документ замінили новим
  replaced_by uuid references documents(id),
  created_at timestamptz not null default now(),
  check (
    (owner_type = 'vehicle' and vehicle_id is not null and driver_id is null) or
    (owner_type = 'driver' and driver_id is not null and vehicle_id is null)
  )
);
create index documents_expires_idx on documents (expires_on) where archived_at is null;

create type expense_category as enum
  ('fuel', 'repair', 'parts', 'tires', 'fines', 'insurance', 'salary', 'tolls', 'other');

create table expenses (
  id uuid primary key default gen_random_uuid(),
  direction_id text not null references directions(id),
  vehicle_id uuid references vehicles(id) on delete set null,
  driver_id uuid references drivers(id) on delete set null,
  category expense_category not null,
  amount numeric(12,2) not null check (amount >= 0),
  currency text not null default 'UAH',
  spent_on date not null default current_date,
  description text,
  receipt_path text,
  deduct_from_driver boolean not null default false,  -- вирахувати з зарплати водія
  source text not null default 'manual',  -- 'manual' | 'email'
  inbox_id uuid,                          -- лист, з якого ШІ взяв витрату
  no_document boolean not null default false, -- свідомо без чека
  wallet text,                            -- звідки платили: «Готівка батька», «Картка Назара»…
  supplier text,                          -- постачальник чи СТО
  unpaid boolean not null default false,  -- рахунок ще не оплачений (в борг)
  dup_ok boolean not null default false,  -- перевірено: це не дубль
  created_at timestamptz not null default now()
);

-- Ставка за км. vehicle_id = null означає спільну ставку для напрямку.
create table km_rates (
  id uuid primary key default gen_random_uuid(),
  direction_id text not null references directions(id),
  vehicle_id uuid references vehicles(id) on delete cascade,
  rate_per_km numeric(10,2) not null,
  currency text not null default 'UAH',
  valid_from date not null
);

-- Дохід: закриті Новою поштою км і сума за період (з тижневого звіту).
-- Якщо суму не вказано, вона рахується як км × ставка, що діяла на кінець періоду.
create table income (
  id uuid primary key default gen_random_uuid(),
  direction_id text not null references directions(id),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  period_from date not null,
  period_to date not null,
  km numeric(10,2) not null default 0 check (km >= 0),
  amount numeric(12,2),
  source text not null default 'manual',  -- 'manual' | 'np_report' | 'act'
  note text,
  act_id uuid,  -- посилання на акт, див. нижче
  created_at timestamptz not null default now()
);

-- Акти наданих послуг від замовника (приходять листом, скрипт Gmail пересилає їх у програму).
-- status: ok — зараховано автоматично; review — треба перевірити; confirmed — підтверджено вручну; rejected — відхилено.
create table acts (
  id uuid primary key default gen_random_uuid(),
  direction_id text references directions(id),
  vehicle_id uuid references vehicles(id) on delete set null,
  plate text,
  car text,
  customer text,
  contract text,
  period_from date,
  period_to date,
  km numeric(10,2) not null default 0,
  total numeric(12,2),
  status text not null default 'review' check (status in ('ok','review','confirmed','rejected')),
  issues text[] not null default '{}',
  source text not null default 'upload',
  source_ref text unique,
  email_subject text,
  file_name text,
  file_path text,
  received_at timestamptz not null default now()
);

create table act_lines (
  id uuid primary key default gen_random_uuid(),
  act_id uuid not null references acts(id) on delete cascade,
  n int not null,
  route text not null,
  qty numeric(10,2) not null,
  price numeric(10,2) not null,
  amount numeric(12,2) not null,
  kind text not null default 'km' check (kind in ('km','service')),
  date_from date,
  date_to date
);
create index act_lines_act on act_lines(act_id);

-- Вхідні: листи з пошти, які прочитав ШІ (чеки, таблиці). items — знайдені витрати по машинах.
create table inbox (
  id uuid primary key default gen_random_uuid(),
  source_ref text not null unique,  -- id листа Gmail
  from_addr text,
  subject text,
  received_at timestamptz not null default now(),
  kind text not null default 'unknown',
  supplier text,
  summary text,
  total numeric(12,2),
  status text not null default 'review' check (status in ('done','review','ignored')),
  items jsonb not null default '[]',
  files jsonb not null default '[]',
  act_ids uuid[] not null default '{}',
  note text
);
alter table expenses add constraint expenses_inbox_fk foreign key (inbox_id) references inbox(id) on delete set null;

alter table income add constraint income_act_fk foreign key (act_id) references acts(id) on delete cascade;

-- Передача машини між водіями: чек-лист, пробіг, фото й відео пошкоджень.
create table handovers (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  trailer_id uuid references vehicles(id) on delete set null,
  handed_on date not null default current_date,
  from_driver_ids uuid[] not null default '{}',
  to_driver_ids uuid[] not null default '{}',
  odometer_km int,
  checklist jsonb not null default '{}',   -- {"tires": true, "lights": false, ...}
  notes text,
  media jsonb not null default '[]',       -- [{"path": "...", "kind": "photo"|"video"}]
  created_at timestamptz not null default now()
);

-- Історія змін: хто, що і коли змінив (екіпаж, причіп, статус, ставка, дані).
create table change_log (
  id uuid primary key default gen_random_uuid(),
  entity text not null,               -- 'vehicle' | 'driver' | 'rate'
  entity_id text not null,
  field text not null,
  old_value text,
  new_value text,
  changed_by text,
  at timestamptz not null default now()
);
create index change_log_entity_idx on change_log (entity, entity_id, at desc);

create type event_kind as enum ('repair', 'service', 'shift', 'vacation', 'other');

create table calendar_events (
  id uuid primary key default gen_random_uuid(),
  kind event_kind not null,
  title text not null,
  vehicle_id uuid references vehicles(id) on delete cascade,
  driver_id uuid references drivers(id) on delete cascade,
  starts_on date not null,
  ends_on date,
  original_starts_on date,            -- якщо перенесли: на коли було заплановано
  done boolean not null default false,
  notes text,
  created_at timestamptz not null default now()
);

-- Щоб не надсилати те саме нагадування двічі.
create table reminder_log (
  document_id uuid not null references documents(id) on delete cascade,
  stage int not null,                 -- 14, 7 або 0 (прострочено)
  sent_at timestamptz not null default now(),
  primary key (document_id, stage)
);

-- Доступ: поки що програмою користуються лише власники, тому будь-який
-- залогінений користувач має повний доступ. Нових користувачів додаєте
-- вручну в Supabase → Authentication (реєстрацію вимкніть).
do $$
declare t text;
begin
  foreach t in array array['directions','drivers','vehicles','vehicle_direction_history',
    'documents','expenses','km_rates','income','acts','act_lines','inbox','handovers','change_log','calendar_events','reminder_log']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "owners_all" on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- Сховище файлів документів (приватне).
insert into storage.buckets (id, name, public) values ('documents', 'documents', false)
  on conflict (id) do nothing;
create policy "owners_documents" on storage.objects for all to authenticated
  using (bucket_id = 'documents') with check (bucket_id = 'documents');
