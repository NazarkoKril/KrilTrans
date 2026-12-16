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

-- ВАЖЛИВО: впишіть пошти адмінів (ті, з якими входите в програму) і виконайте цей рядок окремо:
-- insert into app_admins (email, name) values ('ваша@пошта', 'Назар'), ('пошта.батька@пошта', 'Батько');
