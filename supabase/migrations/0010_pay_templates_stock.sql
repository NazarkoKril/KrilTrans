-- Шаблони зарплати і обов'язковий мінімум на складі.
-- Запустіть цей файл один раз: Supabase → SQL Editor → вставити → Run. Повторний запуск нічого не зламає.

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
