/** Fecha local de hoy como AAAA-MM-DD (no UTC). */
export function hoyLocal(): string {
  return aFechaLocal(new Date());
}

export function aFechaLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dia}`;
}

/** Fecha local de hace N días como AAAA-MM-DD. */
export function haceDias(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return aFechaLocal(d);
}

/** Duración en minutos entre dos instantes ISO. */
export function minutosEntre(desde: string, hasta: string): number {
  return Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / 60000);
}

/** 435 -> "7 h 15 min" */
export function formatoDuracion(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.abs(min % 60);
  return `${h} h ${String(m).padStart(2, '0')} min`;
}

/** Hora local HH:MM de un instante ISO. */
export function horaLocal(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
}

/** "2026-12-13" -> "dom 13/12" */
export function fechaCorta(f: string): string {
  const [y, m, d] = f.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const dia = dt.toLocaleDateString('es-AR', { weekday: 'short' }).replace('.', '');
  return `${dia} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}
