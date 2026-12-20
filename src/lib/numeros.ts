/** Número -> texto con coma decimal ("82,5"). null/NaN -> "". */
export function aTexto(n: number | null | undefined): string {
  return n === null || n === undefined || Number.isNaN(n) ? '' : String(n).replace('.', ',');
}

/** Texto con coma o punto -> número. Vacío o inválido -> null. */
export function aNumero(t: string): number | null {
  const limpio = t.trim().replace(',', '.');
  if (limpio === '') return null;
  const n = Number(limpio);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
