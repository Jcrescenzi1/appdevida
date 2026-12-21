<script lang="ts" generics="T extends string | number">
  // Navegación de segundo nivel (y tercero con `compacto`): una barra completa dividida en partes iguales.
  let {
    opciones,
    valor = $bindable(),
    compacto = false
  }: { opciones: { id: T; etiqueta: string; nombre?: string }[]; valor: T; compacto?: boolean } = $props();
</script>

<div class="subnav" class:compacto role="tablist" style="--n: {opciones.length}">
  {#each opciones as o}
    <button role="tab" aria-selected={valor === o.id} aria-label={o.nombre} class:actual={valor === o.id} onclick={() => (valor = o.id)}>
      {o.etiqueta}
    </button>
  {/each}
</div>
