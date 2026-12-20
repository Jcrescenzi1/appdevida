<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { hoyLocal } from '$lib/fechas';
  import { aNumero, aTexto } from '$lib/numeros';

  let { alGuardar }: { alGuardar: () => void } = $props();

  type Actividad = { id: number; nombre: string; met: number; estimado: boolean };

  // Valores iniciales. Solo fútbol tiene fuente verificada (Compendium of Physical Activities 2024, fútbol casual 7,0);
  // el resto son aproximaciones marcadas como estimadas. kcal = MET × kg × horas.
  const INICIALES: { nombre: string; met: number; estimado: boolean }[] = [
    { nombre: 'Fútbol', met: 7, estimado: false },
    { nombre: 'Correr', met: 9.8, estimado: true },
    { nombre: 'Caminata', met: 3.5, estimado: true },
    { nombre: 'Natación', met: 6, estimado: true },
    { nombre: 'Ciclismo', met: 7.5, estimado: true }
  ];
  const OTRA = -1;

  let actividades = $state<Actividad[]>([]);
  let fecha = $state(hoyLocal());
  let elegida = $state<number | null>(null);
  let nombreNueva = $state('');
  let minutos = $state('');
  let nota = $state('');
  let kgUltimo = $state<number | null>(null);
  let error = $state('');
  let guardando = $state(false);
  let aviso = $state('');

  const act = $derived(actividades.find((a) => a.id === elegida));
  const min = $derived(aNumero(minutos));
  const metUsado = $derived(elegida === OTRA ? 4 : (act?.met ?? null));
  const kcal = $derived(
    metUsado !== null && min !== null && kgUltimo !== null ? Math.round(metUsado * kgUltimo * (min / 60)) : null
  );

  async function cargar() {
    let { data } = await supabase.from('tipo_actividad').select('id, nombre, met, estimado').order('nombre');
    if (!data?.length) {
      await supabase.from('tipo_actividad').insert(INICIALES);
      ({ data } = await supabase.from('tipo_actividad').select('id, nombre, met, estimado').order('nombre'));
    }
    actividades = (data ?? []).map((a) => ({ ...a, met: Number(a.met) }));
    if (elegida === null) elegida = actividades[0]?.id ?? OTRA;
    const { data: p } = await supabase.from('pesaje').select('kg').order('fecha', { ascending: false }).limit(1);
    kgUltimo = p?.[0] ? Number(p[0].kg) : null;
  }

  onMount(cargar);

  async function guardar(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    aviso = '';
    if (min === null || min <= 0 || min > 600) {
      error = 'Poné la duración en minutos.';
      return;
    }
    guardando = true;
    let actividadId = elegida;
    if (elegida === OTRA) {
      const nombre = nombreNueva.trim();
      if (!nombre) {
        guardando = false;
        error = 'Poné el nombre de la actividad.';
        return;
      }
      const { data, error: errA } = await supabase
        .from('tipo_actividad')
        .upsert({ nombre, met: 4, estimado: true }, { onConflict: 'usuario_id,nombre' })
        .select('id')
        .single();
      if (errA || !data) {
        guardando = false;
        error = errA?.message ?? 'No se pudo crear la actividad.';
        return;
      }
      actividadId = data.id;
    }
    const { error: err } = await supabase.from('sesion').insert({
      fecha,
      tipo: 'cardio',
      actividad_id: actividadId,
      duracion_min: Math.round(min),
      kcal,
      nota: nota.trim() || null
    });
    guardando = false;
    if (err) {
      error = err.message;
      return;
    }
    minutos = '';
    nota = '';
    nombreNueva = '';
    aviso = 'Actividad guardada.';
    await cargar();
    alGuardar();
  }
</script>

<form class="tarjeta" onsubmit={guardar}>
  <h2>Cardio</h2>
  {#if aviso}<p class="pos">{aviso}</p>{/if}
  <label>
    Fecha
    <input type="date" max={hoyLocal()} bind:value={fecha} required />
  </label>
  <label>
    Actividad
    <select bind:value={elegida}>
      {#each actividades as a}
        <option value={a.id}>{a.nombre}</option>
      {/each}
      <option value={OTRA}>Otra…</option>
    </select>
  </label>
  {#if elegida === OTRA}
    <label>
      Nombre de la actividad
      <input type="text" placeholder="Pádel, tenis, remo…" bind:value={nombreNueva} />
    </label>
  {/if}
  <label>
    Duración (min)
    <input inputmode="numeric" placeholder="60" bind:value={minutos} required />
  </label>
  <label>
    Nota (opcional)
    <input type="text" bind:value={nota} placeholder="Distancia, cómo te sentiste, etc." />
  </label>
  {#if kcal !== null}
    <p class="dim chica">
      ≈ {kcal} kcal (estimación: {aTexto(metUsado)} MET × {aTexto(kgUltimo)} kg × horas{act?.estimado || elegida === OTRA ? '; MET aproximado' : ''}).
    </p>
  {:else if kgUltimo === null}
    <p class="dim chica">Cargá tu peso en Nutrición → Cuerpo para estimar las kcal.</p>
  {/if}
  {#if error}<p class="error">{error}</p>{/if}
  <button class="principal" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar actividad'}</button>
</form>
