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
