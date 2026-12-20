<script lang="ts">
  import Cabecera from '$lib/Cabecera.svelte';
  import { onMount } from 'svelte';
  import { supabase } from '$lib/supabase';
  import { auth } from '$lib/sesion.svelte';
  import { hoyLocal, haceDias, fechaCorta } from '$lib/fechas';
  import { aNumero, aTexto } from '$lib/numeros';

  type Estado = 'si' | 'parcial' | 'no';
  type Dia = { fecha: string; estado: Estado };
  type Peso = { fecha: string; kg: number };
  type Antro = { fecha: string; grasa_pct: number | null; grasa_visceral: number | null; musculo_pct: number | null; metabolismo_basal: number | null; peso_kg: number | null };

  const etiquetas: Record<Estado, string> = { si: 'Sí', parcial: 'Parcial', no: 'No' };

  let hoy = $state<Estado | null>(null);
  let dias = $state<Dia[]>([]);
  let pesos = $state<Peso[]>([]);
  let metaPct = $state(80);
  let kg = $state('');
  let fechaPeso = $state(hoyLocal());
  let error = $state('');
  let seccion = $state<'dieta' | 'cuerpo'>('dieta');
  let altura = $state<number | null>(null);
  let antros = $state<Antro[]>([]);
  let fechaAntro = $state(hoyLocal());
  let grasa = $state('');
  let basal = $state('');
  let visceral = $state('');
  let musculo = $state('');
  let pesoAntro = $state('');

  const imc = $derived(altura && pesos.length ? pesos[0].kg / (altura / 100) ** 2 : null);

  const pctDieta = $derived(
    dias.length
      ? Math.round((dias.reduce((s, d) => s + (d.estado === 'si' ? 1 : d.estado === 'parcial' ? 0.5 : 0), 0) / dias.length) * 100)
      : 0
  );

  async function cargar() {
    const [{ data: d }, { data: p }, { data: cfg }, { data: a }] = await Promise.all([
      supabase.from('dieta_dia').select('fecha, estado').gte('fecha', haceDias(29)).order('fecha', { ascending: false }),
      supabase.from('pesaje').select('fecha, kg').order('fecha', { ascending: false }).limit(10),
      supabase.from('config').select('meta_dieta_pct, altura_cm').maybeSingle(),
      supabase.from('antropometria').select('fecha, grasa_pct, grasa_visceral, musculo_pct, metabolismo_basal, peso_kg').order('fecha', { ascending: false }).limit(12)
    ]);
    dias = (d ?? []) as Dia[];
    pesos = (p ?? []).map((x) => ({ fecha: x.fecha, kg: Number(x.kg) }));
    hoy = dias.find((x) => x.fecha === hoyLocal())?.estado ?? null;
    if (cfg) {
      metaPct = Number(cfg.meta_dieta_pct);
      altura = cfg.altura_cm === null ? null : Number(cfg.altura_cm);
    }
    antros = (a ?? []).map((x) => ({
      fecha: x.fecha,
      grasa_pct: x.grasa_pct === null ? null : Number(x.grasa_pct),
      grasa_visceral: x.grasa_visceral === null ? null : Number(x.grasa_visceral),
      musculo_pct: x.musculo_pct === null ? null : Number(x.musculo_pct),
      metabolismo_basal: x.metabolismo_basal === null ? null : Number(x.metabolismo_basal),
      peso_kg: x.peso_kg === null ? null : Number(x.peso_kg)
    }));
  }

  async function guardarAltura(texto: string) {
    const v = aNumero(texto);
    if (v === null || v < 100 || v > 250) {
      error = 'Poné una altura válida en cm.';
      return;
    }
    error = '';
    const { error: err } = await supabase
      .from('config')
      .upsert({ usuario_id: auth.user?.id, altura_cm: v }, { onConflict: 'usuario_id' });
    if (err) error = err.message;
    else await cargar();
  }

  async function guardarAntro(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    const g = aNumero(grasa);
    const b = aNumero(basal);
    const v = aNumero(visceral);
    const m = aNumero(musculo);
    const p = aNumero(pesoAntro);
    if (g === null && b === null && v === null && m === null) {
      error = 'Cargá al menos una medida.';
      return;
    }
    if ((g !== null && g > 70) || (m !== null && m > 90)) {
      error = 'Revisá los porcentajes: alguno parece incorrecto.';
      return;
    }
    const { error: err } = await supabase.from('antropometria').upsert(
      {
        usuario_id: auth.user?.id,
        fecha: fechaAntro,
        grasa_pct: g === null ? null : Math.round(g * 10) / 10,
        grasa_visceral: v === null ? null : Math.round(v * 10) / 10,
        musculo_pct: m === null ? null : Math.round(m * 10) / 10,
        metabolismo_basal: b === null ? null : Math.round(b),
        peso_kg: p
      },
      { onConflict: 'usuario_id,fecha' }
    );
    if (err) {
      error = err.message;
      return;
    }
    grasa = basal = visceral = musculo = pesoAntro = '';
    await cargar();
  }

  async function borrarAntro(fecha: string) {
    await supabase.from('antropometria').delete().eq('fecha', fecha);
    await cargar();
  }

  /** Cambio respecto de la medición anterior (la siguiente de la lista, que es más vieja). */
  function delta(i: number, campo: 'grasa_pct' | 'grasa_visceral' | 'musculo_pct' | 'metabolismo_basal' | 'peso_kg'): string {
    const act = antros[i]?.[campo];
    const prev = antros.slice(i + 1).find((x) => x[campo] !== null)?.[campo];
    if (act === null || act === undefined || prev === null || prev === undefined) return '';
    const d = Math.round((act - prev) * 100) / 100;
    return d === 0 ? '=' : `${d > 0 ? '+' : '−'}${aTexto(Math.abs(d))}`;
  }

  onMount(cargar);

  async function marcar(estado: Estado) {
    error = '';
    const { error: err } = await supabase
      .from('dieta_dia')
      .upsert({ usuario_id: auth.user?.id, fecha: hoyLocal(), estado }, { onConflict: 'usuario_id,fecha' });
    if (err) error = err.message;
    else await cargar();
  }

  async function guardarPeso(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    const valor = Number(kg.replace(',', '.'));
    if (!(valor > 0)) {
      error = 'Poné un peso válido.';
      return;
    }
    const { error: err } = await supabase
      .from('pesaje')
      .upsert({ usuario_id: auth.user?.id, fecha: fechaPeso, kg: valor }, { onConflict: 'usuario_id,fecha' });
    if (err) error = err.message;
    else {
      kg = '';
      await cargar();
    }
  }
</script>

<main class="pagina">
  <Cabecera titulo="Nutrición" icono="plato" />

  <div class="fila tres">
    <button class:activo={seccion === 'dieta'} onclick={() => (seccion = 'dieta')}>Dieta</button>
    <button class:activo={seccion === 'cuerpo'} onclick={() => (seccion = 'cuerpo')}>Cuerpo</button>
  </div>

  {#if seccion === 'dieta'}
    <section class="tarjeta">
      <h2>¿Cumpliste la dieta hoy?</h2>
      <div class="fila tres">
        {#each ['si', 'parcial', 'no'] as const as e}
          <button class:activo={hoy === e} onclick={() => marcar(e)}>{etiquetas[e]}</button>
        {/each}
      </div>
      <div class="fila">
        <span class="dim">Últimos 30 días (meta {metaPct}%)</span>
        <span class="grande {pctDieta >= metaPct ? 'pos' : pctDieta >= 60 ? 'warn' : 'neg'}">
          {dias.length ? `${pctDieta}%` : '—'}
        </span>
      </div>
    </section>
  {:else}
    <section class="tarjeta">
      <h2>Altura e IMC</h2>
      <div class="fila tres">
        <label>
          Altura (cm)
          <input
            inputmode="decimal"
            placeholder="174"
            value={aTexto(altura)}
            onchange={(ev) => guardarAltura(ev.currentTarget.value)}
          />
        </label>
        <div>
          <div class="dim">IMC</div>
          <div class="grande">{imc === null ? '—' : aTexto(Math.round(imc * 10) / 10)}</div>
        </div>
      </div>
      {#if imc !== null}<p class="dim chica">Con tu último peso ({aTexto(pesos[0].kg)} kg).</p>{/if}
    </section>

    <form class="tarjeta" onsubmit={guardarPeso}>
      <h2>Pesaje</h2>
      <div class="fila tres">
        <label>
          Fecha
          <input type="date" bind:value={fechaPeso} max={hoyLocal()} required />
        </label>
        <label>
          Kg
          <input inputmode="decimal" placeholder="91,1" bind:value={kg} required />
        </label>
      </div>
      <button class="principal">Guardar peso</button>
      {#if pesos.length}
        <div class="lista">
          {#each pesos as p}
            <div class="item">
              <span>{fechaCorta(p.fecha)}</span>
              <span class="num">{p.kg.toFixed(1).replace('.', ',')} kg</span>
            </div>
          {/each}
        </div>
      {/if}
    </form>

    <form class="tarjeta" onsubmit={guardarAntro}>
      <h2>Antropometría</h2>
      <label>
        Fecha
        <input type="date" bind:value={fechaAntro} max={hoyLocal()} required />
      </label>
      <div class="fila tres">
        <label>
          % de grasa
          <input inputmode="decimal" placeholder="23,8" bind:value={grasa} />
        </label>
        <label>
          % de músculo
          <input inputmode="decimal" placeholder="52,5" bind:value={musculo} />
        </label>
      </div>
      <div class="fila tres">
        <label>
          Grasa visceral
          <input inputmode="decimal" placeholder="10" bind:value={visceral} />
        </label>
        <label>
          Metabolismo basal (kcal)
          <input inputmode="numeric" placeholder="1850" bind:value={basal} />
        </label>
      </div>
      <label>
        Peso del día (kg, opcional)
        <input inputmode="decimal" placeholder="91,1" bind:value={pesoAntro} />
      </label>
      <p class="dim chica">Cargá al menos una medida. Se mide pocas veces, así que no hay frecuencia obligatoria.</p>
      <button class="principal">Guardar medición</button>
      {#if antros.length}
        <div class="lista">
          {#each antros as a, i}
            <div class="item">
              <div>
                <div>{fechaCorta(a.fecha)}</div>
                <div class="dim num chica">
                  {a.grasa_pct !== null ? `${aTexto(a.grasa_pct)} % grasa ${delta(i, 'grasa_pct')}` : ''}
                  {a.musculo_pct !== null ? ` · ${aTexto(a.musculo_pct)} % músculo ${delta(i, 'musculo_pct')}` : ''}
                  {a.grasa_visceral !== null ? ` · visceral ${aTexto(a.grasa_visceral)} ${delta(i, 'grasa_visceral')}` : ''}
                  {a.metabolismo_basal !== null ? ` · ${a.metabolismo_basal} kcal ${delta(i, 'metabolismo_basal')}` : ''}
                  {a.peso_kg !== null ? ` · ${aTexto(a.peso_kg)} kg` : ''}
                </div>
              </div>
              <button type="button" class="chico" onclick={() => borrarAntro(a.fecha)} aria-label="Borrar">×</button>
            </div>
          {/each}
        </div>
      {/if}
    </form>
  {/if}

  {#if error}<p class="error">{error}</p>{/if}
</main>
