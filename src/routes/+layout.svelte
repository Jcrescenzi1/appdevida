<script lang="ts">
  import '../app.css';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { supabase } from '$lib/supabase';
  import { auth } from '$lib/sesion.svelte';

  let { children } = $props();

  const pestanas = [
    { href: '/', nombre: 'Inicio' },
    { href: '/entrenamiento', nombre: 'Entreno' },
    { href: '/sueno', nombre: 'Sueño' },
    { href: '/nutricion', nombre: 'Nutrición' }
  ];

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

  // Redirecciones según haya sesión o no
  $effect(() => {
    if (!auth.listo) return;
    const enLogin = page.url.pathname === '/login';
    if (!auth.user && !enLogin) goto('/login');
    if (auth.user && enLogin) goto('/');
  });

  // Primer ingreso: copiar el catálogo base a la cuenta (la función es idempotente)
  let sembradoPara = '';
  $effect(() => {
    const u = auth.user;
    if (u && sembradoPara !== u.id) {
      sembradoPara = u.id;
      sembrarCatalogo();
    }
  });

  async function sembrarCatalogo() {
    const { count } = await supabase.from('musculo').select('*', { count: 'exact', head: true });
    if (count === 0) await supabase.rpc('sembrar_catalogo');
  }

  function esActual(href: string): boolean {
    const ruta = page.url.pathname;
    return href === '/' ? ruta === '/' : ruta.startsWith(href);
  }
</script>

{#if !auth.listo}
  <div class="pagina"><p class="dim">Cargando…</p></div>
{:else if auth.user || page.url.pathname === '/login'}
  {@render children()}
  {#if auth.user}
    <nav class="pestanas">
      {#each pestanas as p}
        <a href={p.href} class:actual={esActual(p.href)}>{p.nombre}</a>
      {/each}
    </nav>
  {/if}
{/if}
