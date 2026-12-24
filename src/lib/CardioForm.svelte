<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { aFechaLocal } from '$lib/fechas';
  import { aNumero, aTexto } from '$lib/numeros';

  // La fecha la elige el calendario de Sesión; `editando` es la actividad guardada que se está cambiando
  let {
    fecha,
    titulo,
    alGuardar,
    editando = $bindable(null)
  }: { fecha: string; titulo: string; alGuardar: () => void; editando?: number | null } = $props();

  type Tipo = 'recuperacion' | 'deporte';
  type Actividad = { id: number; nombre: string; met: number; estimado: boolean; tipo: Tipo };
  const TIPOS: { id: Tipo; etiqueta: string }[] = [
    { id: 'recuperacion', etiqueta: 'Recuperación activa' },
    { id: 'deporte', etiqueta: 'Deporte' }
  ];
  // Frases de ayuda para el esfuerzo de la sesión entera
  const ESFUERZOS = [
    'Paseo, podrías seguir horas.',
    'Paseo, podrías seguir horas.',
    'Cómodo, charlás sin problema.',
    'Cómodo, charlás sin problema.',
    'Exigente, hablás cortado.',
    'Exigente, hablás cortado.',
    'Muy duro, terminás bien cansado.',
    'Muy duro, terminás bien cansado.',
    'Casi al límite.',
    'Máximo, no dabas un paso más.'
  ];

  // Valores iniciales. Con fuente (Compendium of Physical Activities 2024): fútbol casual, escalada, básquet y tenis;
  // el resto son aproximaciones marcadas como estimadas. kcal = MET × kg × horas.
  const INICIALES: { nombre: string; met: number; estimado: boolean; tipo: Tipo }[] = [
    { nombre: 'Caminata', met: 3.5, estimado: true, tipo: 'recuperacion' },
    { nombre: 'Trote', met: 7, estimado: true, tipo: 'recuperacion' },
    { nombre: 'Bici suave', met: 4, estimado: true, tipo: 'recuperacion' },
    { nombre: 'Fútbol', met: 7, estimado: false, tipo: 'deporte' },
    { nombre: 'Pasadas', met: 10, estimado: true, tipo: 'deporte' },
    { nombre: 'Carrera', met: 9.8, estimado: true, tipo: 'deporte' },
    { nombre: 'HIIT', met: 8, estimado: true, tipo: 'deporte' },
    { nombre: 'Natación', met: 6, estimado: true, tipo: 'deporte' },
    { nombre: 'Ciclismo', met: 7.5, estimado: true, tipo: 'deporte' },
    { nombre: 'Escalada', met: 8, estimado: false, tipo: 'deporte' },
    { nombre: 'Básquet', met: 7.5, estimado: false, tipo: 'deporte' },
    { nombre: 'Tenis', met: 6.8, estimado: false, tipo: 'deporte' },
    { nombre: 'Pádel', met: 6, estimado: true, tipo: 'deporte' }
  ];
  const OTRA = -1;

  let actividades = $state<Actividad[]>([]);
  let elegida = $state<number | null>(null);
  let nombreNueva = $state('');
  let tipoNueva = $state<Tipo>('deporte');
  let esfuerzo = $state<number | null>(null);
  let minutos = $state('');
  let nota = $state('');
  let kgUltimo = $state<number | null>(null);
  let kgFecha = $state<string | null>(null);
  let error = $state('');
  let guardando = $state(false);
  let aviso = $state('');
  let delDia = $state<{ id: number; actividad_id: number | null; duracion_min: number | null }[]>([]);
  // Lo guardado de la actividad en edición: las kcal solo se recalculan si cambia actividad o duración
  let original = $state<{ actividad_id: number | null; duracion_min: number | null; kcal: number | null } | null>(null);

  async function cargarDelDia(f: string) {
    const { data } = await supabase.from('sesion').select('id, actividad_id, duracion_min').eq('fecha', f).eq('tipo', 'cardio').order('id');
    if (f === fecha) delDia = data ?? [];
  }

  function limpiar() {
    original = null;
    minutos = '';
    nota = '';
    nombreNueva = '';
    esfuerzo = null;
    error = '';
  }

  function salir() {
    editando = null;
    limpiar();
  }

  $effect(() => {
    aviso = '';
    cargarDelDia(fecha);
  });

  $effect(() => {
    const id = editando;
    const f = fecha;
    if (id === null) return;
    supabase
      .from('sesion')
      .select('fecha, actividad_id, duracion_min, esfuerzo, nota, kcal')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        if (id !== editando || f !== fecha) return;
        // si se eligió otro día en el calendario, se sale de la edición
        if (!data || data.fecha !== f) return salir();
        original = { actividad_id: data.actividad_id, duracion_min: data.duracion_min, kcal: data.kcal === null ? null : Number(data.kcal) };
        elegida = data.actividad_id;
        minutos = String(data.duracion_min ?? '');
        esfuerzo = data.esfuerzo;
        nota = data.nota ?? '';
        aviso = '';
        error = '';
      });
  });

  async function eliminar() {
    if (editando === null || !confirm('¿Eliminar esta actividad? No se puede deshacer.')) return;
    guardando = true;
    const { error: err } = await supabase.from('sesion').delete().eq('id', editando);
    guardando = false;
    if (err) {
      error = err.message;
      return;
    }
    salir();
    aviso = 'Actividad eliminada.';
    await cargarDelDia(fecha);
    alGuardar();
  }

  // Se pide actualizar el peso cuando el último tiene más de un mes
  const haceUnMes = (() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return aFechaLocal(d);
  })();
  const pesoViejo = $derived(kgFecha !== null && kgFecha < haceUnMes);
  const act = $derived(actividades.find((a) => a.id === elegida));
  const min = $derived(aNumero(minutos));
  const metUsado = $derived(elegida === OTRA ? 4 : (act?.met ?? null));
  const kcal = $derived(
    metUsado !== null && min !== null && kgUltimo !== null ? Math.round(metUsado * kgUltimo * (min / 60)) : null
  );

  async function cargar() {
    let { data } = await supabase.from('tipo_actividad').select('id, nombre, met, estimado, tipo').order('nombre');
    if (!data?.length) {
      await supabase.from('tipo_actividad').insert(INICIALES);
      ({ data } = await supabase.from('tipo_actividad').select('id, nombre, met, estimado, tipo').order('nombre'));
    }
    actividades = (data ?? []).map((a) => ({ ...a, met: Number(a.met) }));
    if (elegida === null) elegida = actividades[0]?.id ?? OTRA;
    const { data: p } = await supabase.from('pesaje').select('kg, fecha').order('fecha', { ascending: false }).limit(1);
    kgUltimo = p?.[0] ? Number(p[0].kg) : null;
    kgFecha = p?.[0]?.fecha ?? null;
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
        .upsert({ nombre, met: 4, estimado: true, tipo: tipoNueva }, { onConflict: 'usuario_id,nombre' })
        .select('id')
        .single();
      if (errA || !data) {
        guardando = false;
        error = errA?.message ?? 'No se pudo crear la actividad.';
        return;
      }
      actividadId = data.id;
    }
    const datos = {
      actividad_id: actividadId,
      duracion_min: Math.round(min),
      esfuerzo,
      kcal: original && original.actividad_id === actividadId && original.duracion_min === Math.round(min) ? original.kcal : kcal,
      nota: nota.trim() || null
    };
    const { error: err } =
      editando !== null
        ? await supabase.from('sesion').update(datos).eq('id', editando)
        : await supabase.from('sesion').insert({ fecha, tipo: 'cardio', ...datos });
    guardando = false;
    if (err) {
      error = err.message;
      return;
    }
    aviso = editando !== null ? 'Cambios guardados.' : 'Actividad guardada.';
    salir();
    await cargar();
    await cargarDelDia(fecha);
    alGuardar();
  }
</script>

{#snippet duracion()}
  <label>
    Min
    <input inputmode="numeric" placeholder="60" aria-label="Duración en minutos" bind:value={minutos} required />
  </label>
{/snippet}

<form class="tarjeta" onsubmit={guardar}>
  <h2>Cardio · {titulo}</h2>
  {#if aviso}<p class="pos">{aviso}</p>{/if}
  {#if editando !== null}
    <p class="alerta chica">Editando una actividad guardada</p>
  {:else}
    {#each delDia as s}
      <button type="button" class="guardada" onclick={() => (editando = s.id)}>
        Editar {actividades.find((a) => a.id === s.actividad_id)?.nombre ?? 'Cardio'} · {s.duracion_min ?? '–'} min
      </button>
    {/each}
  {/if}
  <div class="fila" class:tres={elegida === OTRA}>
    <label>
      Actividad
      <select bind:value={elegida}>
        {#each TIPOS as t}
          <optgroup label={t.etiqueta}>
            {#each actividades.filter((a) => a.tipo === t.id) as a}
              <option value={a.id}>{a.nombre}</option>
            {/each}
          </optgroup>
        {/each}
        <option value={OTRA}>Otra…</option>
      </select>
    </label>
    {#if elegida === OTRA}
      <label>
        Nombre
        <input type="text" placeholder="Pádel…" bind:value={nombreNueva} />
      </label>
    {/if}
    {@render duracion()}
  </div>
  {#if elegida === OTRA}
    <div class="tipos" role="group" aria-label="Tipo de actividad">
      {#each TIPOS as t}
        <button type="button" class="opcion" class:on={tipoNueva === t.id} aria-pressed={tipoNueva === t.id} onclick={() => (tipoNueva = t.id)}>{t.etiqueta}</button>
      {/each}
    </div>
  {:else if act}
    <p class="dim chica tipo">{TIPOS.find((t) => t.id === act.tipo)?.etiqueta}</p>
  {/if}
  <div class="esfuerzo">
    <span class="dim chica">Esfuerzo (opcional){esfuerzo !== null ? ' · tocá de nuevo para quitar' : ''}</span>
    <div class="escala" role="group" aria-label="Esfuerzo del 1 al 10">
      {#each ESFUERZOS as _, i}
        <button type="button" class="opcion num" class:on={esfuerzo === i + 1} aria-pressed={esfuerzo === i + 1} onclick={() => (esfuerzo = esfuerzo === i + 1 ? null : i + 1)}>{i + 1}</button>
      {/each}
    </div>
    {#if esfuerzo !== null}<p><b>{esfuerzo}</b> · {ESFUERZOS[esfuerzo - 1]}</p>{/if}
  </div>
  <label>
    Nota (opcional)
    <input type="text" bind:value={nota} placeholder="Distancia, cómo te sentiste, etc." />
  </label>
  {#if kcal !== null}
    <p class="dim chica">
      ≈ {kcal} kcal (estimación: {aTexto(metUsado)} MET × {aTexto(kgUltimo)} kg × horas{act?.estimado || elegida === OTRA ? '; MET aproximado' : ''}).
    </p>
  {/if}
  {#if kgUltimo === null}
    <p class="dim chica">Cargá tu peso en Nutrición → Cuerpo para estimar las kcal.</p>
  {:else if pesoViejo}
    <p class="dim chica">Actualizá tu peso en Nutrición → Cuerpo para calcular tus kcal.</p>
  {/if}
  {#if error}<p class="error">{error}</p>{/if}
  <button class="principal" disabled={guardando}>{guardando ? 'Guardando…' : editando !== null ? 'Guardar cambios' : 'Guardar actividad'}</button>
  {#if editando !== null}
    <button type="button" class="suelto" onclick={salir}>Salir sin guardar</button>
    <button type="button" class="suelto error" disabled={guardando} onclick={eliminar}>Eliminar actividad</button>
  {/if}
</form>

<style>
  .guardada {
    width: 100%;
    background: var(--surface);
    color: var(--text);
  }
  .suelto {
    background: none;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .suelto:not(.error) {
    color: var(--accent);
  }
  .tipo {
    margin: -6px 0 0;
  }
  .tipos {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .esfuerzo {
    display: grid;
    gap: 8px;
  }
  .esfuerzo p {
    margin: 0;
  }
  .escala {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 6px;
  }
  .opcion {
    background: var(--surface);
    color: var(--text);
    border-radius: 10px;
    min-height: 44px;
    padding: 0 6px;
  }
  .opcion.on {
    background: var(--accent);
    color: var(--on-accent);
  }
  .fila {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 12px;
    align-items: end;
  }
  .fila.tres {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }
  /* en tres columnas la fecha queda justa en celulares angostos */
  .fila.tres input,
  .fila.tres select {
    padding-inline: 0;
    font-size: 0.85rem;
  }
  .fila input,
  .fila select {
    width: 100%;
    min-width: 0;
  }
</style>
