// Datos del calendario de Sesión: qué se hizo cada día y qué falta de la semana
import { supabase } from './supabase';
import { aFechaLocal } from './fechas';
import { frecuencia, type Plan } from './plan';

export type Marca = { gym: { id: number; dia: string }[]; cardio: boolean };
export type Marcas = Map<string, Marca>;

export function sumarDias(fecha: string, n: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return aFechaLocal(new Date(y, m - 1, d + n));
}

export function lunesDe(fecha: string): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return sumarDias(fecha, -((new Date(y, m - 1, d).getDay() + 6) % 7));
}

export async function cargarMarcas(): Promise<Marcas> {
  const { data: ses } = await supabase
    .from('sesion')
    .select('id, fecha, tipo, plantilla_id')
    .order('fecha', { ascending: false })
    .limit(1000);
  const ids = [...new Set((ses ?? []).map((s) => s.plantilla_id).filter((x): x is number => x !== null))];
  const { data: pls } = ids.length
    ? await supabase.from('plantilla').select('id, nombre').in('id', ids)
    : { data: [] as { id: number; nombre: string }[] };
  const out: Marcas = new Map();
  for (const s of ses ?? []) {
    const m = out.get(s.fecha) ?? { gym: [], cardio: false };
    if (s.tipo === 'gimnasio') m.gym.push({ id: s.id, dia: (pls ?? []).find((p) => p.id === s.plantilla_id)?.nombre ?? 'Sesión' });
    else m.cardio = true;
    out.set(s.fecha, m);
  }
  return out;
}

/** Días de esa semana (lunes a domingo) en que se hizo la sesión. */
export function hechasEnSemana(marcas: Marcas, fecha: string, dia: string): string[] {
  const lunes = lunesDe(fecha);
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i)).filter((f) => marcas.get(f)?.gym.some((g) => g.dia === dia));
}

/** ¿Falta hacer esa sesión en la semana de la fecha? */
export function pendiente(plan: Plan, marcas: Marcas, fecha: string, dia: string): boolean {
  return hechasEnSemana(marcas, fecha, dia).length < Math.max(1, frecuencia(plan, dia));
}

/** Nombre corto para una celda: "Upper A" -> "Up A". */
export function abreviar(nombre: string): string {
  const partes = nombre.trim().split(/\s+/);
  const primera = /^upper$/i.test(partes[0]) ? 'Up' : /^lower$/i.test(partes[0]) ? 'Low' : partes[0].slice(0, partes.length > 1 ? 3 : 6);
  return partes.length > 1 ? `${primera} ${partes[partes.length - 1].slice(0, 2)}` : primera;
}
