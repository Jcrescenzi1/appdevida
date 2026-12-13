<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { hoyLocal, haceDias, minutosEntre, formatoDuracion, horaLocal, fechaCorta } from '$lib/fechas';

  type Registro = { id: number; fecha_despertar: string; acostarse: string; levantarse: string };

  let fecha = $state(hoyLocal());
  let acostarse = $state('00:00');
  let levantarse = $state('08:00');
  let registros = $state<Registro[]>([]);
  let metaHoras = $state(8);
  let error = $state('');
  let guardando = $state(false);

  const duraciones = $derived(registros.map((r) => minutosEntre(r.acostarse, r.levantarse)));
  const promedio = $derived(
    duraciones.length ? Math.round(duraciones.reduce((a, b) => a + b, 0) / duraciones.length) : 0
  );
  const pctEnMeta = $derived(
    duraciones.length
      ? Math.round((duraciones.filter((d) => d >= metaHoras * 60).length / duraciones.length) * 100)
      : 0
  );

  async function cargar() {
    const [{ data: filas }, { data: cfg }] = await Promise.all([
      supabase
        .from('sueno_registro')
        .select('id, fecha_despertar, acostarse, levantarse')
        .gte('fecha_despertar', haceDias(29))
        .order('fecha_despertar', { ascending: false }),
      supabase.from('config').select('meta_sueno_horas').maybeSingle()
    ]);
    registros = filas ?? [];
    if (cfg) metaHoras = Number(cfg.meta_sueno_horas);
  }

  onMount(cargar);

  async function guardar(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    guardando = true;
    // La hora de levantarse es el día elegido; si la de acostarse queda igual o después, fue la noche anterior.
    const fin = new Date(`${fecha}T${levantarse}`);
    const inicio = new Date(`${fecha}T${acostarse}`);
    if (inicio >= fin) inicio.setDate(inicio.getDate() - 1);

    const { error: err } = await supabase.from('sueno_registro').insert({
      fecha_despertar: fecha,
      acostarse: inicio.toISOString(),
      levantarse: fin.toISOString(),
      zona_horaria: Intl.DateTimeFormat().resolvedOptions().timeZone
    });
    guardando = false;
    if (err) {
      error = err.code === '23505' ? 'Esa noche ya está cargada.' : err.message;
      return;
    }
    await cargar();
  }

  async function borrar(id: number) {
    await supabase.from('sueno_registro').delete().eq('id', id);
    await cargar();
  }
</script>

<main class="pagina">
  <h1>Sueño</h1>

  <section class="tarjeta">
    <div class="fila">
      <div>
        <div class="dim">Promedio 30 días</div>
        <div class="grande">{registros.length ? formatoDuracion(promedio) : '—'}</div>
      </div>
      <div>
        <div class="dim">Noches en meta ({metaHoras} h)</div>
        <div class="grande {pctEnMeta >= 80 ? 'pos' : pctEnMeta >= 60 ? 'warn' : 'neg'}">
          {registros.length ? `${pctEnMeta}%` : '—'}
        </div>
      </div>
    </div>
  </section>

  <form class="tarjeta" onsubmit={guardar}>
    <h2>Cargar noche</h2>
    <label>
      Día en que te despertaste
      <input type="date" bind:value={fecha} max={hoyLocal()} required />
    </label>
    <div class="fila tres">
      <label>
        Me acosté
        <input type="time" bind:value={acostarse} required />
      </label>
      <label>
        Me levanté
        <input type="time" bind:value={levantarse} required />
      </label>
    </div>
    {#if error}<p class="error">{error}</p>{/if}
    <button class="principal" disabled={guardando}>Guardar</button>
  </form>

  <section class="tarjeta">
    <h2>Últimas noches</h2>
    {#if registros.length === 0}
      <p class="dim">Todavía no cargaste ninguna.</p>
    {:else}
      <div class="lista">
        {#each registros as r, i}
          {@const dur = duraciones[i]}
          <div class="item">
            <div>
              <div>{fechaCorta(r.fecha_despertar)}</div>
              <div class="dim num">{horaLocal(r.acostarse)} → {horaLocal(r.levantarse)}</div>
            </div>
            <div class="num {dur >= metaHoras * 60 ? 'pos' : dur >= (metaHoras - 1) * 60 ? 'warn' : 'neg'}">
              {formatoDuracion(dur)}
            </div>
            <button class="chico" onclick={() => borrar(r.id)} aria-label="Borrar">×</button>
          </div>
        {/each}
      </div>
    {/if}
  </section>
</main>
