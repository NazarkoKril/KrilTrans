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
