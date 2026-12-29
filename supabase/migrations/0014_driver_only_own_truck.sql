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
