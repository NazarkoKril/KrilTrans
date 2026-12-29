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
insert into owners (id, name, kind, sort) values ('nazar', 'Назар', 'own', 1), ('marian', 'Марян (батько)', 'own', 2)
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
