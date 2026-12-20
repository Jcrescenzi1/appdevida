<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { NOMBRE_APP } from '$lib/marca';
  import { supabase } from '$lib/supabase';

  let clave = $state('');
  let repetida = $state('');
  let error = $state('');
  let cargando = $state(false);
  let hayLink = $state<boolean | null>(null);

  onMount(() => {
    // El link del mail trae una sesión de recuperación; si no hay, el link venció o ya se usó.
    const { data } = supabase.auth.onAuthStateChange((evento, sesion) => {
      if (evento === 'PASSWORD_RECOVERY' || sesion) hayLink = true;
    });
    supabase.auth.getSession().then(({ data: d }) => {
      if (d.session) hayLink = true;
      else setTimeout(() => (hayLink ??= false), 1500);
    });
    return () => data.subscription.unsubscribe();
  });

  async function guardar(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    if (clave !== repetida) {
      error = 'Las claves no coinciden.';
      return;
    }
    cargando = true;
    const { error: err } = await supabase.auth.updateUser({ password: clave });
    cargando = false;
    if (err) error = err.message;
    else goto('/');
  }
</script>

<main class="pagina">
  <h1>{NOMBRE_APP}</h1>
  {#if hayLink === null}
    <p class="dim">Verificando link…</p>
  {:else if hayLink}
    <form class="tarjeta" onsubmit={guardar}>
      <h2>Clave nueva</h2>
      <label>
        Clave nueva
        <input type="password" bind:value={clave} autocomplete="new-password" minlength="8" required />
      </label>
      <label>
        Repetila
        <input type="password" bind:value={repetida} autocomplete="new-password" minlength="8" required />
      </label>
      {#if error}<p class="error">{error}</p>{/if}
      <button class="principal" disabled={cargando}>Guardar clave</button>
    </form>
  {:else}
    <div class="tarjeta">
      <p class="error">El link venció o ya se usó.</p>
      <a href="/login">Pedir otro</a>
    </div>
  {/if}
</main>
