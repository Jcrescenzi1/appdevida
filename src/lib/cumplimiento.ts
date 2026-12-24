/** Cumplimiento de una sesión: series hechas contra las planificadas para ese día, músculo por músculo. */
import { CONTAR_SECUNDARIOS, type Ejercicio, type Secundario } from './plan';

export type SeriesDe = { ejercicio_id: number; series: number };

/** Series por músculo: solo directas (igual que en Cobertura, ver CONTAR_SECUNDARIOS). */
function porMusculo(lista: SeriesDe[], ejercicios: Ejercicio[], secundarios: Secundario[]): Map<number, number> {
  const out = new Map<number, number>();
  const sumar = (id: number, v: number) => out.set(id, (out.get(id) ?? 0) + v);
  for (const x of lista) {
    const e = ejercicios.find((y) => y.id === x.ejercicio_id);
    if (!e) continue;
    sumar(e.musculo_id, x.series);
    for (const s of CONTAR_SECUNDARIOS ? secundarios : []) if (s.ejercicio_id === e.id) sumar(s.musculo_id, x.series * s.factor);
  }
  return out;
}

/**
 * De 0 a 100. Cada músculo del plan suma como máximo lo planificado, así pasarse en uno no compensa otro.
 * Devuelve null si el día no tiene nada planificado.
 */
export function cumplimiento(
  plan: SeriesDe[],
  hecho: SeriesDe[],
  ejercicios: Ejercicio[],
  secundarios: Secundario[]
): number | null {
  const p = porMusculo(plan, ejercicios, secundarios);
  const h = porMusculo(hecho, ejercicios, secundarios);
  let total = 0;
  let cubierto = 0;
  for (const [id, v] of p) {
    total += v;
    cubierto += Math.min(v, h.get(id) ?? 0);
  }
  // hacia abajo: 100 solo si no faltó nada (el margen es por decimales de los factores)
  return total > 0 ? Math.floor((cubierto / total) * 100 + 1e-9) : null;
}
