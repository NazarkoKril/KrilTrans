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

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  plate text not null unique,         -- держномер, напр. 'BC 3031 HI'
  short_code text,                    -- як називаєте між собою, напр. '3031'
  kind vehicle_kind not null default 'truck',
  make text,
  model text,
  year int,
  vin text,
  direction_id text not null references directions(id),
  status vehicle_status not null default 'waiting',
  current_driver_id uuid references drivers(id) on delete set null,
  odometer_km int,
  next_service_km int,
  notes text,
  created_at timestamptz not null default now()
);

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

-- Пробіг по днях/рейсах: з нього рахується дохід (км × ставка на дату).
create table mileage (
  id uuid primary key default gen_random_uuid(),
  direction_id text not null references directions(id),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  driver_id uuid references drivers(id) on delete set null,
  on_date date not null,
  km int not null check (km >= 0),
  note text
);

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
    'documents','expenses','km_rates','mileage','calendar_events','reminder_log']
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
