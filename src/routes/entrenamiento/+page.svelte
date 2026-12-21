<script lang="ts">
  import Cabecera from '$lib/Cabecera.svelte';
  import SubNav from '$lib/SubNav.svelte';
  import { onMount } from 'svelte';
  import Configurador from '$lib/Configurador.svelte';
  import SesionEntreno from '$lib/SesionEntreno.svelte';
  import Cobertura from '$lib/Cobertura.svelte';
  import {
    DIAS_SEMANA,
    DIA_LETRA,
    cargarCatalogo,
    cargarPlan,
    frecuencia,
    semaforo,
    seriesPorSemana,
    spwDe,
    type Catalogo,
    type Plan
  } from '$lib/plan';

  let seccion = $state<'plan' | 'sesion' | 'cobertura'>('sesion');
  let catalogo = $state<Catalogo | null>(null);
  let plan = $state<Plan | null>(null);
  let cargando = $state(true);
  let configurando = $state(false);
  let abrio = false;

  const semanal = $derived(catalogo && plan ? seriesPorSemana(plan, catalogo) : new Map<number, number>());
  const tieneEjercicios = $derived(!!plan?.dias.some((d) => d.slots.length));

  async function cargar() {
    cargando = true;
    [catalogo, plan] = await Promise.all([cargarCatalogo(), cargarPlan()]);
    cargando = false;
    // Primera carga: abre en Sesión si hay plan, y en Plan si no.
    if (!abrio) {
      abrio = true;
      if (!plan || !tieneEjercicios) seccion = 'plan';
    }
  }

  onMount(cargar);

  async function alGuardar() {
    configurando = false;
    await cargar();
  }

  const nombreEj = (id: number) => catalogo?.ejercicios.find((e) => e.id === id)?.nombre ?? '?';
</script>

<main class="pagina">
  <Cabecera titulo="Entrenamiento" icono="mancuerna" />

  <SubNav
    opciones={[
      { id: 'sesion', etiqueta: 'Sesión' },
      { id: 'plan', etiqueta: 'Plan' },
      { id: 'cobertura', etiqueta: 'Cobertura' }
    ]}
    bind:valor={seccion}
  />

  {#if cargando}
    <p class="dim">Cargando…</p>
  {:else if !catalogo || catalogo.ejercicios.length === 0}
    <section class="tarjeta">
      <h2>Armando tu catálogo</h2>
      <p class="dim">Se está copiando a tu cuenta. Recargá en unos segundos.</p>
      <button onclick={cargar}>Recargar</button>
    </section>
  {:else if seccion === 'plan'}
    {#if !plan || !tieneEjercicios}
      <section class="tarjeta">
        <h2>Todavía no tenés plan</h2>
        <p class="dim">Elegí el estilo, cuántos días por semana y los ejercicios de cada día. Con eso se llena la Sesión y se calcula la cobertura.</p>
        <button class="principal" onclick={() => (configurando = true)}>Configurar mi plan</button>
      </section>
    {:else}
      <section class="tarjeta resumen">
        <div>
          <div class="grande" style="font-family: var(--font-title); text-transform: var(--titulo-mayus)">{plan.estilo}</div>
          <div class="dim">v{plan.version} activa · {spwDe(plan)} sesiones por semana</div>
        </div>
        {#if plan.estilo !== 'Freestyle'}
          <div class="semana">
            {#each DIAS_SEMANA as d, i}
              <div class:on={plan.calendario[d]}>
                <b>{DIA_LETRA[i]}</b>
                <span>{plan.calendario[d] || '—'}</span>
              </div>
            {/each}
          </div>
        {/if}
        <div class="lista">
          {#each plan.dias as d}
            <div class="item">
              <span>{d.nombre}</span>
              <span class="dim num">{d.slots.length} ejercicios · {frecuencia(plan, d.nombre)}×/sem</span>
            </div>
          {/each}
        </div>
        <button class="principal" onclick={() => (configurando = true)}>Configurar mi plan</button>
      </section>

      {#each plan.dias as d}
        <section class="tarjeta">
          <h2>{d.nombre}</h2>
          <div class="lista">
            {#each d.slots as s, i}
              <div class="item">
                <span>{i + 1}. {nombreEj(s.ejercicio_id)}</span>
                <span class="dim num">
                  {s.series}×{s.reps} · {s.aparato === 'Peso corporal' ? (s.peso_kg ? `+${s.peso_kg} kg` : 'PC') : `${s.peso_kg} kg${s.aparato === 'Mancuerna' ? ' c/u' : ''}`}
                </span>
              </div>
            {/each}
          </div>
        </section>
      {/each}

      <section class="tarjeta">
        <h2>Series por semana según tu plan</h2>
        <p class="dim">Lo que cubrirías por músculo si hacés todo el plan, contra el rango recomendado.</p>
        <div class="lista">
          {#each catalogo.musculos.filter((m) => m.mev !== null) as m}
            {@const v = Math.round((semanal.get(m.id) ?? 0) * 10) / 10}
            {@const s = semaforo(v, m)}
            <div class="item">
              <span>{m.nombre}</span>
              <span class="num {s === 'g' ? 'pos' : s === 'y' ? 'warn' : 'neg'}">
                {v} <span class="dim">({m.mev}–{m.mrv})</span>
              </span>
            </div>
          {/each}
        </div>
        <p class="dim">Directas ×1 · secundarias × su factor · multiplicadas por los días por semana.</p>
      </section>

      <section class="tarjeta">
        <h2>Versiones</h2>
        <div class="lista">
          {#each plan.versiones as v}
            <div class="item">
              <span>v{v.numero}</span>
              <span class="dim num">{v.numero === plan.version ? 'activa' : v.fecha}</span>
            </div>
          {/each}
        </div>
      </section>
    {/if}
  {:else if seccion === 'sesion'}
    <SesionEntreno {catalogo} {plan} irAPlan={() => (seccion = 'plan')} />
  {:else}
    <Cobertura {catalogo} />
  {/if}
</main>

{#if configurando && catalogo}
  <Configurador {catalogo} actual={plan} {alGuardar} alCerrar={() => (configurando = false)} />
{/if}

<style>
  .semana {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 4px;
  }
  .semana div {
    display: grid;
    gap: 2px;
    justify-items: center;
    padding: 6px 2px;
    background: var(--surface-2);
    border-radius: var(--r-chico);
    color: var(--text-dim);
    font-size: 0.65rem;
    text-align: center;
    overflow: hidden;
    word-break: break-word;
  }
  .semana div.on {
    background: var(--chip-on);
    color: var(--text);
  }
  .semana b {
    font-family: var(--font-title);
    font-size: 1rem;
  }
</style>
