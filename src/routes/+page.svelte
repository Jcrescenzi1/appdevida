<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { haceDias, minutosEntre } from '$lib/fechas';

  let pctSueno = $state<number | null>(null);
  let pctDieta = $state<number | null>(null);
  let ultimoPeso = $state<number | null>(null);

  const color = (p: number | null) => (p === null ? 'dim' : p >= 80 ? 'pos' : p >= 60 ? 'warn' : 'neg');

  onMount(async () => {
    const desde = haceDias(29);
    const [{ data: sueno }, { data: dieta }, { data: peso }, { data: cfg }] = await Promise.all([
      supabase.from('sueno_registro').select('acostarse, levantarse').gte('fecha_despertar', desde),
      supabase.from('dieta_dia').select('estado').gte('fecha', desde),
      supabase.from('pesaje').select('kg').order('fecha', { ascending: false }).limit(1),
      supabase.from('config').select('meta_sueno_horas').maybeSingle()
    ]);

    const meta = cfg ? Number(cfg.meta_sueno_horas) * 60 : 480;
    if (sueno?.length) {
      const enMeta = sueno.filter((s) => minutosEntre(s.acostarse, s.levantarse) >= meta).length;
      pctSueno = Math.round((enMeta / sueno.length) * 100);
    }
    if (dieta?.length) {
      const puntos = dieta.reduce((s, d) => s + (d.estado === 'si' ? 1 : d.estado === 'parcial' ? 0.5 : 0), 0);
      pctDieta = Math.round((puntos / dieta.length) * 100);
    }
    if (peso?.length) ultimoPeso = Number(peso[0].kg);
  });
</script>

<main class="pagina">
  <h1>Inicio</h1>

  <section class="tarjeta">
    <h2>Últimos 30 días</h2>
    <div class="fila">
      <span>Sueño (noches en meta)</span>
      <span class="grande {color(pctSueno)}">{pctSueno === null ? '—' : `${pctSueno}%`}</span>
    </div>
    <div class="fila">
      <span>Dieta</span>
      <span class="grande {color(pctDieta)}">{pctDieta === null ? '—' : `${pctDieta}%`}</span>
    </div>
    <div class="fila">
      <span>Entrenamiento</span>
      <span class="grande dim">pronto</span>
    </div>
  </section>

  <section class="tarjeta">
    <h2>Último peso</h2>
    <div class="grande">{ultimoPeso === null ? '—' : `${ultimoPeso.toFixed(1).replace('.', ',')} kg`}</div>
  </section>

  <p class="dim">El índice global se arma cuando esté el módulo de entrenamiento.</p>
</main>
