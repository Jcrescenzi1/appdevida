<script lang="ts">
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { aFechaLocal, hoyLocal } from '$lib/fechas';
  import { aTexto } from '$lib/numeros';
  import { semaforo, type Catalogo } from '$lib/plan';

  let { catalogo }: { catalogo: Catalogo } = $props();

  /** Lunes de la semana de una fecha AAAA-MM-DD. */
  function lunesDe(f: string): string {
    const [y, m, d] = f.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
    return aFechaLocal(dt);
  }
  function sumarDias(f: string, n: number): string {
    const [y, m, d] = f.split('-').map(Number);
    return aFechaLocal(new Date(y, m - 1, d + n));
  }

  let lunes = $state(lunesDe(hoyLocal()));
  let cargando = $state(true);
  let sesiones = $state(0);
  let porMusculo = $state(new Map<number, number>());

  const domingo = $derived(sumarDias(lunes, 6));
  const esActual = $derived(lunes === lunesDe(hoyLocal()));

  async function cargar() {
    cargando = true;
    const { data: ses } = await supabase
      .from('sesion')
      .select('id')
      .eq('tipo', 'gimnasio')
      .gte('fecha', lunes)
      .lte('fecha', domingo);
    sesiones = ses?.length ?? 0;
    const total = new Map<number, number>();
    if (ses?.length) {
      const { data: ejs } = await supabase
        .from('sesion_ejercicio')
        .select('id, ejercicio_id')
        .in('sesion_id', ses.map((s) => s.id))
        .neq('estado', 'omitido');
      const seIds = (ejs ?? []).map((e) => e.id);
      const { data: series } = seIds.length
        ? await supabase.from('serie').select('sesion_ejercicio_id').in('sesion_ejercicio_id', seIds).limit(5000)
        : { data: [] as { sesion_ejercicio_id: number }[] };
      const porSe = new Map<number, number>();
      for (const s of series ?? []) porSe.set(s.sesion_ejercicio_id, (porSe.get(s.sesion_ejercicio_id) ?? 0) + 1);
      const ej = new Map(catalogo.ejercicios.map((e) => [e.id, e]));
      const sumar = (id: number, v: number) => total.set(id, (total.get(id) ?? 0) + v);
      for (const e of ejs ?? []) {
        const n = porSe.get(e.id) ?? 0;
        const base = ej.get(e.ejercicio_id);
        if (!n || !base) continue;
        sumar(base.musculo_id, n); // el músculo primario suma 1 por serie
        for (const s of catalogo.secundarios) if (s.ejercicio_id === base.id) sumar(s.musculo_id, n * s.factor);
      }
    }
    porMusculo = total;
    cargando = false;
  }

  onMount(cargar);

  function mover(n: number) {
    lunes = sumarDias(lunes, 7 * n);
    cargar();
  }

  const redondo = (v: number) => Math.round(v * 10) / 10;
  const conRango = $derived(catalogo.musculos.filter((m) => m.mev !== null));
  const sinRango = $derived(
    catalogo.musculos.filter((m) => m.mev === null && (porMusculo.get(m.id) ?? 0) > 0)
  );
  const verdes = $derived(conRango.filter((m) => semaforo(porMusculo.get(m.id) ?? 0, m) === 'g').length);
  const pct = $derived(conRango.length ? Math.round((verdes / conRango.length) * 100) : 0);

  function rango(m: { mv: number | null; mev: number | null; mrv: number | null }) {
    return `MV ${aTexto(m.mv)} · MEV ${aTexto(m.mev)} · MRV ${aTexto(m.mrv)}`;
  }
  const clase = (c: string) => (c === 'g' ? 'pos' : c === 'y' ? 'warn' : c === 'r' ? 'neg' : 'dim');

  function etiquetaSemana(): string {
    const f = (x: string) => {
      const [, m, d] = x.split('-');
      return `${Number(d)}/${Number(m)}`;
    };
    return `${f(lunes)} – ${f(domingo)}`;
  }
</script>

<section class="tarjeta">
  <div class="fila">
    <button class="chico" onclick={() => mover(-1)} aria-label="Semana anterior">←</button>
    <div>
      <h2>Semana {etiquetaSemana()}</h2>
      <div class="dim chica">{esActual ? 'Esta semana' : 'Semana pasada o anterior'} · {sesiones} {sesiones === 1 ? 'sesión' : 'sesiones'} de gimnasio</div>
    </div>
    <button class="chico" disabled={esActual} onclick={() => mover(1)} aria-label="Semana siguiente">→</button>
  </div>
  <div class="fila">
    <span class="dim">Cobertura (músculos en verde)</span>
    <span class="grande {pct >= 80 ? 'pos' : pct >= 60 ? 'warn' : 'neg'}">{cargando ? '…' : `${pct}%`}</span>
  </div>
  <p class="dim chica">{verdes} de {conRango.length} músculos con rango.</p>
</section>

{#if !cargando}
  <section class="tarjeta">
    <h2>Series por músculo</h2>
    <div class="lista">
      {#each conRango as m}
        {@const v = redondo(porMusculo.get(m.id) ?? 0)}
        {@const c = semaforo(v, m)}
        <div class="item">
          <div>
            <div>{m.nombre}</div>
            <div class="dim chica num">{rango(m)}</div>
          </div>
          <span class="num {clase(c)}">{aTexto(v) || 0}</span>
        </div>
      {/each}
    </div>
    <p class="dim chica">
      Directas ×1, secundarias × su factor. Rojo bajo MV o sobre MRV, amarillo entre MV y MEV, verde entre MEV y MRV.
    </p>
  </section>

  {#if sinRango.length}
    <section class="tarjeta">
      <h2>Sin rango definido</h2>
      <div class="lista">
        {#each sinRango as m}
          <div class="item">
            <span>{m.nombre}</span>
            <span class="num dim">{aTexto(redondo(porMusculo.get(m.id) ?? 0))}</span>
          </div>
        {/each}
      </div>
    </section>
  {/if}
{/if}
