-- Antropometría: suma grasa visceral y % de músculo.
alter table public.antropometria
  add column if not exists grasa_visceral numeric(4,1),
  add column if not exists musculo_pct numeric(4,1);

alter table public.antropometria drop constraint if exists antropometria_check;
alter table public.antropometria add constraint antropometria_alguna_medida check (
  grasa_pct is not null or metabolismo_basal is not null
  or grasa_visceral is not null or musculo_pct is not null
);
