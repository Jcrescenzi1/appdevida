<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { auth } from '$lib/sesion.svelte';
  import { hoyLocal, haceDias, fechaCorta } from '$lib/fechas';

  type Estado = 'si' | 'parcial' | 'no';
  type Dia = { fecha: string; estado: Estado };
  type Peso = { fecha: string; kg: number };

  const etiquetas: Record<Estado, string> = { si: 'Sí', parcial: 'Parcial', no: 'No' };

  let hoy = $state<Estado | null>(null);
  let dias = $state<Dia[]>([]);
  let pesos = $state<Peso[]>([]);
  let metaPct = $state(80);
  let kg = $state('');
  let fechaPeso = $state(hoyLocal());
  let error = $state('');

  const pctDieta = $derived(
    dias.length
      ? Math.round((dias.reduce((s, d) => s + (d.estado === 'si' ? 1 : d.estado === 'parcial' ? 0.5 : 0), 0) / dias.length) * 100)
      : 0
  );

  async function cargar() {
    const [{ data: d }, { data: p }, { data: cfg }] = await Promise.all([
      supabase.from('dieta_dia').select('fecha, estado').gte('fecha', haceDias(29)).order('fecha', { ascending: false }),
      supabase.from('pesaje').select('fecha, kg').order('fecha', { ascending: false }).limit(10),
      supabase.from('config').select('meta_dieta_pct').maybeSingle()
    ]);
    dias = (d ?? []) as Dia[];
    pesos = (p ?? []).map((x) => ({ fecha: x.fecha, kg: Number(x.kg) }));
    hoy = dias.find((x) => x.fecha === hoyLocal())?.estado ?? null;
    if (cfg) metaPct = Number(cfg.meta_dieta_pct);
  }

  onMount(cargar);

  async function marcar(estado: Estado) {
    error = '';
    const { error: err } = await supabase
      .from('dieta_dia')
      .upsert({ usuario_id: auth.user?.id, fecha: hoyLocal(), estado }, { onConflict: 'usuario_id,fecha' });
    if (err) error = err.message;
    else await cargar();
  }

  async function guardarPeso(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    const valor = Number(kg.replace(',', '.'));
    if (!(valor > 0)) {
      error = 'Poné un peso válido.';
      return;
    }
    const { error: err } = await supabase
      .from('pesaje')
      .upsert({ usuario_id: auth.user?.id, fecha: fechaPeso, kg: valor }, { onConflict: 'usuario_id,fecha' });
    if (err) error = err.message;
    else {
      kg = '';
      await cargar();
    }
  }
</script>

<main class="pagina">
  <h1>Nutrición</h1>

  <section class="tarjeta">
    <h2>¿Cumpliste la dieta hoy?</h2>
    <div class="fila tres">
      {#each ['si', 'parcial', 'no'] as const as e}
        <button class:activo={hoy === e} onclick={() => marcar(e)}>{etiquetas[e]}</button>
      {/each}
    </div>
    <div class="fila">
      <span class="dim">Últimos 30 días (meta {metaPct}%)</span>
      <span class="grande {pctDieta >= metaPct ? 'pos' : pctDieta >= 60 ? 'warn' : 'neg'}">
        {dias.length ? `${pctDieta}%` : '—'}
      </span>
    </div>
  </section>

  <form class="tarjeta" onsubmit={guardarPeso}>
    <h2>Pesaje</h2>
    <div class="fila tres">
      <label>
        Fecha
        <input type="date" bind:value={fechaPeso} max={hoyLocal()} required />
      </label>
      <label>
        Kg
        <input inputmode="decimal" placeholder="91,1" bind:value={kg} required />
      </label>
    </div>
    <button class="principal">Guardar peso</button>
    {#if pesos.length}
      <div class="lista">
        {#each pesos as p}
          <div class="item">
            <span>{fechaCorta(p.fecha)}</span>
            <span class="num">{p.kg.toFixed(1).replace('.', ',')} kg</span>
          </div>
        {/each}
      </div>
    {/if}
  </form>

  {#if error}<p class="error">{error}</p>{/if}
</main>
