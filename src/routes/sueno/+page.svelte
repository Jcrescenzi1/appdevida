<script lang="ts">
  import Cabecera from '$lib/Cabecera.svelte';
  import SubNav from '$lib/SubNav.svelte';
  import GraficoSueno from '$lib/GraficoSueno.svelte';
  import Iconos from '$lib/Iconos.svelte';
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { auth } from '$lib/sesion.svelte';
  import { hoyLocal, haceDias, minutosEntre, formatoDuracion, horaLocal, fechaCorta } from '$lib/fechas';
  import {
    aMin,
    desvio,
    hhmm,
    horasEntre,
    media,
    minDelDia,
    puntajeHoras,
    textoDesvioHora,
    textoDesvioDuracion
  } from '$lib/sueno';
  import { periodos, NOMBRE_GRAN, type Gran } from '$lib/sueno-periodos';
  import {
    leerCsv,
    interpretar,
    clasificar,
    fechaLocal,
    etiqueta,
    PLANTILLA,
    type FilaImport,
    type Intervalo
  } from '$lib/sueno-import';

  type Registro = { id: number; fecha_despertar: string; acostarse: string; levantarse: string; es_siesta: boolean };

  let fecha = $state(hoyLocal());
  let acostarse = $state('00:00');
  let levantarse = $state('08:00');
  let registros = $state<Registro[]>([]); // todo el historial, lo más nuevo primero
  const GRANS: Gran[] = ['d', 's', 'm', 't', 'a'];
  function leer<T extends string>(clave: string, validos: readonly T[], def: T): T {
    try {
      const v = localStorage.getItem(clave);
      return (validos as readonly string[]).includes(v ?? '') ? (v as T) : def;
    } catch {
      return def;
    }
  }
  let metrica = $state<'p' | 'h'>(leer('sueno_metrica', ['p', 'h'], 'p'));
  let gran = $state<Gran>(leer('sueno_gran', GRANS, 's'));
  let offsets = $state<Record<Gran, number>>({ d: 0, s: 0, m: 0, t: 0, a: 0 });
  let cuantas = $state(10);
  $effect(() => {
    try {
      localStorage.setItem('sueno_metrica', metrica);
      localStorage.setItem('sueno_gran', gran);
    } catch {
      // sin almacenamiento: se usa el valor por defecto la próxima vez
    }
  });
  let metaHoras = $state(8);
  let metaAco = $state(''); // "HH:MM" o '' si todavía no la definiste
  let metaLev = $state('');
  let seccion = $state<'sueno' | 'meta'>('sueno');
  let vista = $state<'inicio' | 'horas' | 'importar'>('inicio');
  let metaOk = $state(false);
  let formAco = $state('00:00');
  let formLev = $state('08:00');
  let errorMeta = $state('');
  let error = $state('');
  let guardando = $state(false);
  let esSiesta = $state(false);
  let filasImp = $state<FilaImport[]>([]);
  let errorImp = $state('');
  let importando = $state(false);
  let resultadoImp = $state('');
  let siestasCand = $state<FilaImport[]>([]);

  const hoy = hoyLocal();
  const desde30 = haceDias(29);
  // Noches por día de despertar: se descartan las siestas y los tramos de una noche cortada se suman.
  const nochesPorDia = $derived.by(() => {
    const m = new Map<string, { aco: string; lev: string; min: number }>();
    for (const r of registros) {
      if (r.es_siesta) continue;
      const d = minutosEntre(r.acostarse, r.levantarse);
      const g = m.get(r.fecha_despertar);
      if (!g) m.set(r.fecha_despertar, { aco: r.acostarse, lev: r.levantarse, min: d });
      else {
        if (new Date(r.acostarse) < new Date(g.aco)) g.aco = r.acostarse;
        if (new Date(r.levantarse) > new Date(g.lev)) g.lev = r.levantarse;
        g.min += d;
      }
    }
    return m;
  });
  const noches = $derived([...nochesPorDia.entries()].filter(([f]) => f >= desde30).map(([, n]) => n));
  const siestas = $derived(registros.filter((r) => r.es_siesta && r.fecha_despertar >= desde30));
  const promSiesta = $derived(
    siestas.length
      ? Math.round(siestas.reduce((a, r) => a + minutosEntre(r.acostarse, r.levantarse), 0) / siestas.length)
      : 0
  );
  const promedio = $derived(
    noches.length ? Math.round(noches.reduce((a, n) => a + n.min, 0) / noches.length) : 0
  );
  const pctEnMeta = $derived(
    noches.length
      ? Math.round((noches.filter((n) => n.min >= metaHoras * 60).length / noches.length) * 100)
      : 0
  );

  const TOLERANCIA = 30; // minutos de margen para acostarse y levantarse
  const hayMeta = $derived(metaAco !== '' && metaLev !== '');
  const desvAco = $derived(hayMeta ? noches.map((n) => desvio(minDelDia(n.aco), aMin(metaAco))) : []);
  const desvLev = $derived(hayMeta ? noches.map((n) => desvio(minDelDia(n.lev), aMin(metaLev))) : []);
  const prom = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const pctDentro = (xs: number[]) =>
    xs.length ? Math.round((xs.filter((x) => Math.abs(x) <= TOLERANCIA).length / xs.length) * 100) : 0;
  const colorDesv = (min: number) => (Math.abs(min) <= TOLERANCIA ? 'pos' : Math.abs(min) <= 60 ? 'warn' : 'neg');
  const difHoras = $derived(promedio - metaHoras * 60);

  // Resumen (promedio de 30 días)
  const proHoras = $derived(media(noches.map((n) => n.min)));
  const proPuntaje = $derived(media(noches.map((n) => puntajeHoras(n.min))));
  // Semáforo: el mismo corte que en Inicio (80 y 60)
  const semaforo = (p: number | null) => (p === null ? 'dim' : p >= 80 ? 'pos' : p >= 60 ? 'warn' : 'neg');
  const colPuntaje = $derived(semaforo(proPuntaje));
  const colHoras = $derived(semaforo(proHoras === null ? null : puntajeHoras(Math.round(proHoras))));
  // La hora de acostarse cruza la medianoche: se mide desde las 18:00 para que el promedio tenga sentido.
  const proAco = $derived.by(() => {
    const m = media(noches.map((n) => (minDelDia(n.aco) - 1080 + 1440) % 1440));
    return m === null ? null : hhmm(m + 1080);
  });

  // Evolución por período
  const per = $derived(periodos(nochesPorDia, gran, hoy, offsets[gran]));
  const rango = $derived(
    !per.items.length
      ? ''
      : per.offset === 0
        ? `${gran === 's' ? 'Últimas' : 'Últimos'} ${per.items.length} ${NOMBRE_GRAN[gran]}`
        : `${per.items[0].etiqueta} – ${per.items[per.items.length - 1].etiqueta}`
  );
  function mover(d: number) {
    offsets[gran] = Math.max(0, Math.min(per.maxOffset, per.offset + d));
  }
  const recientes = $derived(registros.slice(0, cuantas));

  async function traerRegistros(): Promise<Registro[]> {
    const out: Registro[] = [];
    for (let desde = 0; ; desde += 1000) {
      const { data, error: err } = await supabase
        .from('sueno_registro')
        .select('id, fecha_despertar, acostarse, levantarse, es_siesta')
        .order('fecha_despertar', { ascending: false })
        .order('acostarse', { ascending: false })
        .range(desde, desde + 999);
      if (err || !data) break;
      out.push(...data);
      if (data.length < 1000) break;
    }
    return out;
  }

  async function cargar() {
    const [filas, { data: cfg }] = await Promise.all([
      traerRegistros(),
      supabase.from('config').select('meta_sueno_horas, meta_sueno_acostarse, meta_sueno_levantarse').maybeSingle()
    ]);
    registros = filas;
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
    metaOk = false;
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
    metaOk = true;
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
      zona_horaria: Intl.DateTimeFormat().resolvedOptions().timeZone,
      es_siesta: esSiesta
    });
    guardando = false;
    if (err) {
      error = err.code === '23505' ? 'Esa noche ya está cargada.' : err.message;
      return;
    }
    esSiesta = false;
    vista = 'inicio';
    await cargar();
  }

  async function traerExistentes(desde: Date, hasta: Date): Promise<Intervalo[]> {
    const out: Intervalo[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: err } = await supabase
        .from('sueno_registro')
        .select('acostarse, levantarse')
        .gte('levantarse', desde.toISOString())
        .lte('acostarse', hasta.toISOString())
        .order('acostarse')
        .range(from, from + 999);
      if (err) throw new Error(err.message);
      for (const r of data ?? [])
        out.push({
          aco: Math.floor(new Date(r.acostarse).getTime() / 60000),
          lev: Math.floor(new Date(r.levantarse).getTime() / 60000)
        });
      if ((data?.length ?? 0) < 1000) break;
    }
    return out;
  }

  async function elegirArchivo(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    errorImp = '';
    resultadoImp = '';
    filasImp = [];
    try {
      const filas = interpretar(leerCsv(await f.text()));
      const fechas = filas.flatMap((x) => (x.aco && x.lev ? [x.aco.getTime(), x.lev.getTime()] : []));
      if (!fechas.length) throw new Error('No se pudo leer ninguna fecha. Revisá el formato.');
      const dia = 86400000;
      const existentes = await traerExistentes(new Date(Math.min(...fechas) - dia), new Date(Math.max(...fechas) + dia));
      filasImp = clasificar(filas, existentes);
      siestasCand = filasImp.filter((f) => f.estado === 'nueva' && f.siesta);
    } catch (err) {
      errorImp = err instanceof Error ? err.message : String(err);
    }
  }

  function bajarPlantilla() {
    const url = URL.createObjectURL(new Blob([PLANTILLA], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plantilla-sueno.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const nuevas = $derived(filasImp.filter((f) => f.estado === 'nueva'));
  const nuevasSiesta = $derived(nuevas.filter((f) => f.siesta));
  const cuenta = (e: string) => filasImp.filter((f) => f.estado === e).length;
  const problemas = $derived(filasImp.filter((f) => f.estado === 'conflicto' || f.estado === 'invalida'));

  async function confirmarImport() {
    errorImp = '';
    importando = true;
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const filas = nuevas.map((f) => ({
      fecha_despertar: fechaLocal(f.lev!),
      acostarse: f.aco!.toISOString(),
      levantarse: f.lev!.toISOString(),
      zona_horaria: tz,
      es_siesta: f.siesta,
      origen: 'importacion'
    }));
    let hechas = 0;
    for (let i = 0; i < filas.length; i += 500) {
      const { error: err } = await supabase.from('sueno_registro').insert(filas.slice(i, i + 500));
      if (err) {
        errorImp = `Se cargaron ${hechas} y falló el resto: ${err.message}`;
        importando = false;
        await cargar();
        return;
      }
      hechas += Math.min(500, filas.length - i);
    }
    importando = false;
    filasImp = [];
    resultadoImp = `Listo: ${hechas} registros cargados.`;
    await cargar();
  }

  async function borrar(id: number) {
    await supabase.from('sueno_registro').delete().eq('id', id);
    await cargar();
  }
</script>

<main class="pagina">
  <Cabecera titulo="Sueño" icono="luna" />

  <SubNav
    opciones={[
      { id: 'sueno', etiqueta: 'Sueño' },
      { id: 'meta', etiqueta: 'Meta' }
    ]}
    bind:valor={seccion}
  />

  {#if seccion === 'meta'}
  <form class="tarjeta" onsubmit={guardarMeta}>
    <h2>Mi meta de sueño</h2>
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
    {#if metaOk}<p class="pos">Meta guardada.</p>{/if}
    <button class="principal">Guardar meta</button>
  </form>
  {:else if vista === 'horas'}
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
    <label class="check">
      <input type="checkbox" bind:checked={esSiesta} />
      Es siesta
    </label>
    {#if error}<p class="error">{error}</p>{/if}
    <button class="principal" disabled={guardando}>Guardar</button>
    <button type="button" class="chico" onclick={() => (vista = 'inicio')}>Cancelar</button>
  </form>
  {:else if vista === 'importar'}
    <section class="tarjeta">
      <h2>Importar histórico (CSV)</h2>
      <p class="dim chica">
        Columnas: acostarse y levantarse (2026-12-20 23:30 o 20/12/2026 23:30). Opcional: es_siesta (1/0). Si no la
        incluís, se marca siesta lo que empieza entre las 13:00 y las 19:00. Si ya existe una noche con la misma hora de
        acostarse, queda la que tenías.
      </p>
      <button type="button" class="chico" onclick={bajarPlantilla}>Bajar plantilla</button>
      <input type="file" accept=".csv,text/csv,text/plain" onchange={elegirArchivo} />
      {#if errorImp}<p class="error">{errorImp}</p>{/if}
      {#if resultadoImp}<p class="pos">{resultadoImp}</p>{/if}
      {#if filasImp.length}
        <div class="lista">
          <div class="item"><span>Nuevas</span><span class="num pos">{nuevas.length} · {nuevasSiesta.length} siestas</span></div>
          <div class="item"><span>Duplicadas (se omiten)</span><span class="num">{cuenta('duplicada')}</span></div>
          <div class="item"><span>Conflictos (se pisan, se omiten)</span><span class="num warn">{cuenta('conflicto')}</span></div>
          <div class="item"><span>Inválidas (se omiten)</span><span class="num neg">{cuenta('invalida')}</span></div>
        </div>
        {#if problemas.length}
          <details>
            <summary>Ver conflictos e inválidas ({problemas.length})</summary>
            <div class="lista">
              {#each problemas.slice(0, 50) as f}
                <div class="item">
                  <span>Fila {f.n}{f.aco ? ` · ${etiqueta(f.aco)}` : ''}</span>
                  <span class="dim chica">{f.motivo}</span>
                </div>
              {/each}
            </div>
          </details>
        {/if}
        {#if siestasCand.length}
          <details>
            <summary>Siestas detectadas ({siestasCand.length}): destildá las que sean noche</summary>
            <div class="lista">
              {#each siestasCand.slice(0, 100) as f}
                <label class="item">
                  <input type="checkbox" bind:checked={f.siesta} />
                  <span>{etiqueta(f.aco!)} → {etiqueta(f.lev!).slice(11)}</span>
                </label>
              {/each}
            </div>
          </details>
        {/if}
        <button class="principal" disabled={importando || !nuevas.length} onclick={confirmarImport}>
          {importando ? 'Importando…' : `Importar ${nuevas.length}`}
        </button>
      {/if}
      <button type="button" class="chico" onclick={() => (vista = 'inicio')}>Volver</button>
    </section>
  {:else}
  <div class="acciones">
    <button class="principal con-icono" onclick={() => (vista = 'horas')}>
      <Iconos nombre="mas" tam={18} />
      Registrar sueño
    </button>
    <button class="con-icono" onclick={() => (vista = 'importar')} aria-label="Importar histórico de sueño">
      <Iconos nombre="descarga" tam={18} />
      Importar
    </button>
  </div>
  {#if !hayMeta}<p class="dim chica">Todavía no definiste tu meta: cargala en Meta.</p>{/if}

  <div class="analisis">
    <h2 class="titulo-seccion">Análisis del sueño</h2>
    <SubNav
      compacto
      opciones={[
        { id: 'p', etiqueta: 'Puntaje' },
        { id: 'h', etiqueta: 'Horas' }
      ]}
      bind:valor={metrica}
    />

  <section class="tarjeta resumen centro">
    <div class="dim">{metrica === 'p' ? 'Puntaje de sueño' : 'Horas dormidas'} · promedio 30 días</div>
    <div class="gigante {metrica === 'p' ? colPuntaje : colHoras}" class:medio={metrica === 'h'}>
      {#if metrica === 'p'}
        {proPuntaje === null ? '—' : Math.round(proPuntaje)}
      {:else}
        {proHoras === null ? '—' : formatoDuracion(Math.round(proHoras))}
      {/if}
    </div>
    <div class="trio">
      <div>
        <span class="dim chica">{metrica === 'p' ? 'Horas' : 'Puntaje'}</span>
        <span class="num {metrica === 'p' ? colHoras : colPuntaje}">
          {#if metrica === 'p'}
            {proHoras === null ? '—' : formatoDuracion(Math.round(proHoras))}
          {:else}
            {proPuntaje === null ? '—' : Math.round(proPuntaje)}
          {/if}
        </span>
      </div>
      <div>
        <span class="dim chica">Acostarse</span>
        <span class="num">{proAco ?? '—'}</span>
      </div>
      <div>
        <span class="dim chica">En meta</span>
        <span class="num {pctEnMeta >= 80 ? 'pos' : pctEnMeta >= 60 ? 'warn' : 'neg'}">{noches.length ? `${pctEnMeta}%` : '—'}</span>
      </div>
    </div>
    {#if siestas.length}
      <p class="dim chica">Siestas (30 días): {siestas.length} · promedio {formatoDuracion(promSiesta)}</p>
    {/if}
  </section>

  <section class="tarjeta">
    <h2>Evolución · {metrica === 'p' ? 'puntaje' : 'horas dormidas'}</h2>
    {#if per.items.length}
      <SubNav
        compacto
        opciones={[
          { id: 'd', etiqueta: 'D', nombre: 'Días' },
          { id: 's', etiqueta: 'S', nombre: 'Semanas' },
          { id: 'm', etiqueta: 'M', nombre: 'Meses' },
          { id: 't', etiqueta: 'T', nombre: 'Trimestres' },
          { id: 'a', etiqueta: 'A', nombre: 'Años' }
        ]}
        bind:valor={gran}
      />
      <div class="navper">
        <button class="chico" aria-label="Períodos anteriores" disabled={per.offset >= per.maxOffset} onclick={() => mover(1)}>‹</button>
        <span class="dim chica">{rango}</span>
        <button class="chico" aria-label="Períodos siguientes" disabled={per.offset <= 0} onclick={() => mover(-1)}>›</button>
      </div>
      <GraficoSueno items={per.items} modo={metrica} />
      <p class="dim chica">No se evalúan períodos con menos del 50% de los datos</p>
    {:else}
      <p class="dim">Todavía no cargaste ninguna noche.</p>
    {/if}
  </section>

  </div>

  {#if hayMeta && noches.length}
    <section class="tarjeta">
      <h2>Contra tu meta · 30 días</h2>
      <div class="lista">
        <div class="item">
          <span>Horas dormidas <span class="dim chica">(meta {formatoDuracion(Math.round(metaHoras * 60))})</span></span>
          <span class="num {difHoras >= 0 ? 'pos' : difHoras >= -60 ? 'warn' : 'neg'}">
            {formatoDuracion(promedio)} · {textoDesvioDuracion(difHoras)}
          </span>
        </div>
        <div class="item">
          <span>Hora de acostarte <span class="dim chica">(meta {metaAco})</span></span>
          <span class="num {colorDesv(prom(desvAco))}">{textoDesvioHora(prom(desvAco))} · {pctDentro(desvAco)}% en hora</span>
        </div>
        <div class="item">
          <span>Hora de levantarte <span class="dim chica">(meta {metaLev})</span></span>
          <span class="num {colorDesv(prom(desvLev))}">{textoDesvioHora(prom(desvLev))} · {pctDentro(desvLev)}% en hora</span>
        </div>
      </div>
    </section>
  {/if}

  <section class="tarjeta">
    <h2>Últimas noches</h2>
    {#if registros.length === 0}
      <p class="dim">Todavía no cargaste ninguna.</p>
    {:else}
      <div class="lista">
        {#each recientes as r}
          {@const dur = minutosEntre(r.acostarse, r.levantarse)}
          <div class="item">
            <div>
              <div>{fechaCorta(r.fecha_despertar)}{r.es_siesta ? ' · siesta' : ''}</div>
              <div class="dim num">{horaLocal(r.acostarse)} → {horaLocal(r.levantarse)}</div>
            </div>
            <div class="num {r.es_siesta ? 'dim' : dur >= metaHoras * 60 ? 'pos' : dur >= (metaHoras - 1) * 60 ? 'warn' : 'neg'}">
              {metrica === 'p' && !r.es_siesta ? `${puntajeHoras(dur)} · ` : ''}{formatoDuracion(dur)}
            </div>
            <button class="chico" onclick={() => borrar(r.id)} aria-label="Borrar">×</button>
          </div>
        {/each}
      </div>
      {#if registros.length > cuantas}
        <button class="chico" onclick={() => (cuantas += 10)}>Ver más</button>
      {/if}
    {/if}
  </section>
  {/if}
</main>

<style>
  .acciones {
    display: grid;
    grid-template-columns: 1.4fr 1fr;
    gap: 10px;
  }
  .con-icono {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
  /* Corte grueso entre lo que se hace (cargar, navegar) y lo que se muestra (análisis) */
  .analisis {
    border-top: var(--linea-n1-ancho) solid var(--linea-n1-color);
    padding-top: 18px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
  .titulo-seccion {
    font-size: 1.75rem;
    color: var(--text);
    line-height: 1.1;
  }
  .centro {
    text-align: center;
    justify-items: center;
  }
  .gigante {
    font-family: var(--font-num);
    font-size: 3.4rem;
    font-weight: 500;
    line-height: 1;
    font-variant-numeric: var(--num-variante);
  }
  .gigante.medio {
    font-size: 2.4rem;
  }
  .trio {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    width: 100%;
  }
  .trio > div {
    display: grid;
    gap: 2px;
    justify-items: center;
  }
  .navper {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
</style>
