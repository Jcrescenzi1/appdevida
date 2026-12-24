<script lang="ts">
  import { historialDe, marcaCantidad, marcasSerie } from './progresion';
  import { onMount, tick } from 'svelte';
  import { fechaCorta, hoyLocal } from '$lib/fechas';
  import { aNumero, aTexto } from '$lib/numeros';
  import CardioForm from '$lib/CardioForm.svelte';
  import { supabase } from '$lib/supabase';
  import Calendario from '$lib/Calendario.svelte';
  import { cargarMarcas, pendiente as faltaEnSemana, type Marcas } from '$lib/calendario';
  import SelectorEjercicio from '$lib/SelectorEjercicio.svelte';
  import SubNav from '$lib/SubNav.svelte';
  import { APARATOS, type Catalogo, type DiaPlan, type Plan } from '$lib/plan';
  import {
    ajustarCantidad,
    igualarConVacias,
    armarBorrador,
    cargarAnteriores,
    cargarHistorial,
    cargarSesion,
    diaDeFecha,
    guardarBorradorLocal,
    guardarSesion,
    leerBorradorLocal,
    notaAnterior,
    precarga,
    resumen,
    seriesPara,
    type Anteriores,
    type Borrador,
    type EjBorrador,
    type ResumenSesion
  } from '$lib/entreno';

  let { catalogo, plan, irAPlan }: { catalogo: Catalogo; plan: Plan | null; irAPlan?: () => void } = $props();

  let borrador = $state<Borrador | null>(null);
  let anteriores = $state<Anteriores>(new Map());
  let historial = $state<ResumenSesion[]>([]);
  let cuantas = $state(6);
  let abriendo = $state<number | null>(null);
  let diaElegido = $state('');
  let diasAbierto = $state(false);
  let fechaElegida = $state(hoyLocal());
  let marcas = $state<Marcas>(new Map());
  let cardioEditando = $state<number | null>(null);
  let agregando = $state(false);
  let modo = $state<'gimnasio' | 'cardio'>('gimnasio');
  let cambiando = $state<number | null>(null); // índice del ejercicio que se está cambiando
  let previa = $state<{ fecha: string; nota: string } | null>(null);
  let eligiendoAparato = $state<number | null>(null);
  let guardando = $state(false);
  let error = $state('');
  let aviso = $state('');
  let listo = $state(false);

  const dias = $derived(plan?.dias.filter((d) => d.slots.length) ?? []);
  const hoy = hoyLocal();
  const diaSugerido = $derived(plan ? diaDeFecha(plan, fechaElegida) : '');
  // Propuesta: la del día si todavía falta en la semana; si no, la primera pendiente
  const faltan = $derived(plan ? dias.filter((d) => faltaEnSemana(plan, marcas, fechaElegida, d.nombre)) : []);
  const dia = $derived(
    diaElegido || (faltan.find((d) => d.nombre === diaSugerido) ?? faltan[0] ?? dias[0])?.nombre || ''
  );
  // Primero las que faltan
  const opciones = $derived([...faltan, ...dias.filter((d) => !faltan.includes(d))]);
  const delDia = $derived(marcas.get(fechaElegida)?.gym ?? []);
  const tituloFecha = $derived(`${fechaElegida === hoy ? 'Hoy, ' : ''}${fechaCorta(fechaElegida)}`);

  /** Día y mes de la última vez que se hizo esa sesión, hasta la fecha elegida. */
  function ultimaVez(nombre: string): string {
    let ultima = '';
    for (const [f, m] of marcas) if (f <= fechaElegida && f > ultima && m.gym.some((g) => g.dia === nombre)) ultima = f;
    return ultima && `${ultima.slice(8)}/${ultima.slice(5, 7)}`;
  }

  async function refrescar() {
    [historial, marcas] = await Promise.all([cargarHistorial(catalogo, cuantas), cargarMarcas()]);
  }

  // Al cambiar de fecha se vuelve a proponer la sesión
  $effect(() => {
    fechaElegida;
    diaElegido = '';
    diasAbierto = false;
    aviso = '';
  });
  const total = $derived(borrador ? resumen(borrador) : { ejercicios: 0, series: 0, volumen: 0, fueraDelPlan: 0 });

  // Cada bloque es un ejercicio o una superserie (índices consecutivos con el mismo número)
  const bloques = $derived.by(() => {
    const out: number[][] = [];
    (borrador?.ejercicios ?? []).forEach((e, i) => {
      const ultimo = out[out.length - 1];
      if (ultimo && e.superserie && borrador!.ejercicios[ultimo[0]].superserie === e.superserie) ultimo.push(i);
      else out.push([i]);
    });
    return out;
  });
  const juntos = (bloque: number[]) => bloque.length > 1 && bloque.every((i) => borrador!.ejercicios[i].estado !== 'omitido');
  /** El otro ejercicio de la superserie, mientras los dos estén incluidos. */
  function pareja(e: EjBorrador): EjBorrador | undefined {
    if (!e.superserie || e.estado === 'omitido') return undefined;
    return borrador?.ejercicios.find((x) => x !== e && x.superserie === e.superserie && x.estado !== 'omitido');
  }

  // Referencia fija de la cabecera: lo que propone el plan para ese día, tildes o no
  const diaPlan = $derived(dias.find((d) => d.nombre === borrador?.dia));

  const ej = (id: number) => catalogo.ejercicios.find((e) => e.id === id);

  // Acordeón: un solo ejercicio (o superserie) abierto; el resto queda en una fila
  let abierto = $state<EjBorrador | null>(null);
  const pendiente = (e: EjBorrador) => !e.marcado && e.estado !== 'omitido';
  const estaAbierto = (bloque: number[]) => bloque.some((i) => borrador!.ejercicios[i] === abierto);

  /** Abre el siguiente sin hacer después de la posición dada (o el primero que quede) y lo deja a la vista. */
  async function abrirSiguiente(desde: number) {
    const lista = borrador?.ejercicios ?? [];
    abrir(lista.slice(desde + 1).find(pendiente) ?? lista.find(pendiente) ?? null);
    await tick();
    document.querySelector('[data-abierto]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function abrir(e: EjBorrador | null) {
    abierto = e;
    cambiando = null;
    eligiendoAparato = null;
  }

  function tildar(bloque: number[]) {
    const lista = bloque.map((i) => borrador!.ejercicios[i]);
    const hecho = !lista.every((e) => e.marcado);
    const eraElAbierto = estaAbierto(bloque);
    for (const e of lista) e.marcado = hecho;
    if (hecho && eraElAbierto) abrirSiguiente(bloque[bloque.length - 1]);
  }

  function omitir(i: number) {
    const e = borrador!.ejercicios[i];
    e.estado = 'omitido';
    e.marcado = false;
    abrirSiguiente(i);
  }

  /** Músculos principales del día, en orden de aparición (los primeros marcan el énfasis). */
  function musculosDe(d: DiaPlan): string {
    const nombres = new Map(catalogo.musculos.map((m) => [m.id, m.nombre]));
    const vistos: string[] = [];
    for (const s of d.slots) {
      const n = nombres.get(ej(s.ejercicio_id)?.musculo_id ?? -1);
      if (n && !vistos.includes(n)) vistos.push(n);
    }
    return vistos.length > 4 ? `${vistos.slice(0, 4).join(' · ')} · +${vistos.length - 4}` : vistos.join(' · ');
  }
  const esTiempo = (id: number) => ej(id)?.modalidad === 'Tiempo';

  onMount(async () => {
    const guardado = leerBorradorLocal();
    if (guardado) {
      borrador = guardado;
      abrir(guardado.id === undefined ? (borrador.ejercicios.find(pendiente) ?? null) : null);
      anteriores = await cargarAnteriores(guardado.ejercicios.map((e) => e.ejercicio_id));
    }
    await refrescar();
    listo = true;
  });

  // Cada cambio queda guardado en el celular, así no se pierde si se cierra la app
  $effect(() => {
    if (listo) guardarBorradorLocal(borrador);
  });

  // Lo anotado la vez pasada de este mismo día (solo al hacer una sesión nueva)
  $effect(() => {
    const dia = borrador && borrador.id === undefined ? borrador.dia : null;
    const fecha = borrador?.fecha;
    previa = null;
    if (!dia || !fecha) return;
    let vigente = true;
    notaAnterior(dia, fecha).then((n) => {
      if (vigente) previa = n;
    });
    return () => (vigente = false);
  });

  async function empezar() {
    if (!plan) return;
    error = '';
    aviso = '';
    const d = plan.dias.find((x) => x.nombre === dia);
    const ids = (d?.slots ?? []).map((s) => s.ejercicio_id);
    anteriores = await cargarAnteriores(ids);
    borrador = armarBorrador(plan, dia, anteriores, fechaElegida);
    abrir(borrador.ejercicios.find(pendiente) ?? null);
  }

  async function abrirSesion(id: number) {
    if (borrador && !confirm('Tenés una sesión abierta. ¿Descartarla para abrir esta?')) return;
    abriendo = id;
    error = '';
    aviso = '';
    const b = await cargarSesion(id, plan);
    abriendo = null;
    if (!b) {
      error = 'No se pudo abrir esa sesión.';
      return;
    }
    anteriores = await cargarAnteriores(b.ejercicios.map((e) => e.ejercicio_id));
    borrador = b;
    abrir(null);
  }

  function editarCardio(id: number, fecha: string) {
    fechaElegida = fecha;
    modo = 'cardio';
    cardioEditando = id;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function eliminar() {
    if (borrador?.id === undefined || !confirm('¿Eliminar esta sesión con todas sus series? No se puede deshacer.')) return;
    guardando = true;
    error = '';
    const r = await supabase.from('sesion').delete().eq('id', borrador.id);
    guardando = false;
    if (r.error) {
      error = r.error.message;
      return;
    }
    borrador = null;
    cambiando = null;
    aviso = 'Sesión eliminada.';
    await refrescar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function verMas() {
    cuantas += 10;
    historial = await cargarHistorial(catalogo, cuantas);
  }

  function descartar() {
    if (borrador?.id !== undefined) {
      if (!confirm('¿Salir sin guardar los cambios?')) return;
    } else if (borrador && resumen(borrador).series > 0 && !confirm('¿Descartar la sesión? Se pierden las series cargadas.')) return;
    borrador = null;
    cambiando = null;
  }

  async function guardar() {
    if (!borrador) return;
    guardando = true;
    error = '';
    const r = await guardarSesion(borrador);
    guardando = false;
    if (r.error) {
      error = r.error;
      return;
    }
    aviso = borrador.id !== undefined ? 'Cambios guardados.' : 'Sesión guardada.';
    borrador = null;
    await refrescar();
    // el botón de guardar queda abajo: volver arriba para que se vea el aviso
    await tick();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function traerAnteriores(id: number) {
    anteriores = new Map([...anteriores, ...(await cargarAnteriores([id]))]);
  }

  async function sustituir(i: number, nuevoId: number) {
    if (!borrador) return;
    const e = borrador.ejercicios[i];
    const nuevo = ej(nuevoId);
    if (!nuevo) return;
    await traerAnteriores(nuevoId);
    const slot = plan?.dias.flatMap((d) => d.slots).find((s) => s.id === e.slot_id);
    if (e.slot_id === null) e.plan_ejercicio_id = nuevoId; // un ejercicio agregado no tiene plan que respetar
    e.ejercicio_id = nuevoId;
    e.aparato = nuevo.aparato;
    e.estado = nuevoId === e.plan_ejercicio_id ? 'hecho' : 'sustituido';
    e.series = seriesPara(slot?.series ?? e.series.length, slot?.reps ?? 10, 0, historialDe(anteriores, nuevoId, nuevo.aparato, borrador.fecha, borrador.id));
    const otro = pareja(e);
    if (otro) e.series = ajustarCantidad(e.series, otro.series.length);
    cambiando = null;
  }

  async function agregar(nuevoId: number) {
    if (!borrador) return;
    const nuevo = ej(nuevoId);
    if (!nuevo) return;
    await traerAnteriores(nuevoId);
    borrador.ejercicios.push({
      slot_id: null,
      plan_ejercicio_id: nuevoId,
      ejercicio_id: nuevoId,
      aparato: nuevo.aparato,
      estado: 'hecho',
      marcado: true,
      series: seriesPara(3, 10, 0, historialDe(anteriores, nuevoId, nuevo.aparato, borrador.fecha, borrador.id))
    });
    agregando = false;
    abrir(borrador.ejercicios[borrador.ejercicios.length - 1]);
  }

  /**
   * Cambia el aparato. Los números solo se vuelven a precargar en una sesión nueva cuyo ejercicio
   * sigue tal cual se precargó; si ya se tocó, tildó o es una sesión guardada, se respetan.
   */
  function cambiarAparato(i: number, aparato: string) {
    if (!borrador) return;
    const e = borrador.ejercicios[i];
    const b = borrador;
    const armar = (a: string) => precarga(slotDe(e.slot_id), e.ejercicio_id, a, anteriores, b.fecha, b.id);
    const otro = pareja(e);
    const comoPrecargado = (a: string) => (otro ? ajustarCantidad(armar(a), otro.series.length) : armar(a));
    const intacto = b.id === undefined && !e.marcado && JSON.stringify(e.series) === JSON.stringify(comoPrecargado(e.aparato));
    if (intacto) e.series = comoPrecargado(aparato);
    e.aparato = aparato;
    eligiendoAparato = null;
  }

  function quitar(i: number) {
    if (!borrador) return;
    const e = borrador.ejercicios[i];
    if ((e.marcado || borrador.id !== undefined) && !confirm('¿Quitar este ejercicio de la sesión? Se pierden sus series.')) return;
    borrador.ejercicios.splice(i, 1);
    cambiando = null;
    eligiendoAparato = null;
  }

  /** Mueve un bloque entero (ejercicio o superserie). */
  function mover(n: number, delta: number) {
    if (!borrador) return;
    const j = n + delta;
    if (j < 0 || j >= bloques.length) return;
    const orden = bloques.map((b) => b.map((i) => borrador!.ejercicios[i]));
    [orden[n], orden[j]] = [orden[j], orden[n]];
    borrador.ejercicios = orden.flat();
    cambiando = null;
    eligiendoAparato = null;
  }

  /** Con quién se puede unir el bloque n: el ejercicio suelto de abajo o, si no hay, el de arriba. */
  function vecino(n: number): number | null {
    const sirve = (b?: number[]) => b?.length === 1 && borrador!.ejercicios[b[0]].estado !== 'omitido';
    return sirve(bloques[n + 1]) ? n + 1 : sirve(bloques[n - 1]) ? n - 1 : null;
  }

  /** Une dos ejercicios en superserie solo en esta sesión; el plan no cambia. */
  function unir(n: number) {
    const m = vecino(n);
    if (!borrador || m === null) return;
    const [a, b] = [Math.min(n, m), Math.max(n, m)].map((x) => borrador!.ejercicios[bloques[x][0]]);
    const numero = Math.max(0, ...borrador.ejercicios.map((x) => x.superserie ?? 0)) + 1;
    a.superserie = b.superserie = numero;
    igualarConVacias([a, b]);
    cambiando = null;
    eligiendoAparato = null;
  }

  function separar(bloque: number[]) {
    for (const i of bloque) borrador!.ejercicios[i].superserie = null;
    abrir(borrador!.ejercicios[bloque[0]]);
  }

  function agregarSerie(e: EjBorrador) {
    e.series.push({ ...(e.series[e.series.length - 1] ?? { reps: null, carga: null, seg: null, plan_reps: null, plan_carga: null }) });
  }

  function historialEj(e: EjBorrador) {
    return historialDe(anteriores, e.ejercicio_id, e.aparato, borrador!.fecha, borrador!.id);
  }

  /** En una superserie el número es compartido: ámbar si alguno hizo menos series; si no, verde si alguno hizo más. */
  function marcaRonda(lista: EjBorrador[]) {
    const m = lista.map((e) => marcaCantidad(e.series.length, historialEj(e), slotDe(e.slot_id)?.series));
    return m.includes('baja') ? 'baja' : m.includes('sube') ? 'sube' : '';
  }

  function fueraDelPlan(e: { slot_id: number | null; ejercicio_id: number; plan_ejercicio_id: number }) {
    return e.slot_id === null || e.ejercicio_id !== e.plan_ejercicio_id;
  }

  function conCarga(e: { series: { carga: number | null }[] }, n: number, texto: string) {
    e.series[n].carga = aNumero(texto);
  }

  /** Línea de referencia del plan; el peso solo si es el mismo ejercicio y aparato del plan. */
  function textoPlan(slot: { series: number; reps: number; peso_kg: number; aparato: string; ejercicio_id: number }, e: { ejercicio_id: number; aparato: string }) {
    const base = `plan ${slot.series}×${slot.reps}`;
    const mismo = slot.ejercicio_id === e.ejercicio_id && slot.aparato === e.aparato;
    return mismo && slot.peso_kg ? `${base} · ${aTexto(slot.peso_kg)} kg` : base;
  }
  const slotDe = (slotId: number | null) => plan?.dias.flatMap((d) => d.slots).find((s) => s.id === slotId);
  const SIGNO = { '': '', sube: '▲', baja: '▼', pr: 'PR' } as const;
</script>

{#if !borrador}
  <Calendario bind:fecha={fechaElegida} {marcas} {plan} />

  <SubNav
    compacto
    opciones={[
      { id: 'gimnasio', etiqueta: 'Gimnasio' },
      { id: 'cardio', etiqueta: 'Cardio' }
    ]}
    bind:valor={modo}
  />

  {#if modo === 'cardio'}
    <CardioForm fecha={fechaElegida} titulo={tituloFecha} alGuardar={refrescar} bind:editando={cardioEditando} />
  {:else}
  <section class="tarjeta">
    <h2>{tituloFecha}</h2>
    {#if aviso}<p class="pos">{aviso}</p>{/if}
    {#if delDia.length}
      {#each delDia as g}
        <button class="principal" disabled={abriendo !== null} onclick={() => abrirSesion(g.id)}>
          {abriendo === g.id ? 'Abriendo…' : `Editar ${g.dia}`}
        </button>
      {/each}
    {:else if !plan || dias.length === 0}
      <p class="dim">
        Todavía no hay plan. Armalo en <button class="enlace" onclick={() => irAPlan?.()}>Plan</button> y la sesión se llena sola.
      </p>
    {:else}
      {#snippet textoDia(d: DiaPlan)}
        {@const ultima = ultimaVez(d.nombre)}
        <b>{d.nombre}{#if ultima}<small>&nbsp;· Última vez: {ultima}</small>{/if}</b>
        <span>{musculosDe(d)}</span>
      {/snippet}
      <div class="dias-plan">
        {#each dias.filter((d) => d.nombre === dia) as d}
          <button class="diaop activo desplegar" aria-expanded={diasAbierto} onclick={() => (diasAbierto = !diasAbierto)}>
            <span class="flecha" aria-hidden="true">{diasAbierto ? '▴' : '▾'}</span>
            {@render textoDia(d)}
          </button>
        {/each}
        {#if diasAbierto}
          {#each opciones.filter((d) => d.nombre !== dia) as d}
            <button class="diaop" onclick={() => { diaElegido = d.nombre; diasAbierto = false; }}>
              {@render textoDia(d)}
            </button>
          {/each}
        {/if}
      </div>
      <button class="principal" onclick={empezar}>Empezar sesión</button>
    {/if}
  </section>
  {/if}

  {#if historial.length}
    <section class="tarjeta">
      <h2>Últimas sesiones</h2>
      <div class="lista">
        {#each historial as h}
          {#if h.tipo === 'gimnasio'}
            <button class="item fila-hist" disabled={abriendo !== null} onclick={() => abrirSesion(h.id)}>
              <span>{h.dia} <span class="dim">· {fechaCorta(h.fecha)}</span></span>
              <span class="dim num">{abriendo === h.id ? 'abriendo…' : h.cumplimiento !== null ? `${h.cumplimiento}% ›` : '– ›'}</span>
            </button>
          {:else}
            <button class="item fila-hist" onclick={() => editarCardio(h.id, h.fecha)}>
              <span>{h.dia} <span class="dim">· {fechaCorta(h.fecha)}</span></span>
              <span class="dim num">{h.minutos ?? '–'} min ›</span>
            </button>
          {/if}
        {/each}
      </div>
      {#if historial.length >= cuantas}
        <button class="chico" onclick={verMas}>Ver más</button>
      {/if}
    </section>
  {/if}
{:else}
  <header class="cab">
    {#if borrador.id !== undefined}<div class="alerta chico-txt">Editando una sesión guardada</div>{/if}
    <div class="cab-titulo">
      <h2 class="dia">{borrador.dia}</h2>
      <span class="dim num fecha">{fechaCorta(borrador.fecha)}</span>
    </div>
    {#if diaPlan}<div class="dim">{musculosDe(diaPlan)}</div>{/if}
  </header>

  {#if previa}
    <details class="previa" open>
      <summary>Última sesión de {borrador.dia} · {fechaCorta(previa.fecha)}</summary>
      <p>{previa.nota}</p>
    </details>
  {/if}

  {#snippet info(e: EjBorrador, i: number, prefijo: string)}
    {@const slot = slotDe(e.slot_id)}
    <div>
      <button class="titulo nombre" aria-expanded="true" onclick={() => abrir(null)}>{prefijo}{ej(e.ejercicio_id)?.nombre ?? '?'}</button>
      <div class="dim chico-txt">
        <button class="aparato" aria-expanded={eligiendoAparato === i} onclick={() => (eligiendoAparato = eligiendoAparato === i ? null : i)}>{e.aparato} ▾</button>{#if slot} · <span class="plan">{textoPlan(slot, e)}</span>{/if}
        {#if e.slot_id === null} · <span class="alerta">fuera del plan</span>
        {:else if e.estado === 'sustituido'} · <span class="alerta">cambiado</span> (plan: {ej(e.plan_ejercicio_id)?.nombre ?? '?'})
        {/if}
      </div>
    </div>
  {/snippet}

  {#snippet selectores(e: EjBorrador, i: number)}
    {#if eligiendoAparato === i}
      <div class="aparatos">
        {#each APARATOS as a}
          <button class="acc" class:fuerte={a === e.aparato} aria-pressed={a === e.aparato} onclick={() => cambiarAparato(i, a)}>{a}</button>
        {/each}
      </div>
    {/if}
    {#if cambiando === i}
      <SelectorEjercicio {catalogo} musculoInicial={ej(e.ejercicio_id)?.musculo_id ?? null} alElegir={(id) => sustituir(i, id)} />
    {/if}
  {/snippet}

  {#snippet campos(e: EjBorrador, n: number)}
    {@const s = e.series[n]}
    {@const m = marcasSerie(s, n, historialEj(e), e.slot_id !== null)}
    {#if esTiempo(e.ejercicio_id)}
      <div class="dato ancho {m.seg}" data-signo={SIGNO[m.seg]}>
        <input class="u" type="number" inputmode="numeric" min="0" placeholder="seg" bind:value={s.seg} aria-label="Segundos" />
      </div>
    {:else}
      <div class="dato {m.kg}" data-signo={SIGNO[m.kg]}>
        <input
          class="u"
          type="text"
          inputmode="decimal"
          placeholder="kg"
          value={aTexto(s.carga)}
          onchange={(ev) => {
            conCarga(e, n, ev.currentTarget.value);
            ev.currentTarget.value = aTexto(e.series[n].carga);
          }}
          aria-label="Carga en kg"
        />
      </div>
      <div class="dato {m.reps}" data-signo={SIGNO[m.reps]}>
        <input class="u" type="number" inputmode="numeric" min="0" placeholder="reps" bind:value={s.reps} aria-label="Repeticiones" />
      </div>
    {/if}
  {/snippet}

  {#snippet propias(e: EjBorrador, i: number)}
    <button class="acc" onclick={() => (cambiando = cambiando === i ? null : i)}>Cambiar</button>
    {#if e.slot_id === null}
      <button class="acc" onclick={() => quitar(i)}>Quitar</button>
    {:else}
      <button class="acc" onclick={() => omitir(i)}>Omitir</button>
    {/if}
  {/snippet}

  {#snippet flechas(n: number)}
    <span class="orden">
      <button class="acc" disabled={n === 0} onclick={() => mover(n, -1)} aria-label="Subir ejercicio">↑</button>
      <button class="acc" disabled={n === bloques.length - 1} onclick={() => mover(n, 1)} aria-label="Bajar ejercicio">↓</button>
    </span>
  {/snippet}

  {#snippet fila(bloque: number[], n: number)}
    {@const lista = bloque.map((i) => borrador!.ejercicios[i])}
    {@const omitido = lista.every((e) => e.estado === 'omitido')}
    {@const hecho = lista.every((e) => e.marcado)}
    {@const nombres = lista.map((e) => ej(e.ejercicio_id)?.nombre ?? '?').join(' + ')}
    <section class="ej plegado" class:omitido>
      <button class="tilde" class:on={hecho} aria-pressed={hecho} aria-label="Marcar como hecho" disabled={omitido} onclick={() => tildar(bloque)}>
        {#if hecho}✓{/if}
      </button>
      <button class="titulo nombre" aria-expanded="false" onclick={() => abrir(lista[0])}>
        {n + 1}. {lista.length > 1 ? 'Superserie: ' : ''}{nombres}
        {#if omitido}<span class="dim chico-txt">· omitido</span>{/if}
      </button>
      {@render flechas(n)}
    </section>
  {/snippet}

  {#each bloques as bloque, b}
    {#if juntos(bloque) && !estaAbierto(bloque)}
      {@render fila(bloque, b)}
    {:else if juntos(bloque)}
      {@const par = bloque.map((i) => borrador!.ejercicios[i])}
      {@const hechos = par.every((e) => e.marcado)}
      <section class="ej" data-abierto>
        <div class="encab">
          <button class="tilde" class:on={hechos} aria-pressed={hechos} aria-label="Marcar superserie como hecha" onclick={() => tildar(bloque)}>
            {#if hechos}✓{/if}
          </button>
          <button class="titulo nombre" aria-expanded="true" onclick={() => abrir(null)}>{b + 1}. Superserie</button>
        </div>

        {#each bloque as i, k}
          {@const e = borrador.ejercicios[i]}
          <div class="miembro">
            {@render info(e, i, k ? 'B · ' : 'A · ')}
            <div class="acciones">{@render propias(e, i)}</div>
            {@render selectores(e, i)}
          </div>
        {/each}

        <div class="series rondas">
          {#each { length: Math.max(...par.map((e) => e.series.length)) } as _, n}
            <div class="ronda">
              <span class="num dim {marcaRonda(par)}">{n + 1}</span>
              <div class="filas">
                {#each par as e}
                  <div class="par">
                    {#if e.series[n]}{@render campos(e, n)}{/if}
                  </div>
                {/each}
              </div>
              <button class="x" onclick={() => par.forEach((e) => e.series.splice(n, 1))} aria-label="Quitar serie">×</button>
            </div>
          {/each}
        </div>

        <div class="acciones">
          <button class="acc fuerte" onclick={() => par.forEach(agregarSerie)}>+ Serie</button>
          <button class="acc" onclick={() => separar(bloque)}>Separar</button>
          {@render flechas(b)}
        </div>
      </section>
    {:else}
      {#each bloque as i}
        {@const e = borrador.ejercicios[i]}
        {@const slot = slotDe(e.slot_id)}
        {@const cantidad = marcaCantidad(e.series.length, historialEj(e), slot?.series)}
        {#if !estaAbierto([i])}
          {@render fila([i], b)}
        {:else}
        <section class="ej" class:omitido={e.estado === 'omitido'} data-abierto>
          <div class="encab">
            <button class="tilde" class:on={e.marcado} aria-pressed={e.marcado} aria-label="Marcar como hecho" disabled={e.estado === 'omitido'} onclick={() => tildar([i])}>
              {#if e.marcado}✓{/if}
            </button>
            {@render info(e, i, `${b + 1}. `)}
          </div>

          {@render selectores(e, i)}

          {#if e.estado !== 'omitido'}
            <div class="series">
              {#each e.series as _, n}
                <div class="serie" class:uno={esTiempo(e.ejercicio_id)}>
                  <span class="num dim {cantidad}">{n + 1}</span>
                  {@render campos(e, n)}
                  <button class="x" onclick={() => e.series.splice(n, 1)} aria-label="Quitar serie">×</button>
                </div>
              {/each}
            </div>
          {/if}

          <div class="acciones">
            {#if e.estado === 'omitido'}
              <button class="acc" onclick={() => (e.estado = e.ejercicio_id === e.plan_ejercicio_id ? 'hecho' : 'sustituido')}>Volver a incluir</button>
            {:else}
              <button class="acc fuerte" onclick={() => agregarSerie(e)}>+ Serie</button>
              {@render propias(e, i)}
              {#if bloque.length === 1 && vecino(b) !== null}
                <button class="acc" onclick={() => unir(b)}>Unir en superserie</button>
              {/if}
            {/if}
            {@render flechas(b)}
          </div>
        </section>
        {/if}
      {/each}
    {/if}
  {/each}

  <section class="ej">
    {#if agregando}
      <SelectorEjercicio {catalogo} alElegir={agregar} />
    {/if}
    <div class="acciones">
      <button class="acc fuerte" onclick={() => (agregando = !agregando)}>{agregando ? 'Cancelar' : '+ Agregar ejercicio'}</button>
      <button class="acc" onclick={() => { borrador?.ejercicios.forEach((x) => { if (x.estado !== 'omitido') x.marcado = true; }); abrir(null); }}>Marcar todos</button>
    </div>
  </section>

  <section class="ej cierre">
    {#if total.fueraDelPlan}
      <p class="dim chico-txt">{total.fueraDelPlan} {total.fueraDelPlan === 1 ? 'ejercicio fuera' : 'ejercicios fuera'} del plan. Se guarda como lo hiciste.</p>
    {/if}
    <input class="u" type="text" bind:value={borrador.nota} placeholder="Comentarios sobre el entrenamiento" aria-label="Comentarios sobre el entrenamiento" />
    {#if error}<p class="error">{error}</p>{/if}
    <button class="principal" disabled={guardando} onclick={guardar}>
      {guardando ? 'Guardando…' : borrador.id !== undefined ? `Guardar cambios · ${total.series} series` : `Guardar · ${total.series} series`}
    </button>
    <button class="enlace" onclick={descartar}>{borrador.id !== undefined ? 'Salir sin guardar' : 'Descartar'}</button>
    {#if borrador.id !== undefined}
      <button class="enlace error" disabled={guardando} onclick={eliminar}>Eliminar sesión</button>
    {/if}
  </section>
{/if}

<style>
  .enlace.error {
    color: var(--neg);
  }
  .enlace {
    display: inline;
    background: none;
    min-height: 0;
    padding: 0;
    border-radius: 0;
    font: inherit;
    color: var(--accent);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .cab {
    display: grid;
    gap: 4px;
    padding: 4px 0 6px;
  }
  .dia {
    font-size: 2.2rem;
    color: var(--text);
    line-height: 1.05;
  }
  .cab-titulo {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }
  .fecha {
    flex: none;
    font-size: 0.9rem;
  }
  .encab {
    display: flex;
    gap: 12px;
    align-items: flex-start;
  }
  .tilde {
    flex: none;
    width: 30px;
    height: 30px;
    min-height: 30px;
    padding: 0;
    border-radius: 50%;
    background: transparent;
    border: 2px solid var(--chip-on);
    color: var(--on-accent);
    font-size: 1rem;
    line-height: 1;
    margin-top: 2px;
  }
  .tilde.on {
    background: var(--accent);
    border-color: var(--accent);
  }
  .ej {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 16px 0;
    border-top: var(--linea-n2-ancho) solid var(--linea-n2-color);
  }
  /* Sesión (cabecera) contra el primer ejercicio: línea más gruesa que entre ejercicios */
  .cab + .ej {
    border-top: var(--linea-n1-ancho) solid var(--linea-n1-color);
  }
  .dias-plan {
    display: grid;
    gap: 8px;
  }
  .diaop {
    display: block;
    width: 100%;
    text-align: left;
    border-radius: var(--r-control);
    padding: 12px 14px;
    height: auto;
  }
  .diaop b {
    display: block;
    font-weight: 600;
  }
  .diaop small {
    font-size: 0.82rem;
    font-weight: 400;
  }
  .diaop span {
    display: block;
    margin-top: 2px;
    font-size: 0.85rem;
    font-weight: 400;
    color: var(--text-dim);
  }
  .diaop.activo span {
    color: var(--on-accent);
  }
  .desplegar {
    position: relative;
    padding-right: 36px;
  }
  .diaop .flecha {
    position: absolute;
    right: 14px;
    top: 50%;
    transform: translateY(-50%);
    margin: 0;
  }
  .fila-hist {
    width: 100%;
    background: transparent;
    border-radius: 0;
    text-align: left;
    font-weight: 400;
    color: var(--text);
    padding: 10px 0;
    min-height: 0;
  }
  .titulo {
    font-family: var(--font-title);
    font-size: 1.3rem;
    text-transform: var(--titulo-mayus);
    letter-spacing: var(--titulo-espaciado);
  }
  .chico-txt {
    font-size: 0.82rem;
  }
  .nombre {
    display: block;
    flex: 1;
    min-width: 0;
    min-height: 30px;
    padding: 0;
    background: transparent;
    border-radius: 0;
    color: var(--text);
    font-weight: 600;
    text-align: left;
    overflow-wrap: anywhere;
  }
  .plegado {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 0;
  }
  .plegado .nombre {
    font-size: 1.1rem;
  }
  .plegado .tilde {
    margin-top: 0;
  }
  [data-abierto] {
    scroll-margin: 12px 0 90px;
  }
  .aparato {
    min-height: 30px;
    padding: 2px 10px;
    border-radius: 999px;
    font-size: 0.82rem;
    font-weight: 400;
    margin-right: 4px;
  }
  .aparatos {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .previa {
    background: var(--surface);
    border-radius: var(--r-control);
    padding: 10px 14px;
    margin-bottom: 8px;
  }
  .previa summary {
    cursor: pointer;
    color: var(--text-dim);
    font-size: 0.85rem;
  }
  .previa p {
    margin: 6px 0 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  /* con la tarjeta en el medio, el primer ejercicio conserva la línea gruesa */
  .previa + .ej {
    border-top: var(--linea-n1-ancho) solid var(--linea-n1-color);
  }
  .miembro {
    display: grid;
    gap: 8px;
  }
  .rondas {
    gap: 16px;
  }
  .ronda {
    display: grid;
    grid-template-columns: 20px minmax(0, 1fr) 32px;
    gap: 16px;
    align-items: center;
  }
  .filas {
    display: grid;
    gap: 6px;
  }
  .par {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px;
  }
  .dato.ancho {
    grid-column: 1 / -1;
  }
  .serie.uno .dato.ancho {
    grid-column: auto;
  }
  .omitido {
    opacity: 0.55;
  }
  .series {
    display: grid;
    gap: 6px;
  }
  .serie {
    display: grid;
    grid-template-columns: 20px minmax(0, 1fr) minmax(0, 1fr) 32px;
    gap: 16px;
    align-items: end;
  }
  .dato {
    position: relative;
    display: grid;
  }
  .dato .u {
    width: 100%;
  }
  .dato::after {
    content: attr(data-signo);
    position: absolute;
    right: 2px;
    top: 50%;
    transform: translateY(-50%);
    font-size: 0.7rem;
    pointer-events: none;
  }
  .sube,
  .dato.sube .u {
    color: var(--pos);
  }
  .baja,
  .dato.baja .u {
    color: var(--warn);
  }
  .pr,
  .dato.pr .u {
    color: var(--pr);
  }
  .num.sube,
  .num.baja {
    font-weight: 700;
  }
  .num.sube {
    color: var(--pos);
  }
  .num.baja {
    color: var(--warn);
  }
  .dato.sube .u,
  .dato.baja .u,
  .dato.pr .u {
    border-bottom: 2px solid currentColor;
  }
  .plan {
    color: var(--text);
  }
  .serie.uno {
    grid-template-columns: 20px minmax(0, 1fr) 32px;
  }
  .u {
    background: transparent;
    border: 0;
    border-bottom: 1px solid var(--border);
    border-radius: 0;
    padding: 8px 2px;
    min-height: 40px;
    text-align: center;
    font-size: 1.1rem;
  }
  .u:focus {
    outline: none;
    border-bottom-color: var(--accent);
  }
  .x {
    background: transparent;
    border: 0;
    color: var(--text-dim);
    min-height: 40px;
    padding: 0;
    font-size: 1.2rem;
  }
  .acciones {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .orden {
    display: flex;
    gap: 8px;
    margin-left: auto;
  }
  .acc {
    min-height: 38px;
    padding: 6px 14px;
    border: 0;
    border-radius: var(--r-pildora);
    background: var(--surface-2);
    color: var(--text);
    font-size: 0.88rem;
  }
  .acc.fuerte {
    color: var(--accent);
  }
  .cierre {
    gap: 14px;
  }
  .principal {
    width: 100%;
  }
  .enlace {
    background: transparent;
    border: 0;
    color: var(--text-dim);
    font-size: 0.9rem;
    min-height: 34px;
  }
  .alerta {
    color: var(--accent);
  }
</style>
