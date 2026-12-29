-- Чиї фури показувати в нашій фірмі, і паролі, які видає головний адмін.
-- Запустіть після 0011: Supabase → SQL Editor → вставити → Run. Повторний запуск нічого не зламає.

-- true: ведемо фури партнера як свої (видно в автопарку, грошах, зарплаті); false: вони лише в його кабінеті.
-- Самого партнера це не стосується: він завжди бачить тільки своє.
alter table owners add column if not exists shared boolean not null default true;

-- Видані паролі, зашифровані ключем сервера. Читає лише сервер програми й показує лише головному адміну.
create table if not exists access_logins (
  email text primary key,
  secret text not null,
  updated_at timestamptz not null default now()
);
alter table access_logins enable row level security; -- правил немає навмисно: ніхто, крім сервера
revoke all on access_logins from public, anon, authenticated;
grant select, insert, update, delete on access_logins to service_role;

-- Коли ми ведемо фуру партнера, у його записах замість пошти наших адмінів стоїть «KrilTrans».
create or replace function hide_admin_email() returns trigger language plpgsql security definer set search_path = public as $$
declare a text; j text := to_jsonb(new)::text; was text := j;
begin
  if new.org_id = 'main' then return new; end if;
  for a in select email from app_admins loop
    if position(lower(a) in lower(j)) > 0 then
      j := regexp_replace(j, regexp_replace(a, '([.+*?^$()\[\]{}|\\-])', '\\\1', 'g'), 'KrilTrans', 'gi');
    end if;
  end loop;
  if j <> was then new := jsonb_populate_record(new, j::jsonb); end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['expenses','income','acts','handovers','change_log','calendar_events','driver_ledger','payslips','month_closes',
    'tire_events','trips','problems','km_reports','tire_requests']
  loop
    execute format('drop trigger if exists zz_hide_admin_email on %I', t);
    execute format('create trigger zz_hide_admin_email before insert or update on %I for each row execute function hide_admin_email()', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
