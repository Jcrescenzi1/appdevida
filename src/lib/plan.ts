import { supabase } from '$lib/supabase';

export const APARATOS = ['Barra', 'Mancuerna', 'Máquina', 'Pesa rusa', 'Peso corporal', 'Banda elástica', 'Otro'] as const;
export const ESTILOS = ['PPL', 'Upper-Lower', 'Full body', 'Freestyle'] as const;
export type Estilo = (typeof ESTILOS)[number];

/** Días de la semana: 1 = lunes … 7 = domingo */
export const DIAS_SEMANA = [1, 2, 3, 4, 5, 6, 7] as const;
export const DIA_LETRA = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
export const DIA_NOMBRE = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export type Musculo = {
  id: number;
  nombre: string;
  mv: number | null;
  mev: number | null;
  mav: number | null;
  mrv: number | null;
};

export type Ejercicio = {
  id: number;
  codigo: string;
  nombre: string;
  musculo_id: number;
  tipo: 'Compuesto' | 'Localizado';
  aparato: string;
  modalidad: string;
  archivado: boolean;
};

export type Secundario = { ejercicio_id: number; musculo_id: number; factor: number };

/**
 * RP define sus rangos con series directas, así que hoy los secundarios NO se usan.
 * El mapeo (tabla ejercicio_secundario y catálogo) se conserva; con true vuelve a contar.
 */
export const CONTAR_SECUNDARIOS: boolean = false;

export type Catalogo = {
  musculos: Musculo[];
  ejercicios: Ejercicio[];
  secundarios: Secundario[];
};

export type SlotPlan = { id?: number; ejercicio_id: number; aparato: string; peso_kg: number; series: number; reps: number; superserie?: number | null };
export type DiaPlan = { id?: number; nombre: string; slots: SlotPlan[] };

export type Plan = {
  estilo: Estilo | null;
  spw: number;
  dias: DiaPlan[];
  /** dia_semana (1..7) -> nombre del día-plantilla ('' = descanso) */
  calendario: Record<number, string>;
  version: number;
  /** id de la versión vigente en la base (para registrar sesiones contra ella) */
  version_id?: number;
  versiones: { numero: number; fecha: string }[];
};

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function cargarCatalogo(): Promise<Catalogo> {
  const [m, e, s] = await Promise.all([
    supabase.from('musculo').select('id, nombre, mv, mev, mav, mrv').order('nombre'),
    supabase
      .from('ejercicio')
      .select('id, codigo, nombre, musculo_id, tipo, aparato, modalidad, archivado')
      .order('nombre'),
    supabase.from('ejercicio_secundario').select('ejercicio_id, musculo_id, factor').limit(5000)
  ]);
  return {
    musculos: (m.data ?? []).map((x) => ({
      id: x.id,
      nombre: x.nombre,
      mv: num(x.mv),
      mev: num(x.mev),
      mav: num(x.mav),
      mrv: num(x.mrv)
    })),
    ejercicios: (e.data ?? []) as Ejercicio[],
    secundarios: (s.data ?? []).map((x) => ({
      ejercicio_id: x.ejercicio_id,
      musculo_id: x.musculo_id,
      factor: Number(x.factor)
    }))
  };
}

/** Trae el plan activo con su última versión, o null si todavía no hay. */
export async function cargarPlan(): Promise<Plan | null> {
  const { data: prog } = await supabase
    .from('programa')
    .select('id, estilo, sesiones_por_semana')
    .eq('activo', true)
    .maybeSingle();
  if (!prog) return null;

  const { data: vers } = await supabase
    .from('programa_version')
    .select('id, numero, vigente_desde')
    .eq('programa_id', prog.id)
    .order('numero', { ascending: false });
  if (!vers?.length) return null;
  const vigente = vers[0];

  const { data: plantillas } = await supabase
    .from('plantilla')
    .select('id, nombre, orden')
    .eq('version_id', vigente.id)
    .order('orden');
  const ids = (plantillas ?? []).map((p) => p.id);

  const [{ data: slots }, { data: cal }] = await Promise.all([
    ids.length
      ? supabase
          .from('plantilla_ejercicio')
          .select('id, plantilla_id, orden, ejercicio_id, aparato, peso_kg, series, reps, superserie')
          .in('plantilla_id', ids)
          .order('orden')
      : Promise.resolve({ data: [] as never[] }),
    supabase.from('calendario_semana').select('dia_semana, plantilla_id').eq('version_id', vigente.id)
  ]);

  const dias: DiaPlan[] = (plantillas ?? []).map((p) => ({
    id: p.id,
    nombre: p.nombre,
    slots: (slots ?? [])
      .filter((s) => s.plantilla_id === p.id && s.ejercicio_id !== null)
      .map((s) => ({
        id: s.id,
        ejercicio_id: s.ejercicio_id as number,
        aparato: s.aparato ?? 'Otro',
        peso_kg: Number(s.peso_kg ?? 0),
        series: s.series ?? 3,
        reps: s.reps ?? 10,
        superserie: s.superserie
      }))
  }));

  const calendario: Record<number, string> = {};
  for (const d of DIAS_SEMANA) calendario[d] = '';
  for (const c of cal ?? []) {
    const p = (plantillas ?? []).find((x) => x.id === c.plantilla_id);
    if (p) calendario[c.dia_semana] = p.nombre;
  }

  return {
    estilo: prog.estilo as Estilo,
    spw: prog.sesiones_por_semana,
    dias,
    calendario,
    version: vigente.numero,
    version_id: vigente.id,
    versiones: vers.map((v) => ({ numero: v.numero, fecha: v.vigente_desde }))
  };
}

/** Guarda el plan como una versión nueva (todo en una sola transacción en la base). */
export async function guardarPlan(plan: Plan, nota?: string): Promise<{ version?: number; error?: string }> {
  if (!plan.estilo) return { error: 'Elegí un estilo.' };
  const calendario = DIAS_SEMANA.filter((d) => plan.calendario[d]).map((d) => ({
    dia_semana: d,
    dia: plan.calendario[d]
  }));
  const { data, error } = await supabase.rpc('guardar_plan', {
    p_estilo: plan.estilo,
    p_spw: spwDe(plan),
    p_dias: plan.dias,
    p_calendario: calendario,
    p_nota: nota ?? null
  });
  if (error) return { error: error.message };
  return { version: data as number };
}

/** Guarda ajustes menores (días de la semana, aparato, orden leve) sin crear una versión nueva del plan. */
export async function guardarAjustes(plan: Plan): Promise<{ error?: string }> {
  const calendario = DIAS_SEMANA.filter((d) => plan.calendario[d]).map((d) => ({
    dia_semana: d,
    dia: plan.calendario[d]
  }));
  const { error } = await supabase.rpc('ajustar_plan_vigente', { p_calendario: calendario, p_dias: plan.dias });
  return error ? { error: error.message } : {};
}

/** Sesiones por semana: en Freestyle es la meta elegida; si no, los días asignados. */
export function spwDe(plan: Plan): number {
  if (plan.estilo === 'Freestyle') return plan.spw;
  return DIAS_SEMANA.filter((d) => plan.calendario[d]).length || plan.spw;
}

/** Cuántas veces por semana se hace un día-plantilla. */
export function frecuencia(plan: Plan, dia: string): number {
  if (plan.estilo === 'Freestyle') return 1;
  return DIAS_SEMANA.filter((d) => plan.calendario[d] === dia).length;
}

/** Series por semana de cada músculo (id) según el plan. Ver CONTAR_SECUNDARIOS. */
export function seriesPorSemana(plan: Plan, cat: Catalogo): Map<number, number> {
  const ej = new Map(cat.ejercicios.map((e) => [e.id, e]));
  const secs = new Map<number, Secundario[]>();
  for (const s of CONTAR_SECUNDARIOS ? cat.secundarios : []) {
    const l = secs.get(s.ejercicio_id) ?? [];
    l.push(s);
    secs.set(s.ejercicio_id, l);
  }
  const total = new Map<number, number>();
  const sumar = (id: number, v: number) => total.set(id, (total.get(id) ?? 0) + v);
  for (const dia of plan.dias) {
    const f = frecuencia(plan, dia.nombre);
    for (const slot of dia.slots) {
      const e = ej.get(slot.ejercicio_id);
      if (!e) continue;
      sumar(e.musculo_id, slot.series * f);
      for (const s of secs.get(e.id) ?? []) sumar(s.musculo_id, slot.series * f * s.factor);
    }
  }
  return total;
}

export type Foco = { id: number; nombre: string; pct: number; pasado: boolean };

/**
 * Músculos en los que se enfoca un plan: los de mayor % del volumen máximo recuperable (MRV)
 * según las series semanales. No pondera el orden de los ejercicios (a repensar).
 */
export function focoDe(plan: Plan, cat: Catalogo, cuantos = 5): Foco[] {
  const semanal = seriesPorSemana(plan, cat);
  return cat.musculos
    .flatMap((m) => {
      const v = semanal.get(m.id) ?? 0;
      return m.mrv && v > 0 ? [{ id: m.id, nombre: m.nombre, v, r: v / m.mrv, pct: Math.round((v / m.mrv) * 100), pasado: v > m.mrv }] : [];
    })
    .sort((a, b) => b.r - a.r || b.v - a.v)
    .slice(0, cuantos)
    .map(({ id, nombre, pct, pasado }) => ({ id, nombre, pct, pasado }));
}

export type VersionPlan = { numero: number; desde: string; plan: Plan };

/** Todas las versiones del plan activo, de la más nueva a la más vieja, con sus días y calendario. */
export async function cargarVersiones(): Promise<VersionPlan[]> {
  const { data: prog } = await supabase
    .from('programa')
    .select('id, estilo, sesiones_por_semana')
    .eq('activo', true)
    .maybeSingle();
  if (!prog) return [];
  const { data: vers } = await supabase
    .from('programa_version')
    .select('id, numero, vigente_desde')
    .eq('programa_id', prog.id)
    .order('numero', { ascending: false });
  if (!vers?.length) return [];
  const versIds = vers.map((v) => v.id);
  const [{ data: plantillas }, { data: cal }] = await Promise.all([
    supabase.from('plantilla').select('id, version_id, nombre, orden').in('version_id', versIds).order('orden'),
    supabase.from('calendario_semana').select('version_id, dia_semana, plantilla_id').in('version_id', versIds)
  ]);
  const ids = (plantillas ?? []).map((p) => p.id);
  const { data: slots } = ids.length
    ? await supabase.from('plantilla_ejercicio').select('plantilla_id, ejercicio_id, series').in('plantilla_id', ids).limit(5000)
    : { data: [] as never[] };

  return vers.map((v) => {
    const suyas = (plantillas ?? []).filter((p) => p.version_id === v.id);
    const calendario: Record<number, string> = {};
    for (const d of DIAS_SEMANA) calendario[d] = '';
    for (const c of (cal ?? []).filter((c) => c.version_id === v.id)) {
      calendario[c.dia_semana] = suyas.find((p) => p.id === c.plantilla_id)?.nombre ?? '';
    }
    const dias: DiaPlan[] = suyas.map((p) => ({
      nombre: p.nombre,
      slots: (slots ?? [])
        .filter((s) => s.plantilla_id === p.id && s.ejercicio_id !== null)
        .map((s) => ({ ejercicio_id: s.ejercicio_id as number, aparato: 'Otro', peso_kg: 0, series: s.series ?? 3, reps: 0 }))
    }));
    return {
      numero: v.numero,
      desde: v.vigente_desde,
      plan: { estilo: prog.estilo as Estilo, spw: prog.sesiones_por_semana, dias, calendario, version: v.numero, versiones: [] }
    };
  });
}

/** Semáforo: menos que MV rojo, MV–MEV amarillo, MEV–MRV verde, más que MRV rojo. 'n' = sin rangos. */
export function semaforo(valor: number, m: Musculo): 'g' | 'y' | 'r' | 'n' {
  if (m.mv === null || m.mev === null || m.mrv === null) return 'n';
  if (valor > m.mrv) return 'r';
  if (valor >= m.mev) return 'g';
  if (valor >= m.mv) return 'y';
  return 'r';
}

/** Estado de cobertura de un músculo: falta (bajo MV), ok (de MV a MRV), pasado (sobre MRV). 'n' = sin rangos. */
export function estadoCobertura(valor: number, m: Musculo): 'falta' | 'ok' | 'pasado' | 'n' {
  if (m.mv === null || m.mrv === null) return 'n';
  if (valor > m.mrv) return 'pasado';
  if (valor >= m.mv) return 'ok';
  return 'falta';
}

// ---------- Estilos sugeridos ----------

type EstiloBase = { nombre: Estilo; descripcion: string; spw: number; dias: { nombre: string; bolsas: string[] }[]; calendario: Record<number, string> };

export const ESTILOS_BASE: EstiloBase[] = [
  {
    nombre: 'PPL',
    descripcion: 'Push · Pull · Piernas: 3 plantillas, empuje, tirón y piernas',
    spw: 3,
    dias: [
      { nombre: 'Push', bolsas: ['Pecho|Compuesto', 'Hombro anterior|Compuesto', 'Pecho|Localizado', 'Hombro lateral|Localizado', 'Tríceps|Localizado'] },
      { nombre: 'Pull', bolsas: ['Espalda|Compuesto', 'Espalda|Compuesto', 'Espalda|Localizado', 'Bíceps|Localizado'] },
      { nombre: 'Piernas', bolsas: ['Cuádriceps|Compuesto', 'Isquiotibiales|Compuesto', 'Cuádriceps|Localizado', 'Isquiotibiales|Localizado', 'Gemelos|Localizado', 'Abdomen|Localizado'] }
    ],
    calendario: { 1: 'Push', 2: 'Pull', 3: 'Piernas' }
  },
  {
    nombre: 'Upper-Lower',
    descripcion: 'Upper · Lower: tren superior e inferior, típico de 4 días',
    spw: 4,
    dias: [
      { nombre: 'Upper A', bolsas: ['Pecho|Compuesto', 'Espalda|Compuesto', 'Hombro anterior|Compuesto', 'Bíceps|Localizado', 'Tríceps|Localizado'] },
      { nombre: 'Lower A', bolsas: ['Cuádriceps|Compuesto', 'Isquiotibiales|Compuesto', 'Cuádriceps|Localizado', 'Gemelos|Localizado', 'Abdomen|Localizado'] },
      { nombre: 'Upper B', bolsas: ['Espalda|Compuesto', 'Pecho|Compuesto', 'Hombro lateral|Localizado', 'Bíceps|Localizado', 'Tríceps|Localizado'] },
      { nombre: 'Lower B', bolsas: ['Isquiotibiales|Compuesto', 'Cuádriceps|Compuesto', 'Isquiotibiales|Localizado', 'Glúteos|Localizado', 'Gemelos|Localizado'] }
    ],
    calendario: { 1: 'Upper A', 2: 'Lower A', 4: 'Upper B', 5: 'Lower B' }
  },
  {
    nombre: 'Full body',
    descripcion: 'Todo el cuerpo en cada sesión, 3 días',
    spw: 3,
    dias: [
      { nombre: 'Full A', bolsas: ['Cuádriceps|Compuesto', 'Pecho|Compuesto', 'Espalda|Compuesto', 'Isquiotibiales|Localizado', 'Abdomen|Localizado'] },
      { nombre: 'Full B', bolsas: ['Isquiotibiales|Compuesto', 'Hombro anterior|Compuesto', 'Espalda|Compuesto', 'Cuádriceps|Localizado', 'Tríceps|Localizado'] },
      { nombre: 'Full C', bolsas: ['Cuádriceps|Compuesto', 'Pecho|Compuesto', 'Espalda|Compuesto', 'Bíceps|Localizado', 'Gemelos|Localizado'] }
    ],
    calendario: { 1: 'Full A', 3: 'Full B', 5: 'Full C' }
  },
  {
    nombre: 'Freestyle',
    descripcion: 'Sin días fijos: armás tus plantillas y elegís cada vez',
    spw: 3,
    dias: [{ nombre: 'Día 1', bolsas: [] }],
    calendario: {}
  }
];

/** Ejercicios sugeridos por bolsa (músculo|tipo), por código del catálogo. */
const SUGERIDOS: Record<string, string[]> = {
  'Pecho|Compuesto': ['Barbell_Bench_Press_-_Medium_Grip', 'Barbell_Incline_Bench_Press_-_Medium_Grip', 'Dumbbell_Bench_Press'],
  'Pecho|Localizado': ['Dumbbell_Flyes', 'Cable_Crossover'],
  'Hombro anterior|Compuesto': ['Dumbbell_Shoulder_Press', 'Arnold_Dumbbell_Press'],
  'Hombro lateral|Localizado': ['Dumbbell_Raise'],
  'Tríceps|Localizado': ['Triceps_Pushdown', 'EZ-Bar_Skullcrusher'],
  'Bíceps|Localizado': ['Barbell_Curl', 'Hammer_Curls'],
  'Espalda|Compuesto': ['Pullups', 'Bent_Over_Barbell_Row', 'Full_Range-Of-Motion_Lat_Pulldown', 'Seated_Cable_Rows'],
  'Espalda|Localizado': ['Incline_Bench_Pull'],
  'Cuádriceps|Compuesto': ['Barbell_Squat', 'Leg_Press', 'Bulgarian_Split_Squat'],
  'Cuádriceps|Localizado': ['Leg_Extensions'],
  'Isquiotibiales|Compuesto': ['Romanian_Deadlift', 'Kettlebell_One-Legged_Deadlift'],
  'Isquiotibiales|Localizado': ['Lying_Leg_Curls'],
  'Glúteos|Compuesto': ['Barbell_Hip_Thrust'],
  'Glúteos|Localizado': ['Glute_Kickback'],
  'Gemelos|Localizado': ['Calf_Press', 'Calf_Raises'],
  'Abdomen|Localizado': ['Decline_Crunch', 'Hanging_Leg_Raise']
};

export function nuevoSlot(e: Ejercicio): SlotPlan {
  const compuesto = e.tipo === 'Compuesto';
  return { ejercicio_id: e.id, aparato: e.aparato, peso_kg: 0, series: compuesto ? 4 : 3, reps: compuesto ? 8 : 12 };
}

/** Arma un plan base a partir de un estilo, usando el catálogo del usuario. */
export function construirEstilo(nombre: Estilo, cat: Catalogo): Plan {
  const base = ESTILOS_BASE.find((s) => s.nombre === nombre)!;
  const musc = new Map(cat.musculos.map((m) => [m.id, m.nombre]));
  const porBolsa = (b: string) => {
    const [m, t] = b.split('|');
    return cat.ejercicios.filter((e) => !e.archivado && musc.get(e.musculo_id) === m && e.tipo === t);
  };
  const dias: DiaPlan[] = base.dias.map((d) => {
    const usados: Record<string, number> = {};
    const slots: SlotPlan[] = [];
    for (const b of d.bolsas) {
      const i = (usados[b] = (usados[b] ?? -1) + 1);
      const candidatos = (SUGERIDOS[b] ?? [])
        .map((c) => cat.ejercicios.find((e) => e.codigo === c && !e.archivado))
        .filter((e): e is Ejercicio => !!e);
      const lista = candidatos.length ? candidatos : porBolsa(b);
      if (lista.length) slots.push(nuevoSlot(lista[i % lista.length]));
    }
    return { nombre: d.nombre, slots };
  });
  const calendario: Record<number, string> = {};
  for (const d of DIAS_SEMANA) calendario[d] = base.calendario[d] ?? '';
  return { estilo: nombre, spw: base.spw, dias, calendario, version: 0, versiones: [] };
}

/**
 * Cuántos lugares tiene que moverse un ejercicio dentro de su día para que cuente como cambio de plan.
 * Con 2, correrlo un lugar adelante o atrás es un ajuste menor; moverlo dos o más ya es otro plan.
 */
export const UMBRAL_ORDEN = 2;

export type Cambio = { texto: string; menor: boolean };

/** El otro ejercicio de la superserie, si el slot está en una. */
export function companero(dia: DiaPlan, slot: SlotPlan): SlotPlan | undefined {
  return slot.superserie ? dia.slots.find((x) => x !== slot && x.superserie === slot.superserie) : undefined;
}

/** Lista de cambios entre dos versiones del plan; "menor" = se puede guardar sin crear versión nueva. */
function listarCambios(a: Plan | null, b: Plan, nombreEj: (id: number) => string): Cambio[] {
  const o: Cambio[] = [];
  const plan = (texto: string) => o.push({ texto, menor: false });
  if (!a) {
    plan(`Plan nuevo: ${b.estilo ?? '—'} con ${b.dias.length} día(s)`);
    return o;
  }
  if (a.estilo !== b.estilo) plan(`Estilo: ${a.estilo} → ${b.estilo}`);
  if (spwDe(a) !== spwDe(b)) plan(`Sesiones por semana: ${spwDe(a)} → ${spwDe(b)}`);

  // Mover rutinas de día de la semana es menor mientras cada rutina se haga las mismas veces por semana
  const mismaFrecuencia =
    a.estilo === b.estilo &&
    a.estilo !== 'Freestyle' &&
    spwDe(a) === spwDe(b) &&
    a.dias.length === b.dias.length &&
    b.dias.every((d) => a.dias.some((x) => x.nombre === d.nombre) && frecuencia(a, d.nombre) === frecuencia(b, d.nombre));
  DIAS_SEMANA.forEach((d, i) => {
    if ((a.calendario[d] ?? '') !== (b.calendario[d] ?? ''))
      o.push({
        texto: `${DIA_NOMBRE[i]}: ${a.calendario[d] || 'descanso'} → ${b.calendario[d] || 'descanso'}`,
        menor: mismaFrecuencia
      });
  });

  for (const da of a.dias) if (!b.dias.find((x) => x.nombre === da.nombre)) plan(`Día eliminado: ${da.nombre}`);
  for (const db of b.dias) {
    const da = a.dias.find((x) => x.nombre === db.nombre);
    if (!da) {
      plan(`Día nuevo: ${db.nombre} (${db.slots.length} ejercicios)`);
      continue;
    }
    // el orden se compara solo entre los ejercicios que están en ambas versiones
    const comunesA = da.slots.filter((x) => db.slots.some((y) => y.ejercicio_id === x.ejercicio_id));
    const comunesB = db.slots.filter((x) => da.slots.some((y) => y.ejercicio_id === x.ejercicio_id));
    da.slots.forEach((s) => {
      const j = db.slots.findIndex((x) => x.ejercicio_id === s.ejercicio_id);
      const n = nombreEj(s.ejercicio_id);
      if (j < 0) return void plan(`${db.nombre} · quitado ${n}`);
      const t = db.slots[j];
      if (t.series !== s.series) plan(`${db.nombre} · ${n}: ${s.series}→${t.series} series`);
      const ca = companero(da, s)?.ejercicio_id;
      const cb = companero(db, t)?.ejercicio_id;
      if (ca !== cb) plan(`${db.nombre} · ${n}: ${cb ? `superserie con ${nombreEj(cb)}` : 'sale de la superserie'}`);
      if (t.reps !== s.reps) plan(`${db.nombre} · ${n}: ${s.reps}→${t.reps} reps`);
      if (t.peso_kg !== s.peso_kg) plan(`${db.nombre} · ${n}: ${s.peso_kg}→${t.peso_kg} kg`);
      if (t.aparato !== s.aparato) o.push({ texto: `${db.nombre} · ${n}: aparato ${s.aparato}→${t.aparato}`, menor: true });
      const ia = comunesA.findIndex((x) => x.ejercicio_id === s.ejercicio_id);
      const ib = comunesB.findIndex((x) => x.ejercicio_id === s.ejercicio_id);
      if (ia !== ib)
        o.push({ texto: `${db.nombre} · ${n}: orden ${ia + 1}→${ib + 1}`, menor: Math.abs(ia - ib) < UMBRAL_ORDEN });
    });
    for (const s of db.slots)
      if (!da.slots.find((x) => x.ejercicio_id === s.ejercicio_id)) plan(`${db.nombre} · agregado ${nombreEj(s.ejercicio_id)}`);
  }
  return o;
}

/**
 * Separa los cambios en "de plan" (generan versión nueva) y "ajustes" (se guardan en la versión vigente):
 * mover rutinas de día con la misma frecuencia, cambiar el aparato y correr un ejercicio menos de UMBRAL_ORDEN lugares.
 * Si hay algún cambio de plan, se guarda todo como versión nueva y los ajustes viajan incluidos.
 */
export function cambiosPorTipo(
  a: Plan | null,
  b: Plan,
  nombreEj: (id: number) => string
): { plan: string[]; ajustes: string[] } {
  const todo = listarCambios(a, b, nombreEj);
  return {
    plan: todo.filter((c) => !c.menor).map((c) => c.texto),
    ajustes: todo.filter((c) => c.menor).map((c) => c.texto)
  };
}
