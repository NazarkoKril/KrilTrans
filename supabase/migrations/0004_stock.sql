-- Склад шин і дисків: вид, рік, ціна, постачальник, дата надходження.
alter table tires add column if not exists kind text not null default 'tire' check (kind in ('tire', 'rim', 'wheel'));
alter table tires add column if not exists year int;
alter table tires add column if not exists price numeric(12,2);
alter table tires add column if not exists supplier text;
alter table tires add column if not exists added_on date;

-- На одному колесі може стояти шина і диск: унікальність окремо для дисків і для шин.
drop index if exists tires_one_per_position;
create unique index tires_one_per_position on tires (vehicle_id, position, (kind = 'rim')) where status = 'on';
