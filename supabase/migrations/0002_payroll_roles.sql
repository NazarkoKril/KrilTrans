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
