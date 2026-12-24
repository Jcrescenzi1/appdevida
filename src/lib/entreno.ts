import { supabase } from '$lib/supabase';
import { cumplimiento } from './cumplimiento';
import { clave, historialDe, type Anteriores, type Registro } from './progresion';
export type { Anteriores } from './progresion';
import { hoyLocal } from '$lib/fechas';
import type { Catalogo, Plan } from '$lib/plan';

export type Estado = 'hecho' | 'sustituido' | 'omitido';

export type SerieBorrador = {
  reps: number | null;
  carga: number | null;
  seg: number | null;
  plan_reps: number | null;
  plan_carga: number | null;
};

export type EjBorrador = {
  slot_id: number | null;
  /** ejercicio que figuraba en el plan */
  plan_ejercicio_id: number;
  /** ejercicio que se hizo realmente (distinto si se sustituyó) */
  ejercicio_id: number;
  aparato: string;
  estado: Estado;
  /** el ejercicio se hizo y se tildó: solo los tildados se cuentan y se guardan */
  marcado: boolean;
  /** dos ejercicios con el mismo número van en superserie */
  superserie?: number | null;
  series: SerieBorrador[];
};

export type Borrador = {
  /** si existe, el borrador edita una sesión ya guardada */
  id?: number;
  /** duración de la sesión guardada (solo al editar; se conserva) */
  duracion_min?: number | null;
  fecha: string;
  inicio: string;
  version_id: number | null;
  plantilla_id: number | null;
  dia: string;
  nota: string;
  ejercicios: EjBorrador[];
};

/** Día de la semana de una fecha AAAA-MM-DD con 1 = lunes … 7 = domingo. */
export function diaSemanaDe(fecha: string): number {
  const [y, m, d] = fecha.split('-').map(Number);
  return ((new Date(y, m - 1, d).getDay() + 6) % 7) + 1;
}

/** Nombre del día-plantilla que toca en esa fecha según el calendario del plan ('' si es descanso o Freestyle). */
export function diaDeFecha(plan: Plan, fecha: string): string {
  return plan.calendario[diaSemanaDe(fecha)] ?? '';
}

/** Una fila cuenta como serie hecha si tiene algún dato cargado. Las filas vacías se descartan. */
export function serieConDatos(s: SerieBorrador): boolean {
  return s.reps !== null || s.carga !== null || s.seg !== null;
}

/** Historial completo de esos ejercicios, separado por aparato y ordenado por fecha de entrenamiento. */
export async function cargarAnteriores(ejercicioIds: number[]): Promise<Anteriores> {
  const out: Anteriores = new Map();
  if (!ejercicioIds.length) return out;
  const PAGINA = 1000;
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await supabase
      .from('sesion_ejercicio')
      .select('id, ejercicio_id, aparato, sesion_id, sesion!inner(fecha), serie(numero, reps, carga_kg, segundos)')
      .in('ejercicio_id', ejercicioIds)
      .neq('estado', 'omitido')
      .order('id', { ascending: false })
      .range(desde, desde + PAGINA - 1);
    if (error) {
      console.error('No se pudo leer el historial', error);
      break;
    }
    for (const f of data ?? []) {
      const series = [...(f.serie ?? [])]
        .sort((x, y) => x.numero - y.numero)
        .map((x) => ({ reps: x.reps, carga_kg: x.carga_kg === null ? null : Number(x.carga_kg), segundos: x.segundos }));
      if (!series.length) continue;
      const fecha = (f.sesion as unknown as { fecha: string }).fecha;
      const k = clave(f.ejercicio_id, f.aparato ?? 'Otro');
      if (!out.has(k)) out.set(k, []);
      out.get(k)!.push({ fecha, sesion_id: f.sesion_id, series });
    }
    if ((data?.length ?? 0) < PAGINA) break;
  }
  for (const lista of out.values()) lista.sort((x, y) => y.fecha.localeCompare(x.fecha) || y.sesion_id - x.sesion_id);
  return out;
}

/**
 * Series de un ejercicio, prellenadas con lo de la última vez (cantidad, reps y carga);
 * si no hay historial, con lo que dice el plan.
 */
export function seriesPara(
  planSeries: number,
  planReps: number,
  planPeso: number,
  historial: Registro[]
): SerieBorrador[] {
  const anteriores = historial[0]?.series;
  return Array.from({ length: Math.max(1, anteriores?.length || planSeries) }, (_, i) => {
    const prev = anteriores?.length ? anteriores[Math.min(i, anteriores.length - 1)] : undefined;
    return {
      reps: prev?.reps ?? planReps,
      carga: prev ? prev.carga_kg : planPeso || null,
      seg: prev?.segundos ?? null,
      plan_reps: planReps,
      plan_carga: planPeso || null
    };
  });
}

/**
 * Precarga de un ejercicio con un aparato dado: lo de la última vez de esa combinación o, sin historial, el plan.
 * El peso del plan solo vale para el mismo ejercicio y aparato del plan.
 */
export function precarga(
  slot: { ejercicio_id: number; aparato: string; peso_kg: number; series: number; reps: number } | undefined,
  ejercicioId: number,
  aparato: string,
  anteriores: Anteriores,
  fecha: string,
  sesionId?: number
): SerieBorrador[] {
  const mismo = slot && slot.ejercicio_id === ejercicioId && slot.aparato === aparato;
  return seriesPara(slot?.series ?? 3, slot?.reps ?? 10, mismo ? slot.peso_kg : 0, historialDe(anteriores, ejercicioId, aparato, fecha, sesionId));
}

/** Recorta o completa (repitiendo la última) hasta tener n series. */
export function ajustarCantidad(series: SerieBorrador[], n: number): SerieBorrador[] {
  return Array.from({ length: n }, (_, i) => ({ ...series[Math.min(i, series.length - 1)] }));
}

/** Completa con filas vacías (no se guardan si quedan así) hasta que todos tengan las mismas series. */
export function igualarConVacias(ejercicios: EjBorrador[]) {
  const n = Math.max(...ejercicios.map((e) => e.series.length));
  for (const e of ejercicios) {
    while (e.series.length < n) e.series.push({ reps: null, carga: null, seg: null, plan_reps: null, plan_carga: null });
  }
}

/** En una superserie los dos ejercicios llevan la misma cantidad de series (la mayor). */
function igualarSuperseries(ejercicios: EjBorrador[]): EjBorrador[] {
  for (const e of ejercicios) {
    if (!e.superserie) continue;
    const n = Math.max(...ejercicios.filter((x) => x.superserie === e.superserie).map((x) => x.series.length));
    if (e.series.length < n) e.series = ajustarCantidad(e.series, n);
  }
  return ejercicios;
}

/** Arma la sesión del día elegido, para la fecha indicada, con las series precargadas. */
export function armarBorrador(plan: Plan, dia: string, anteriores: Anteriores, fecha: string = hoyLocal()): Borrador {
  const d = plan.dias.find((x) => x.nombre === dia) ?? plan.dias[0];
  return {
    fecha,
    inicio: new Date().toISOString(),
    version_id: plan.version_id ?? null,
    plantilla_id: d?.id ?? null,
    dia: d?.nombre ?? dia,
    nota: '',
    ejercicios: igualarSuperseries((d?.slots ?? []).map((s) => ({
      slot_id: s.id ?? null,
      plan_ejercicio_id: s.ejercicio_id,
      ejercicio_id: s.ejercicio_id,
      aparato: s.aparato,
      estado: 'hecho' as Estado,
      marcado: false,
      superserie: s.superserie,
      series: seriesPara(s.series, s.reps, s.peso_kg, historialDe(anteriores, s.ejercicio_id, s.aparato, fecha))
    })))
  };
}

export type GrupoEjercicios = { musculo: string; ejercicios: Catalogo['ejercicios'] };

/** Ejercicios no archivados agrupados por músculo; el músculo indicado va primero. */
export function ejerciciosAgrupados(cat: Catalogo, primeroMusculoId?: number): GrupoEjercicios[] {
  const grupos = cat.musculos
    .map((m) => ({
      id: m.id,
      musculo: m.nombre,
      ejercicios: cat.ejercicios.filter((e) => !e.archivado && e.musculo_id === m.id)
    }))
    .filter((g) => g.ejercicios.length);
  grupos.sort((a, b) => Number(b.id === primeroMusculoId) - Number(a.id === primeroMusculoId));
  return grupos;
}

/** Resumen de lo que se va a guardar (series, volumen en kg y cuántos ejercicios no siguen al plan). */
export function resumen(b: Borrador): { ejercicios: number; series: number; volumen: number; fueraDelPlan: number } {
  let series = 0;
  let volumen = 0;
  let ejercicios = 0;
  let fueraDelPlan = 0;
  for (const e of b.ejercicios) {
    if (e.estado === 'omitido' || !e.marcado) continue;
    const hechas = e.series.filter(serieConDatos);
    if (!hechas.length) continue;
    ejercicios++;
    series += hechas.length;
    for (const s of hechas) volumen += (s.reps ?? 0) * (s.carga ?? 0);
    if (e.slot_id === null || e.ejercicio_id !== e.plan_ejercicio_id) fueraDelPlan++;
  }
  return { ejercicios, series, volumen: Math.round(volumen), fueraDelPlan };
}

/** Guarda la sesión: cuentan las filas con datos; un ejercicio sin ninguna queda como omitido. */
export async function guardarSesion(b: Borrador): Promise<{ id?: number; error?: string }> {
  const r = resumen(b);
  if (r.series === 0) return { error: 'Tildá al menos un ejercicio con series cargadas.' };
  const minutos = Math.round((Date.now() - new Date(b.inicio).getTime()) / 60000);
  const ejercicios = b.ejercicios.map((e) => {
    const hechas = e.estado === 'omitido' || !e.marcado ? [] : e.series.filter(serieConDatos);
    const estado: Estado = hechas.length === 0 ? 'omitido' : e.ejercicio_id !== e.plan_ejercicio_id ? 'sustituido' : 'hecho';
    return {
      slot_id: e.slot_id,
      ejercicio_id: e.ejercicio_id,
      aparato: e.aparato,
      superserie: e.superserie ?? null,
      estado,
      motivo: null,
      series: hechas.map((s) => ({
        reps: s.reps,
        carga_kg: s.carga,
        segundos: s.seg,
        plan_reps: s.plan_reps,
        plan_carga_kg: s.plan_carga
      }))
    };
  });
  if (b.id !== undefined) {
    const { error } = await supabase.rpc('reemplazar_sesion', {
      p_id: b.id,
      p_fecha: b.fecha,
      p_version_id: b.version_id,
      p_plantilla_id: b.plantilla_id,
      p_duracion_min: b.duracion_min ?? null,
      p_nota: b.nota,
      p_ejercicios: ejercicios
    });
    return error ? { error: error.message } : { id: b.id };
  }
  const { data, error } = await supabase.rpc('guardar_sesion', {
    p_fecha: b.fecha,
    p_version_id: b.version_id,
    p_plantilla_id: b.plantilla_id,
    // la duración solo tiene sentido si la sesión es de hoy y se cargó en el momento
    p_duracion_min: b.fecha === hoyLocal() && minutos > 0 && minutos <= 300 ? minutos : null,
    p_nota: b.nota,
    p_ejercicios: ejercicios
  });
  if (error) return { error: error.message };
  return { id: data as number };
}

/** Nota de la última sesión de ese mismo día del plan (null si no hay sesión o quedó sin nota). */
export async function notaAnterior(dia: string, fecha: string): Promise<{ fecha: string; nota: string } | null> {
  // se busca por nombre del día: cada versión del plan tiene sus propios ids
  const { data } = await supabase
    .from('sesion')
    .select('fecha, nota, plantilla!inner(nombre)')
    .eq('tipo', 'gimnasio')
    .eq('plantilla.nombre', dia)
    .lte('fecha', fecha)
    .order('fecha', { ascending: false })
    .order('id', { ascending: false })
    .limit(1);
  const s = data?.[0];
  return s?.nota?.trim() ? { fecha: s.fecha, nota: s.nota.trim() } : null;
}

export type ResumenSesion = {
  id: number;
  fecha: string;
  tipo: string;
  dia: string;
  ejercicios: number;
  series: number;
  minutos: number | null;
  kcal: number | null;
  /** % de lo planificado para ese día (solo gimnasio con plan) */
  cumplimiento: number | null;
};

/** Últimas sesiones registradas (gimnasio y cardio). */
export async function cargarHistorial(catalogo: Catalogo, n = 6): Promise<ResumenSesion[]> {
  const { data: ses } = await supabase
    .from('sesion')
    .select('id, fecha, tipo, plantilla_id, actividad_id, duracion_min, kcal')
    .order('fecha', { ascending: false })
    .order('id', { ascending: false })
    .limit(n);
  if (!ses?.length) return [];
  const gym = ses.filter((s) => s.tipo === 'gimnasio');
  const ids = gym.map((s) => s.id);
  const plantillaIds = [...new Set(gym.map((s) => s.plantilla_id).filter((x): x is number => x !== null))];
  const actividadIds = [...new Set(ses.map((s) => s.actividad_id).filter((x): x is number => x !== null))];
  const [{ data: ejs }, { data: pls }, { data: acts }] = await Promise.all([
    ids.length
      ? supabase.from('sesion_ejercicio').select('id, sesion_id, ejercicio_id, estado').in('sesion_id', ids)
      : Promise.resolve({ data: [] as { id: number; sesion_id: number; ejercicio_id: number; estado: string }[] }),
    plantillaIds.length
      ? supabase.from('plantilla').select('id, nombre').in('id', plantillaIds)
      : Promise.resolve({ data: [] as { id: number; nombre: string }[] }),
    actividadIds.length
      ? supabase.from('tipo_actividad').select('id, nombre').in('id', actividadIds)
      : Promise.resolve({ data: [] as { id: number; nombre: string }[] })
  ]);
  // La base devuelve como máximo 1000 filas por pedido: con muchas sesiones hay que paginar
  const seIds = (ejs ?? []).map((e) => e.id);
  const series: { sesion_ejercicio_id: number }[] = [];
  for (let desde = 0; seIds.length; desde += 1000) {
    const { data } = await supabase
      .from('serie')
      .select('sesion_ejercicio_id')
      .in('sesion_ejercicio_id', seIds)
      .order('id')
      .range(desde, desde + 999);
    series.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  const { data: planificados } = plantillaIds.length
    ? await supabase.from('plantilla_ejercicio').select('plantilla_id, ejercicio_id, series').in('plantilla_id', plantillaIds)
    : { data: [] as { plantilla_id: number; ejercicio_id: number | null; series: number | null }[] };
  const seriesPorSe = new Map<number, number>();
  for (const s of series) seriesPorSe.set(s.sesion_ejercicio_id, (seriesPorSe.get(s.sesion_ejercicio_id) ?? 0) + 1);
  return ses.map((s) => {
    const suyos = (ejs ?? []).filter((e) => e.sesion_id === s.id);
    const esGym = s.tipo === 'gimnasio';
    return {
      id: s.id,
      fecha: s.fecha,
      tipo: s.tipo,
      dia: esGym
        ? ((pls ?? []).find((p) => p.id === s.plantilla_id)?.nombre ?? 'Sesión')
        : ((acts ?? []).find((a) => a.id === s.actividad_id)?.nombre ?? 'Cardio'),
      ejercicios: suyos.filter((e) => e.estado !== 'omitido').length,
      series: suyos.reduce((a, e) => a + (seriesPorSe.get(e.id) ?? 0), 0),
      minutos: s.duracion_min,
      kcal: s.kcal === null ? null : Number(s.kcal),
      cumplimiento: esGym
        ? cumplimiento(
            (planificados ?? [])
              .filter((p) => p.plantilla_id === s.plantilla_id && p.ejercicio_id !== null)
              .map((p) => ({ ejercicio_id: p.ejercicio_id as number, series: p.series ?? 3 })),
            suyos.filter((e) => e.estado !== 'omitido').map((e) => ({ ejercicio_id: e.ejercicio_id, series: seriesPorSe.get(e.id) ?? 0 })),
            catalogo.ejercicios,
            catalogo.secundarios
          )
        : null
    };
  });
}

/** Carga una sesión de gimnasio guardada como borrador editable (con su id). */
export async function cargarSesion(id: number, plan: Plan | null): Promise<Borrador | null> {
  const { data: ses } = await supabase
    .from('sesion')
    .select('id, fecha, tipo, version_id, plantilla_id, duracion_min, nota, inicio')
    .eq('id', id)
    .maybeSingle();
  if (!ses || ses.tipo !== 'gimnasio') return null;
  const { data: ejs } = await supabase
    .from('sesion_ejercicio')
    .select('id, orden, slot_id, ejercicio_id, aparato, estado, superserie')
    .eq('sesion_id', id)
    .order('orden');
  const seIds = (ejs ?? []).map((e) => e.id);
  const { data: series } = seIds.length
    ? await supabase
        .from('serie')
        .select('sesion_ejercicio_id, numero, reps, carga_kg, segundos, plan_reps, plan_carga_kg')
        .in('sesion_ejercicio_id', seIds)
        .order('numero')
    : { data: [] as never[] };
  const slots = plan?.dias.flatMap((d) => d.slots) ?? [];
  const dia = plan?.dias.find((d) => d.id === ses.plantilla_id)?.nombre ?? 'Sesión';
  const borrador: Borrador = {
    id: ses.id,
    duracion_min: ses.duracion_min,
    fecha: ses.fecha,
    inicio: ses.inicio ?? new Date().toISOString(),
    version_id: ses.version_id,
    plantilla_id: ses.plantilla_id,
    dia,
    nota: ses.nota ?? '',
    ejercicios: (ejs ?? []).map((e) => {
      const propias = (series ?? []).filter((s) => s.sesion_ejercicio_id === e.id);
      const planEj = slots.find((s) => s.id === e.slot_id)?.ejercicio_id ?? e.ejercicio_id;
      return {
        slot_id: e.slot_id,
        plan_ejercicio_id: planEj,
        ejercicio_id: e.ejercicio_id,
        aparato: e.aparato ?? 'Otro',
        superserie: e.superserie,
        estado: (e.estado === 'sustituido' ? 'sustituido' : e.estado === 'omitido' ? 'omitido' : 'hecho') as Estado,
        marcado: e.estado !== 'omitido' && propias.length > 0,
        series: propias.length
          ? propias.map((s) => ({
              reps: s.reps,
              carga: s.carga_kg === null ? null : Number(s.carga_kg),
              seg: s.segundos,
              plan_reps: s.plan_reps,
              plan_carga: s.plan_carga_kg === null ? null : Number(s.plan_carga_kg)
            }))
          : [{ reps: null, carga: null, seg: null, plan_reps: null, plan_carga: null }]
      };
    })
  };
  // Las filas vacías no se guardan: se reponen para que cada superserie quede pareja
  for (const e of borrador.ejercicios) {
    if (e.superserie) igualarConVacias(borrador.ejercicios.filter((x) => x.superserie === e.superserie));
  }
  return borrador;
}

// ---------- Borrador local: para no perder la sesión si se cierra o recarga la app en el gym ----------
const CLAVE = 'roble.borrador-sesion';

export function leerBorradorLocal(): Borrador | null {
  try {
    const t = localStorage.getItem(CLAVE);
    if (!t) return null;
    const b = JSON.parse(t) as Borrador;
    // un borrador guardado antes del tilde: lo que tenía datos se da por hecho
    for (const e of b.ejercicios) {
      if (e.aparato === 'Polea') e.aparato = 'Máquina';
      if (typeof e.marcado !== 'boolean') e.marcado = e.estado !== 'omitido' && e.series.some(serieConDatos);
    }
    return b;
  } catch {
    return null;
  }
}

export function guardarBorradorLocal(b: Borrador | null): void {
  try {
    if (b) localStorage.setItem(CLAVE, JSON.stringify(b));
    else localStorage.removeItem(CLAVE);
  } catch {
    /* el navegador puede negar el almacenamiento: la sesión sigue funcionando en memoria */
  }
}
