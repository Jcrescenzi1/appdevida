<script lang="ts">
  import { onMount } from 'svelte';
  import { fechaCorta, hoyLocal } from '$lib/fechas';
  import { aNumero, aTexto } from '$lib/numeros';
  import CardioForm from '$lib/CardioForm.svelte';
  import type { Catalogo, Plan } from '$lib/plan';
  import {
    armarBorrador,
    cargarAnteriores,
    cargarHistorial,
    diaDeFecha,
    ejerciciosAgrupados,
    guardarBorradorLocal,
    guardarSesion,
    leerBorradorLocal,
    resumen,
    seriesPara,
    type Anteriores,
    type Borrador,
    type ResumenSesion
  } from '$lib/entreno';

  let { catalogo, plan }: { catalogo: Catalogo; plan: Plan | null } = $props();

  let borrador = $state<Borrador | null>(null);
  let anteriores = $state<Anteriores>(new Map());
  let historial = $state<ResumenSesion[]>([]);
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

  const ej = (id: number) => catalogo.ejercicios.find((e) => e.id === id);
  const esTiempo = (id: number) => ej(id)?.modalidad === 'Tiempo';

  onMount(async () => {
    const guardado = leerBorradorLocal();
    if (guardado) {
      borrador = guardado;
      anteriores = await cargarAnteriores(guardado.ejercicios.map((e) => e.ejercicio_id));
    }
    historial = await cargarHistorial();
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

  function descartar() {
    if (borrador && resumen(borrador).series > 0 && !confirm('¿Descartar la sesión? Se pierden las series cargadas.')) return;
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
    borrador = null;
    aviso = 'Sesión guardada.';
    historial = await cargarHistorial();
  }

  async function traerAnteriores(id: number) {
    if (anteriores.has(id)) return;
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
    e.series = seriesPara(slot?.series ?? e.series.length, slot?.reps ?? 10, 0, anteriores.get(nuevoId));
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
      series: seriesPara(3, 10, 0, anteriores.get(nuevoId))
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

  function ultima(id: number): string {
    const a = anteriores.get(id);
    if (!a?.length) return 'Primera vez';
    const t = esTiempo(id);
    return 'Última vez: ' + a.map((s) => (t ? `${s.segundos ?? '–'} s` : `${aTexto(s.carga_kg) || 0}×${s.reps ?? '–'}`)).join(' · ');
  }
</script>

{#if !plan || dias.length === 0}
  <section class="tarjeta">
    <h2>Sesión</h2>
    <p class="dim">Primero armá tu plan en la pestaña Plan. La sesión se precarga con sus días y ejercicios.</p>
  </section>
{:else if !borrador}
  <div class="fila tres">
    <button class:activo={modo === 'gimnasio'} onclick={() => (modo = 'gimnasio')}>Gimnasio</button>
    <button class:activo={modo === 'cardio'} onclick={() => (modo = 'cardio')}>Cardio</button>
  </div>

  {#if modo === 'cardio'}
    <CardioForm alGuardar={async () => (historial = await cargarHistorial())} />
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
    <label>
      Día del plan
      <select value={dia} onchange={(ev) => (diaElegido = ev.currentTarget.value)}>
        {#each dias as d}
          <option value={d.nombre}>{d.nombre}{d.nombre === diaSugerido ? (fechaElegida === hoy ? ' · toca hoy' : ' · toca ese día') : ''}</option>
        {/each}
      </select>
    </label>
    <button class="principal" onclick={empezar}>Empezar sesión</button>
  </section>
  {/if}

  {#if historial.length}
    <section class="tarjeta">
      <h2>Últimas sesiones</h2>
      <div class="lista">
        {#each historial as h}
          <div class="item">
            <span>{h.dia} <span class="dim">· {fechaCorta(h.fecha)}</span></span>
            <span class="dim num">
              {#if h.tipo === 'gimnasio'}{h.ejercicios} ejerc. · {h.series} series{:else}{h.minutos ?? '–'} min{h.kcal ? ` · ≈${Math.round(h.kcal)} kcal` : ''}{/if}
            </span>
          </div>
        {/each}
      </div>
    </section>
  {/if}
{:else}
  <section class="tarjeta">
    <div class="fila">
      <h2>{borrador.dia}</h2>
      <span class="dim num">{total.series} series · {total.volumen} kg</span>
    </div>
    <label>
      Fecha
      <input type="date" max={hoy} bind:value={borrador.fecha} />
    </label>
  </section>

  {#each borrador.ejercicios as e, i}
    {@const datos = ej(e.ejercicio_id)}
    {@const tiempo = esTiempo(e.ejercicio_id)}
    <section class="tarjeta" class:omitido={e.estado === 'omitido'}>
      <div>
        <div class="titulo">{i + 1}. {datos?.nombre ?? '?'}</div>
        <div class="dim chico-txt">
          {#if e.slot_id === null}<b class="alerta">Fuera del plan</b> ·
          {:else if e.estado === 'sustituido'}<b class="alerta">Cambiado</b> · en el plan: {ej(e.plan_ejercicio_id)?.nombre ?? '?'} ·
          {/if}{e.aparato} · {ultima(e.ejercicio_id)}
        </div>
      </div>

      {#if e.estado !== 'omitido'}
        <div class="series">
          {#each e.series as s, n}
            <div class="serie">
              <span class="num dim">{n + 1}</span>
              {#if tiempo}
                <input type="number" inputmode="numeric" min="0" placeholder="seg" bind:value={s.seg} aria-label="Segundos" />
              {:else}
                <input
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
                <input type="number" inputmode="numeric" min="0" placeholder="reps" bind:value={s.reps} aria-label="Repeticiones" />
              {/if}
              <button onclick={() => e.series.splice(n, 1)} aria-label="Quitar serie">×</button>
            </div>
          {/each}
        </div>
        <button class="chico" onclick={() => e.series.push({ ...(e.series[e.series.length - 1] ?? { reps: null, carga: null, seg: null, plan_reps: null, plan_carga: null }) })}>
          + Serie
        </button>
      {/if}

      {#if cambiando === i}
        <label>
          Cambiar por
          <select onchange={(ev) => sustituir(i, Number(ev.currentTarget.value))}>
            <option value="" selected disabled>Elegí un ejercicio</option>
            {#each ejerciciosAgrupados(catalogo, ej(e.ejercicio_id)?.musculo_id) as g}
              <optgroup label={g.musculo}>
                {#each g.ejercicios as a}
                  <option value={a.id}>{a.nombre} · {a.aparato}</option>
                {/each}
              </optgroup>
            {/each}
          </select>
        </label>
      {/if}

      <div class="fila">
        <span class="orden">
          <button class="chico" disabled={i === 0} onclick={() => mover(i, -1)} aria-label="Subir ejercicio">↑</button>
          <button class="chico" disabled={i === borrador.ejercicios.length - 1} onclick={() => mover(i, 1)} aria-label="Bajar ejercicio">↓</button>
        </span>
        {#if e.estado === 'omitido'}
          <button class="chico" onclick={() => (e.estado = e.ejercicio_id === e.plan_ejercicio_id ? 'hecho' : 'sustituido')}>
            Volver a incluir
          </button>
        {:else}
          <button class="chico" onclick={() => (cambiando = cambiando === i ? null : i)}>Cambiar ejercicio</button>
          <button class="chico" onclick={() => (e.estado = 'omitido')}>Omitir</button>
        {/if}
      </div>
    </section>
  {/each}

  <section class="tarjeta">
    {#if agregando}
      <label>
        Agregar ejercicio
        <select onchange={(ev) => agregar(Number(ev.currentTarget.value))}>
          <option value="" selected disabled>Elegí un ejercicio</option>
          {#each ejerciciosAgrupados(catalogo) as g}
            <optgroup label={g.musculo}>
              {#each g.ejercicios as a}
                <option value={a.id}>{a.nombre} · {a.aparato}</option>
              {/each}
            </optgroup>
          {/each}
        </select>
      </label>
    {/if}
    <button class="chico" onclick={() => (agregando = !agregando)}>{agregando ? 'Cancelar' : '+ Agregar ejercicio'}</button>
  </section>

  <section class="tarjeta">
    {#if total.fueraDelPlan}
      <p class="dim">{total.fueraDelPlan} {total.fueraDelPlan === 1 ? 'ejercicio no sigue' : 'ejercicios no siguen'} el plan. Se guarda lo que hiciste de verdad y queda marcado.</p>
    {/if}
    <label>
      Nota (opcional)
      <input type="text" bind:value={borrador.nota} placeholder="Cómo te sentiste, molestias, etc." />
    </label>
    {#if error}<p class="error">{error}</p>{/if}
    <button class="principal" disabled={guardando} onclick={guardar}>
      {guardando ? 'Guardando…' : `Guardar sesión · ${total.series} series`}
    </button>
    <button class="chico" onclick={descartar}>Descartar sesión</button>
  </section>
{/if}

<style>
  .titulo {
    font-family: var(--font-title);
    font-size: 1.2rem;
    text-transform: var(--titulo-mayus);
    letter-spacing: var(--titulo-espaciado);
  }
  .chico-txt {
    font-size: 0.8rem;
  }
  .omitido {
    opacity: 0.55;
  }
  .series {
    display: grid;
    gap: 8px;
  }
  .serie {
    display: grid;
    grid-template-columns: 22px minmax(0, 1fr) minmax(0, 1fr) 44px;
    gap: 8px;
    align-items: center;
  }
  .serie:has(input:only-of-type) {
    grid-template-columns: 22px minmax(0, 1fr) 44px;
  }
  .serie button {
    padding: 0;
  }
  .orden {
    display: flex;
    gap: 6px;
  }
  .alerta {
    color: var(--accent);
  }
</style>
