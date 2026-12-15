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
