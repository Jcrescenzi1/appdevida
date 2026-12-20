# App de Vida

App personal (PWA) para seguir metas y cumplimiento de **entrenamiento, sueño y nutrición**. SvelteKit + Supabase (Postgres con seguridad por usuario).

## Estado

- Listo: login, catálogo sincronizable, **Entrenamiento** (plan y **Sesión**: precarga del día, series, cambiar/omitir ejercicio, historial), **Sueño** (carga manual y resumen), **Nutrición** (dieta del día y pesaje), **Inicio** con porcentajes de 30 días.
- Pendiente: Entrenamiento → Cobertura semanal, tipos de actividad con MET, índice global, importación de Samsung Health, notificaciones.

El nombre de la app vive en una sola constante: `src/lib/marca.ts` (`NOMBRE_APP`). El manifest se genera con ella.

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
4. `..._guardar_plan.sql`: función para guardar el plan.
5. `20261219000005_catalogo_sincronizable.sql`: versión del catálogo base y sincronización en cada ingreso.
6. `20261219000006_guardar_sesion.sql`: función `guardar_sesion()` (sesión, ejercicios y series en una transacción).

## Catálogo único y actualizable

`supabase/catalogo/*.csv` es la fuente. Para cargar una versión nueva:

1. Reemplazar los CSV de `supabase/catalogo/`.
2. `npm run catalogo` (valida y genera `supabase/migrations/<fecha>_catalogo_vN.sql`; con `-- --solo-validar` solo valida).
3. Aplicar esa migración en Supabase y hacer commit.

Cada cuenta se pone al día sola en el próximo ingreso (`sembrar_catalogo()`, comparando `config.catalogo_version`). Reglas:

- El CSV manda: nombre, músculo, tipo, aparato, modalidad, patrón, rangos y factores se pisan en la cuenta. `Incluir = No` archiva el ejercicio.
- Un ejercicio que sale del CSV se **archiva**, no se borra (el historial no se rompe).
- Los ids de ejercicio no cambian (se identifican por `codigo`).
- Renombrar un músculo en el CSV crea uno nuevo; para renombrar, cambiarlo en la base.

## Notas

- Supabase Free se pausa tras 7 días sin uso y no tiene backups automáticos.
- Si el registro pide confirmar el mail, se puede desactivar en Authentication → Providers → Email del panel de Supabase.
- La semana empieza el lunes. Los pesos se guardan en kg decimal.
