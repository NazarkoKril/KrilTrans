-- Уся база KrilTrans одним файлом: вставте в Supabase → SQL Editor → Run.
-- Те саме, що supabase/migrations/0001…0008 по черзі. Після цього впишіть пошти адмінів (останній рядок).

-- ===== 0001_init.sql =====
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

-- ===== 0002_payroll_roles.sql =====
-- Рахунки водіїв, розрахункові листи, закриття місяця і кабінет водія.

alter table drivers add column if not exists km_rate numeric(8,3);   -- ставка водія, ₴ за км з акту
alter table drivers add column if not exists email text unique;      -- пошта для входу в кабінет водія

create table driver_ledger (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references drivers(id) on delete cascade,
  vehicle_id uuid references vehicles(id) on delete set null,
  on_date date not null default current_date,
  kind text not null check (kind in ('km_pay','reimburse','bonus','advance','deduction','payout','correction')),
  amount numeric(12,2) not null,       -- > 0 фірма винна водію, < 0 водій отримав чи винен
  currency text not null default 'UAH',
  description text,
  status text not null default 'approved' check (status in ('pending','approved','rejected')),
  payer text check (payer in ('company','driver')),
  receipt_path text,
  expense_id uuid references expenses(id) on delete set null,
  source text not null default 'admin' check (source in ('admin','driver','telegram','auto')),
  created_by text,
  created_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  reject_reason text
);
create index driver_ledger_driver_idx on driver_ledger (driver_id, on_date);

create table payslips (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references drivers(id) on delete cascade,
  month text not null,                 -- '2026-12'
  currency text not null default 'UAH',
  km numeric(12,2) not null default 0,
  km_rate numeric(8,3),
  km_pay numeric(12,2) not null default 0,
  opening numeric(12,2) not null default 0,
  plus numeric(12,2) not null default 0,
  minus numeric(12,2) not null default 0,
  closing numeric(12,2) not null default 0,
  lines jsonb not null default '[]',
  closed_at timestamptz not null default now(),
  closed_by text,
  unique (driver_id, month)
);

create table month_closes (
  id uuid primary key default gen_random_uuid(),
  month text not null unique,
  closed_at timestamptz not null default now(),
  closed_by text,
  summary jsonb not null default '{}'
);

-- Наряди Carbook та інші зовнішні записи: щоб не завантажити двічі.
alter table expenses add column if not exists external_id text;
create index if not exists expenses_external_idx on expenses (external_id) where external_id is not null;

-- Шини: що де стоїть і що з кожним колесом було.
alter table vehicles add column if not exists tire_layout int[];   -- колеса з боку по осях, напр. {1,2,1}

create table tires (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid references vehicles(id) on delete set null,
  position text,                       -- '2LO' = 2-га вісь, ліворуч, зовнішнє
  brand text,
  size text,
  serial text,
  status text not null default 'stock' check (status in ('on','stock','repair','scrapped')),
  installed_on date,
  installed_km int,
  km_before int default 0,
  tread_mm numeric(4,1),
  notes text
);
create unique index tires_one_per_position on tires (vehicle_id, position) where status = 'on';

create table tire_events (
  id uuid primary key default gen_random_uuid(),
  tire_id uuid references tires(id) on delete set null,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  position text not null,
  date date not null default current_date,
  kind text not null check (kind in ('install','remove','puncture','damage','repair','rotate','tread','scrap')),
  odometer_km int,
  note text,
  photo_path text,
  by text,
  source text not null default 'admin',
  created_at timestamptz not null default now()
);

-- Європа: рейси з CMR.
create table trips (
  id uuid primary key default gen_random_uuid(),
  direction_id text not null default 'eu' references directions(id),
  vehicle_id uuid references vehicles(id) on delete set null,
  trailer_id uuid references vehicles(id) on delete set null,
  driver_ids uuid[] not null default '{}',
  client text,
  cmr_number text,
  cmr_path text,
  load_place text,
  unload_place text,
  countries text[] not null default '{}',
  load_date date,
  unload_date date,
  km numeric(10,1),
  freight numeric(12,2),
  currency text not null default 'EUR',
  permit text,
  invoice_number text,
  status text not null default 'planned' check (status in ('planned','on_way','delivered','invoiced','paid')),
  notes text,
  created_at timestamptz not null default now()
);
alter table income add column if not exists trip_id uuid references trips(id) on delete set null;

-- Ролі: водій — той, чия пошта вписана в drivers.email. Усі інші облікові
-- записи (їх створюєте ви) — адміни з повним доступом.
create or replace function is_driver() returns boolean language sql stable security definer as $$
  select exists (select 1 from drivers where lower(email) = lower(auth.jwt() ->> 'email'));
$$;
create or replace function my_driver_id() returns uuid language sql stable security definer as $$
  select id from drivers where lower(email) = lower(auth.jwt() ->> 'email') limit 1;
$$;

-- Старе правило «усім залогіненим усе» замінюємо: повний доступ лише адмінам.
do $$
declare t text;
begin
  foreach t in array array['directions','drivers','vehicles','vehicle_direction_history',
    'documents','expenses','km_rates','income','acts','act_lines','inbox','handovers','change_log','calendar_events','reminder_log',
    'driver_ledger','payslips','month_closes','tires','tire_events','trips']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "owners_all" on %I', t);
    execute format('create policy "admins_all" on %I for all to authenticated using (not is_driver()) with check (not is_driver())', t);
  end loop;
end $$;

-- Водій бачить фури (щоб вибрати свою), себе, свої документи, свій рахунок і листи.
create policy "driver_read_vehicles" on vehicles for select to authenticated using (is_driver());
create policy "driver_update_odometer" on vehicles for update to authenticated
  using (is_driver() and my_driver_id() in (current_driver_id, second_driver_id));
create policy "driver_read_self" on drivers for select to authenticated using (id = my_driver_id());
create policy "driver_read_directions" on directions for select to authenticated using (is_driver());
create policy "driver_read_docs" on documents for select to authenticated using (
  is_driver() and (driver_id = my_driver_id() or vehicle_id in (
    select id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)
    union select trailer_id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)))
);
create policy "driver_read_ledger" on driver_ledger for select to authenticated using (driver_id = my_driver_id());
create policy "driver_report" on driver_ledger for insert to authenticated
  with check (driver_id = my_driver_id() and status = 'pending' and kind = 'reimburse');
create policy "driver_read_payslips" on payslips for select to authenticated using (driver_id = my_driver_id());
-- Для розрахунку км водію потрібні акти й передачі його фур (без сум інших водіїв).
create policy "driver_read_acts" on acts for select to authenticated using (is_driver());
create policy "driver_read_act_lines" on act_lines for select to authenticated using (is_driver());
create policy "driver_read_handovers" on handovers for select to authenticated using (is_driver());
create policy "driver_log" on change_log for insert to authenticated with check (is_driver());
create policy "driver_read_tires" on tires for select to authenticated using (is_driver());
create policy "driver_read_tire_events" on tire_events for select to authenticated using (is_driver());
create policy "driver_report_tire" on tire_events for insert to authenticated with check (
  is_driver() and source = 'driver' and kind in ('puncture','damage','tread') and vehicle_id in (
    select id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)
    union select trailer_id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)))
;

-- ===== 0003_problems_checkin.sql =====
-- Проблеми з машинами, км водіїв зі скрінів, компенсація, чек «пізніше», перший вхід водія.

alter table drivers add column if not exists checked_in_at timestamptz;
alter table drivers add column if not exists requested_vehicle_id uuid references vehicles(id) on delete set null;

alter table driver_ledger add column if not exists compensated_at timestamptz;
alter table driver_ledger add column if not exists no_receipt text check (no_receipt in ('later', 'not_given'));

create table if not exists problems (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('truck', 'trailer', 'set')),
  vehicle_id uuid references vehicles(id) on delete set null,
  trailer_id uuid references vehicles(id) on delete set null,
  driver_id uuid references drivers(id) on delete set null,
  text text not null,
  photos text[] not null default '{}',
  can_drive boolean,
  status text not null default 'open' check (status in ('open', 'resolved')),
  source text not null default 'admin',
  created_by text,
  created_at timestamptz not null default now(),
  resolved_by text,
  resolved_at timestamptz,
  resolution text
);
create index if not exists problems_open on problems (status) where status = 'open';

create table if not exists km_reports (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references drivers(id) on delete cascade,
  vehicle_id uuid references vehicles(id) on delete set null,
  month text not null,
  km numeric not null,
  screenshot_path text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz
);

alter table problems enable row level security;
alter table km_reports enable row level security;

create policy "admins_all" on problems for all to authenticated using (not is_driver()) with check (not is_driver());
create policy "admins_all" on km_reports for all to authenticated using (not is_driver()) with check (not is_driver());

-- Водій: свої дані при першому вході.
create policy "driver_update_self" on drivers for update to authenticated using (id = my_driver_id()) with check (id = my_driver_id());
-- Водій: дослати чек до свого запису.
create policy "driver_attach_receipt" on driver_ledger for update to authenticated
  using (driver_id = my_driver_id() and no_receipt = 'later') with check (driver_id = my_driver_id());
create policy "driver_attach_receipt_expense" on expenses for update to authenticated
  using (is_driver() and id in (select expense_id from driver_ledger where driver_id = my_driver_id()));
-- Водій: прийом машини.
create policy "driver_checkin" on handovers for insert to authenticated
  with check (is_driver() and vehicle_id in (select id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)));
-- Водій: проблеми своєї зчепки.
create policy "driver_read_problems" on problems for select to authenticated using (is_driver());
create policy "driver_report_problem" on problems for insert to authenticated with check (driver_id = my_driver_id());
create policy "driver_resolve_problem" on problems for update to authenticated using (driver_id = my_driver_id());
-- Водій: свої км зі скріну.
create policy "driver_read_km" on km_reports for select to authenticated using (driver_id = my_driver_id());
create policy "driver_send_km" on km_reports for insert to authenticated with check (driver_id = my_driver_id() and status = 'pending');

-- Водій може змінити в своєму записі лише телефон і позначки першого входу, не ставку чи ПІБ.
create or replace function driver_self_guard() returns trigger language plpgsql as $$
begin
  if is_driver() and (new.full_name is distinct from old.full_name or new.km_rate is distinct from old.km_rate
      or new.email is distinct from old.email or new.status is distinct from old.status
      or new.telegram_chat_id is distinct from old.telegram_chat_id) then
    raise exception 'Водій не може змінювати ці поля';
  end if;
  return new;
end $$;
drop trigger if exists driver_self_guard on drivers;
create trigger driver_self_guard before update on drivers for each row execute function driver_self_guard();

-- ===== 0004_stock.sql =====
-- Склад шин і дисків: вид, рік, ціна, постачальник, дата надходження.
alter table tires add column if not exists kind text not null default 'tire' check (kind in ('tire', 'rim', 'wheel'));
alter table tires add column if not exists year int;
alter table tires add column if not exists price numeric(12,2);
alter table tires add column if not exists supplier text;
alter table tires add column if not exists added_on date;

-- На одному колесі може стояти шина і диск: унікальність окремо для дисків і для шин.
drop index if exists tires_one_per_position;
create unique index tires_one_per_position on tires (vehicle_id, position, (kind = 'rim')) where status = 'on';

-- ===== 0005_parts.sql =====
-- Склад запчастин (фари, патрубки, фільтри…) і зв'язок складу з рахунками.
create table if not exists parts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text,
  qty numeric not null default 0 check (qty >= 0),
  unit text default 'шт',
  price numeric(12,2),
  supplier text,
  notes text,
  added_on date not null default current_date,
  inbox_id uuid references inbox(id) on delete set null
);
alter table parts enable row level security;
create policy "admins_all" on parts for all to authenticated using (not is_driver()) with check (not is_driver());

-- Шина зі складу: витрата на машину пишеться при першому встановленні, не при покупці.
alter table tires add column if not exists expense_id uuid references expenses(id) on delete set null;
alter table tires add column if not exists inbox_id uuid references inbox(id) on delete set null;

-- Запчастина: що це, який, фірма — окремо, щоб картки читались однаково.
alter table parts add column if not exists spec text;
alter table parts add column if not exists brand text;

-- Км водія: період «з — по» і як видати зарплату.
alter table km_reports add column if not exists period_from date;
alter table km_reports add column if not exists period_to date;
alter table km_reports add column if not exists pay_method text check (pay_method in ('cash', 'card'));
alter table km_reports add column if not exists card_number text;
alter table km_reports add column if not exists card_holder text;
alter table drivers add column if not exists pay_method text check (pay_method in ('cash', 'card'));
alter table drivers add column if not exists card_number text;
alter table drivers add column if not exists card_holder text;

-- Водій просить відпустку і передає машину: адмін підтверджує.
alter table calendar_events add column if not exists status text check (status in ('pending', 'approved', 'rejected'));
alter table handovers add column if not exists status text check (status in ('pending', 'done', 'rejected'));
alter table handovers add column if not exists requested_by uuid references drivers(id) on delete set null;
create policy "driver_ask_vacation" on calendar_events for insert to authenticated
  with check (is_driver() and kind = 'vacation' and driver_id = my_driver_id() and status = 'pending');
create policy "driver_read_own_events" on calendar_events for select to authenticated using (is_driver() and driver_id = my_driver_id());
create policy "driver_handover_request" on handovers for insert to authenticated
  with check (is_driver() and status = 'pending' and requested_by = my_driver_id()
    and vehicle_id in (select id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)));

-- ===== 0006_tire_requests.sql =====
-- Заміна кількох коліс: водій надсилає, адмін погоджує — тоді шини стають на машину.
create table if not exists tire_requests (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  positions text[] not null,
  brand text,
  size text,
  year int,
  is_new boolean not null default true,
  km_before int,
  tread_mm numeric,
  old_to text not null default 'stock' check (old_to in ('stock', 'repair', 'scrapped')),
  odometer_km int,
  date date not null default current_date,
  note text,
  photo_path text,
  driver_id uuid references drivers(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
alter table tire_requests enable row level security;
create policy "admins_all" on tire_requests for all to authenticated using (not is_driver()) with check (not is_driver());
create policy "driver_read_tire_requests" on tire_requests for select to authenticated using (driver_id = my_driver_id());
create policy "driver_send_tire_request" on tire_requests for insert to authenticated
  with check (is_driver() and driver_id = my_driver_id() and status = 'pending'
    and vehicle_id in (select id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)
      union select trailer_id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)));

-- ===== 0007_telegram_bot.sql =====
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

-- ===== 0008_admins_only.sql =====
-- Захист: адмін — лише той, чия пошта в списку app_admins. Раніше адміном вважався
-- будь-який залогінений, хто не водій; якщо реєстрацію в Supabase забули вимкнути,
-- чужа людина могла б зареєструватися і все бачити. Тепер такий акаунт не бачить нічого.
create table if not exists app_admins (
  email text primary key,
  name text,
  created_at timestamptz not null default now()
);
alter table app_admins enable row level security;
drop policy if exists "admin_reads_self" on app_admins;
create policy "admin_reads_self" on app_admins for select to authenticated using (lower(email) = lower(auth.jwt() ->> 'email'));

create or replace function is_admin() returns boolean language sql stable security definer as $$
  select exists (select 1 from app_admins where lower(email) = lower(auth.jwt() ->> 'email'));
$$;

-- Усі правила «admins_all» тепер перевіряють список адмінів.
do $$
declare r record;
begin
  for r in select tablename from pg_policies where schemaname = 'public' and policyname = 'admins_all' loop
    execute format('drop policy "admins_all" on %I', r.tablename);
    execute format('create policy "admins_all" on %I for all to authenticated using (is_admin()) with check (is_admin())', r.tablename);
  end loop;
end $$;

-- Файли: адміни — усі; водій може завантажити чек чи фото і бачить лише те, що завантажив сам.
drop policy if exists "owners_documents" on storage.objects;
drop policy if exists "admins_files" on storage.objects;
drop policy if exists "driver_upload" on storage.objects;
drop policy if exists "driver_own_files" on storage.objects;
create policy "admins_files" on storage.objects for all to authenticated
  using (bucket_id = 'documents' and is_admin()) with check (bucket_id = 'documents' and is_admin());
create policy "driver_upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and is_driver());
create policy "driver_own_files" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and is_driver() and owner = auth.uid());

-- Шаблони зарплати і обов'язковий мінімум на складі.

-- Шаблон: км × ставка − фіксоване відрахування за місяць − те, що Нова пошта виплатила водію сама.
create table if not exists pay_templates (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  km_rate numeric(10,2) not null,
  monthly_deduction numeric(12,2) not null default 0,
  np_offset boolean not null default false,
  note text,
  sort int not null default 0
);
alter table pay_templates enable row level security;
drop policy if exists "admins_all" on pay_templates;
drop policy if exists "read_pay_templates" on pay_templates;
create policy "admins_all" on pay_templates for all to authenticated using (is_admin()) with check (is_admin());
-- Водій бачить шаблони, щоб у кабінеті було видно, як рахується його зарплата.
create policy "read_pay_templates" on pay_templates for select to authenticated using (true);

insert into pay_templates (id, name, km_rate, monthly_deduction, np_offset, note, sort) values
  ('np', 'З бронюванням від Нової пошти', 6.5, 0, true, 'Пошта платить частину зарплати сама: водій шле суму і скрін, ми віднімаємо', 1),
  ('other', 'Бронювання не від НП', 7, 15500, false, 'Від км віднімаємо фіксовану суму за місяць', 2),
  ('own', 'Зі своїм бронюванням', 7.5, 0, false, 'Просто ставка за км', 3)
on conflict (id) do nothing;

-- Водій: шаблон і, якщо треба, своє відрахування (своя ставка — це вже наявне km_rate).
alter table drivers add column if not exists pay_template_id text references pay_templates(id) on delete set null;
alter table drivers add column if not exists pay_deduction numeric(12,2);

-- Звіт км: скільки пошта виплатила сама і скрін цієї виплати.
alter table km_reports add column if not exists np_paid numeric(12,2);
alter table km_reports add column if not exists np_screenshot_path text;

-- Склад: обов'язковий мінімум і ціни попередніх покупок.
alter table parts add column if not exists min_qty numeric;
alter table parts add column if not exists price_history jsonb not null default '[]';

grant select, insert, update, delete on pay_templates to authenticated, service_role;

-- ВАЖЛИВО: замініть дві пошти нижче на ваші (ті, з якими входите в програму), потім Run.
insert into app_admins (email, name) values ('ВАША@ПОШТА', 'Назар'), ('ПОШТА_БАТЬКА@ПОШТА', 'Батько')
  on conflict (email) do nothing;

-- Нові проєкти Supabase не видають ролям доступ до таблиць, створених через SQL.
-- Без цього сайт пише «permission denied for table ...». Хто що бачить — і далі вирішує RLS.
grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;

-- ===== 0011_partners_owners.sql =====
-- Власники фур і окремі кабінети для партнерів.
-- Запустіть цей файл один раз: Supabase → SQL Editor → вставити → Run. Повторний запуск нічого не зламає.
--
-- Кожен запис належить одному «кабінету» (org_id): 'main' — наша фірма, інакше — id партнера.
-- Партнер працює з усією програмою, але база віддає йому лише записи його кабінету.

-- ---------- власники, партнери, головний адмін ----------

create table if not exists owners (
  id text primary key default gen_random_uuid()::text,
  name text not null,
  kind text not null default 'own' check (kind in ('own', 'partner')), -- own: наші; partner: окремий кабінет
  note text,
  sort int not null default 0,
  created_at timestamptz not null default now()
);
insert into owners (id, name, kind, sort) values ('nazar', 'Назар', 'own', 1), ('marian', 'Марян', 'own', 2)
  on conflict (id) do nothing;

create table if not exists partner_users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  owner_id text not null references owners(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table app_admins add column if not exists id uuid not null default gen_random_uuid();
alter table app_admins add column if not exists is_head boolean not null default false;
-- Головний адмін: лише він дає і забирає доступи.
update app_admins set is_head = true where name = 'Назар' and not exists (select 1 from app_admins where is_head);

-- Пошта з токена, малими літерами (null — сервісний ключ або фонове завдання).
create or replace function jwt_email() returns text language sql stable as $$
  select lower(nullif(auth.jwt() ->> 'email', ''));
$$;
create or replace function is_head() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from app_admins where lower(email) = jwt_email() and is_head);
$$;
-- Кабінет партнера, який увійшов (null, якщо це не партнер). Адмін ніколи не партнер.
create or replace function my_org() returns text language sql stable security definer set search_path = public as $$
  select p.owner_id from partner_users p join owners o on o.id = p.owner_id and o.kind = 'partner'
  where lower(p.email) = jwt_email() and not is_admin() limit 1;
$$;

-- ---------- чий запис ----------

do $$
declare t text;
begin
  foreach t in array array['vehicles','drivers','vehicle_direction_history','documents','expenses','km_rates','income','acts','act_lines',
    'inbox','handovers','change_log','calendar_events','reminder_log','driver_ledger','payslips','month_closes','tires','tire_events','trips',
    'problems','km_reports','parts','tire_requests','tg_links','tg_notices','pay_templates']
  loop
    execute format('alter table %I add column if not exists org_id text not null default ''main''', t);
    execute format('create index if not exists %I on %I (org_id)', t || '_org', t);
  end loop;
end $$;

alter table vehicles add column if not exists owner_id text references owners(id) on delete restrict;
-- Чи можна показувати цю фуру на GPS у кабінеті партнера. Вмикає лише адмін: номер, який партнер вписав сам, не відкриває чужий трекер.
alter table vehicles add column if not exists gps_ok boolean not null default false;

-- Місяць закриває кожен кабінет окремо.
alter table month_closes drop constraint if exists month_closes_month_key;
create unique index if not exists month_closes_org_month on month_closes (org_id, month);
alter table payslips drop constraint if exists payslips_driver_id_month_key;
create unique index if not exists payslips_org_driver_month on payslips (org_id, driver_id, month);

create or replace function my_driver_org() returns text language sql stable security definer set search_path = public as $$
  select org_id from drivers where lower(email) = jwt_email() limit 1;
$$;
create or replace function moving() returns boolean language sql stable as $$
  select coalesce(current_setting('kt.moving', true), '') = '1';
$$;

-- Фура: кабінет визначає власник. Партнер і водій власника змінити не можуть.
create or replace function vehicle_org() returns trigger language plpgsql security definer set search_path = public as $$
declare po text := my_org(); boss boolean := is_admin() or jwt_email() is null;
begin
  if tg_op = 'INSERT' and po is not null then
    new.owner_id := po;
    new.gps_ok := false;
  elsif tg_op = 'UPDATE' and not boss then
    new.owner_id := old.owner_id;
    new.gps_ok := old.gps_ok and new.plate = old.plate;
  end if;
  if tg_op = 'UPDATE' and new.owner_id is distinct from old.owner_id and not moving() and
     coalesce((select id from owners where id = new.owner_id and kind = 'partner'), 'main') <> old.org_id then
    raise exception 'Фуру між кабінетами переносить лише move_vehicle()';
  end if;
  new.org_id := coalesce((select id from owners where id = new.owner_id and kind = 'partner'), 'main');
  -- Водії й причіп мають бути з того самого кабінету.
  if not moving() then
    if exists (select 1 from drivers where id in (new.current_driver_id, new.second_driver_id) and org_id <> new.org_id)
       or exists (select 1 from vehicles where id = new.trailer_id and org_id <> new.org_id) then
      raise exception 'Водій або причіп належить іншому власнику';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists vehicle_org on vehicles;
create trigger vehicle_org before insert or update on vehicles for each row execute function vehicle_org();

-- Решта записів: кабінет береться від машини чи водія, до яких вони належать.
create or replace function record_org() returns trigger language plpgsql security definer set search_path = public as $$
declare
  j jsonb := to_jsonb(new); o jsonb; k text; org text; keys text[];
begin
  if moving() then return new; end if;
  -- Зарплатні записи йдуть за водієм, усе інше — за машиною.
  keys := case when tg_table_name in ('driver_ledger','payslips','km_reports','tg_links') then array['driver_id','vehicle_id']
               when tg_table_name = 'act_lines' then array['act_id']
               when tg_table_name = 'reminder_log' then array['document_id']
               when tg_table_name = 'income' then array['vehicle_id','act_id']
               when tg_table_name = 'change_log' then array['entity_id']
               else array['vehicle_id','trailer_id','driver_id'] end;
  if tg_op = 'UPDATE' then
    o := to_jsonb(old);
    if (select bool_and((j -> x) is not distinct from (o -> x)) from unnest(keys) x) then
      new.org_id := old.org_id;
      return new;
    end if;
  end if;
  foreach k in array keys loop
    continue when org is not null or (j ->> k) is null;
    org := case k
      when 'driver_id' then (select d.org_id from drivers d where d.id = (j ->> k)::uuid)
      when 'act_id' then (select a.org_id from acts a where a.id = (j ->> k)::uuid)
      when 'document_id' then (select d.org_id from documents d where d.id = (j ->> k)::uuid)
      when 'entity_id' then case j ->> 'entity'
        when 'vehicle' then (select v.org_id from vehicles v where v.id::text = j ->> k)
        when 'driver' then (select d.org_id from drivers d where d.id::text = j ->> k)
        when 'ledger' then (select d.org_id from drivers d where d.id::text = j ->> k) end
      else (select v.org_id from vehicles v where v.id = (j ->> k)::uuid) end;
  end loop;
  if org is null then
    if tg_op = 'UPDATE' then org := old.org_id;                       -- напр. шину зняли на склад: власник той самий
    elsif is_admin() or jwt_email() is null then org := new.org_id;   -- адмін (або фонове завдання) вказує кабінет сам
    else org := coalesce(my_org(), my_driver_org(), 'main'); end if;
  end if;
  new.org_id := org;
  -- Партнер не бачить пошти наших адмінів в історії своєї фури.
  if tg_table_name = 'change_log' and org <> 'main' and is_admin() then
    new := jsonb_populate_record(new, '{"changed_by": "KrilTrans"}');
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['vehicle_direction_history','documents','expenses','km_rates','income','acts','act_lines',
    'inbox','handovers','change_log','calendar_events','reminder_log','driver_ledger','payslips','month_closes','tires','tire_events','trips',
    'problems','km_reports','parts','tire_requests','tg_links','tg_notices','pay_templates']
  loop
    execute format('drop trigger if exists record_org on %I', t);
    execute format('create trigger record_org before insert or update on %I for each row execute function record_org()', t);
  end loop;
end $$;

-- Водій належить кабінету того, хто його додав.
create or replace function driver_org() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if moving() then return new; end if;
  if tg_op = 'UPDATE' then new.org_id := old.org_id;
  elsif my_org() is not null then new.org_id := my_org(); end if;
  -- Шаблон зарплати лише зі свого кабінету.
  if new.pay_template_id is not null and not exists (select 1 from pay_templates where id = new.pay_template_id and org_id = new.org_id) then
    raise exception 'Шаблон зарплати належить іншому власнику';
  end if;
  return new;
end $$;
drop trigger if exists driver_org on drivers;
create trigger driver_org before insert or update on drivers for each row execute function driver_org();

create or replace function driver_self_guard() returns trigger language plpgsql as $$
begin
  if is_driver() and not is_admin() and my_org() is null and (new.full_name is distinct from old.full_name or new.km_rate is distinct from old.km_rate
      or new.email is distinct from old.email or new.status is distinct from old.status
      or new.pay_template_id is distinct from old.pay_template_id or new.pay_deduction is distinct from old.pay_deduction
      or new.telegram_chat_id is distinct from old.telegram_chat_id) then
    raise exception 'Водій не може змінювати ці поля';
  end if;
  return new;
end $$;

-- ---------- правила доступу ----------

alter table owners enable row level security;
alter table partner_users enable row level security;
drop policy if exists "admins_all" on owners;
create policy "admins_all" on owners for all to authenticated using (is_admin()) with check (is_admin());
drop policy if exists "partner_reads_self" on owners;
create policy "partner_reads_self" on owners for select to authenticated using (id = my_org());
drop policy if exists "admins_read" on partner_users;
create policy "admins_read" on partner_users for select to authenticated using (is_admin());
drop policy if exists "head_manages" on partner_users;
create policy "head_manages" on partner_users for all to authenticated using (is_head()) with check (is_head());
drop policy if exists "partner_reads_self" on partner_users;
create policy "partner_reads_self" on partner_users for select to authenticated using (lower(email) = jwt_email());
drop policy if exists "admins_read" on app_admins;
create policy "admins_read" on app_admins for select to authenticated using (is_admin());
-- Головний адмін додає й прибирає адмінів, але не може прибрати головного.
drop policy if exists "head_adds" on app_admins;
create policy "head_adds" on app_admins for insert to authenticated with check (is_head() and not is_head);
drop policy if exists "head_removes" on app_admins;
create policy "head_removes" on app_admins for delete to authenticated using (is_head() and not is_head);

-- Партнер: повний доступ, але лише до записів свого кабінету.
do $$
declare t text;
begin
  foreach t in array array['drivers','vehicle_direction_history','documents','expenses','km_rates','income','acts','act_lines',
    'inbox','handovers','change_log','calendar_events','reminder_log','driver_ledger','payslips','month_closes','tires','tire_events','trips',
    'problems','km_reports','parts','tire_requests','tg_links','tg_notices','pay_templates']
  loop
    execute format('drop policy if exists "partner_own" on %I', t);
    execute format('create policy "partner_own" on %I for all to authenticated using (org_id = (select my_org())) with check (org_id = (select my_org()))', t);
  end loop;
end $$;
-- Фуру партнер може додати й змінити, але не видалити.
drop policy if exists "partner_read" on vehicles;
create policy "partner_read" on vehicles for select to authenticated using (org_id = (select my_org()));
drop policy if exists "partner_add" on vehicles;
create policy "partner_add" on vehicles for insert to authenticated with check (org_id = (select my_org()));
drop policy if exists "partner_edit" on vehicles;
create policy "partner_edit" on vehicles for update to authenticated using (org_id = (select my_org())) with check (org_id = (select my_org()));
drop policy if exists "partner_read_directions" on directions;
create policy "partner_read_directions" on directions for select to authenticated using (my_org() is not null);

-- Водій бачить машини, акти, шини й проблеми лише свого кабінету.
do $$
declare r record;
begin
  for r in select * from (values ('vehicles','driver_read_vehicles'),('acts','driver_read_acts'),('act_lines','driver_read_act_lines'),
    ('handovers','driver_read_handovers'),('tires','driver_read_tires'),('tire_events','driver_read_tire_events'),('problems','driver_read_problems')) x(t, p)
  loop
    execute format('drop policy if exists %I on %I', r.p, r.t);
    execute format('create policy %I on %I for select to authenticated using (org_id = (select my_driver_org()))', r.p, r.t);
  end loop;
end $$;
drop policy if exists "read_pay_templates" on pay_templates;
create policy "read_pay_templates" on pay_templates for select to authenticated using (org_id = (select my_driver_org()));

-- Файли: партнер завантажує свої; чужі для нього відкриває програма після перевірки, що файл із його запису.
drop policy if exists "partner_upload" on storage.objects;
create policy "partner_upload" on storage.objects for insert to authenticated with check (bucket_id = 'documents' and my_org() is not null);
drop policy if exists "partner_own_files" on storage.objects;
create policy "partner_own_files" on storage.objects for select to authenticated using (bucket_id = 'documents' and my_org() is not null and owner = auth.uid());

-- ---------- перенести фуру між власниками ----------

-- p_history: чи віддати й минулі витрати, доходи, акти, рейси, передачі. Якщо ні, вони лишаються в попереднього власника.
create or replace function move_vehicle(p_vehicle uuid, p_owner text, p_trailer boolean, p_drivers boolean, p_history boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  v vehicles; was text; now_org text; units uuid[]; crew uuid[]; t text;
begin
  if not is_admin() and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then raise exception 'Лише для адміна'; end if;
  select * into v from vehicles where id = p_vehicle for update;
  if not found then raise exception 'Машину не знайдено'; end if;
  if p_owner is not null and not exists (select 1 from owners where id = p_owner) then raise exception 'Власника не знайдено'; end if;
  was := v.org_id;
  now_org := coalesce((select id from owners where id = p_owner and kind = 'partner'), 'main');
  perform set_config('kt.moving', '1', true);
  units := array[v.id] || case when p_trailer and v.trailer_id is not null then array[v.trailer_id] else '{}'::uuid[] end;
  update vehicles set owner_id = p_owner, gps_ok = true where id = any(units);

  if now_org <> was then
    crew := array_remove(array[v.current_driver_id, v.second_driver_id], null);
    if not p_trailer then update vehicles set trailer_id = null where id = v.id; end if;
    -- Причіп переносять без фури, або водії лишаються: розчіпляємо, щоб кабінети не змішались.
    update vehicles set trailer_id = null where trailer_id = any(units) and not (id = any(units));
    if p_drivers then
      -- Умови оплати в кожного власника свої.
      update drivers set org_id = now_org, pay_template_id = null, km_rate = null, pay_deduction = null, requested_vehicle_id = null where id = any(crew);
      update vehicles set current_driver_id = null where current_driver_id = any(crew) and not (id = any(units));
      update vehicles set second_driver_id = null where second_driver_id = any(crew) and not (id = any(units));
      update documents set org_id = now_org where driver_id = any(crew);
      update tg_links set org_id = now_org where driver_id = any(crew);
    else
      update vehicles set current_driver_id = null, second_driver_id = null where id = v.id;
      crew := '{}';
    end if;
    -- З машиною завжди йдуть її документи, шини на ній, відкриті проблеми й майбутні події.
    update documents set org_id = now_org where vehicle_id = any(units);
    update tires set org_id = now_org where vehicle_id = any(units);
    update problems set org_id = now_org where (vehicle_id = any(units) or trailer_id = any(units)) and status = 'open';
    update calendar_events set org_id = now_org where vehicle_id = any(units) and not done and coalesce(ends_on, starts_on) >= current_date;
    if p_history then
      foreach t in array array['expenses','income','acts','trips','tire_events','problems','handovers','calendar_events','vehicle_direction_history','tire_requests','km_rates'] loop
        execute format('update %I set org_id = $1 where vehicle_id = any($2)', t) using now_org, units;
      end loop;
      update act_lines set org_id = now_org where act_id in (select id from acts where vehicle_id = any(units));
      update change_log set org_id = now_org, changed_by = case when now_org = 'main' then changed_by else 'KrilTrans' end
        where (entity = 'vehicle' and entity_id in (select unnest(units)::text)) or (entity in ('driver','ledger') and entity_id in (select unnest(crew)::text));
      foreach t in array array['driver_ledger','payslips','km_reports'] loop
        execute format('update %I set org_id = $1 where driver_id = any($2)', t) using now_org, crew;
      end loop;
    end if;
  end if;
  perform set_config('kt.moving', '', true);
end $$;
revoke all on function move_vehicle(uuid, text, boolean, boolean, boolean) from public, anon;
grant execute on function move_vehicle(uuid, text, boolean, boolean, boolean) to authenticated, service_role;

grant select, insert, update, delete on owners, partner_users, app_admins to authenticated, service_role;
notify pgrst, 'reload schema';

-- Чиї фури показувати в нашій фірмі, і паролі, які видає головний адмін.
-- Запустіть після 0011: Supabase → SQL Editor → вставити → Run. Повторний запуск нічого не зламає.

-- true: ведемо фури партнера як свої (видно в автопарку, грошах, зарплаті); false: вони лише в його кабінеті.
-- Самого партнера це не стосується: він завжди бачить тільки своє.
alter table owners add column if not exists shared boolean not null default true;

-- Видані паролі, зашифровані ключем сервера. Читає лише сервер програми й показує лише головному адміну.
create table if not exists access_logins (
  email text primary key,
  secret text not null,
  updated_at timestamptz not null default now()
);
alter table access_logins enable row level security; -- правил немає навмисно: ніхто, крім сервера
revoke all on access_logins from public, anon, authenticated;
grant select, insert, update, delete on access_logins to service_role;

-- Коли ми ведемо фуру партнера, у його записах замість пошти наших адмінів стоїть «KrilTrans».
create or replace function hide_admin_email() returns trigger language plpgsql security definer set search_path = public as $$
declare a text; j text := to_jsonb(new)::text; was text := j;
begin
  if new.org_id = 'main' then return new; end if;
  for a in select email from app_admins loop
    if position(lower(a) in lower(j)) > 0 then
      j := regexp_replace(j, regexp_replace(a, '([.+*?^$()\[\]{}|\\-])', '\\\1', 'g'), 'KrilTrans', 'gi');
    end if;
  end loop;
  if j <> was then new := jsonb_populate_record(new, j::jsonb); end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['expenses','income','acts','handovers','change_log','calendar_events','driver_ledger','payslips','month_closes',
    'tire_events','trips','problems','km_reports','tire_requests']
  loop
    execute format('drop trigger if exists zz_hide_admin_email on %I', t);
    execute format('create trigger zz_hide_admin_email before insert or update on %I for each row execute function hide_admin_email()', t);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- Галочки по власнику (GPS, гроші, зарплата) і наш водій на фурі партнера.
-- Запустіть після 0012: Supabase → SQL Editor → вставити → Run. Повторний запуск нічого не зламає.

alter table owners add column if not exists shared boolean not null default true;        -- фури, ремонти, документи, проблеми
alter table owners add column if not exists share_gps boolean not null default true;     -- його фури на нашій карті
alter table owners add column if not exists share_money boolean not null default false;  -- його витрати й доходи в наших підсумках
alter table owners add column if not exists share_pay boolean not null default false;    -- зарплата його водіїв і закриття його місяця

-- Наш водій на фурі партнера: у кабінеті партнера в нього окрема картка (ім'я й телефон) зі ставкою партнера.
-- Наша картка, зарплата й документи водія лишаються в нас, партнер їх не бачить.
alter table drivers add column if not exists linked_driver_id uuid references drivers(id) on delete set null;
create unique index if not exists drivers_one_guest_card on drivers (org_id, linked_driver_id) where linked_driver_id is not null;

create or replace function driver_org() returns trigger language plpgsql security definer set search_path = public as $$
declare boss boolean := is_admin() or jwt_email() is null;
begin
  if moving() then return new; end if;
  if tg_op = 'UPDATE' then new.org_id := old.org_id;
  elsif my_org() is not null then new.org_id := my_org(); end if;
  -- Пов'язати картку з нашим водієм може лише наш адмін.
  if not boss then
    if tg_op = 'INSERT' then new.linked_driver_id := null;
    elsif new.linked_driver_id is not null then new.linked_driver_id := old.linked_driver_id; end if;
  end if;
  if new.linked_driver_id is not null and (new.org_id = 'main' or not exists (select 1 from drivers where id = new.linked_driver_id and linked_driver_id is null)) then
    raise exception 'Невірна картка водія';
  end if;
  -- Шаблон зарплати лише зі свого кабінету.
  if new.pay_template_id is not null and not exists (select 1 from pay_templates where id = new.pay_template_id and org_id = new.org_id) then
    raise exception 'Шаблон зарплати належить іншому власнику';
  end if;
  return new;
end $$;

-- Усі картки людини, яка увійшла, і та, з якою вона зараз працює: на чиїй фурі, того й кабінет.
create or replace function my_driver_ids() returns setof uuid language sql stable security definer set search_path = public as $$
  select id from drivers where lower(email) = jwt_email()
  union
  select g.id from drivers g join drivers m on m.id = g.linked_driver_id where lower(m.email) = jwt_email();
$$;
create or replace function my_driver_id() returns uuid language sql stable security definer set search_path = public as $$
  select d.id from drivers d
  where d.id in (select my_driver_ids())
  order by exists (select 1 from vehicles v where d.id in (v.current_driver_id, v.second_driver_id)) desc, (d.linked_driver_id is null) desc, d.id
  limit 1;
$$;
create or replace function my_driver_org() returns text language sql stable security definer set search_path = public as $$
  select org_id from drivers where id = my_driver_id();
$$;
drop policy if exists "driver_read_self" on drivers;
create policy "driver_read_self" on drivers for select to authenticated using (id in (select my_driver_ids()));

notify pgrst, 'reload schema';

-- ===== 0014_driver_only_own_truck.sql =====
-- Водій бачить лише свою фуру й причіп. Раніше програма показувала тільки їх, але сама база
-- дозволяла водієві прочитати й інші машини свого кабінету. Тепер не дозволяє.
-- Запустіть після 0013: Supabase → SQL Editor → вставити → Run. Повторний запуск нічого не зламає.

-- Машини, які зараз за водієм: фура і причіп на ній.
create or replace function my_units() returns setof uuid language sql stable security definer set search_path = public as $$
  select id from vehicles where my_driver_id() in (current_driver_id, second_driver_id)
  union
  select trailer_id from vehicles where my_driver_id() in (current_driver_id, second_driver_id) and trailer_id is not null;
$$;
-- І ті, на яких він уже їздив: без них його минулі кілометри не порахувались би.
create or replace function my_known_vehicles() returns setof uuid language sql stable security definer set search_path = public as $$
  select my_units()
  union
  select vehicle_id from handovers
  where coalesce(status, 'done') = 'done' and (my_driver_id() = any(to_driver_ids) or my_driver_id() = any(from_driver_ids));
$$;

drop policy if exists "driver_read_vehicles" on vehicles;
create policy "driver_read_vehicles" on vehicles for select to authenticated
  using (org_id = (select my_driver_org()) and id in (select my_known_vehicles()));
drop policy if exists "driver_read_handovers" on handovers;
create policy "driver_read_handovers" on handovers for select to authenticated
  using (org_id = (select my_driver_org()) and vehicle_id in (select my_known_vehicles()));
drop policy if exists "driver_read_acts" on acts;
create policy "driver_read_acts" on acts for select to authenticated
  using (org_id = (select my_driver_org()) and vehicle_id in (select my_known_vehicles()));
drop policy if exists "driver_read_act_lines" on act_lines;
create policy "driver_read_act_lines" on act_lines for select to authenticated
  using (org_id = (select my_driver_org()) and act_id in (select a.id from acts a where a.vehicle_id in (select my_known_vehicles())));
drop policy if exists "driver_read_tires" on tires;
create policy "driver_read_tires" on tires for select to authenticated
  using (org_id = (select my_driver_org()) and vehicle_id in (select my_units()));
drop policy if exists "driver_read_tire_events" on tire_events;
create policy "driver_read_tire_events" on tire_events for select to authenticated
  using (org_id = (select my_driver_org()) and vehicle_id in (select my_units()));
drop policy if exists "driver_read_problems" on problems;
create policy "driver_read_problems" on problems for select to authenticated
  using (org_id = (select my_driver_org()) and (driver_id = (select my_driver_id()) or vehicle_id in (select my_units()) or trailer_id in (select my_units())));

-- У своїй фурі водій міняє лише пробіг: не причіп, не екіпаж, не власника.
create or replace function driver_vehicle_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if jwt_email() is not null and is_driver() and not is_admin() and my_org() is null
     and (to_jsonb(new) - 'odometer_km' - 'updated_at') is distinct from (to_jsonb(old) - 'odometer_km' - 'updated_at') then
    raise exception 'Водій може змінити лише пробіг';
  end if;
  return new;
end $$;
drop trigger if exists driver_vehicle_guard on vehicles;
create trigger driver_vehicle_guard before update on vehicles for each row execute function driver_vehicle_guard();

notify pgrst, 'reload schema';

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
