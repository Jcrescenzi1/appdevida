<script lang="ts">
  import { aNumero, aTexto } from '$lib/numeros';
  import SelectorEjercicio from '$lib/SelectorEjercicio.svelte';
  import SubNav from '$lib/SubNav.svelte';
  import {
    APARATOS,
    CONTAR_SECUNDARIOS,
    ESTILOS_BASE,
    DIAS_SEMANA,
    DIA_NOMBRE,
    construirEstilo,
    cambiosPorTipo,
    companero,
    guardarAjustes,
    frecuencia,
    guardarPlan,
    nuevoSlot,
    estadoCobertura,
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
  let cobAbierta = $state(true);
  let diasAbierto = $state(false);
  let agregando = $state(false);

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

  // Cobertura proyectada: 100 % = todos los músculos con rango entre MV y MRV
  const cobertura = $derived.by(() => {
    const filas = catalogo.musculos
      .filter((m) => m.mv !== null && m.mrv !== null)
      .map((m) => {
        const v = Math.round((semanal.get(m.id) ?? 0) * 10) / 10;
        return { m, v, antes: Math.round((semanalActual.get(m.id) ?? 0) * 10) / 10, estado: estadoCobertura(v, m) };
      });
    const ok = filas.filter((f) => f.estado === 'ok').length;
    return {
      filas,
      pct: filas.length ? Math.round((ok / filas.length) * 100) : 0,
      faltan: filas.filter((f) => f.estado === 'falta').map((f) => f.m.nombre),
      pasados: filas.filter((f) => f.estado === 'pasado').map((f) => f.m.nombre)
    };
  });
  const lista = (xs: string[]) => (xs.length > 3 ? `${xs.slice(0, 3).join(' · ')} · +${xs.length - 3}` : xs.join(' · '));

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
    diasAbierto = false;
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

  /** Mueve el ejercicio; una superserie se mueve entera. */
  function mover(i: number, dir: number) {
    if (!dia) return;
    const bloques: (typeof dia.slots)[] = [];
    for (const x of dia.slots) {
      const ultimo = bloques[bloques.length - 1];
      if (ultimo && x.superserie && ultimo[0].superserie === x.superserie) ultimo.push(x);
      else bloques.push([x]);
    }
    const de = bloques.findIndex((b) => b.includes(dia.slots[i]));
    const a = de + dir;
    if (a < 0 || a >= bloques.length) return;
    [bloques[de], bloques[a]] = [bloques[a], bloques[de]];
    dia.slots = bloques.flat();
  }

  /** Une el ejercicio con el de arriba; el de abajo toma la misma cantidad de series. */
  function unir(i: number) {
    if (!dia) return;
    const n = Math.max(0, ...dia.slots.map((x) => x.superserie ?? 0)) + 1;
    dia.slots[i - 1].superserie = n;
    dia.slots[i].superserie = n;
    dia.slots[i].series = dia.slots[i - 1].series;
  }

  function separar(i: number) {
    if (!dia) return;
    const otro = companero(dia, dia.slots[i]);
    if (otro) otro.superserie = null;
    dia.slots[i].superserie = null;
  }

  function quitarSlot(i: number) {
    if (!dia) return;
    separar(i);
    dia.slots.splice(i, 1);
  }

  function agregarEjercicio(id: number) {
    const e = catalogo.ejercicios.find((x) => x.id === id);
    if (e && dia) dia.slots.push(nuevoSlot(e));
    agregando = false;
  }

  function elegirDia(nombre: string) {
    diaActual = nombre;
    diasAbierto = false;
    agregando = false;
  }

  function terminarDia() {
    agregando = false;
    cobAbierta = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    document.querySelector('.cuerpo')?.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function alternativas(ejercicioId: number): string[] {
    const e = catalogo.ejercicios.find((x) => x.id === ejercicioId);
    if (!e) return [];
    return catalogo.ejercicios
      .filter((x) => !x.archivado && x.id !== e.id && x.musculo_id === e.musculo_id && x.tipo === e.tipo)
      .map((x) => x.nombre);
  }

  function secundarios(ejercicioId: number): string {
    return (CONTAR_SECUNDARIOS ? catalogo.secundarios : [])
      .filter((s) => s.ejercicio_id === ejercicioId)
      .map((s) => `${nombreMusculo(s.musculo_id)} ×${s.factor}`)
      .join(', ');
  }

  function ajustar(i: number, campo: 'series' | 'reps', d: number) {
    if (!dia) return;
    const tope = campo === 'series' ? 10 : 30;
    dia.slots[i][campo] = Math.max(1, Math.min(tope, dia.slots[i][campo] + d));
    const otro = campo === 'series' ? companero(dia, dia.slots[i]) : undefined;
    if (otro) otro.series = dia.slots[i].series;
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
    <SubNav
      compacto
      opciones={[
        { id: 1, etiqueta: '1. Estilo' },
        { id: 2, etiqueta: '2. Frecuencia' },
        { id: 3, etiqueta: '3. Ejercicios' }
      ]}
      bind:valor={paso}
    />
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
      <section class="tarjeta cobertura">
        <button class="cob-cab" onclick={() => (cobAbierta = !cobAbierta)} aria-expanded={cobAbierta}>
          <span>Cobertura · <span class="num">{cobertura.pct}%</span></span>
          <span class="dim">{cobAbierta ? '▴' : '▾'}</span>
        </button>
        <div class="barra" role="progressbar" aria-valuenow={cobertura.pct} aria-valuemin="0" aria-valuemax="100">
          <i style="width: {cobertura.pct}%"></i>
        </div>
        {#if cobertura.faltan.length}<div class="chica"><span class="neg">Faltan:</span> {lista(cobertura.faltan)}</div>{/if}
        {#if cobertura.pasados.length}<div class="chica"><span class="warn">Pasado:</span> {lista(cobertura.pasados)}</div>{/if}
        {#if !cobertura.faltan.length && !cobertura.pasados.length && cobertura.filas.length}
          <div class="chica pos">Todos los músculos cubiertos</div>
        {/if}
        {#if cobAbierta}
          <div class="lista">
            {#each cobertura.filas as f}
              <div class="item">
                <div>
                  <div>{f.m.nombre}</div>
                  <div class="dim chica num">{f.m.mv}–{f.m.mrv}</div>
                </div>
                <span class="num {f.estado === 'ok' ? 'pos' : f.estado === 'falta' ? 'neg' : 'warn'}">
                  {f.v}<span class="dim chica">{actual && f.v !== f.antes ? ` ${f.v > f.antes ? '+' : ''}${Math.round((f.v - f.antes) * 10) / 10}` : ''}</span>
                </span>
              </div>
            {/each}
          </div>
          <p class="dim chica">Series directas · multiplicadas por los días por semana.</p>
        {/if}
      </section>

      <div class="dias">
        <button class="dia-sel" onclick={() => (diasAbierto = !diasAbierto)} aria-expanded={diasAbierto}>
          <span>{dia ? `${dia.nombre} · ${frecuencia(borrador, dia.nombre)}×` : 'Elegí un día'}</span>
          <span class="dim">{diasAbierto ? '▴' : '▾'}</span>
        </button>
        {#if diasAbierto}
          <div class="dia-panel">
            {#each borrador.dias as x}
              <button class="dia-op" class:sel={x.nombre === diaActual} onclick={() => elegirDia(x.nombre)}>
                <span>{x.nombre} · {frecuencia(borrador, x.nombre)}×</span>
                <span class="dim chica">{x.slots.length ? `${x.slots.length} ejerc.` : 'vacío'}</span>
              </button>
            {/each}
            <button class="dia-op" onclick={agregarDia}><span>+ Agregar día</span></button>
            {#if dia}
              <div class="fila dia-edit">
                <input value={diaActual} onchange={(e) => renombrarDia(e.currentTarget.value)} aria-label="Nombre del día" />
                <button class="chico" onclick={eliminarDia}>Eliminar día</button>
              </div>
            {/if}
          </div>
        {/if}
      </div>

      {#if dia}
        {#if !dia.slots.length}<p class="dim">Día vacío. Agregá ejercicios abajo.</p>{/if}

        {#each dia.slots as s, i (i + '-' + s.ejercicio_id)}
          {@const alts = alternativas(s.ejercicio_id)}
          {@const sec = secundarios(s.ejercicio_id)}
          {#if s.superserie && dia.slots[i - 1]?.superserie === s.superserie}
            <button class="chico enlace-ss on" onclick={() => separar(i)}>Superserie · separar</button>
          {:else if i > 0 && !s.superserie && !dia.slots[i - 1].superserie}
            <button class="chico enlace-ss" onclick={() => unir(i)}>Unir en superserie</button>
          {/if}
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
                <button class="chico" onclick={() => quitarSlot(i)} aria-label="Quitar">×</button>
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

        {#if agregando}
          <SelectorEjercicio {catalogo} alElegir={agregarEjercicio} />
        {/if}
        <div class="fila">
          <button class="chico" onclick={() => (agregando = !agregando)}>{agregando ? 'Cancelar' : '+ Agregar ejercicio'}</button>
          <button class="chico" onclick={terminarDia}>Listo con este día</button>
        </div>
      {/if}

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
    {#if paso === 1}
      <button class="principal" disabled={!borrador.estilo} onclick={() => (paso = 2)} style="width: 100%">Siguiente: frecuencia</button>
    {:else if paso === 2}
      <button class="principal" onclick={() => (paso = 3)} style="width: 100%">Siguiente: ejercicios</button>
    {:else}
      <button class="principal" disabled={(!cambios.length && !ajustes.length) || guardando} onclick={guardar} style="width: 100%">
        {guardando
          ? 'Guardando…'
          : cambios.length
            ? `Guardar como v${(actual?.version ?? 0) + 1}`
            : ajustes.length
              ? 'Guardar ajustes'
              : 'Sin cambios'}
      </button>
    {/if}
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
    padding: 0 16px 8px;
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
    display: block;
    width: 100%;
    text-align: left;
    border-radius: var(--r-control);
    padding: 14px;
    height: auto;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .estilo b {
    display: block;
    margin-bottom: 4px;
  }
  .estilo span {
    display: block;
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
  .cobertura {
    gap: 8px;
  }
  .cob-cab {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: none;
    border-radius: 0;
    padding: 0;
    min-height: 34px;
    font-family: var(--font-title);
    font-size: 1.15rem;
    text-transform: var(--titulo-mayus);
    letter-spacing: var(--titulo-espaciado);
  }
  .barra {
    height: 8px;
    background: var(--surface-2);
    border-radius: 4px;
    overflow: hidden;
  }
  .barra i {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .dias {
    display: grid;
    gap: 0;
  }
  .dia-sel,
  .dia-op {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    text-align: left;
  }
  .dia-sel {
    border-radius: var(--r-control);
    min-height: 48px;
  }
  .dia-panel {
    background: var(--surface);
    border: 1px solid var(--linea);
    border-radius: var(--r-control);
    margin-top: 6px;
    padding: 4px 12px 10px;
  }
  .dia-op {
    background: none;
    border-radius: 0;
    border-bottom: 1px solid var(--linea);
    padding: 8px 0;
    width: 100%;
    font-weight: 400;
  }
  .dia-op.sel {
    color: var(--accent);
    font-weight: 600;
  }
  .dia-edit {
    margin-top: 10px;
  }
  .slot {
    gap: 10px;
  }
  .enlace-ss {
    justify-self: center;
  }
  .enlace-ss.on {
    color: var(--accent);
  }
</style>
