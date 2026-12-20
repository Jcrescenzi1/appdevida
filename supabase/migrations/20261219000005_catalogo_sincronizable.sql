-- Catálogo único y actualizable.
-- Los CSV de supabase/catalogo/ son la única fuente. Cada vez que se carga una versión nueva
-- (npm run catalogo) sube catalogo_base_version.version, y la copia de cada cuenta se pone al día
-- sola en el próximo ingreso: sembrar_catalogo() compara versiones y, si hace falta, actualiza.
--
-- Reglas de la actualización (por el código del ejercicio y el nombre del músculo):
--  - Lo que cambió en el catálogo pisa la copia de la cuenta (nombre, músculo, tipo, aparato, rangos, factores).
--  - Un ejercicio que ya no está en el catálogo se archiva, no se borra: el historial y los planes lo siguen usando.
--  - Un ejercicio nuevo se agrega. Los ids internos no cambian, así que nada del historial se rompe.
--  - Un músculo que se renombra en el CSV se crea como músculo nuevo; para renombrar sin duplicar hay que
--    hacerlo con un UPDATE puntual en la base.

create table public.catalogo_base_version (
  id boolean primary key default true check (id),
  version int not null,
  actualizado_en timestamptz not null default now()
);
insert into public.catalogo_base_version (version) values (1);
alter table public.catalogo_base_version enable row level security;
create policy lectura on public.catalogo_base_version for select to authenticated using (true);
grant select on public.catalogo_base_version to authenticated;

-- Versión del catálogo que tiene cada cuenta (0 = todavía no sincronizó)
alter table public.config add column catalogo_version int not null default 0;

create or replace function public.sembrar_catalogo()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_base int;
  v_cuenta int;
begin
  insert into public.config (usuario_id) values (auth.uid()) on conflict do nothing;

  select version into v_base from public.catalogo_base_version;
  select catalogo_version into v_cuenta from public.config where usuario_id = auth.uid();
  if v_cuenta >= v_base then
    return; -- ya está al día
  end if;

  insert into public.musculo (nombre, mv, mev, mav, mrv)
  select nombre, mv, mev, mav, mrv from public.catalogo_base_musculo
  on conflict (usuario_id, nombre) do update
    set mv = excluded.mv, mev = excluded.mev, mav = excluded.mav, mrv = excluded.mrv;

  insert into public.ejercicio (codigo, nombre, nombre_en, musculo_id, tipo, aparato, modalidad, patron, id_origen, archivado)
  select b.codigo, b.nombre, b.nombre_en, m.id, b.tipo, b.aparato, b.modalidad, b.patron, b.id_origen, not b.incluir
  from public.catalogo_base_ejercicio b
  join public.musculo m on m.nombre = b.musculo and m.usuario_id = auth.uid()
  on conflict (usuario_id, codigo) do update
    set nombre = excluded.nombre, nombre_en = excluded.nombre_en, musculo_id = excluded.musculo_id,
        tipo = excluded.tipo, aparato = excluded.aparato, modalidad = excluded.modalidad,
        patron = excluded.patron, id_origen = excluded.id_origen, archivado = excluded.archivado;

  -- Ejercicios que salieron del catálogo: se archivan
  update public.ejercicio e
  set archivado = true
  where e.usuario_id = auth.uid()
    and not e.archivado
    and not exists (select 1 from public.catalogo_base_ejercicio b where b.codigo = e.codigo);

  -- Secundarios que ya no figuran para ejercicios del catálogo: se quitan
  delete from public.ejercicio_secundario s
  using public.ejercicio e, public.musculo m
  where s.usuario_id = auth.uid()
    and e.id = s.ejercicio_id and e.usuario_id = s.usuario_id
    and m.id = s.musculo_id and m.usuario_id = s.usuario_id
    and exists (select 1 from public.catalogo_base_ejercicio b where b.codigo = e.codigo)
    and not exists (
      select 1 from public.catalogo_base_secundario bs
      where bs.ejercicio_codigo = e.codigo and bs.musculo = m.nombre
    );

  insert into public.ejercicio_secundario (ejercicio_id, musculo_id, factor)
  select e.id, m.id, s.factor
  from public.catalogo_base_secundario s
  join public.ejercicio e on e.codigo = s.ejercicio_codigo and e.usuario_id = auth.uid()
  join public.musculo m on m.nombre = s.musculo and m.usuario_id = auth.uid()
  on conflict (usuario_id, ejercicio_id, musculo_id) do update set factor = excluded.factor;

  update public.config set catalogo_version = v_base where usuario_id = auth.uid();
end;
$$;

revoke execute on function public.sembrar_catalogo() from public, anon;
grant execute on function public.sembrar_catalogo() to authenticated;
