-- Superseries: dos ejercicios del mismo día (o sesión) con el mismo número van juntos.
begin;
alter table public.plantilla_ejercicio add column superserie smallint;
alter table public.sesion_ejercicio add column superserie smallint;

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
      insert into public.plantilla_ejercicio (plantilla_id, orden, musculo_id, tipo, ejercicio_id, aparato, peso_kg, series, reps, superserie)
      select v_pl, j, e.musculo_id, e.tipo, e.id, s->>'aparato', (s->>'peso_kg')::numeric, (s->>'series')::int, (s->>'reps')::int, (s->>'superserie')::smallint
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
    insert into public.sesion_ejercicio (sesion_id, orden, slot_id, ejercicio_id, aparato, estado, motivo, superserie)
    values (
      v_ses, i,
      (e->>'slot_id')::bigint,
      (e->>'ejercicio_id')::bigint,
      e->>'aparato',
      coalesce(e->>'estado', 'hecho'),
      nullif(e->>'motivo', ''),
      (e->>'superserie')::smallint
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
    insert into public.sesion_ejercicio (sesion_id, orden, slot_id, ejercicio_id, aparato, estado, motivo, superserie)
    values (
      p_id, i,
      (e->>'slot_id')::bigint,
      (e->>'ejercicio_id')::bigint,
      e->>'aparato',
      coalesce(e->>'estado', 'hecho'),
      nullif(e->>'motivo', ''),
      (e->>'superserie')::smallint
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

commit;
