-- App de Vida: esquema inicial (ya aplicado en Supabase el 2026-12-13)
-- Todas las tablas del usuario llevan usuario_id y seguridad por fila (RLS).

-- Configuración (una fila por usuario)
create table public.config (
  usuario_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  meta_sueno_acostarse time,
  meta_sueno_levantarse time,
  meta_sueno_horas numeric(4,2) not null default 8,
  meta_dieta_pct numeric(5,2) not null default 80,
  altura_cm numeric(5,1),
  semaforo_verde numeric(5,2) not null default 80,
  semaforo_amarillo numeric(5,2) not null default 60,
  creado_en timestamptz not null default now()
);

-- Catálogo
create table public.musculo (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null,
  mv numeric(5,1), mev numeric(5,1), mav numeric(5,1), mrv numeric(5,1),
  unique (usuario_id, id),
  unique (usuario_id, nombre)
);

create table public.ejercicio (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  codigo text not null,
  nombre text not null,
  nombre_en text,
  musculo_id bigint not null,
  tipo text not null check (tipo in ('Compuesto','Localizado')),
  aparato text not null check (aparato in ('Barra','Mancuerna','Máquina','Polea','Peso corporal','Banda elástica','Otro')),
  modalidad text not null default 'Fuerza' check (modalidad in ('Fuerza','Tiempo')),
  patron text check (patron in ('Empuje','Tracción','Estático')),
  id_origen text,
  archivado boolean not null default false,
  unique (usuario_id, id),
  unique (usuario_id, codigo),
  foreign key (usuario_id, musculo_id) references public.musculo (usuario_id, id)
);
create index ejercicio_musculo_idx on public.ejercicio (usuario_id, musculo_id);

create table public.ejercicio_secundario (
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ejercicio_id bigint not null,
  musculo_id bigint not null,
  factor numeric(3,2) not null default 0.5 check (factor > 0 and factor <= 1),
  primary key (usuario_id, ejercicio_id, musculo_id),
  foreign key (usuario_id, ejercicio_id) references public.ejercicio (usuario_id, id) on delete cascade,
  foreign key (usuario_id, musculo_id) references public.musculo (usuario_id, id)
);
create index ejercicio_sec_musculo_idx on public.ejercicio_secundario (usuario_id, musculo_id);

create table public.tipo_actividad (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null,
  met numeric(4,1) not null check (met > 0),
  estimado boolean not null default false,
  unique (usuario_id, id),
  unique (usuario_id, nombre)
);

-- Plan (versionado)
create table public.programa (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nombre text not null,
  estilo text not null check (estilo in ('PPL','Upper-Lower','Full body','Freestyle')),
  sesiones_por_semana int not null check (sesiones_por_semana between 1 and 14),
  activo boolean not null default true,
  unique (usuario_id, id)
);

create table public.programa_version (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  programa_id bigint not null,
  numero int not null,
  vigente_desde date not null default current_date,
  nota text,
  unique (usuario_id, id),
  unique (programa_id, numero),
  foreign key (usuario_id, programa_id) references public.programa (usuario_id, id) on delete cascade
);
create index programa_version_prog_idx on public.programa_version (usuario_id, programa_id);

create table public.plantilla (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  version_id bigint not null,
  nombre text not null,
  orden int not null default 1,
  unique (usuario_id, id),
  foreign key (usuario_id, version_id) references public.programa_version (usuario_id, id) on delete cascade
);
create index plantilla_version_idx on public.plantilla (usuario_id, version_id);

create table public.plantilla_ejercicio (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plantilla_id bigint not null,
  orden int not null,
  musculo_id bigint not null,
  tipo text not null check (tipo in ('Compuesto','Localizado')),
  ejercicio_id bigint,
  aparato text check (aparato in ('Barra','Mancuerna','Máquina','Polea','Peso corporal','Banda elástica','Otro')),
  peso_kg numeric(6,2),
  series int,
  reps int,
  unique (usuario_id, id),
  foreign key (usuario_id, plantilla_id) references public.plantilla (usuario_id, id) on delete cascade,
  foreign key (usuario_id, musculo_id) references public.musculo (usuario_id, id),
  foreign key (usuario_id, ejercicio_id) references public.ejercicio (usuario_id, id)
);
create index plantilla_ej_plantilla_idx on public.plantilla_ejercicio (usuario_id, plantilla_id);
create index plantilla_ej_musculo_idx on public.plantilla_ejercicio (usuario_id, musculo_id);
create index plantilla_ej_ejercicio_idx on public.plantilla_ejercicio (usuario_id, ejercicio_id);

create table public.calendario_semana (
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  version_id bigint not null,
  dia_semana int not null check (dia_semana between 1 and 7), -- 1 = lunes
  plantilla_id bigint not null,
  primary key (usuario_id, version_id, dia_semana),
  foreign key (usuario_id, version_id) references public.programa_version (usuario_id, id) on delete cascade,
  foreign key (usuario_id, plantilla_id) references public.plantilla (usuario_id, id) on delete cascade
);
create index calendario_plantilla_idx on public.calendario_semana (usuario_id, plantilla_id);

-- Registro de entrenamiento
create table public.sesion (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fecha date not null,
  inicio timestamptz,
  duracion_min int check (duracion_min is null or duracion_min > 0),
  tipo text not null default 'gimnasio',
  actividad_id bigint,
  version_id bigint,
  plantilla_id bigint,
  kcal numeric(7,1),
  nota text,
  unique (usuario_id, id),
  foreign key (usuario_id, actividad_id) references public.tipo_actividad (usuario_id, id),
  foreign key (usuario_id, version_id) references public.programa_version (usuario_id, id),
  foreign key (usuario_id, plantilla_id) references public.plantilla (usuario_id, id)
);
create index sesion_fecha_idx on public.sesion (usuario_id, fecha);
create index sesion_actividad_idx on public.sesion (usuario_id, actividad_id);
create index sesion_version_idx on public.sesion (usuario_id, version_id);
create index sesion_plantilla_idx on public.sesion (usuario_id, plantilla_id);

create table public.sesion_ejercicio (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sesion_id bigint not null,
  orden int not null,
  slot_id bigint,
  ejercicio_id bigint not null,
  aparato text check (aparato in ('Barra','Mancuerna','Máquina','Polea','Peso corporal','Banda elástica','Otro')),
  estado text not null default 'hecho' check (estado in ('hecho','sustituido','omitido')),
  motivo text,
  unique (usuario_id, id),
  foreign key (usuario_id, sesion_id) references public.sesion (usuario_id, id) on delete cascade,
  foreign key (usuario_id, slot_id) references public.plantilla_ejercicio (usuario_id, id),
  foreign key (usuario_id, ejercicio_id) references public.ejercicio (usuario_id, id)
);
create index sesion_ej_sesion_idx on public.sesion_ejercicio (usuario_id, sesion_id);
create index sesion_ej_slot_idx on public.sesion_ejercicio (usuario_id, slot_id);
create index sesion_ej_ejercicio_idx on public.sesion_ejercicio (usuario_id, ejercicio_id);

create table public.serie (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sesion_ejercicio_id bigint not null,
  numero int not null,
  reps int,
  carga_kg numeric(6,2),
  segundos int,
  plan_reps int,
  plan_carga_kg numeric(6,2),
  foreign key (usuario_id, sesion_ejercicio_id) references public.sesion_ejercicio (usuario_id, id) on delete cascade
);
create index serie_se_idx on public.serie (usuario_id, sesion_ejercicio_id);

-- Sueño
create table public.sueno_registro (
  id bigint generated always as identity primary key,
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fecha_despertar date not null,
  acostarse timestamptz not null,
  levantarse timestamptz not null,
  zona_horaria text not null default 'America/Argentina/Buenos_Aires',
  siesta_min int not null default 0 check (siesta_min >= 0),
  origen text not null default 'manual',
  id_externo text,
  check (levantarse > acostarse)
);
create unique index sueno_origen_id_uq on public.sueno_registro (usuario_id, origen, id_externo) where id_externo is not null;
create unique index sueno_sin_id_uq on public.sueno_registro (usuario_id, fecha_despertar, acostarse) where id_externo is null;
create index sueno_fecha_idx on public.sueno_registro (usuario_id, fecha_despertar);

-- Nutrición
create table public.dieta_dia (
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fecha date not null,
  estado text not null check (estado in ('si','parcial','no')),
  nota text,
  primary key (usuario_id, fecha)
);

create table public.pesaje (
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fecha date not null,
  kg numeric(5,2) not null check (kg > 0),
  primary key (usuario_id, fecha)
);

create table public.antropometria (
  usuario_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  fecha date not null,
  grasa_pct numeric(4,1),
  metabolismo_basal numeric(6,0),
  peso_kg numeric(5,2),
  primary key (usuario_id, fecha),
  check (grasa_pct is not null or metabolismo_basal is not null)
);

-- Catálogo base (plantilla de solo lectura, se copia a cada usuario)
create table public.catalogo_base_musculo (
  nombre text primary key,
  mv numeric(5,1), mev numeric(5,1), mav numeric(5,1), mrv numeric(5,1)
);
create table public.catalogo_base_ejercicio (
  codigo text primary key,
  nombre text not null,
  nombre_en text,
  musculo text not null references public.catalogo_base_musculo(nombre),
  tipo text not null,
  aparato text not null,
  modalidad text not null,
  patron text,
  id_origen text,
  incluir boolean not null default true
);
create index catalogo_base_ej_musculo_idx on public.catalogo_base_ejercicio (musculo);
create table public.catalogo_base_secundario (
  ejercicio_codigo text not null references public.catalogo_base_ejercicio(codigo),
  musculo text not null references public.catalogo_base_musculo(nombre),
  factor numeric(3,2) not null,
  primary key (ejercicio_codigo, musculo)
);
create index catalogo_base_sec_musculo_idx on public.catalogo_base_secundario (musculo);

-- Seguridad por fila
do $$
declare t text;
begin
  foreach t in array array['config','musculo','ejercicio','ejercicio_secundario','tipo_actividad','programa','programa_version','plantilla','plantilla_ejercicio','calendario_semana','sesion','sesion_ejercicio','serie','sueno_registro','dieta_dia','pesaje','antropometria']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy propio on public.%I for all to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()))', t);
  end loop;
  foreach t in array array['catalogo_base_musculo','catalogo_base_ejercicio','catalogo_base_secundario']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy lectura on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;
