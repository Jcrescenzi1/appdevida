-- Guarda el plan como una versión nueva, todo en una sola transacción.
create or replace function public.guardar_plan(
  p_estilo text,
  p_spw int,
  p_dias jsonb,
  p_calendario jsonb,
  p_nota text default null
)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_prog bigint;
  v_num int;
  v_ver bigint;
  v_pl bigint;
  d jsonb;
  s jsonb;
  i int := 0;
  j int;
begin
  select id into v_prog from public.programa where activo and usuario_id = auth.uid() limit 1;
  if v_prog is null then
    insert into public.programa (nombre, estilo, sesiones_por_semana) values (p_estilo, p_estilo, p_spw)
    returning id into v_prog;
  else
    update public.programa set nombre = p_estilo, estilo = p_estilo, sesiones_por_semana = p_spw where id = v_prog;
  end if;

  select coalesce(max(numero), 0) + 1 into v_num from public.programa_version where programa_id = v_prog;
  insert into public.programa_version (programa_id, numero, nota) values (v_prog, v_num, p_nota)
  returning id into v_ver;

  for d in select value from jsonb_array_elements(p_dias) loop
    i := i + 1;
    insert into public.plantilla (version_id, nombre, orden) values (v_ver, d->>'nombre', i)
    returning id into v_pl;
    j := 0;
    for s in select value from jsonb_array_elements(d->'slots') loop
      j := j + 1;
      insert into public.plantilla_ejercicio (plantilla_id, orden, musculo_id, tipo, ejercicio_id, aparato, peso_kg, series, reps)
      select v_pl, j, e.musculo_id, e.tipo, e.id, s->>'aparato', (s->>'peso_kg')::numeric, (s->>'series')::int, (s->>'reps')::int
      from public.ejercicio e
      where e.id = (s->>'ejercicio_id')::bigint and e.usuario_id = auth.uid();
    end loop;
  end loop;

  insert into public.calendario_semana (version_id, dia_semana, plantilla_id)
  select v_ver, (c.value->>'dia_semana')::int, p.id
  from jsonb_array_elements(p_calendario) c
  join public.plantilla p on p.version_id = v_ver and p.nombre = c.value->>'dia';

  return v_num;
end;
$$;

revoke execute on function public.guardar_plan(text, int, jsonb, jsonb, text) from public, anon;
grant execute on function public.guardar_plan(text, int, jsonb, jsonb, text) to authenticated;
