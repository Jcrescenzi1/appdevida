-- Aparatos: se suma 'Pesa rusa' y 'Polea' pasa a ser 'Máquina' (incluye polea y Smith).
begin;
alter table public.ejercicio drop constraint ejercicio_aparato_check;
alter table public.plantilla_ejercicio drop constraint plantilla_ejercicio_aparato_check;
alter table public.sesion_ejercicio drop constraint sesion_ejercicio_aparato_check;
update public.ejercicio set aparato = 'Máquina' where aparato = 'Polea';
update public.plantilla_ejercicio set aparato = 'Máquina' where aparato = 'Polea';
update public.sesion_ejercicio set aparato = 'Máquina' where aparato = 'Polea';
update public.catalogo_base_ejercicio set aparato = 'Máquina' where aparato = 'Polea';
alter table public.ejercicio add constraint ejercicio_aparato_check check (aparato in ('Barra','Mancuerna','Máquina','Pesa rusa','Peso corporal','Banda elástica','Otro'));
alter table public.plantilla_ejercicio add constraint plantilla_ejercicio_aparato_check check (aparato in ('Barra','Mancuerna','Máquina','Pesa rusa','Peso corporal','Banda elástica','Otro'));
alter table public.sesion_ejercicio add constraint sesion_ejercicio_aparato_check check (aparato in ('Barra','Mancuerna','Máquina','Pesa rusa','Peso corporal','Banda elástica','Otro'));
commit;
