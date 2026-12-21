<script lang="ts">
  import type { Periodo } from '$lib/sueno-periodos';

  let { items, modo }: { items: Periodo[]; modo: 'p' | 'h' } = $props();

  const W = 320;
  const H = 150;
  const PL = 8;
  const PR = 8;
  const PT = 18;
  const PB = 24;

  const min = $derived(modo === 'p' ? 0 : 4);
  const max = $derived(modo === 'p' ? 100 : 11);
  const valor = (p: Periodo) => (modo === 'p' ? p.puntaje : p.horas);
  const y = (v: number) => PT + (1 - (Math.max(min, Math.min(max, v)) - min) / (max - min)) * (H - PT - PB);
  const paso = $derived((W - PL - PR) / Math.max(1, items.length));
  const x = (i: number) => PL + paso * i + paso / 2;
  const texto = (v: number) => (modo === 'p' ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));

  // Tendencia: recta de mínimos cuadrados sobre los períodos válidos.
  const tendencia = $derived.by(() => {
    const pts = items.flatMap((p, i) => (p.valido && valor(p) !== null ? [{ i, v: valor(p) as number }] : []));
    if (pts.length < 2) return null;
    const n = pts.length;
    const sx = pts.reduce((a, q) => a + q.i, 0);
    const sy = pts.reduce((a, q) => a + q.v, 0);
    const sxy = pts.reduce((a, q) => a + q.i * q.v, 0);
    const sxx = pts.reduce((a, q) => a + q.i * q.i, 0);
    const b = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    const a = (sy - b * sx) / n;
    const i0 = pts[0].i;
    const i1 = pts[n - 1].i;
    return { x0: x(i0), y0: y(a + b * i0), x1: x(i1), y1: y(a + b * i1) };
  });

  const trazo = $derived(
    items
      .flatMap((p, i) => (p.valido && valor(p) !== null ? [`${x(i).toFixed(1)},${y(valor(p) as number).toFixed(1)}`] : []))
      .join(' ')
  );

  const descripcion = $derived(
    (modo === 'p' ? 'Puntaje de sueño: ' : 'Horas dormidas: ') +
      items.map((p) => `${p.etiqueta} ${valor(p) === null ? 'sin datos' : texto(valor(p) as number)}`).join(', ')
  );
</script>

<svg viewBox="0 0 {W} {H}" role="img" aria-label={descripcion}>
  {#each [0, 0.5, 1] as q}
    <line class="guia" x1={PL} x2={W - PR} y1={PT + q * (H - PT - PB)} y2={PT + q * (H - PT - PB)} />
  {/each}
  {#if modo === 'h'}
    <rect class="banda" x={PL} width={W - PL - PR} y={y(9)} height={y(7) - y(9)} />
  {/if}
  {#if tendencia}
    <line class="tendencia" x1={tendencia.x0} y1={tendencia.y0} x2={tendencia.x1} y2={tendencia.y1} />
  {/if}
  {#if modo === 'p' && trazo.includes(' ')}
    <polyline class="linea" points={trazo} />
  {/if}
  {#each items as p, i}
    {@const v = valor(p)}
    {#if v !== null}
      {#if modo === 'p'}
        <circle class="punto" class:gris={!p.valido} cx={x(i)} cy={y(v)} r="4" />
        <text class="valor" class:gris={!p.valido} x={x(i)} y={y(v) - 9} text-anchor="middle">{texto(v)}</text>
      {:else}
        <rect
          class="barra"
          class:gris={!p.valido}
          x={x(i) - Math.min(24, paso * 0.5) / 2}
          y={y(v)}
          width={Math.min(24, paso * 0.5)}
          height={y(min) - y(v)}
          rx="3"
        />
        <text class="valor" class:gris={!p.valido} x={x(i)} y={y(v) - 5} text-anchor="middle">{texto(v)}</text>
      {/if}
    {/if}
    <text class="eje" x={x(i)} y={H - 7} text-anchor="middle">{p.etiqueta}</text>
  {/each}
</svg>

<style>
  svg {
    width: 100%;
    height: auto;
    display: block;
  }
  .guia {
    stroke: var(--linea);
    stroke-width: 1;
  }
  .banda {
    fill: var(--accent);
    opacity: 0.14;
  }
  .tendencia {
    stroke: var(--text-dim);
    stroke-width: 1.5;
    stroke-dasharray: 6 4;
  }
  .linea {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2.2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .punto {
    fill: var(--accent);
    stroke: var(--bg);
    stroke-width: 2;
  }
  .barra {
    fill: var(--accent);
  }
  .punto.gris,
  .barra.gris {
    fill: var(--text-dim);
    opacity: 0.4;
  }
  .valor {
    fill: var(--text);
    font-size: 11px;
    font-family: var(--font-num);
  }
  .valor.gris {
    fill: var(--text-dim);
  }
  .eje {
    fill: var(--text-dim);
    font-size: 9px;
    font-family: var(--font-num);
  }
</style>
