<script lang="ts">
  import Iconos from '$lib/Iconos.svelte';

  let { titulo, icono }: { titulo: string; icono: 'casa' | 'mancuerna' | 'luna' | 'plato' } = $props();
</script>

<header class="cabecera">
  <h1>{titulo}</h1>
  <span class="marca"><Iconos nombre={icono} tam={32} relleno /></span>
</header>

<style>
  .cabecera {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .marca {
    color: var(--accent);
    display: grid;
  }
</style>
