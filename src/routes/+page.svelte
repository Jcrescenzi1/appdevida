<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { haceDias, hoyLocal, fechaCorta } from '$lib/fechas';
  import { cargarPlan } from '$lib/plan';
  import {
    agruparNoches,
    calcularDias,
    promedioMovil,
    media,
    type DiaPuntaje,
    type Reg,
    type Sesiones
  } from '$lib/puntaje';

  const DIAS = 30; // días que se muestran
  const EXTRA = 7; // días previos, solo para calcular el promedio móvil del primer tramo

  let pctSueno = $state<number | null>(null);
  let pctDieta = $state<number | null>(null);
  let ultimoPeso = $state<number | null>(null);
  let dias = $state<DiaPuntaje[]>([]);
  let cargado = $state(false);

  const color = (p: number | null) => (p === null ? 'dim' : p >= 80 ? 'pos' : p >= 60 ? 'warn' : 'neg');

  const movil = $derived(promedioMovil(dias));
  const hoy = $derived(dias.length ? dias[dias.length - 1] : null);
  const ult7 = $derived(media(dias.slice(-7).map((d) => d.total)));
  const prev7 = $derived(media(dias.slice(-14, -7).map((d) => d.total)));
  const delta = $derived(ult7 !== null && prev7 !== null ? Math.round(ult7 - prev7) : null);

  // Gráfico
  const W = 320;
  const H = 140;
  const PL = 26;
  const PR = 6;
  const PT = 8;
  const PB = 20;
  const visibles = $derived(dias.slice(-DIAS));
  const mv = $derived(movil.slice(-DIAS));
  const x = (i: number) => PL + (i / Math.max(1, DIAS - 1)) * (W - PL - PR);
  const y = (v: number) => PT + (1 - v / 100) * (H - PT - PB);
  const trazo = $derived.by(() => {
    let d = '';
    let pen = false;
    mv.forEach((v, i) => {
      if (v === null) pen = false;
      else {
        d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `;
        pen = true;
      }
    });
    return d;
  });

  onMount(async () => {
    const desde = haceDias(DIAS - 1 + EXTRA);
    const [{ data: sueno }, { data: dieta }, { data: peso }, { data: cfg }, { data: ses }, plan] = await Promise.all([
      supabase.from('sueno_registro').select('fecha_despertar, acostarse, levantarse, es_siesta').gte('fecha_despertar', desde),
      supabase.from('dieta_dia').select('estado').gte('fecha', haceDias(29)),
      supabase.from('pesaje').select('kg').order('fecha', { ascending: false }).limit(1),
      supabase.from('config').select('meta_sueno_horas, meta_sueno_acostarse').maybeSingle(),
      supabase.from('sesion').select('fecha, tipo').gte('fecha', desde),
      cargarPlan()
    ]);

    const metaMin = cfg ? Number(cfg.meta_sueno_horas) * 60 : 480;
    const metaAco = cfg?.meta_sueno_acostarse?.slice(0, 5) ?? '';

    const noches = agruparNoches((sueno ?? []) as Reg[]);
    const sesiones = new Map<string, Sesiones>();
    for (const s of ses ?? []) {
      const g = sesiones.get(s.fecha) ?? { gim: false, cardio: false };
      if (s.tipo === 'cardio') g.cardio = true;
      else g.gim = true;
      sesiones.set(s.fecha, g);
    }
    const fechas = Array.from({ length: DIAS + EXTRA }, (_, i) => haceDias(DIAS + EXTRA - 1 - i));
    dias = calcularDias({ fechas, noches, sesiones, metaMin, metaAco, plan, hoy: hoyLocal() });

    // Noches en meta (30 días), sin siestas y con noches cortadas sumadas
    const ult30 = [...noches.entries()].filter(([f]) => f >= haceDias(29));
    if (ult30.length) pctSueno = Math.round((ult30.filter(([, n]) => n.min >= metaMin).length / ult30.length) * 100);
    if (dieta?.length) {
      const puntos = dieta.reduce((s, d) => s + (d.estado === 'si' ? 1 : d.estado === 'parcial' ? 0.5 : 0), 0);
      pctDieta = Math.round((puntos / dieta.length) * 100);
    }
    if (peso?.length) ultimoPeso = Number(peso[0].kg);
    cargado = true;
  });
</script>

<main class="pagina">
  <h1>Inicio</h1>

  <section class="tarjeta resumen">
    <h2>Puntaje de hoy</h2>
    <div class="fila">
      <span class="puntaje {color(hoy?.total ?? null)}">{hoy?.total ?? '—'}</span>
      <div class="desglose num">
        <div><span class="dim">Sueño</span> {hoy?.sueno ?? '—'}</div>
        <div><span class="dim">Entrenamiento</span> {hoy?.entreno ?? '—'}</div>
      </div>
    </div>
    {#if cargado && hoy?.total === null}
      <p class="dim chica">Todavía no hay datos de hoy.</p>
    {/if}
    <div class="fila">
      <span class="dim">Promedio 7 días</span>
      <span class="num">
        {ult7 === null ? '—' : Math.round(ult7)}
        {#if delta !== null}
          <span class={delta > 1 ? 'pos' : delta < -1 ? 'neg' : 'dim'}>
            · {delta > 1 ? `+${delta}` : delta < -1 ? `${delta}` : 'estable'} vs semana anterior
          </span>
        {/if}
      </span>
    </div>
  </section>

  <section class="tarjeta">
    <h2>Evolución · {DIAS} días</h2>
    <svg viewBox="0 0 {W} {H}" role="img" aria-label="Puntaje diario y promedio móvil de 7 días">
      {#each [0, 60, 80, 100] as v}
        <line class="guia {v === 60 || v === 80 ? 'umbral' : ''}" x1={PL} x2={W - PR} y1={y(v)} y2={y(v)} />
        <text class="eje" x={PL - 4} y={y(v) + 3} text-anchor="end">{v}</text>
      {/each}
      {#each visibles as d, i}
        {#if d.total !== null}<circle class="punto" cx={x(i)} cy={y(d.total)} r="2.4" />{/if}
      {/each}
      <path class="media" d={trazo} />
      {#if visibles.length}
        <text class="eje" x={PL} y={H - 4}>{fechaCorta(visibles[0].fecha)}</text>
        <text class="eje" x={W - PR} y={H - 4} text-anchor="end">{fechaCorta(visibles[visibles.length - 1].fecha)}</text>
      {/if}
    </svg>
    <p class="dim chica">Puntos: puntaje diario. Línea: promedio de 7 días. Hoy cuenta sueño y entrenamiento 50/50; la dieta todavía no.</p>
  </section>

  <section class="tarjeta">
    <h2>Últimos 30 días</h2>
    <div class="fila">
      <span>Sueño (noches en meta)</span>
      <span class="grande {color(pctSueno)}">{pctSueno === null ? '—' : `${pctSueno}%`}</span>
    </div>
    <div class="fila">
      <span>Dieta</span>
      <span class="grande {color(pctDieta)}">{pctDieta === null ? '—' : `${pctDieta}%`}</span>
    </div>
  </section>

  <section class="tarjeta">
    <h2>Último peso</h2>
    <div class="grande">{ultimoPeso === null ? '—' : `${ultimoPeso.toFixed(1).replace('.', ',')} kg`}</div>
  </section>
</main>

<style>
  .puntaje {
    font-family: var(--font-num);
    font-size: 3.4rem;
    font-weight: 500;
    line-height: 1;
    font-variant-numeric: var(--num-variante);
  }
  .desglose {
    display: grid;
    gap: 4px;
    text-align: right;
  }
  svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .guia {
    stroke: var(--linea);
    stroke-width: 1;
  }
  .guia.umbral {
    stroke: var(--border);
    stroke-dasharray: 3 3;
  }
  .eje {
    fill: var(--text-dim);
    font-size: 9px;
    font-family: var(--font-num);
  }
  .punto {
    fill: var(--text-dim);
    opacity: 0.8;
  }
  .media {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
</style>
