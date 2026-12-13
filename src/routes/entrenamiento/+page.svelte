<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';

  let ejercicios = $state<number | null>(null);
  let musculos = $state<{ nombre: string; mev: number | null; mrv: number | null }[]>([]);

  onMount(async () => {
    const [{ count }, { data }] = await Promise.all([
      supabase.from('ejercicio').select('*', { count: 'exact', head: true }).eq('archivado', false),
      supabase.from('musculo').select('nombre, mev, mrv').order('nombre')
    ]);
    ejercicios = count;
    musculos = (data ?? []).map((m) => ({
      nombre: m.nombre,
      mev: m.mev === null ? null : Number(m.mev),
      mrv: m.mrv === null ? null : Number(m.mrv)
    }));
  });
</script>

<main class="pagina">
  <h1>Entrenamiento</h1>

  <section class="tarjeta">
    <h2>Catálogo</h2>
    <div class="grande">{ejercicios ?? '…'}</div>
    <p class="dim">ejercicios activos en tu cuenta.</p>
  </section>

  <section class="tarjeta">
    <h2>Series por semana (MEV – MRV)</h2>
    <div class="lista">
      {#each musculos as m}
        <div class="item">
          <span>{m.nombre}</span>
          <span class="num dim">{m.mev === null ? 'sin rango' : `${m.mev} – ${m.mrv}`}</span>
        </div>
      {/each}
    </div>
  </section>

  <p class="dim">Próximo paso: plan, registro de sesión y cobertura semanal.</p>
</main>
