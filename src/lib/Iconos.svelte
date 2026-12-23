<script lang="ts">
  // relleno: versión maciza de los íconos de la navegación inferior
  let {
    nombre,
    tam = 18,
    relleno = false
  }: { nombre: 'casa' | 'mancuerna' | 'luna' | 'plato' | 'mas' | 'descarga'; tam?: number; relleno?: boolean } = $props();
</script>

<svg
  class="icono"
  viewBox="0 0 24 24"
  width={tam}
  height={tam}
  fill={relleno ? 'currentColor' : 'none'}
  stroke={relleno ? 'none' : 'currentColor'}
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if relleno && nombre === 'casa'}
    <path d="M12 2.500 2 11.500h2.500V21a1 1 0 0 0 1 1H10v-6.500h4V22h4.500a1 1 0 0 0 1-1v-9.500H22z" />
  {:else if relleno && nombre === 'mancuerna'}
    <rect x="1" y="9" width="3" height="6" rx="1" />
    <rect x="4.500" y="5.500" width="4" height="13" rx="1.500" />
    <rect x="8" y="10.500" width="8" height="3" />
    <rect x="15.500" y="5.500" width="4" height="13" rx="1.500" />
    <rect x="20" y="9" width="3" height="6" rx="1" />
  {:else if relleno && nombre === 'plato'}
    <path d="M4 2h1.500v6h1V2H8v6h1V2h1.500v7a3 3 0 0 1-2 2.800V21a1.250 1.250 0 0 1-2.500 0v-9.200A3 3 0 0 1 4 9zM20 2v19a1.250 1.250 0 0 1-2.500 0v-6H15V9c0-4 2-7 5-7z" />
  {:else if nombre === 'casa'}
    <path d="M3 11l9-8 9 8M5 9.500V21h14V9.500M10 21v-6h4v6" />
  {:else if nombre === 'mancuerna'}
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
