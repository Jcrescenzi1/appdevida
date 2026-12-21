import { aFechaLocal } from './fechas';
import { media, puntajeHoras } from './sueno';

export type Gran = 'd' | 's' | 'm' | 't' | 'a';

export type Periodo = {
  desde: string;
  hasta: string;
  etiqueta: string;
  /** Promedio de horas dormidas (decimal); null si no hay ninguna noche. */
  horas: number | null;
  /** Promedio del puntaje diario; null si no hay ninguna noche. */
  puntaje: number | null;
  dias: number;
  esperados: number;
  /** false = menos de la mitad de los días con datos: se muestra en gris y no entra en la tendencia. */
  valido: boolean;
  enCurso: boolean;
};

export const NOMBRE_GRAN: Record<Gran, string> = { d: 'días', s: 'semanas', m: 'meses', t: 'trimestres', a: 'años' };
export const MIN_COBERTURA = 0.5;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dd = (d: Date) => String(d.getDate()).padStart(2, '0');
const mm = (d: Date) => String(d.getMonth() + 1).padStart(2, '0');

function parse(f: string): Date {
  const [y, m, d] = f.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Primer día del período que contiene a `d` (las semanas arrancan el lunes). */
function inicio(d: Date, g: Gran): Date {
  const y = d.getFullYear();
  const m = d.getMonth();
  const dia = d.getDate();
  if (g === 'd') return new Date(y, m, dia);
  if (g === 's') return new Date(y, m, dia - ((d.getDay() + 6) % 7));
  if (g === 'm') return new Date(y, m, 1);
  if (g === 't') return new Date(y, Math.floor(m / 3) * 3, 1);
  return new Date(y, 0, 1);
}

/** Inicio del período que está `n` períodos después (o antes, si n es negativo) del que arranca en `d`. */
function mas(d: Date, g: Gran, n: number): Date {
  const y = d.getFullYear();
  const m = d.getMonth();
  const dia = d.getDate();
  if (g === 'd') return new Date(y, m, dia + n);
  if (g === 's') return new Date(y, m, dia + 7 * n);
  if (g === 'm') return new Date(y, m + n, 1);
  if (g === 't') return new Date(y, m + 3 * n, 1);
  return new Date(y + n, 0, 1);
}

function etiqueta(ini: Date, fin: Date, g: Gran, anioHoy: number): string {
  if (g === 'd') return `${dd(ini)}/${mm(ini)}`;
  if (g === 's') {
    return ini.getMonth() === fin.getMonth()
      ? `${dd(ini)}-${dd(fin)}/${mm(fin)}`
      : `${dd(ini)}/${mm(ini)}-${dd(fin)}/${mm(fin)}`;
  }
  if (g === 'm') {
    const y = ini.getFullYear();
    return y === anioHoy ? MESES[ini.getMonth()] : `${MESES[ini.getMonth()]} ${String(y).slice(2)}`;
  }
  if (g === 't') return `T${Math.floor(ini.getMonth() / 3) + 1} ${String(ini.getFullYear()).slice(2)}`;
  return String(ini.getFullYear());
}

/**
 * Los últimos `cant` períodos de la granularidad `g`, corridos `offset` períodos hacia atrás.
 * `noches`: minutos dormidos por día de despertar (sin siestas). Cada período usa el promedio de sus noches.
 * Un período con menos del 50% de los días con datos queda `valido: false`. Los días esperados cuentan
 * desde la primera noche cargada hasta hoy, así el período en curso y el primero no se castigan de más.
 */
export function periodos(
  noches: Map<string, { min: number }>,
  g: Gran,
  hoy: string,
  offset = 0,
  cant = 6
): { items: Periodo[]; maxOffset: number; offset: number } {
  if (!noches.size) return { items: [], maxOffset: 0, offset: 0 };
  const primera = [...noches.keys()].sort()[0];
  const hoyD = parse(hoy);
  const actual = inicio(hoyD, g);
  const ini0 = inicio(parse(primera), g);

  let total = 1;
  for (let d = ini0; d < actual; d = mas(d, g, 1)) total++;
  const n = Math.min(cant, total);
  const maxOffset = total - n;
  const off = Math.max(0, Math.min(offset, maxOffset));

  const items: Periodo[] = [];
  for (let i = 0; i < n; i++) {
    const k = off + (n - 1 - i);
    const ini = mas(actual, g, -k);
    const fin = mas(ini, g, 1);
    fin.setDate(fin.getDate() - 1);
    const tope = fin > hoyD ? hoyD : fin;

    let esperados = 0;
    const mins: number[] = [];
    for (let d = new Date(ini); d <= tope; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
      const f = aFechaLocal(d);
      if (f < primera) continue;
      esperados++;
      const x = noches.get(f);
      if (x) mins.push(x.min);
    }
    const med = media(mins);
    items.push({
      desde: aFechaLocal(ini),
      hasta: aFechaLocal(fin),
      etiqueta: etiqueta(ini, fin, g, hoyD.getFullYear()),
      horas: med === null ? null : med / 60,
      puntaje: media(mins.map(puntajeHoras)),
      dias: mins.length,
      esperados,
      valido: mins.length > 0 && mins.length / esperados >= MIN_COBERTURA,
      enCurso: k === 0
    });
  }
  return { items, maxOffset, offset: off };
}
