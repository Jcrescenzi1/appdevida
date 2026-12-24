<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { supabase } from '$lib/supabase';
  import { auth } from '$lib/sesion.svelte';
  import { NOMBRE_APP } from '$lib/marca';
  import Iconos from '$lib/Iconos.svelte';

  let { children } = $props();

  const pestanas = [
    { href: '/', nombre: 'Inicio', icono: 'casa' },
    { href: '/entrenamiento', nombre: 'Entreno', icono: 'mancuerna' },
    { href: '/sueno', nombre: 'Sueño', icono: 'luna' },
    { href: '/nutricion', nombre: 'Nutrición', icono: 'plato' }
  ] as const;

  onMount(() => {
    supabase.auth.getSession().then(({ data }) => {
      auth.user = data.session?.user ?? null;
      auth.listo = true;
    });
    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => {
      auth.user = sesion?.user ?? null;
    });
    return () => data.subscription.unsubscribe();
  });

  // La app arrancó: se saca la pantalla de arranque de app.html
  $effect(() => {
    if (!auth.listo) return;
    document.getElementById('arranque')?.remove();
    try {
      sessionStorage.removeItem('arranque-reintento');
    } catch {}
  });

  // Redirecciones según haya sesión o no
  $effect(() => {
    if (!auth.listo) return;
    const enLogin = page.url.pathname === '/login';
    if (page.url.pathname === '/nueva-clave') return;
    if (!auth.user && !enLogin) goto('/login');
    if (auth.user && enLogin) goto('/');
  });

  // Al ingresar: poner al día el catálogo de la cuenta con la versión vigente (si ya está al día, no hace nada)
  let sembradoPara = '';
  $effect(() => {
    const u = auth.user;
    if (u && sembradoPara !== u.id) {
      sembradoPara = u.id;
      sembrarCatalogo();
    }
  });

  async function sembrarCatalogo() {
    await supabase.rpc('sembrar_catalogo');
  }

  function esActual(href: string): boolean {
    const ruta = page.url.pathname;
    return href === '/' ? ruta === '/' : ruta.startsWith(href);
  }
</script>

<svelte:head>
  <title>{NOMBRE_APP}</title>
</svelte:head>

{#if !auth.listo}
  <div class="pagina"><p class="dim">Cargando…</p></div>
{:else if auth.user || page.url.pathname === '/login' || page.url.pathname === '/nueva-clave'}
  {@render children()}
  {#if auth.user}
    <nav class="pestanas">
      {#each pestanas as p}
        <a href={p.href} class:actual={esActual(p.href)} aria-label={p.nombre}>
          <Iconos nombre={p.icono} tam={30} relleno />
        </a>
      {/each}
    </nav>
  {/if}
{/if}
