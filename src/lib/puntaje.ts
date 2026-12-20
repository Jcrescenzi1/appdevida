import { aMin, desvio, minDelDia } from './sueno';
import { diaDeFecha } from './entreno';
import type { Plan } from './plan';

/** Margen de la hora de acostarse para considerarla "en horario". */
export const TOLERANCIA_ACOSTARSE = 30;
/** Cuánto suma el cardio cuando no hubo sesión de gimnasio. */
export const BONUS_CARDIO = 15;
/** Puntos de entrenamiento en un día de descanso. */
export const PUNTOS_DESCANSO = 75;
/** Puntos que se pierden por cada hora que falta para la meta de sueño (6 h con meta de 8 h = 50). */
export const PENALIDAD_POR_HORA = 25;

export type Reg = { fecha_despertar: string; acostarse: string; levantarse: string; es_siesta: boolean };
export type Noche = { min: number; aco: string };
export type Sesiones = { gim: boolean; cardio: boolean };
export type DiaPuntaje = { fecha: string; sueno: number | null; entreno: number | null; total: number | null };

/** Noches por día de despertar: se descartan las siestas y los tramos de una noche cortada se suman. */
export function agruparNoches(rs: Reg[]): Map<string, Noche> {
  const m = new Map<string, Noche>();
  for (const r of rs) {
    if (r.es_siesta) continue;
    const min = Math.round((new Date(r.levantarse).getTime() - new Date(r.acostarse).getTime()) / 60000);
    const g = m.get(r.fecha_despertar);
    if (!g) m.set(r.fecha_despertar, { min, aco: r.acostarse });
    else {
      g.min += min;
      if (new Date(r.acostarse) < new Date(g.aco)) g.aco = r.acostarse;
    }
  }
  return m;
}

/** 100 si cumplís las horas y te acostás en horario; 75 si cumplís las horas pero fuera de horario; baja 25 por hora faltante. */
export function puntajeSueno(minDormidos: number, metaMin: number, metaAco: string, acostarse: string): number {
  const faltanH = Math.max(0, (metaMin - minDormidos) / 60);
  const porHoras = Math.max(0, Math.min(100, 100 - PENALIDAD_POR_HORA * faltanH));
  const enHorario =
    metaAco === '' || Math.abs(desvio(minDelDia(acostarse), aMin(metaAco))) <= TOLERANCIA_ACOSTARSE;
  return Math.round(Math.min(porHoras, enHorario ? 100 : 75));
}

/** Gimnasio = 100. Sin gimnasio: descanso 75, día de plan sin hacer 0. El cardio suma un poco sin llegar a 100. */
export function puntajeEntreno(gim: boolean, cardio: boolean, planificado: boolean): number {
  if (gim) return 100;
  const base = planificado ? 0 : PUNTOS_DESCANSO;
  return cardio ? Math.min(100, base + BONUS_CARDIO) : base;
}

export type Entrada = {
  fechas: string[];
  noches: Map<string, Noche>;
  sesiones: Map<string, Sesiones>;
  metaMin: number;
  metaAco: string;
  plan: Plan | null;
  hoy: string;
};

/** Puntaje por día: promedio 50/50 de sueño y entrenamiento. Un pilar sin dato se descarta ese día (no cuenta como 0). */
export function calcularDias(e: Entrada): DiaPuntaje[] {
  const primera = e.plan?.versiones.map((v) => v.fecha).sort()[0] ?? null;
  return e.fechas.map((fecha) => {
    const n = e.noches.get(fecha);
    const sueno = n ? puntajeSueno(n.min, e.metaMin, e.metaAco, n.aco) : null;

    let entreno: number | null = null;
    if (e.plan && primera && fecha >= primera) {
      const s = e.sesiones.get(fecha) ?? { gim: false, cardio: false };
      const planificado = !!diaDeFecha(e.plan, fecha);
      // Hoy, con sesión planificada y sin hacer: todavía no es un 0, está pendiente.
      const pendiente = fecha === e.hoy && planificado && !s.gim;
      if (!pendiente) entreno = puntajeEntreno(s.gim, s.cardio, planificado);
    }

    const partes = [sueno, entreno].filter((x): x is number => x !== null);
    const total = partes.length ? Math.round(partes.reduce((a, b) => a + b, 0) / partes.length) : null;
    return { fecha, sueno, entreno, total };
  });
}

/** Promedio móvil de `n` días de los totales con dato; null si hay menos de 3 días con dato en la ventana. */
export function promedioMovil(dias: DiaPuntaje[], n = 7): (number | null)[] {
  return dias.map((_, i) => {
    const v = dias
      .slice(Math.max(0, i - n + 1), i + 1)
      .map((d) => d.total)
      .filter((x): x is number => x !== null);
    return v.length >= 3 ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  });
}

export function media(xs: (number | null)[]): number | null {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}
