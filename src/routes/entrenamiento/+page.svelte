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
    cargarVersiones,
    focoDe,
    spwDe,
    type Catalogo,
    type Plan,
    type SlotPlan,
    type VersionPlan
  } from '$lib/plan';
  import { diaDeFecha } from '$lib/entreno';
  import { hoyLocal } from '$lib/fechas';

  let seccion = $state<'plan' | 'sesion' | 'cobertura'>('sesion');
  let catalogo = $state<Catalogo | null>(null);
  let plan = $state<Plan | null>(null);
  let cargando = $state(true);
  let configurando = $state(false);
  let abrio = false;

  let versiones = $state<VersionPlan[]>([]);
  let diaElegido = $state('');
  let diasAbierto = $state(false);

  const foco = $derived(catalogo && plan ? focoDe(plan, catalogo) : []);
  // Detalle: arranca en el día que toca hoy; si hoy no toca, en el primero
  const detalle = $derived.by(() => {
    const dias = plan?.dias ?? [];
    const nombre = diaElegido || (plan ? diaDeFecha(plan, hoyLocal()) : '');
    return dias.find((d) => d.nombre === nombre) ?? dias[0];
  });

  // Cada renglón del detalle es un ejercicio o una superserie (consecutivos con el mismo número)
  const bloques = $derived.by(() => {
    const out: SlotPlan[][] = [];
    for (const x of detalle?.slots ?? []) {
      const ultimo = out[out.length - 1];
      if (ultimo && x.superserie && ultimo[0].superserie === x.superserie) ultimo.push(x);
      else out.push([x]);
    }
    return out;
  });

  /** Cuánto estuvo vigente la versión i (la lista va de la más nueva a la más vieja). */
  function duracion(i: number): string {
    const hasta = i === 0 ? hoyLocal() : versiones[i - 1].desde;
    const dias = Math.round((Date.parse(hasta) - Date.parse(versiones[i].desde)) / 86_400_000);
    if (dias < 14) return dias === 1 ? '1 día' : `${dias} días`;
    return `${Math.floor(dias / 7)} semanas`;
  }
  const tieneEjercicios = $derived(!!plan?.dias.some((d) => d.slots.length));

  async function cargar() {
    cargando = true;
    [catalogo, plan, versiones] = await Promise.all([cargarCatalogo(), cargarPlan(), cargarVersiones()]);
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
{#snippet renglon(s: SlotPlan, prefijo: string)}
  <span>{prefijo}{nombreEj(s.ejercicio_id)}</span>
  <span class="dim num">
    {s.series}×{s.reps}{s.aparato === 'Peso corporal' ? (s.peso_kg ? ` · +${s.peso_kg} kg` : ' · PC') : s.peso_kg ? ` · ${s.peso_kg} kg${s.aparato === 'Mancuerna' ? ' c/u' : ''}` : ''}
  </span>
{/snippet}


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
          <div class="grande titulo-plan">Plan actual: {plan.estilo}</div>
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
        <h2>Foco del plan</h2>
        <p class="dim chica nota-foco">Series por semana como % del volumen máximo recuperable</p>
        {#each foco as f}
          <div class="foco" class:pasado={f.pasado}>
            <div><span>{f.nombre}</span><span class="num">{f.pct}%{f.pasado ? ' · pasado' : ''}</span></div>
            <i><b style="width: {Math.min(f.pct, 100)}%"></b></i>
          </div>
        {/each}
        <button class="principal" onclick={() => (configurando = true)}>Configurar mi plan</button>
      </section>

      <section class="tarjeta">
        <h2>Detalle de sesiones</h2>
        <button class="activo selector" aria-expanded={diasAbierto} onclick={() => (diasAbierto = !diasAbierto)}>
          <span>{detalle.nombre}</span><span aria-hidden="true">{diasAbierto ? '▴' : '▾'}</span>
        </button>
        {#if diasAbierto}
          {#each plan.dias.filter((d) => d.nombre !== detalle.nombre) as d}
            <button class="selector" onclick={() => { diaElegido = d.nombre; diasAbierto = false; }}>{d.nombre}</button>
          {/each}
        {/if}
        <div class="lista">
          {#each bloques as bloque, n}
            {#if bloque.length > 1}
              <div class="item grupo">
                <span>{n + 1}. Superserie</span>
                {#each bloque as x, k}
                  <div>{@render renglon(x, `${'abcdefgh'[k]}. `)}</div>
                {/each}
              </div>
            {:else}
              <div class="item">{@render renglon(bloque[0], `${n + 1}. `)}</div>
            {/if}
          {/each}
        </div>
      </section>

      <section class="tarjeta">
        <h2>Versiones</h2>
        <div class="lista">
          {#each versiones as v, i}
            <div class="item version">
              <div>
                <span>v{v.numero}{v.numero === plan.version ? ' · activa' : ''}</span>
                <span class="dim num">{duracion(i)}</span>
              </div>
              <span class="dim chica">{focoDe(v.plan, catalogo, 3).map((f) => f.nombre).join(' · ')}</span>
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
  .lista .item.grupo {
    grid-template-columns: minmax(0, 1fr);
    display: grid;
    gap: 6px;
  }
  .lista .item.grupo div {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    padding-left: 18px;
  }
  .titulo-plan {
    font-family: var(--font-title);
    text-transform: var(--titulo-mayus);
  }
  .foco,
  .version {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    justify-items: stretch;
    gap: 4px;
  }
  .nota-foco {
    margin: -6px 0 0;
  }
  .resumen h2 {
    margin-top: 8px;
  }
  .foco > div,
  .version > div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .foco i {
    height: 6px;
    border-radius: 3px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .foco b {
    display: block;
    height: 100%;
    background: var(--accent);
  }
  .foco.pasado > div .num {
    color: var(--warn);
  }
  .foco.pasado b {
    background: var(--warn);
  }
  .selector {
    display: flex;
    justify-content: space-between;
    width: 100%;
    text-align: left;
    border-radius: var(--r-control);
  }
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
