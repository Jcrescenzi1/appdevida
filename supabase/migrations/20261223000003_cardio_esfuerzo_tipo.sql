-- Cardio: esfuerzo percibido (opcional) y tipo de actividad
alter table public.sesion
  add column esfuerzo smallint check (esfuerzo is null or esfuerzo between 1 and 10);

alter table public.tipo_actividad
  add column tipo text not null default 'deporte' check (tipo in ('recuperacion', 'deporte'));

update public.tipo_actividad set tipo = 'recuperacion' where nombre = 'Caminata';

update public.tipo_actividad a set nombre = 'Carrera'
where a.nombre = 'Correr'
  and not exists (select 1 from public.tipo_actividad b where b.usuario_id = a.usuario_id and b.nombre = 'Carrera');

-- Actividades nuevas para quienes ya tenían la lista cargada (MET aproximados)
insert into public.tipo_actividad (usuario_id, nombre, met, estimado, tipo)
select u.usuario_id, n.nombre, n.met, true, n.tipo
from (select distinct usuario_id from public.tipo_actividad) u
cross join (values
  ('Trote', 7.0, 'recuperacion'),
  ('Bici suave', 4.0, 'recuperacion'),
  ('Pasadas', 10.0, 'deporte'),
  ('Carrera', 9.8, 'deporte'),
  ('HIIT', 8.0, 'deporte')
) as n(nombre, met, tipo)
on conflict (usuario_id, nombre) do nothing;
