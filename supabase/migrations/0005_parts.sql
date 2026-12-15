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
