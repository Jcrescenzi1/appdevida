// Convierte los CSV de supabase/catalogo/ en una migración SQL que reemplaza el catálogo base
// y sube su número de versión. Cada cuenta se pone al día sola al próximo ingreso
// (la función sembrar_catalogo() compara versiones).
//
// Uso:   npm run catalogo            -> escribe supabase/migrations/<fecha>_catalogo_vN.sql
//        npm run catalogo -- --solo-validar
//
// Los CSV son la única fuente del catálogo: se editan ahí (Excel) y se vuelve a correr esto.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const dirCsv = join(raiz, 'supabase', 'catalogo');
const dirMig = join(raiz, 'supabase', 'migrations');
const soloValidar = process.argv.includes('--solo-validar');

// ---------- CSV (RFC 4180: comillas, comas y saltos de línea dentro de campos) ----------
function parseCsv(texto) {
  const t = texto.replace(/^\uFEFF/, '');
  const filas = [];
  let fila = [];
  let campo = '';
  let comillas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') (campo += '"'), i++;
      else if (c === '"') comillas = false;
      else campo += c;
    } else if (c === '"') comillas = true;
    else if (c === ',') (fila.push(campo), (campo = ''));
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      fila.push(campo);
      campo = '';
      if (fila.some((x) => x.trim() !== '')) filas.push(fila);
      fila = [];
    } else campo += c;
  }
  fila.push(campo);
  if (fila.some((x) => x.trim() !== '')) filas.push(fila);
  const [enc, ...datos] = filas;
  const cols = enc.map((x) => x.trim());
  return datos.map((f, n) => {
    const o = { _linea: n + 2 };
    cols.forEach((c, i) => (o[c] = (f[i] ?? '').trim()));
    return o;
  });
}

const leer = (nombre) => parseCsv(readFileSync(join(dirCsv, nombre), 'utf8'));

// ---------- Validación ----------
const errores = [];
const avisos = [];
const err = (archivo, linea, msg) => errores.push(`${archivo} línea ${linea}: ${msg}`);
const aviso = (archivo, linea, msg) => avisos.push(`${archivo} línea ${linea}: ${msg}`);

const TIPOS = ['Compuesto', 'Localizado'];
const APARATOS = ['Barra', 'Mancuerna', 'Máquina', 'Pesa rusa', 'Peso corporal', 'Banda elástica', 'Otro'];
const MODALIDADES = ['Fuerza', 'Tiempo'];
const PATRONES = ['Empuje', 'Tracción', 'Estático'];

const numero = (v, archivo, linea, campo) => {
  if (v === '') return null;
  const n = Number(v.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) {
    err(archivo, linea, `${campo} no es un número válido: "${v}"`);
    return null;
  }
  return n;
};
const sqlTexto = (v) => (v === null || v === '' ? 'null' : `'${String(v).replaceAll("'", "''")}'`);
const sqlNum = (v) => (v === null ? 'null' : String(v));

const musculos = leer('musculos.csv').map((r) => ({
  nombre: r['Músculo'],
  mv: numero(r['MV'], 'musculos.csv', r._linea, 'MV'),
  mev: numero(r['MEV'], 'musculos.csv', r._linea, 'MEV'),
  mav: numero(r['MAV'], 'musculos.csv', r._linea, 'MAV'),
  mrv: numero(r['MRV'], 'musculos.csv', r._linea, 'MRV'),
  linea: r._linea
}));
const nombresMusculo = new Set();
for (const m of musculos) {
  if (!m.nombre) err('musculos.csv', m.linea, 'falta el nombre del músculo');
  if (nombresMusculo.has(m.nombre)) err('musculos.csv', m.linea, `músculo repetido: ${m.nombre}`);
  nombresMusculo.add(m.nombre);
  const v = [m.mv, m.mev, m.mav, m.mrv].filter((x) => x !== null);
  if (v.length && v.length < 4 && !(m.mav === null && v.length === 3))
    err('musculos.csv', m.linea, `${m.nombre}: rangos incompletos (MAV puede faltar, los otros tres no)`);
  if (m.mv !== null && m.mev !== null && m.mrv !== null && !(m.mv <= m.mev && m.mev <= m.mrv))
    err('musculos.csv', m.linea, `${m.nombre}: tiene que cumplirse MV ≤ MEV ≤ MRV`);
}

const ejercicios = leer('ejercicios.csv').map((r) => ({
  codigo: r['ID'],
  nombre: r['Nombre (ES)'],
  nombre_en: r['Nombre (EN)'],
  musculo: r['Músculo primario'],
  tipo: r['Tipo'],
  aparato: r['Aparato'],
  modalidad: r['Modalidad'] || 'Fuerza',
  patron: r['Patrón'],
  id_origen: r['ID origen'],
  incluir: r['Incluir'].toLowerCase(),
  linea: r._linea
}));
const codigos = new Set();
for (const e of ejercicios) {
  const f = 'ejercicios.csv';
  if (!e.codigo) err(f, e.linea, 'falta el ID');
  if (codigos.has(e.codigo)) err(f, e.linea, `ID repetido: ${e.codigo}`);
  codigos.add(e.codigo);
  if (!e.nombre) err(f, e.linea, `${e.codigo}: falta el nombre en español`);
  if (!nombresMusculo.has(e.musculo)) err(f, e.linea, `${e.codigo}: el músculo "${e.musculo}" no está en musculos.csv`);
  if (!TIPOS.includes(e.tipo)) err(f, e.linea, `${e.codigo}: tipo inválido "${e.tipo}"`);
  if (!APARATOS.includes(e.aparato)) err(f, e.linea, `${e.codigo}: aparato inválido "${e.aparato}"`);
  if (!MODALIDADES.includes(e.modalidad)) err(f, e.linea, `${e.codigo}: modalidad inválida "${e.modalidad}"`);
  if (e.patron && !PATRONES.includes(e.patron)) err(f, e.linea, `${e.codigo}: patrón inválido "${e.patron}"`);
  if (!['sí', 'si', 'no'].includes(e.incluir)) err(f, e.linea, `${e.codigo}: "Incluir" tiene que ser Sí o No`);
}

const secundarios = leer('secundarios.csv').map((r) => ({
  codigo: r['ID ejercicio'],
  musculo: r['Músculo secundario'],
  factor: numero(r['Factor'], 'secundarios.csv', r._linea, 'Factor'),
  linea: r._linea
}));
const pares = new Set();
const primario = new Map(ejercicios.map((e) => [e.codigo, e.musculo]));
for (const s of secundarios) {
  const f = 'secundarios.csv';
  if (!codigos.has(s.codigo)) err(f, s.linea, `el ejercicio "${s.codigo}" no está en ejercicios.csv`);
  if (!nombresMusculo.has(s.musculo)) err(f, s.linea, `el músculo "${s.musculo}" no está en musculos.csv`);
  if (s.factor === null || s.factor <= 0 || s.factor > 1) err(f, s.linea, `${s.codigo}: factor fuera de (0, 1]`);
  if (primario.get(s.codigo) === s.musculo)
    aviso(f, s.linea, `${s.codigo}: ${s.musculo} es a la vez primario y secundario (la cobertura lo cuenta dos veces)`);
  const k = `${s.codigo}|${s.musculo}`;
  if (pares.has(k)) err(f, s.linea, `par repetido: ${s.codigo} / ${s.musculo}`);
  pares.add(k);
}

if (errores.length) {
  console.error(`\nEl catálogo tiene ${errores.length} problema(s). No se generó nada:\n`);
  for (const e of errores.slice(0, 60)) console.error(' - ' + e);
  if (errores.length > 60) console.error(` … y ${errores.length - 60} más`);
  process.exit(1);
}

if (avisos.length) {
  console.warn(`\nAvisos (no bloquean, pero conviene revisarlos):`);
  for (const a of avisos) console.warn(' - ' + a);
  console.warn('');
}
console.log(`Catálogo válido: ${musculos.length} músculos, ${ejercicios.length} ejercicios, ${secundarios.length} secundarios.`);
if (soloValidar) process.exit(0);

// ---------- Migración ----------
const previas = readdirSync(dirMig).filter((f) => /_catalogo_v\d+\.sql$/.test(f));
const numeroVersion = previas.length
  ? Math.max(...previas.map((f) => Number(f.match(/_catalogo_v(\d+)\.sql$/)[1]))) + 1
  : 2; // la versión 1 es la carga inicial (migración 0002)
const marca = new Date().toISOString().replace(/\D/g, '').slice(0, 14); // AAAAMMDDHHMMSS: ordena por fecha
const archivo = `${marca}_catalogo_v${numeroVersion}.sql`;

const sql = [
  `-- Catálogo base versión ${numeroVersion}. Generado por scripts/catalogo-a-migracion.mjs desde supabase/catalogo/*.csv`,
  '-- No editar a mano: se cambian los CSV y se vuelve a generar.',
  'begin;',
  'delete from public.catalogo_base_secundario;',
  'delete from public.catalogo_base_ejercicio;',
  'delete from public.catalogo_base_musculo;',
  'insert into public.catalogo_base_musculo(nombre,mv,mev,mav,mrv) values',
  musculos.map((m) => `(${sqlTexto(m.nombre)},${sqlNum(m.mv)},${sqlNum(m.mev)},${sqlNum(m.mav)},${sqlNum(m.mrv)})`).join(',\n') + ';',
  'insert into public.catalogo_base_ejercicio(codigo,nombre,nombre_en,musculo,tipo,aparato,modalidad,patron,id_origen,incluir) values',
  ejercicios
    .map(
      (e) =>
        `(${sqlTexto(e.codigo)},${sqlTexto(e.nombre)},${sqlTexto(e.nombre_en)},${sqlTexto(e.musculo)},${sqlTexto(e.tipo)},${sqlTexto(e.aparato)},${sqlTexto(e.modalidad)},${sqlTexto(e.patron)},${sqlTexto(e.id_origen)},${e.incluir !== 'no'})`
    )
    .join(',\n') + ';',
  'insert into public.catalogo_base_secundario(ejercicio_codigo,musculo,factor) values',
  secundarios.map((s) => `(${sqlTexto(s.codigo)},${sqlTexto(s.musculo)},${sqlNum(s.factor)})`).join(',\n') + ';',
  `update public.catalogo_base_version set version = ${numeroVersion}, actualizado_en = now();`,
  'commit;',
  ''
].join('\n');

writeFileSync(join(dirMig, archivo), sql);
console.log(`Escrito supabase/migrations/${archivo} (versión ${numeroVersion}).`);
console.log('Falta aplicarla en Supabase (SQL Editor o CLI) y subir los cambios al repo.');
