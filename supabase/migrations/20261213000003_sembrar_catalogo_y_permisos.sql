-- Copia el catálogo base a la cuenta del usuario que la llama (idempotente)
create or replace function public.sembrar_catalogo()
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into public.config (usuario_id) values (auth.uid()) on conflict do nothing;

  insert into public.musculo (nombre, mv, mev, mav, mrv)
  select nombre, mv, mev, mav, mrv from public.catalogo_base_musculo
  on conflict (usuario_id, nombre) do nothing;

  insert into public.ejercicio (codigo, nombre, nombre_en, musculo_id, tipo, aparato, modalidad, patron, id_origen, archivado)
  select b.codigo, b.nombre, b.nombre_en, m.id, b.tipo, b.aparato, b.modalidad, b.patron, b.id_origen, not b.incluir
  from public.catalogo_base_ejercicio b
  join public.musculo m on m.nombre = b.musculo and m.usuario_id = auth.uid()
  on conflict (usuario_id, codigo) do nothing;

  insert into public.ejercicio_secundario (ejercicio_id, musculo_id, factor)
  select e.id, m.id, s.factor
  from public.catalogo_base_secundario s
  join public.ejercicio e on e.codigo = s.ejercicio_codigo and e.usuario_id = auth.uid()
  join public.musculo m on m.nombre = s.musculo and m.usuario_id = auth.uid()
  on conflict do nothing;
end;
$$;

revoke execute on function public.sembrar_catalogo() from public, anon;
grant execute on function public.sembrar_catalogo() to authenticated;

-- Permisos de tablas para usuarios logueados (la seguridad real la dan las políticas RLS)
grant select, insert, update, delete on
  public.config, public.musculo, public.ejercicio, public.ejercicio_secundario, public.tipo_actividad,
  public.programa, public.programa_version, public.plantilla, public.plantilla_ejercicio, public.calendario_semana,
  public.sesion, public.sesion_ejercicio, public.serie, public.sueno_registro,
  public.dieta_dia, public.pesaje, public.antropometria
to authenticated;
grant select on public.catalogo_base_musculo, public.catalogo_base_ejercicio, public.catalogo_base_secundario to authenticated;
