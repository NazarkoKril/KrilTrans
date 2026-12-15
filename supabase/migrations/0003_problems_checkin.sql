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
