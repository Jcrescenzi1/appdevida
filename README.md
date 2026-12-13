# App de Vida

App personal (PWA) para seguir metas y cumplimiento de **entrenamiento, sueño y nutrición**. SvelteKit + Supabase (Postgres con seguridad por usuario).

## Estado

- Listo: login, catálogo base copiado a cada cuenta al primer ingreso, **Sueño** (carga manual y resumen), **Nutrición** (dieta del día y pesaje), **Inicio** con porcentajes de 30 días.
- Pendiente: Entrenamiento (plan, registro de sesión, cobertura semanal), tipos de actividad con MET, índice global, importación de Samsung Health, notificaciones.

## Correr en local

1. `cp .env.example .env` (ya trae la URL y la clave publishable del proyecto).
2. `npm install`
3. `npm run dev`

Para publicar: `npm run build` genera `build/` (sitio estático). En el hosting hay que definir `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

## Base de datos

Las migraciones están en `supabase/migrations/` y **ya están aplicadas** en el proyecto de Supabase:

1. `..._esquema_inicial.sql`: 20 tablas, índices y políticas RLS.
2. `..._catalogo_base.sql`: 18 músculos, 121 ejercicios, 267 secundarios (plantilla de solo lectura).
3. `..._sembrar_catalogo_y_permisos.sql`: función `sembrar_catalogo()` y permisos.

`supabase/catalogo/` tiene los mismos datos en CSV para editarlos en Excel.

## Notas

- Supabase Free se pausa tras 7 días sin uso y no tiene backups automáticos.
- Si el registro pide confirmar el mail, se puede desactivar en Authentication → Providers → Email del panel de Supabase.
- La semana empieza el lunes. Los pesos se guardan en kg decimal.
