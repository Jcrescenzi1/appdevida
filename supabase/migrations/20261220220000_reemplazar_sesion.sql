-- Reemplaza el contenido de una sesión de gimnasio ya guardada (edición), en una sola transacción.
-- Mantiene el id de la sesión; borra y vuelve a insertar sus ejercicios y series.
create or replace function public.reemplazar_sesion(
  p_id bigint,
  p_fecha date,
  p_version_id bigint,
  p_plantilla_id bigint,
  p_duracion_min int,
  p_nota text,
  p_ejercicios jsonb
)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_se bigint;
  e jsonb;
  s jsonb;
  i int := 0;
  j int;
begin
  update public.sesion
     set fecha = p_fecha,
         version_id = p_version_id,
         plantilla_id = p_plantilla_id,
         duracion_min = p_duracion_min,
         nota = nullif(p_nota, '')
   where id = p_id and tipo = 'gimnasio';
  if not found then
    raise exception 'Sesión no encontrada';
  end if;

  delete from public.sesion_ejercicio where sesion_id = p_id;

  for e in select value from jsonb_array_elements(p_ejercicios) loop
    i := i + 1;
    insert into public.sesion_ejercicio (sesion_id, orden, slot_id, ejercicio_id, aparato, estado, motivo)
    values (
      p_id, i,
      (e->>'slot_id')::bigint,
      (e->>'ejercicio_id')::bigint,
      e->>'aparato',
      coalesce(e->>'estado', 'hecho'),
      nullif(e->>'motivo', '')
    )
    returning id into v_se;

    j := 0;
    for s in select value from jsonb_array_elements(coalesce(e->'series', '[]'::jsonb)) loop
      j := j + 1;
      insert into public.serie (sesion_ejercicio_id, numero, reps, carga_kg, segundos, plan_reps, plan_carga_kg)
      values (
        v_se, j,
        (s->>'reps')::int,
        (s->>'carga_kg')::numeric,
        (s->>'segundos')::int,
        (s->>'plan_reps')::int,
        (s->>'plan_carga_kg')::numeric
      );
    end loop;
  end loop;

  return p_id;
end;
$$;

revoke execute on function public.reemplazar_sesion(bigint, date, bigint, bigint, int, text, jsonb) from public, anon;
grant execute on function public.reemplazar_sesion(bigint, date, bigint, bigint, int, text, jsonb) to authenticated;
