<script lang="ts">
  import { historialDe, marcaCantidad, marcasSerie } from './progresion';
  import { onMount, tick } from 'svelte';
  import { fechaCorta, hoyLocal } from '$lib/fechas';
  import { aNumero, aTexto } from '$lib/numeros';
  import CardioForm from '$lib/CardioForm.svelte';
  import SelectorEjercicio from '$lib/SelectorEjercicio.svelte';
  import SubNav from '$lib/SubNav.svelte';
  import type { Catalogo, DiaPlan, Plan } from '$lib/plan';
  import {
    armarBorrador,
    cargarAnteriores,
    cargarHistorial,
    cargarSesion,
    diaDeFecha,
    guardarBorradorLocal,
    guardarSesion,
    leerBorradorLocal,
    resumen,
    seriesPara,
    type Anteriores,
    type Borrador,
    type ResumenSesion
  } from '$lib/entreno';

  let { catalogo, plan, irAPlan }: { catalogo: Catalogo; plan: Plan | null; irAPlan?: () => void } = $props();

  let borrador = $state<Borrador | null>(null);
  let anteriores = $state<Anteriores>(new Map());
  let historial = $state<ResumenSesion[]>([]);
  let cuantas = $state(6);
  let abriendo = $state<number | null>(null);
  let diaElegido = $state('');
  let fechaElegida = $state(hoyLocal());
  let agregando = $state(false);
  let modo = $state<'gimnasio' | 'cardio'>('gimnasio');
  let cambiando = $state<number | null>(null); // índice del ejercicio que se está cambiando
  let guardando = $state(false);
  let error = $state('');
  let aviso = $state('');
  let listo = $state(false);

  const dias = $derived(plan?.dias.filter((d) => d.slots.length) ?? []);
  const hoy = hoyLocal();
  const diaSugerido = $derived(plan ? diaDeFecha(plan, fechaElegida) : '');
  const dia = $derived(diaElegido || (dias.some((d) => d.nombre === diaSugerido) ? diaSugerido : (dias[0]?.nombre ?? '')));
  const total = $derived(borrador ? resumen(borrador) : { ejercicios: 0, series: 0, volumen: 0, fueraDelPlan: 0 });

  const musculosHoy = $derived.by(() => {
    if (!borrador) return [] as string[];
    const nombres = new Map(catalogo.musculos.map((m) => [m.id, m.nombre]));
    const vistos: string[] = [];
    for (const e of borrador.ejercicios) {
      if (e.estado === 'omitido' || !e.marcado) continue;
      const n = nombres.get(catalogo.ejercicios.find((x) => x.id === e.ejercicio_id)?.musculo_id ?? -1);
      if (n && !vistos.includes(n)) vistos.push(n);
    }
    return vistos;
  });

  const ej = (id: number) => catalogo.ejercicios.find((e) => e.id === id);

  /** Músculos principales del día, en orden de aparición (los primeros marcan el énfasis). */
  function musculosDe(d: DiaPlan): string {
    const nombres = new Map(catalogo.musculos.map((m) => [m.id, m.nombre]));
    const vistos: string[] = [];
    for (const s of d.slots) {
      const n = nombres.get(ej(s.ejercicio_id)?.musculo_id ?? -1);
      if (n && !vistos.includes(n)) vistos.push(n);
    }
    return vistos.length > 4 ? `${vistos.slice(0, 4).join(' · ')} · +${vistos.length - 4}` : vistos.join(' · ');
  }
  const esTiempo = (id: number) => ej(id)?.modalidad === 'Tiempo';

  onMount(async () => {
    const guardado = leerBorradorLocal();
    if (guardado) {
      borrador = guardado;
      anteriores = await cargarAnteriores(guardado.ejercicios.map((e) => e.ejercicio_id));
    }
    historial = await cargarHistorial(cuantas);
    listo = true;
  });

  // Cada cambio queda guardado en el celular, así no se pierde si se cierra la app
  $effect(() => {
    if (listo) guardarBorradorLocal(borrador);
  });

  async function empezar() {
    if (!plan) return;
    error = '';
    aviso = '';
    const d = plan.dias.find((x) => x.nombre === dia);
    const ids = (d?.slots ?? []).map((s) => s.ejercicio_id);
    anteriores = await cargarAnteriores(ids);
    borrador = armarBorrador(plan, dia, anteriores, fechaElegida);
  }

  async function abrirSesion(id: number) {
    if (borrador && !confirm('Tenés una sesión abierta. ¿Descartarla para abrir esta?')) return;
    abriendo = id;
    error = '';
    aviso = '';
    const b = await cargarSesion(id, plan);
    abriendo = null;
    if (!b) {
      error = 'No se pudo abrir esa sesión.';
      return;
    }
    anteriores = await cargarAnteriores(b.ejercicios.map((e) => e.ejercicio_id));
    borrador = b;
  }

  async function verMas() {
    cuantas += 10;
    historial = await cargarHistorial(cuantas);
  }

  function descartar() {
    if (borrador?.id !== undefined) {
      if (!confirm('¿Salir sin guardar los cambios?')) return;
    } else if (borrador && resumen(borrador).series > 0 && !confirm('¿Descartar la sesión? Se pierden las series cargadas.')) return;
    borrador = null;
    cambiando = null;
  }

  async function guardar() {
    if (!borrador) return;
    guardando = true;
    error = '';
    const r = await guardarSesion(borrador);
    guardando = false;
    if (r.error) {
      error = r.error;
      return;
    }
    aviso = borrador.id !== undefined ? 'Cambios guardados.' : 'Sesión guardada.';
    borrador = null;
    historial = await cargarHistorial(cuantas);
    // el botón de guardar queda abajo: volver arriba para que se vea el aviso
    await tick();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function traerAnteriores(id: number) {
    anteriores = new Map([...anteriores, ...(await cargarAnteriores([id]))]);
  }

  async function sustituir(i: number, nuevoId: number) {
    if (!borrador) return;
    const e = borrador.ejercicios[i];
    const nuevo = ej(nuevoId);
    if (!nuevo) return;
    await traerAnteriores(nuevoId);
    const slot = plan?.dias.flatMap((d) => d.slots).find((s) => s.id === e.slot_id);
    if (e.slot_id === null) e.plan_ejercicio_id = nuevoId; // un ejercicio agregado no tiene plan que respetar
    e.ejercicio_id = nuevoId;
    e.aparato = nuevo.aparato;
    e.estado = nuevoId === e.plan_ejercicio_id ? 'hecho' : 'sustituido';
    e.series = seriesPara(slot?.series ?? e.series.length, slot?.reps ?? 10, 0, historialDe(anteriores, nuevoId, nuevo.aparato, borrador.fecha, borrador.id));
    cambiando = null;
  }

  async function agregar(nuevoId: number) {
    if (!borrador) return;
    const nuevo = ej(nuevoId);
    if (!nuevo) return;
    await traerAnteriores(nuevoId);
    borrador.ejercicios.push({
      slot_id: null,
      plan_ejercicio_id: nuevoId,
      ejercicio_id: nuevoId,
      aparato: nuevo.aparato,
      estado: 'hecho',
      marcado: true,
      series: seriesPara(3, 10, 0, historialDe(anteriores, nuevoId, nuevo.aparato, borrador.fecha, borrador.id))
    });
    agregando = false;
  }

  function mover(i: number, delta: number) {
    if (!borrador) return;
    const j = i + delta;
    if (j < 0 || j >= borrador.ejercicios.length) return;
    const lista = borrador.ejercicios;
    [lista[i], lista[j]] = [lista[j], lista[i]];
    cambiando = null;
  }

  function fueraDelPlan(e: { slot_id: number | null; ejercicio_id: number; plan_ejercicio_id: number }) {
    return e.slot_id === null || e.ejercicio_id !== e.plan_ejercicio_id;
  }

  function conCarga(e: { series: { carga: number | null }[] }, n: number, texto: string) {
    e.series[n].carga = aNumero(texto);
  }

  /** Línea de referencia del plan; el peso solo si es el mismo ejercicio y aparato del plan. */
  function textoPlan(slot: { series: number; reps: number; peso_kg: number; aparato: string; ejercicio_id: number }, e: { ejercicio_id: number; aparato: string }) {
    const base = `plan ${slot.series}×${slot.reps}`;
    const mismo = slot.ejercicio_id === e.ejercicio_id && slot.aparato === e.aparato;
    return mismo && slot.peso_kg ? `${base} · ${aTexto(slot.peso_kg)} kg` : base;
  }
  const slotDe = (slotId: number | null) => plan?.dias.flatMap((d) => d.slots).find((s) => s.id === slotId);
  const SIGNO = { '': '', sube: '▲', baja: '▼', pr: 'PR' } as const;
</script>

{#if !borrador}
  <SubNav
    compacto
    opciones={[
      { id: 'gimnasio', etiqueta: 'Gimnasio' },
      { id: 'cardio', etiqueta: 'Cardio' }
    ]}
    bind:valor={modo}
  />

  {#if modo === 'cardio'}
    <CardioForm alGuardar={async () => (historial = await cargarHistorial())} />
  {:else if !plan || dias.length === 0}
    <section class="tarjeta">
      <h2>Sesión</h2>
      <p class="dim">
        Todavía no hay plan. Armalo en <button class="enlace" onclick={() => irAPlan?.()}>Plan</button> y la sesión se llena sola.
      </p>
    </section>
  {:else}
  <section class="tarjeta">
    <h2>Sesión</h2>
    {#if aviso}<p class="pos">{aviso}</p>{/if}
    <label>
      Fecha del entrenamiento
      <input
        type="date"
        max={hoy}
        value={fechaElegida}
        onchange={(ev) => {
          if (!ev.currentTarget.value) return;
          fechaElegida = ev.currentTarget.value;
          diaElegido = ''; // el día del plan se vuelve a sugerir según la fecha
        }}
      />
    </label>
    <div class="dias-plan" role="radiogroup" aria-label="Día del plan">
      <span class="dim chico-txt">Día del plan</span>
      {#each dias as d}
        <button
          class="diaop"
          class:activo={d.nombre === dia}
          role="radio"
          aria-checked={d.nombre === dia}
          onclick={() => (diaElegido = d.nombre)}
        >
          <b>{d.nombre}{d.nombre === diaSugerido ? (fechaElegida === hoy ? ' · toca hoy' : ' · toca ese día') : ''}</b>
          <span>{musculosDe(d)}</span>
        </button>
      {/each}
    </div>
    <button class="principal" onclick={empezar}>Empezar sesión</button>
  </section>
  {/if}

  {#if historial.length}
    <section class="tarjeta">
      <h2>Últimas sesiones</h2>
      <div class="lista">
        {#each historial as h}
          {#if h.tipo === 'gimnasio'}
            <button class="item fila-hist" disabled={abriendo !== null} onclick={() => abrirSesion(h.id)}>
              <span>{h.dia} <span class="dim">· {fechaCorta(h.fecha)}</span></span>
              <span class="dim num">{abriendo === h.id ? 'abriendo…' : `${h.ejercicios} ejerc. · ${h.series} series ›`}</span>
            </button>
          {:else}
            <div class="item">
              <span>{h.dia} <span class="dim">· {fechaCorta(h.fecha)}</span></span>
              <span class="dim num">{h.minutos ?? '–'} min{h.kcal ? ` · ≈${Math.round(h.kcal)} kcal` : ''}</span>
            </div>
          {/if}
        {/each}
      </div>
      {#if historial.length >= cuantas}
        <button class="chico" onclick={verMas}>Ver más</button>
      {/if}
    </section>
  {/if}
{:else}
  <header class="cab">
    {#if borrador.id !== undefined}<div class="alerta chico-txt">Editando una sesión guardada</div>{/if}
    <input type="date" class="fecha" max={hoy} bind:value={borrador.fecha} aria-label="Fecha" />
    <h2 class="dia">{borrador.dia}</h2>
    <div class="dim">{musculosHoy.length ? musculosHoy.join(' · ') : 'Todavía sin series cargadas'}</div>
    <div class="dim num">{total.ejercicios} de {borrador.ejercicios.length} ejercicios</div>
  </header>

  {#each borrador.ejercicios as e, i}
    {@const datos = ej(e.ejercicio_id)}
    {@const tiempo = esTiempo(e.ejercicio_id)}
    {@const slot = slotDe(e.slot_id)}
    {@const hist = historialDe(anteriores, e.ejercicio_id, e.aparato, borrador.fecha, borrador.id)}
    {@const cantidad = marcaCantidad(e.series.length, hist, slot?.series)}
    <section class="ej" class:omitido={e.estado === 'omitido'}>
      <div class="encab">
        <button class="tilde" class:on={e.marcado} aria-pressed={e.marcado} aria-label="Marcar como hecho" disabled={e.estado === 'omitido'} onclick={() => (e.marcado = !e.marcado)}>
          {#if e.marcado}✓{/if}
        </button>
        <div>
        <div class="titulo">{i + 1}. {datos?.nombre ?? '?'}</div>
        <div class="dim chico-txt">
          {e.aparato}{#if slot} · <span class="plan">{textoPlan(slot, e)}</span>{/if}
          {#if e.slot_id === null} · <span class="alerta">fuera del plan</span>
          {:else if e.estado === 'sustituido'} · <span class="alerta">cambiado</span> (plan: {ej(e.plan_ejercicio_id)?.nombre ?? '?'})
          {/if}
        </div>
        </div>
      </div>

      {#if e.estado !== 'omitido'}
        <div class="series">
          {#each e.series as s, n}
            {@const m = marcasSerie(s, n, hist, e.slot_id !== null)}
            <div class="serie" class:uno={tiempo}>
              <span class="num dim {cantidad}">{n + 1}</span>
              {#if tiempo}
                <div class="dato {m.seg}" data-signo={SIGNO[m.seg]}>
                  <input class="u" type="number" inputmode="numeric" min="0" placeholder="seg" bind:value={s.seg} aria-label="Segundos" />
                </div>
              {:else}
                <div class="dato {m.kg}" data-signo={SIGNO[m.kg]}>
                  <input
                    class="u"
                    type="text"
                    inputmode="decimal"
                    placeholder="kg"
                    value={aTexto(s.carga)}
                    onchange={(ev) => {
                      conCarga(e, n, ev.currentTarget.value);
                      ev.currentTarget.value = aTexto(e.series[n].carga);
                    }}
                    aria-label="Carga en kg"
                  />
                </div>
                <div class="dato {m.reps}" data-signo={SIGNO[m.reps]}>
                  <input class="u" type="number" inputmode="numeric" min="0" placeholder="reps" bind:value={s.reps} aria-label="Repeticiones" />
                </div>
              {/if}
              <button class="x" onclick={() => e.series.splice(n, 1)} aria-label="Quitar serie">×</button>
            </div>
          {/each}
        </div>
      {/if}

      {#if cambiando === i}
        <SelectorEjercicio {catalogo} musculoInicial={ej(e.ejercicio_id)?.musculo_id ?? null} alElegir={(id) => sustituir(i, id)} />
      {/if}

      <div class="acciones">
        {#if e.estado === 'omitido'}
          <button class="acc" onclick={() => (e.estado = e.ejercicio_id === e.plan_ejercicio_id ? 'hecho' : 'sustituido')}>Volver a incluir</button>
        {:else}
          <button class="acc fuerte" onclick={() => e.series.push({ ...(e.series[e.series.length - 1] ?? { reps: null, carga: null, seg: null, plan_reps: null, plan_carga: null }) })}>+ Serie</button>
          <button class="acc" onclick={() => (cambiando = cambiando === i ? null : i)}>Cambiar</button>
          <button class="acc" onclick={() => { e.estado = 'omitido'; e.marcado = false; }}>Omitir</button>
        {/if}
        <span class="orden">
          <button class="acc" disabled={i === 0} onclick={() => mover(i, -1)} aria-label="Subir ejercicio">↑</button>
          <button class="acc" disabled={i === borrador.ejercicios.length - 1} onclick={() => mover(i, 1)} aria-label="Bajar ejercicio">↓</button>
        </span>
      </div>
    </section>
  {/each}

  <section class="ej">
    {#if agregando}
      <SelectorEjercicio {catalogo} alElegir={agregar} />
    {/if}
    <div class="acciones">
      <button class="acc fuerte" onclick={() => (agregando = !agregando)}>{agregando ? 'Cancelar' : '+ Agregar ejercicio'}</button>
      <button class="acc" onclick={() => borrador?.ejercicios.forEach((x) => { if (x.estado !== 'omitido') x.marcado = true; })}>Marcar todos</button>
    </div>
  </section>

  <section class="ej cierre">
    {#if total.fueraDelPlan}
      <p class="dim chico-txt">{total.fueraDelPlan} {total.fueraDelPlan === 1 ? 'ejercicio fuera' : 'ejercicios fuera'} del plan. Se guarda como lo hiciste.</p>
    {/if}
    <input class="u" type="text" bind:value={borrador.nota} placeholder="Comentarios sobre el entrenamiento" aria-label="Comentarios sobre el entrenamiento" />
    {#if error}<p class="error">{error}</p>{/if}
    <button class="principal" disabled={guardando} onclick={guardar}>
      {guardando ? 'Guardando…' : borrador.id !== undefined ? `Guardar cambios · ${total.series} series` : `Guardar · ${total.series} series`}
    </button>
    <button class="enlace" onclick={descartar}>{borrador.id !== undefined ? 'Salir sin guardar' : 'Descartar'}</button>
  </section>
{/if}

<style>
  .enlace {
    display: inline;
    background: none;
    min-height: 0;
    padding: 0;
    border-radius: 0;
    font: inherit;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .cab {
    display: grid;
    gap: 4px;
    padding: 4px 0 6px;
  }
  .dia {
    font-size: 2.2rem;
    color: var(--text);
    line-height: 1.05;
  }
  .fecha {
    width: auto;
    justify-self: start;
    min-height: 0;
    padding: 2px 0;
    background: transparent;
    border: 0;
    color: var(--text-dim);
    font-size: 0.9rem;
  }
  .encab {
    display: flex;
    gap: 12px;
    align-items: flex-start;
  }
  .tilde {
    flex: none;
    width: 30px;
    height: 30px;
    min-height: 30px;
    padding: 0;
    border-radius: 50%;
    background: transparent;
    border: 2px solid var(--chip-on);
    color: var(--on-accent);
    font-size: 1rem;
    line-height: 1;
    margin-top: 2px;
  }
  .tilde.on {
    background: var(--accent);
    border-color: var(--accent);
  }
  .ej {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 16px 0;
    border-top: var(--linea-n2-ancho) solid var(--linea-n2-color);
  }
  /* Sesión (cabecera) contra el primer ejercicio: línea más gruesa que entre ejercicios */
  .cab + .ej {
    border-top: var(--linea-n1-ancho) solid var(--linea-n1-color);
  }
  .dias-plan {
    display: grid;
    gap: 8px;
  }
  .diaop {
    display: block;
    width: 100%;
    text-align: left;
    border-radius: var(--r-control);
    padding: 12px 14px;
    height: auto;
  }
  .diaop b {
    display: block;
    font-weight: 600;
  }
  .diaop span {
    display: block;
    margin-top: 2px;
    font-size: 0.85rem;
    font-weight: 400;
    color: var(--text-dim);
  }
  .diaop.activo span {
    color: var(--on-accent);
  }
  .fila-hist {
    width: 100%;
    background: transparent;
    border-radius: 0;
    text-align: left;
    font-weight: 400;
    color: var(--text);
    padding: 10px 0;
    min-height: 0;
  }
  .titulo {
    font-family: var(--font-title);
    font-size: 1.3rem;
    text-transform: var(--titulo-mayus);
    letter-spacing: var(--titulo-espaciado);
  }
  .chico-txt {
    font-size: 0.82rem;
  }
  .omitido {
    opacity: 0.55;
  }
  .series {
    display: grid;
    gap: 6px;
  }
  .serie {
    display: grid;
    grid-template-columns: 20px minmax(0, 1fr) minmax(0, 1fr) 32px;
    gap: 16px;
    align-items: end;
  }
  .dato {
    position: relative;
    display: grid;
  }
  .dato .u {
    width: 100%;
  }
  .dato::after {
    content: attr(data-signo);
    position: absolute;
    right: 2px;
    top: 50%;
    transform: translateY(-50%);
    font-size: 0.7rem;
    pointer-events: none;
  }
  .sube,
  .dato.sube .u {
    color: var(--pos);
  }
  .baja,
  .dato.baja .u {
    color: var(--warn);
  }
  .pr,
  .dato.pr .u {
    color: var(--pr);
  }
  .num.sube,
  .num.baja {
    font-weight: 700;
  }
  .num.sube {
    color: var(--pos);
  }
  .num.baja {
    color: var(--warn);
  }
  .dato.sube .u,
  .dato.baja .u,
  .dato.pr .u {
    border-bottom: 2px solid currentColor;
  }
  .plan {
    color: var(--text);
  }
  .serie.uno {
    grid-template-columns: 20px minmax(0, 1fr) 32px;
  }
  .u {
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--border);
    border-radius: 0;
    padding: 8px 2px;
    min-height: 40px;
    text-align: center;
    font-size: 1.1rem;
  }
  .u:focus {
    outline: none;
    border-bottom-color: var(--accent);
  }
  .x {
    background: transparent;
    border: 0;
    color: var(--text-dim);
    min-height: 40px;
    padding: 0;
    font-size: 1.2rem;
  }
  .acciones {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .orden {
    display: flex;
    gap: 8px;
    margin-left: auto;
  }
  .acc {
    min-height: 38px;
    padding: 6px 14px;
    border: 0;
    border-radius: var(--r-pildora);
    background: var(--surface-2);
    color: var(--text);
    font-size: 0.88rem;
  }
  .acc.fuerte {
    color: var(--accent);
  }
  .cierre {
    gap: 14px;
  }
  .principal {
    width: 100%;
  }
  .enlace {
    background: transparent;
    border: 0;
    color: var(--text-dim);
    font-size: 0.9rem;
    min-height: 34px;
  }
  .alerta {
    color: var(--accent);
  }
</style>
