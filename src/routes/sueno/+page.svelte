<script lang="ts">
  import Cabecera from '$lib/Cabecera.svelte';
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { auth } from '$lib/sesion.svelte';
  import { hoyLocal, haceDias, minutosEntre, formatoDuracion, horaLocal, fechaCorta } from '$lib/fechas';
  import { aMin, desvio, hhmm, horasEntre, minDelDia, textoDesvio } from '$lib/sueno';

  type Registro = { id: number; fecha_despertar: string; acostarse: string; levantarse: string };

  let fecha = $state(hoyLocal());
  let acostarse = $state('00:00');
  let levantarse = $state('08:00');
  let registros = $state<Registro[]>([]);
  let metaHoras = $state(8);
  let metaAco = $state(''); // "HH:MM" o '' si todavía no la definiste
  let metaLev = $state('');
  let editandoMeta = $state(false);
  let formAco = $state('00:00');
  let formLev = $state('08:00');
  let errorMeta = $state('');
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

  const TOLERANCIA = 30; // minutos de margen para acostarse y levantarse
  const hayMeta = $derived(metaAco !== '' && metaLev !== '');
  const desvAco = $derived(hayMeta ? registros.map((r) => desvio(minDelDia(r.acostarse), aMin(metaAco))) : []);
  const desvLev = $derived(hayMeta ? registros.map((r) => desvio(minDelDia(r.levantarse), aMin(metaLev))) : []);
  const prom = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const pctDentro = (xs: number[]) =>
    xs.length ? Math.round((xs.filter((x) => Math.abs(x) <= TOLERANCIA).length / xs.length) * 100) : 0;
  const colorDesv = (min: number) => (Math.abs(min) <= TOLERANCIA ? 'pos' : Math.abs(min) <= 60 ? 'warn' : 'neg');
  const difHoras = $derived(promedio - metaHoras * 60);

  async function cargar() {
    const [{ data: filas }, { data: cfg }] = await Promise.all([
      supabase
        .from('sueno_registro')
        .select('id, fecha_despertar, acostarse, levantarse')
        .gte('fecha_despertar', haceDias(29))
        .order('fecha_despertar', { ascending: false }),
      supabase.from('config').select('meta_sueno_horas, meta_sueno_acostarse, meta_sueno_levantarse').maybeSingle()
    ]);
    registros = filas ?? [];
    if (cfg) {
      metaHoras = Number(cfg.meta_sueno_horas);
      metaAco = cfg.meta_sueno_acostarse?.slice(0, 5) ?? '';
      metaLev = cfg.meta_sueno_levantarse?.slice(0, 5) ?? '';
      if (metaAco && metaLev) {
        formAco = metaAco;
        formLev = metaLev;
      }
    }
  }

  async function guardarMeta(e: SubmitEvent) {
    e.preventDefault();
    errorMeta = '';
    const horas = horasEntre(formAco, formLev);
    if (horas <= 0 || horas > 14) {
      errorMeta = 'Revisá los horarios: la duración tiene que estar entre 0 y 14 h.';
      return;
    }
    const { error: err } = await supabase.from('config').upsert(
      { usuario_id: auth.user?.id, meta_sueno_acostarse: formAco, meta_sueno_levantarse: formLev, meta_sueno_horas: horas },
      { onConflict: 'usuario_id' }
    );
    if (err) {
      errorMeta = err.message;
      return;
    }
    editandoMeta = false;
    await cargar();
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
  <Cabecera titulo="Sueño" icono="luna" />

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

  <section class="tarjeta">
    <div class="fila">
      <h2>Tu meta</h2>
      {#if hayMeta && !editandoMeta}
        <button class="chico" onclick={() => (editandoMeta = true)}>Cambiar</button>
      {/if}
    </div>
    {#if hayMeta && !editandoMeta}
      <p class="num">
        Acostarte {metaAco} · levantarte {metaLev} · {formatoDuracion(Math.round(metaHoras * 60))}
      </p>
    {:else}
      <form onsubmit={guardarMeta}>
        <div class="fila tres">
          <label>
            Me quiero acostar a las
            <input type="time" bind:value={formAco} required />
          </label>
          <label>
            Me quiero levantar a las
            <input type="time" bind:value={formLev} required />
          </label>
        </div>
        <p class="dim chica">Duración objetivo: {formatoDuracion(Math.round(horasEntre(formAco, formLev) * 60))}</p>
        {#if errorMeta}<p class="error">{errorMeta}</p>{/if}
        <button class="principal">Guardar meta</button>
        {#if hayMeta}<button type="button" class="chico" onclick={() => (editandoMeta = false)}>Cancelar</button>{/if}
      </form>
    {/if}
  </section>

  {#if hayMeta && registros.length}
    <section class="tarjeta">
      <h2>Contra tu meta · 30 días</h2>
      <div class="lista">
        <div class="item">
          <span>Horas dormidas <span class="dim chica">(meta {formatoDuracion(Math.round(metaHoras * 60))})</span></span>
          <span class="num {difHoras >= 0 ? 'pos' : difHoras >= -60 ? 'warn' : 'neg'}">
            {formatoDuracion(promedio)} · {textoDesvio(difHoras)}
          </span>
        </div>
        <div class="item">
          <span>Hora de acostarte <span class="dim chica">(meta {metaAco})</span></span>
          <span class="num {colorDesv(prom(desvAco))}">{textoDesvio(prom(desvAco))} · {pctDentro(desvAco)}% en hora</span>
        </div>
        <div class="item">
          <span>Hora de levantarte <span class="dim chica">(meta {metaLev})</span></span>
          <span class="num {colorDesv(prom(desvLev))}">{textoDesvio(prom(desvLev))} · {pctDentro(desvLev)}% en hora</span>
        </div>
      </div>
      <p class="dim chica">
        Desvío promedio: + es más tarde que la meta, − más temprano. "En hora" = dentro de ±{TOLERANCIA} min.
        Promedio de acostarte real: {hhmm(aMin(metaAco) + prom(desvAco))} · de levantarte: {hhmm(aMin(metaLev) + prom(desvLev))}.
      </p>
    </section>
  {/if}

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
