<script lang="ts">
  import Iconos from '$lib/Iconos.svelte';

  let { titulo, icono }: { titulo: string; icono: 'mancuerna' | 'luna' | 'plato' } = $props();
</script>

<header class="cabecera">
  <h1>{titulo}</h1>
  <span class="marca"><Iconos nombre={icono} tam={30} /></span>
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
