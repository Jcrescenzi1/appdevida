<script lang="ts">
  let { nombre, tam = 18 }: { nombre: 'mancuerna' | 'luna' | 'plato' | 'mas' | 'descarga'; tam?: number } = $props();
</script>

<svg
  class="icono"
  viewBox="0 0 24 24"
  width={tam}
  height={tam}
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if nombre === 'mancuerna'}
    <path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12" />
  {:else if nombre === 'luna'}
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  {:else if nombre === 'mas'}
    <path d="M12 5v14M5 12h14" />
  {:else if nombre === 'descarga'}
    <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
  {:else}
    <circle cx="12" cy="12" r="5" />
    <circle cx="12" cy="12" r="2" />
    <path d="M3 3v5a1.5 1.5 0 0 0 3 0V3M4.5 3v18M21 21V3c-2 1-3.5 4-3.5 8H21" />
  {/if}
</svg>
