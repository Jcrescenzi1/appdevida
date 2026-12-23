<script lang="ts">
  import { abreviar, lunesDe, pendiente, sumarDias, type Marcas } from './calendario';
  import { diaDeFecha } from './entreno';
  import { hoyLocal } from './fechas';
  import type { Plan } from './plan';

  let { fecha = $bindable(), marcas, plan }: { fecha: string; marcas: Marcas; plan: Plan | null } = $props();

  const hoy = hoyLocal();
  let mes = $state(fecha.slice(0, 7));
  // si la fecha cambia desde afuera (historial), el calendario va a ese mes
  $effect(() => {
    mes = fecha.slice(0, 7);
  });
  const titulo = $derived.by(() => {
    const [y, m] = mes.split('-').map(Number);
    return `${new Date(y, m - 1, 1).toLocaleDateString('es-AR', { month: 'long' })} ${y}`;
  });
  const celdas = $derived.by(() => {
    const desde = lunesDe(`${mes}-01`);
    const [y, m] = mes.split('-').map(Number);
    const fin = sumarDias(lunesDe(`${mes}-${new Date(y, m, 0).getDate()}`), 6);
    const out: string[] = [];
    for (let f = desde; f <= fin; f = sumarDias(f, 1)) out.push(f);
    return out;
  });

  function correr(n: number) {
    const [y, m] = mes.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    mes = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  /** Sesión planificada que todavía falta, de hoy en adelante. */
  function planificada(f: string): string {
    if (!plan || f < hoy || marcas.get(f)?.gym.length) return '';
    const d = diaDeFecha(plan, f);
    return d && pendiente(plan, marcas, f, d) ? d : '';
  }
</script>

<div class="cal">
  <div class="mes">
    <button class="nav" onclick={() => correr(-1)} aria-label="Mes anterior">‹</button>
    <h2>{titulo}</h2>
    <button class="nav" onclick={() => correr(1)} aria-label="Mes siguiente">›</button>
  </div>
  <div class="grilla">
    {#each ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as l}<span class="letra">{l}</span>{/each}
    {#each celdas as f (f)}
      {@const m = marcas.get(f)}
      {@const p = planificada(f)}
      <button
        class="celda"
        class:fuera={!f.startsWith(mes)}
        class:plan={p}
        class:elegida={f === fecha}
        class:hoy={f === hoy}
        disabled={f > hoy}
        aria-pressed={f === fecha}
        aria-label={[f, ...(m?.gym.map((g) => g.dia) ?? []), m?.cardio ? 'cardio' : '', p ? `planificado ${p}` : ''].filter(Boolean).join(', ')}
        onclick={() => (fecha = f)}
      >
        <span class="n">{Number(f.slice(8))}</span>
        {#each m?.gym ?? [] as g}<span class="hecho">{abreviar(g.dia)}</span>{/each}
        {#if m?.cardio}<span class="hecho">Cardio</span>{/if}
      </button>
    {/each}
  </div>
</div>

<style>
  .cal {
    display: grid;
    gap: 6px;
    margin-bottom: 12px;
  }
  .mes {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .mes h2 {
    margin: 0;
    text-transform: capitalize;
  }
  .nav {
    background: transparent;
    min-width: 44px;
    padding: 0;
    color: var(--text-dim);
    font-size: 1.3rem;
  }
  .grilla {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 3px;
  }
  .letra {
    text-align: center;
    font-size: 0.75rem;
    color: var(--text-dim);
  }
  .celda {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 0;
    min-height: 50px;
    height: auto;
    padding: 2px 0;
    border: 1px solid transparent;
    border-radius: 8px;
    background: transparent;
    color: var(--text);
    line-height: 1.15;
    overflow: hidden;
  }
  .celda:disabled {
    opacity: 1;
    cursor: default;
  }
  .n {
    font-size: 0.9rem;
    font-weight: 600;
  }
  .hecho {
    font-size: 0.62rem;
    white-space: nowrap;
    font-weight: 700;
    color: var(--accent);
  }
  .fuera {
    opacity: 0.35;
  }
  .fuera:disabled {
    opacity: 0.35;
  }
  .plan {
    border-color: var(--chip-on);
  }
  .hoy .n {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .elegida {
    background: var(--accent);
    color: var(--on-accent);
  }
  .elegida .hecho {
    color: var(--on-accent);
  }
</style>
