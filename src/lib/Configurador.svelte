<script lang="ts">
  import { aNumero, aTexto } from '$lib/numeros';
  import {
    APARATOS,
    ESTILOS_BASE,
    DIAS_SEMANA,
    DIA_NOMBRE,
    construirEstilo,
    cambiosPorTipo,
    guardarAjustes,
    frecuencia,
    guardarPlan,
    nuevoSlot,
    semaforo,
    seriesPorSemana,
    spwDe,
    type Catalogo,
    type Estilo,
    type Plan
  } from '$lib/plan';

  let {
    catalogo,
    actual,
    alGuardar,
    alCerrar
  }: { catalogo: Catalogo; actual: Plan | null; alGuardar: () => void; alCerrar: () => void } = $props();

  const vacio = (): Plan => ({
    estilo: null,
    spw: 3,
    dias: [],
    calendario: Object.fromEntries(DIAS_SEMANA.map((d) => [d, ''])),
    version: 0,
    versiones: []
  });

  // Borrador editable: copia del plan activo (o vacío)
  let borrador = $state<Plan>(structuredClone($state.snapshot(actual) ?? vacio()));
  let paso = $state(1);
  let diaActual = $state(borrador.dias[0]?.nombre ?? '');
  let estiloPendiente = $state<string | null>(null);
  let guardando = $state(false);
  let error = $state('');

  const nombreEj = (id: number) => catalogo.ejercicios.find((e) => e.id === id)?.nombre ?? '?';
  const nombreMusculo = (id: number) => catalogo.musculos.find((m) => m.id === id)?.nombre ?? '?';
  const clasif = $derived(cambiosPorTipo(actual, $state.snapshot(borrador) as Plan, nombreEj));
  const cambios = $derived(clasif.plan);
  const ajustes = $derived(clasif.ajustes);
  const dia = $derived(borrador.dias.find((d) => d.nombre === diaActual));
  const semanal = $derived(seriesPorSemana($state.snapshot(borrador) as Plan, catalogo));
  const semanalActual = $derived(actual ? seriesPorSemana(actual, catalogo) : new Map<number, number>());
  const sinAsignar = $derived(
    borrador.estilo === 'Freestyle' ? [] : borrador.dias.filter((d) => frecuencia(borrador, d.nombre) === 0)
  );

  // Ejercicios activos agrupados por músculo y tipo, para el selector
  const grupos = $derived.by(() => {
    const m = new Map<string, { etiqueta: string; items: { id: number; nombre: string }[] }>();
    for (const e of catalogo.ejercicios) {
      if (e.archivado) continue;
      const clave = `${e.musculo_id}|${e.tipo}`;
      if (!m.has(clave)) m.set(clave, { etiqueta: `${nombreMusculo(e.musculo_id)} · ${e.tipo}`, items: [] });
      m.get(clave)!.items.push({ id: e.id, nombre: e.nombre });
    }
    return [...m.values()].sort((a, b) => a.etiqueta.localeCompare(b.etiqueta, 'es'));
  });

  function elegirEstilo(nombre: string) {
    if (borrador.estilo === nombre) return (estiloPendiente = null);
    if (!borrador.estilo) return aplicarEstilo(nombre);
    estiloPendiente = nombre;
  }

  function aplicarEstilo(nombre: string) {
    borrador = construirEstilo(nombre as Estilo, catalogo);
    borrador.version = actual?.version ?? 0;
    borrador.versiones = actual?.versiones ?? [];
    diaActual = borrador.dias[0]?.nombre ?? '';
    estiloPendiente = null;
  }

  function asignar(d: number, nombre: string) {
    borrador.calendario[d] = nombre;
  }

  function agregarDia() {
    let n = 1;
    while (borrador.dias.find((d) => d.nombre === `Día ${n}`)) n++;
    borrador.dias.push({ nombre: `Día ${n}`, slots: [] });
    diaActual = `Día ${n}`;
  }

  function renombrarDia(nuevo: string) {
    const v = nuevo.trim();
    if (!v || v === diaActual) return;
    if (borrador.dias.find((d) => d.nombre === v)) {
      error = 'Ese nombre ya existe.';
      return;
    }
    error = '';
    for (const d of DIAS_SEMANA) if (borrador.calendario[d] === diaActual) borrador.calendario[d] = v;
    const x = borrador.dias.find((d) => d.nombre === diaActual);
    if (x) x.nombre = v;
    diaActual = v;
  }

  function eliminarDia() {
    if (borrador.dias.length < 2) {
      error = 'Tiene que quedar al menos un día.';
      return;
    }
    error = '';
    borrador.dias = borrador.dias.filter((d) => d.nombre !== diaActual);
    for (const d of DIAS_SEMANA) if (borrador.calendario[d] === diaActual) borrador.calendario[d] = '';
    diaActual = borrador.dias[0].nombre;
  }

  function mover(i: number, dir: number) {
    if (!dia) return;
    const j = i + dir;
    if (j < 0 || j >= dia.slots.length) return;
    [dia.slots[i], dia.slots[j]] = [dia.slots[j], dia.slots[i]];
  }

  function agregarEjercicio(valor: string) {
    const e = catalogo.ejercicios.find((x) => x.id === Number(valor));
    if (e && dia) dia.slots.push(nuevoSlot(e));
  }

  function alternativas(ejercicioId: number): string[] {
    const e = catalogo.ejercicios.find((x) => x.id === ejercicioId);
    if (!e) return [];
    return catalogo.ejercicios
      .filter((x) => !x.archivado && x.id !== e.id && x.musculo_id === e.musculo_id && x.tipo === e.tipo)
      .map((x) => x.nombre);
  }

  function secundarios(ejercicioId: number): string {
    return catalogo.secundarios
      .filter((s) => s.ejercicio_id === ejercicioId)
      .map((s) => `${nombreMusculo(s.musculo_id)} ×${s.factor}`)
      .join(', ');
  }

  function ajustar(i: number, campo: 'series' | 'reps', d: number) {
    if (!dia) return;
    const tope = campo === 'series' ? 10 : 30;
    dia.slots[i][campo] = Math.max(1, Math.min(tope, dia.slots[i][campo] + d));
  }

  async function guardar() {
    error = '';
    if (!borrador.estilo) return (error = 'Elegí un estilo.');
    if (!borrador.dias.some((d) => d.slots.length)) return (error = 'Agregá al menos un ejercicio.');
    guardando = true;
    const snap = $state.snapshot(borrador) as Plan;
    // si solo hay ajustes menores (días, aparato, orden leve) se guardan sin crear una versión nueva
    const r = cambios.length ? await guardarPlan(snap) : await guardarAjustes(snap);
    guardando = false;
    if (r.error) return (error = r.error);
    alGuardar();
  }
</script>

<div class="cfg">
  <div class="cabecera">
    <button class="chico" onclick={alCerrar} aria-label="Volver">←</button>
    <h1>Configurar plan</h1>
  </div>

  <div class="segmento">
    {#each [1, 2, 3] as p}
      <button class:activo={paso === p} onclick={() => (paso = p)}>
        {p}. {['Estilo', 'Frecuencia', 'Ejercicios'][p - 1]}
      </button>
    {/each}
  </div>

  <div class="cuerpo">
    {#if paso === 1}
      <p class="dim">¿Cómo organizás tu entrenamiento?</p>
      {#each ESTILOS_BASE as s}
        <button class="estilo" class:activo={borrador.estilo === s.nombre} onclick={() => elegirEstilo(s.nombre)}>
          <b>{s.nombre}</b>
          <span>{s.descripcion}</span>
        </button>
      {/each}
      {#if estiloPendiente}
        <div class="aviso">
          Cambiar a <b>{estiloPendiente}</b> reemplaza los días y ejercicios del borrador por una base sugerida (después la editás).
          <div class="fila">
            <button class="principal chico" onclick={() => aplicarEstilo(estiloPendiente!)}>Reemplazar</button>
            <button class="chico" onclick={() => (estiloPendiente = null)}>Cancelar</button>
          </div>
        </div>
      {/if}
      <p class="dim">En el paso 2 definís la frecuencia y en el 3 los ejercicios, pesos y series.</p>
    {:else if !borrador.estilo}
      <div class="aviso">Primero elegí un estilo en el paso 1.</div>
    {:else if paso === 2}
      {#if borrador.estilo === 'Freestyle'}
        <section class="tarjeta">
          <h2>Sesiones por semana</h2>
          <div class="fila">
            <span class="dim">Meta de asistencia</span>
            <div class="contador">
              <button onclick={() => (borrador.spw = Math.max(1, borrador.spw - 1))}>−</button>
              <span class="num">{borrador.spw}</span>
              <button onclick={() => (borrador.spw = Math.min(7, borrador.spw + 1))}>+</button>
            </div>
          </div>
          <p class="dim">En Freestyle no hay días fijos: elegís la plantilla cada vez que entrenás.</p>
        </section>
      {:else}
        <section class="tarjeta">
          <h2>Días de entrenamiento</h2>
          {#each DIAS_SEMANA as d, i}
            <div class="fila">
              <span class="titulo">{DIA_NOMBRE[i]}</span>
              <select
                value={borrador.calendario[d] ?? ''}
                onchange={(e) => asignar(d, e.currentTarget.value)}
                style="max-width: 55%"
              >
                <option value="">Descanso</option>
                {#each borrador.dias as x}<option value={x.nombre}>{x.nombre}</option>{/each}
              </select>
            </div>
          {/each}
          <div class="fila"><span class="dim">Sesiones por semana</span><span class="num">{spwDe(borrador)}</span></div>
        </section>
        <section class="tarjeta">
          <h2>Frecuencia por día</h2>
          {#each borrador.dias as x}
            <div class="fila">
              <span>{x.nombre}</span>
              <span class="num {frecuencia(borrador, x.nombre) ? '' : 'dim'}">{frecuencia(borrador, x.nombre)}×/sem</span>
            </div>
          {/each}
          {#if sinAsignar.length}
            <p class="warn">Sin día asignado: {sinAsignar.map((x) => x.nombre).join(', ')}. No suma a la cobertura.</p>
          {/if}
        </section>
      {/if}
    {:else if paso === 3}
      <div class="chips">
        {#each borrador.dias as x}
          <button class="chip" class:activo={x.nombre === diaActual} onclick={() => (diaActual = x.nombre)}>
            {x.nombre} · {frecuencia(borrador, x.nombre)}×
          </button>
        {/each}
        <button class="chip" onclick={agregarDia}>+ Día</button>
      </div>

      {#if dia}
        <div class="fila">
          <input value={diaActual} onchange={(e) => renombrarDia(e.currentTarget.value)} aria-label="Nombre del día" />
          <button class="chico" onclick={eliminarDia}>Eliminar día</button>
        </div>

        {#if !dia.slots.length}<p class="dim">Día vacío. Agregá ejercicios abajo.</p>{/if}

        {#each dia.slots as s, i (i + '-' + s.ejercicio_id)}
          {@const alts = alternativas(s.ejercicio_id)}
          {@const sec = secundarios(s.ejercicio_id)}
          <section class="tarjeta slot">
            <div class="fila" style="align-items: flex-start">
              <div>
                <div class="titulo">{i + 1}. {nombreEj(s.ejercicio_id)}</div>
                <div class="dim num chica">
                  {nombreMusculo(catalogo.ejercicios.find((e) => e.id === s.ejercicio_id)?.musculo_id ?? 0)} ·
                  {catalogo.ejercicios.find((e) => e.id === s.ejercicio_id)?.tipo}{sec ? ` · también: ${sec}` : ''}
                </div>
              </div>
              <div class="fila" style="gap: 4px">
                <button class="chico" onclick={() => mover(i, -1)} aria-label="Subir">↑</button>
                <button class="chico" onclick={() => mover(i, 1)} aria-label="Bajar">↓</button>
                <button class="chico" onclick={() => dia.slots.splice(i, 1)} aria-label="Quitar">×</button>
              </div>
            </div>
            <div class="fila tres">
              <label>
                Series
                <div class="contador">
                  <button onclick={() => ajustar(i, 'series', -1)}>−</button>
                  <span class="num">{s.series}</span>
                  <button onclick={() => ajustar(i, 'series', 1)}>+</button>
                </div>
              </label>
              <label>
                Reps
                <div class="contador">
                  <button onclick={() => ajustar(i, 'reps', -1)}>−</button>
                  <span class="num">{s.reps}</span>
                  <button onclick={() => ajustar(i, 'reps', 1)}>+</button>
                </div>
              </label>
              <label>
                Peso · {s.aparato === 'Mancuerna' ? 'kg c/u' : s.aparato === 'Peso corporal' ? 'lastre kg' : 'kg total'}
                <input
                  type="text"
                  inputmode="decimal"
                  value={aTexto(s.peso_kg)}
                  onchange={(e) => {
                    s.peso_kg = aNumero(e.currentTarget.value) ?? 0;
                    e.currentTarget.value = aTexto(s.peso_kg);
                  }}
                />
              </label>
            </div>
            <select value={s.aparato} onchange={(e) => (s.aparato = e.currentTarget.value)}>
              {#each APARATOS as a}<option value={a}>{a}</option>{/each}
            </select>
            {#if alts.length}
              <div class="dim chica">Cuenta igual si hacés: <b>{alts.slice(0, 6).join(' · ')}{alts.length > 6 ? ' …' : ''}</b></div>
            {/if}
          </section>
        {/each}

        <select
          value=""
          onchange={(e) => {
            agregarEjercicio(e.currentTarget.value);
            e.currentTarget.value = '';
          }}
        >
          <option value="">+ Agregar ejercicio…</option>
          {#each grupos as g}
            <optgroup label={g.etiqueta}>
              {#each g.items as it}<option value={it.id}>{it.nombre}</option>{/each}
            </optgroup>
          {/each}
        </select>
      {/if}

      <section class="tarjeta">
        <h2>Cobertura proyectada</h2>
        {#each catalogo.musculos.filter((m) => m.mev !== null) as m}
          {@const v = Math.round((semanal.get(m.id) ?? 0) * 10) / 10}
          {@const antes = Math.round((semanalActual.get(m.id) ?? 0) * 10) / 10}
          <div class="fila">
            <span>{m.nombre}</span>
            <span class="num {semaforo(v, m) === 'g' ? 'pos' : semaforo(v, m) === 'y' ? 'warn' : 'neg'}">
              {v}
              <span class="dim chica">({m.mev}–{m.mrv}){actual && v !== antes ? ` ${v > antes ? '+' : ''}${Math.round((v - antes) * 10) / 10}` : ''}</span>
            </span>
          </div>
        {/each}
        <p class="dim chica">Directas ×1 · secundarias × su factor · multiplicadas por los días por semana.</p>
      </section>
    {/if}

    <section class="tarjeta" style={cambios.length ? 'border-left: 3px solid var(--warn)' : ''}>
      <h2>Cambios{actual ? ` vs v${actual.version}` : ''}</h2>
      {#if cambios.length}
        {#each cambios as c}<div class="chica">• {c}</div>{/each}
      {:else}
        <p class="dim">Sin cambios todavía.</p>
      {/if}
    </section>

    {#if ajustes.length}
      <section class="tarjeta">
        <h2>Ajustes menores</h2>
        {#each ajustes as c}<div class="chica">• {c}</div>{/each}
        <p class="dim chica">
          {cambios.length ? 'Se guardan junto con el resto en la versión nueva.' : 'No cambian el plan: se guardan sin versión nueva.'}
        </p>
      </section>
    {/if}

    {#if error}<p class="error">{error}</p>{/if}
  </div>

  <div class="pie">
    <button class="principal" disabled={(!cambios.length && !ajustes.length) || guardando} onclick={guardar} style="width: 100%">
      {guardando
        ? 'Guardando…'
        : cambios.length
          ? `Guardar como v${(actual?.version ?? 0) + 1}`
          : ajustes.length
            ? 'Guardar ajustes'
            : 'Sin cambios'}
    </button>
  </div>
</div>

<style>
  .cfg {
    position: fixed;
    inset: 0;
    background: var(--bg);
    z-index: 20;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 560px;
    margin: 0 auto;
    overflow-x: hidden;
  }
  .cabecera {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 16px;
  }
  .segmento {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    padding: 0 16px 8px;
  }
  .segmento button {
    font-size: 0.8rem;
    padding: 8px 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .cuerpo {
    flex: 1;
    overflow-y: auto;
    padding: 8px 16px 16px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    align-content: start;
  }
  .pie {
    padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
    background: var(--surface);
  }
  .estilo {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 4px;
    text-align: left;
    border-radius: var(--r-control);
    padding: 14px;
    height: auto;
    flex-shrink: 0;
  }
  .estilo span {
    color: var(--text-dim);
    font-weight: 400;
    font-size: 0.85rem;
  }
  .estilo.activo span {
    color: var(--on-accent);
  }
  .aviso {
    background: var(--surface-2);
    border: 1px solid var(--warn);
    border-radius: var(--r-control);
    padding: 12px;
    display: grid;
    gap: 10px;
  }
  .chips {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .chip {
    min-height: 36px;
    padding: 6px 12px;
    border-radius: var(--r-pildora);
    font-size: 0.85rem;
  }
  .chip.activo {
    background: var(--accent);
    color: var(--on-accent);
    border-color: var(--accent);
  }
  .titulo {
    font-family: var(--font-title);
    font-size: 1.15rem;
    font-weight: 700;
    text-transform: var(--titulo-mayus);
    letter-spacing: var(--titulo-espaciado);
  }
  .chica {
    font-size: 0.78rem;
  }
  .contador {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: var(--surface-2);
    border-radius: var(--r-control);
    min-height: 46px;
  }
  .contador button {
    border: none;
    background: none;
    min-height: 44px;
    padding: 0 12px;
  }
  .contador span {
    color: var(--text);
  }
  .slot {
    gap: 10px;
  }
</style>
