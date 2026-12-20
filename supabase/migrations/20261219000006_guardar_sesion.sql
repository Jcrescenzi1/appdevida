-- Guarda una sesión de entrenamiento completa (sesión, ejercicios y series) en una sola transacción.
-- p_ejercicios: [{ slot_id, ejercicio_id, aparato, estado, motivo, series: [{ reps, carga_kg, segundos, plan_reps, plan_carga_kg }] }]
create or replace function public.guardar_sesion(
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
  v_ses bigint;
  v_se bigint;
  e jsonb;
  s jsonb;
  i int := 0;
  j int;
begin
  insert into public.sesion (fecha, tipo, version_id, plantilla_id, duracion_min, nota)
  values (p_fecha, 'gimnasio', p_version_id, p_plantilla_id, p_duracion_min, nullif(p_nota, ''))
  returning id into v_ses;

  for e in select value from jsonb_array_elements(p_ejercicios) loop
    i := i + 1;
    insert into public.sesion_ejercicio (sesion_id, orden, slot_id, ejercicio_id, aparato, estado, motivo)
    values (
      v_ses, i,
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

  return v_ses;
end;
$$;

revoke execute on function public.guardar_sesion(date, bigint, bigint, int, text, jsonb) from public, anon;
grant execute on function public.guardar_sesion(date, bigint, bigint, int, text, jsonb) to authenticated;
