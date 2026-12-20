export type FilaCsv = { n: number; aco: Date | null; lev: Date | null; siesta: boolean | null; error?: string };
export type Estado = 'nueva' | 'duplicada' | 'conflicto' | 'invalida';
export type FilaImport = { n: number; estado: Estado; aco?: Date; lev?: Date; siesta: boolean; motivo?: string };
export type Intervalo = { aco: number; lev: number }; // minutos desde epoch

const sinTildes = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

/** Separa el CSV en filas; detecta ; , o tab y soporta comillas y BOM. */
export function leerCsv(texto: string): string[][] {
  const t = texto.replace(/^\uFEFF/, '');
  const primera = t.split(/\r?\n/, 1)[0] ?? '';
  const cuenta = (c: string) => primera.split(c).length - 1;
  const sep = [';', ',', '\t'].sort((a, b) => cuenta(b) - cuenta(a))[0];
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let comillas = false;
  const cerrar = () => {
    fila.push(campo);
    campo = '';
    if (fila.some((x) => x.trim() !== '')) filas.push(fila);
    fila = [];
  };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"') {
        if (t[i + 1] === '"') {
          campo += '"';
          i++;
        } else comillas = false;
      } else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === sep) {
      fila.push(campo);
      campo = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      cerrar();
    } else campo += c;
  }
  if (campo !== '' || fila.length) cerrar();
  return filas;
}

/** "2026-12-20 23:30" o "20/12/2026 23:30" (hora local) -> Date, o null. */
export function parsearFecha(s: string): Date | null {
  const v = s.trim();
  let a: number, mo: number, d: number, h: number, mi: number;
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})/);
  if (m) [a, mo, d, h, mi] = m.slice(1).map(Number);
  else {
    m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})[ T](\d{1,2}):(\d{2})/);
    if (!m) return null;
    [d, mo, a, h, mi] = m.slice(1).map(Number);
  }
  const f = new Date(a, mo - 1, d, h, mi);
  const ok = f.getFullYear() === a && f.getMonth() === mo - 1 && f.getDate() === d && f.getHours() === h;
  return ok ? f : null;
}

const SI = ['1', 'true', 'si', 'x', 'siesta', 'yes'];

export function interpretar(filas: string[][]): FilaCsv[] {
  if (filas.length < 2) throw new Error('El archivo no tiene filas de datos.');
  const cab = filas[0].map(sinTildes);
  const idx = (alias: string[]) => cab.findIndex((c) => alias.includes(c));
  const iA = idx(['acostarse', 'me acoste', 'inicio', 'start', 'start_time']);
  const iL = idx(['levantarse', 'me levante', 'fin', 'end', 'end_time', 'despertar']);
  const iS = idx(['es_siesta', 'siesta', 'nap']);
  if (iA < 0 || iL < 0) throw new Error('Faltan columnas: "acostarse" y "levantarse".');
  return filas.slice(1).map((f, i) => {
    const aco = parsearFecha(f[iA] ?? '');
    const lev = parsearFecha(f[iL] ?? '');
    const sv = iS >= 0 ? sinTildes(f[iS] ?? '') : '';
    return { n: i + 2, aco, lev, siesta: iS >= 0 && sv !== '' ? SI.includes(sv) : null };
  });
}

/** Siesta automática: empieza entre las 13:00 y las 19:00 (hora local). */
export function esSiestaAuto(aco: Date): boolean {
  const h = aco.getHours() + aco.getMinutes() / 60;
  return h >= 13 && h < 19;
}

const min = (d: Date) => Math.floor(d.getTime() / 60000);

/** Misma hora de acostarse = duplicada (queda la existente); intervalos que se pisan = conflicto. */
export function clasificar(filas: FilaCsv[], existentes: Intervalo[]): FilaImport[] {
  const inicios = new Set(existentes.map((e) => e.aco));
  const todos: Intervalo[] = [...existentes];
  return filas.map((f) => {
    if (!f.aco || !f.lev) return { n: f.n, estado: 'invalida', siesta: false, motivo: 'Fecha u hora ilegible' };
    const a = min(f.aco);
    const l = min(f.lev);
    if (l <= a) return { n: f.n, estado: 'invalida', siesta: false, motivo: 'Levantarse no es posterior a acostarse' };
    if (l - a > 16 * 60) return { n: f.n, estado: 'invalida', siesta: false, motivo: 'Dura más de 16 h' };
    const siesta = f.siesta ?? esSiestaAuto(f.aco);
    const base = { n: f.n, aco: f.aco, lev: f.lev, siesta };
    if (inicios.has(a)) return { ...base, estado: 'duplicada' };
    if (todos.some((e) => a < e.lev && l > e.aco)) return { ...base, estado: 'conflicto', motivo: 'Se pisa con otro registro' };
    inicios.add(a);
    todos.push({ aco: a, lev: l });
    return { ...base, estado: 'nueva' };
  });
}

export function fechaLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function etiqueta(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export const PLANTILLA =
  '\uFEFFacostarse;levantarse;es_siesta\n2026-12-19 23:30;2026-12-20 07:15;0\n2026-12-20 14:00;2026-12-20 14:40;1\n';
