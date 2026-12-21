<script lang="ts">
  import type { Catalogo } from '$lib/plan';

  let {
    catalogo,
    musculoInicial = null,
    alElegir
  }: { catalogo: Catalogo; musculoInicial?: number | null; alElegir: (id: number) => void } = $props();

  // svelte-ignore state_referenced_locally
  let musculo = $state<number | null>(musculoInicial);
  // svelte-ignore state_referenced_locally
  let eligiendo = $state(musculoInicial === null);

  const musculos = $derived(
    catalogo.musculos
      .filter((m) => catalogo.ejercicios.some((e) => !e.archivado && e.musculo_id === m.id))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  );
  const actual = $derived(musculos.find((m) => m.id === musculo));

  const grupos = $derived.by(() => {
    const delMusculo = catalogo.ejercicios
      .filter((e) => !e.archivado && e.musculo_id === musculo)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    return [
      { titulo: 'Compuestos', items: delMusculo.filter((e) => e.tipo === 'Compuesto') },
      { titulo: 'Aislados', items: delMusculo.filter((e) => e.tipo !== 'Compuesto') }
    ].filter((g) => g.items.length);
  });

  function elegirMusculo(id: number) {
    musculo = id;
    eligiendo = false;
  }
</script>

<div class="selector">
  <div class="dim chica">Músculo</div>
  {#if eligiendo || !actual}
    <div class="chips">
      {#each musculos as m}
        <button class="chip" class:activo={m.id === musculo} onclick={() => elegirMusculo(m.id)}>{m.nombre}</button>
      {/each}
    </div>
  {:else}
    <button class="elegido" onclick={() => (eligiendo = true)}>
      <span>{actual.nombre}</span>
      <span class="dim">Cambiar ▾</span>
    </button>
    {#each grupos as g}
      <div class="sec">{g.titulo}</div>
      {#each g.items as it}
        <button class="op" onclick={() => alElegir(it.id)}>
          <span>{it.nombre}</span>
          <span class="dim chica">{it.aparato}</span>
        </button>
      {/each}
    {/each}
  {/if}
</div>

<style>
  .selector {
    display: grid;
    gap: 8px;
    background: var(--surface);
    border: 1px solid var(--linea);
    border-radius: var(--r-control);
    padding: 12px;
  }
  .chica {
    font-size: 0.78rem;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .chip {
    min-height: 36px;
    padding: 6px 12px;
    font-size: 0.85rem;
  }
  .elegido {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-radius: var(--r-control);
    min-height: 44px;
  }
  .sec {
    font-size: 0.72rem;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: var(--text-dim);
    margin-top: 6px;
  }
  .op {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
    text-align: left;
    background: none;
    border-radius: 0;
    border-bottom: 1px solid var(--linea);
    padding: 8px 0;
    min-height: 44px;
    font-weight: 400;
  }
</style>
