// Progresión en la sesión: cada dato contra la misma serie de la última vez (misma combinación
// ejercicio + aparato). Sin historial se compara contra el plan.

export type SerieAnterior = { reps: number | null; carga_kg: number | null; segundos: number | null };
export type Registro = { fecha: string; sesion_id: number; series: SerieAnterior[] };
/** Historial por combinación ejercicio + aparato, del más reciente al más viejo. */
export type Anteriores = Map<string, Registro[]>;

export type Marca = '' | 'sube' | 'baja' | 'pr';

export const clave = (ejercicioId: number, aparato: string) => `${ejercicioId}|${aparato}`;

/** Registros anteriores a la sesión que se está cargando (por fecha de entrenamiento, no de carga). */
export function historialDe(
  anteriores: Anteriores,
  ejercicioId: number,
  aparato: string,
  fecha: string,
  sesionId?: number
): Registro[] {
  return (anteriores.get(clave(ejercicioId, aparato)) ?? []).filter((r) => r.fecha <= fecha && r.sesion_id !== sesionId);
}

export function comparar(actual: number | null, ref: number | null | undefined): Marca {
  if (actual === null || ref === null || ref === undefined || actual === ref) return '';
  return actual > ref ? 'sube' : 'baja';
}

type SerieActual = { reps: number | null; carga: number | null; seg: number | null; plan_reps: number | null; plan_carga: number | null };

/** Marcas de la serie n. `conPlan` es false en los ejercicios agregados fuera del plan. */
export function marcasSerie(s: SerieActual, n: number, historial: Registro[], conPlan: boolean): { kg: Marca; reps: Marca; seg: Marca } {
  const ultima = historial[0]?.series;
  if (!ultima?.length) {
    if (!conPlan) return { kg: '', reps: '', seg: '' };
    return { kg: comparar(s.carga, s.plan_carga), reps: comparar(s.reps, s.plan_reps), seg: '' };
  }
  const ref = ultima[Math.min(n, ultima.length - 1)];
  const todas = historial.flatMap((r) => r.series);

  let kg = comparar(s.carga, ref.carga_kg);
  const cargas = todas.map((x) => x.carga_kg).filter((x): x is number => x !== null);
  if (s.carga !== null && cargas.length && s.carga > Math.max(...cargas)) kg = 'pr';

  // récord de reps: solo contra series hechas con ese mismo peso (sin peso cuenta como 0)
  let reps = comparar(s.reps, ref.reps);
  const conEsePeso = todas.filter((x) => (x.carga_kg ?? 0) === (s.carga ?? 0) && x.reps !== null).map((x) => x.reps as number);
  if (s.reps !== null && conEsePeso.length && s.reps > Math.max(...conEsePeso)) reps = 'pr';

  let seg = comparar(s.seg, ref.segundos);
  const tiempos = todas.map((x) => x.segundos).filter((x): x is number => x !== null);
  if (s.seg !== null && tiempos.length && s.seg > Math.max(...tiempos)) seg = 'pr';

  return { kg, reps, seg };
}

/** Cantidad de series contra la última vez; sin historial, contra el plan. */
export function marcaCantidad(cantidad: number, historial: Registro[], planSeries: number | undefined): Marca {
  return comparar(cantidad, historial[0]?.series.length || planSeries);
}
