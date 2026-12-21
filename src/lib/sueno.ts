/** "23:30" -> minutos desde medianoche. */
export function aMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Minutos desde medianoche (hora local) de un instante ISO. */
export function minDelDia(iso: string): number {
  const d = new Date(iso);
  return d.getHours() * 60 + d.getMinutes();
}

/** Diferencia real − meta en minutos, por el camino corto del reloj (23:50 contra 00:00 = −10, no +1430). */
export function desvio(real: number, meta: number): number {
  return ((((real - meta + 720) % 1440) + 1440) % 1440) - 720;
}

/** Horas objetivo que salen de acostarse y levantarse (cruza medianoche si hace falta). */
export function horasEntre(acostarse: string, levantarse: string): number {
  return Math.round((((aMin(levantarse) - aMin(acostarse) + 1440) % 1440) / 60) * 100) / 100;
}

/** "HH:MM" desde minutos del día. */
export function hhmm(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** +25 min / −1 h 10 min / en hora. */
export function textoDesvio(min: number): string {
  const r = Math.round(min);
  if (r === 0) return 'en hora';
  const a = Math.abs(r);
  const t = a >= 60 ? `${Math.floor(a / 60)} h${a % 60 ? ` ${a % 60} min` : ''}` : `${a} min`;
  return `${r > 0 ? '+' : '−'}${t}`;
}

/** "5 h 45 min más tarde" / "20 min más temprano" / "en hora". */
export function textoDesvioHora(min: number): string {
  const r = Math.round(min);
  if (r === 0) return 'en hora';
  const a = Math.abs(r);
  const t = a >= 60 ? `${Math.floor(a / 60)} h${a % 60 ? ` ${a % 60} min` : ''}` : `${a} min`;
  return `${t} ${r > 0 ? 'más tarde' : 'más temprano'}`;
}

/** "30 min más" / "1 h 10 min menos" / "en meta". */
export function textoDesvioDuracion(min: number): string {
  const r = Math.round(min);
  if (r === 0) return 'en meta';
  const a = Math.abs(r);
  const t = a >= 60 ? `${Math.floor(a / 60)} h${a % 60 ? ` ${a % 60} min` : ''}` : `${a} min`;
  return `${t} ${r > 0 ? 'más' : 'menos'}`;
}

/**
 * Puntaje (0–100) de una noche según las horas dormidas. Base: consenso AASM/SRS y NSF (7 a 9 h recomendado).
 * Dormir de más resta menos que dormir de menos; arriba de 11 h suele ser deuda de sueño que se está recuperando.
 */
export function puntajeHoras(min: number): number {
  if (min >= 420 && min <= 540) return 100;
  if (min > 540 && min <= 600) return 90;
  if (min > 600 && min <= 660) return 80;
  if (min > 660 && min <= 720) return 70;
  if (min > 720) return 40;
  if (min >= 360) return 60;
  if (min >= 300) return 30;
  return 0;
}

/** Promedio; null si no hay datos. */
export function media(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}
