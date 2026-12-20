-- Ajustes menores al plan vigente, sin crear una versión nueva:
--  - qué día de la semana toca cada rutina (con la misma frecuencia por semana),
--  - el aparato de un ejercicio,
--  - un cambio leve de orden (decide la app: menos de UMBRAL_ORDEN lugares).
-- Cualquier otro cambio sigue yendo por guardar_plan, que crea la versión siguiente.
-- p_dias: [{ nombre, slots: [{ id, aparato, ... }] }]; el orden del arreglo es el orden del ejercicio.
create or replace function public.ajustar_plan_vigente(p_calendario jsonb, p_dias jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prog bigint;
  v_ver bigint;
  v_n int;
begin
  select id into v_prog from public.programa where activo and usuario_id = auth.uid() limit 1;
  if v_prog is null then
    raise exception 'No hay un plan activo';
  end if;
  select id into v_ver from public.programa_version where programa_id = v_prog order by numero desc limit 1;

  -- calendario
  delete from public.calendario_semana where version_id = v_ver and usuario_id = auth.uid();
  insert into public.calendario_semana (version_id, dia_semana, plantilla_id)
  select v_ver, (c.value->>'dia_semana')::int, p.id
  from jsonb_array_elements(p_calendario) c
  join public.plantilla p on p.version_id = v_ver and p.nombre = c.value->>'dia';

  select count(*) into v_n from public.calendario_semana where version_id = v_ver;
  if v_n > 0 then
    update public.programa set sesiones_por_semana = v_n where id = v_prog;
  end if;

  -- aparato y orden de los ejercicios de la versión vigente
  update public.plantilla_ejercicio pe
  set aparato = x.aparato, orden = x.orden::int
  from (
    select (s.value->>'id')::bigint as id, s.value->>'aparato' as aparato, s.ord as orden
    from jsonb_array_elements(p_dias) d,
         jsonb_array_elements(d.value->'slots') with ordinality as s(value, ord)
    where s.value->>'id' is not null
  ) x
  where pe.id = x.id
    and pe.usuario_id = auth.uid()
    and pe.plantilla_id in (select id from public.plantilla where version_id = v_ver and usuario_id = auth.uid());
end;
$$;

revoke execute on function public.ajustar_plan_vigente(jsonb, jsonb) from public, anon;
grant execute on function public.ajustar_plan_vigente(jsonb, jsonb) to authenticated;
