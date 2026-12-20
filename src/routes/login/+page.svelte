<script lang="ts">
  import { NOMBRE_APP } from '$lib/marca';
  import { supabase } from '$lib/supabase';

  let email = $state('');
  let clave = $state('');
  let modo = $state<'entrar' | 'crear'>('entrar');
  let enviando = $state(false);
  let cargando = $state(false);
  let error = $state('');
  let aviso = $state('');

  async function enviar(e: SubmitEvent) {
    e.preventDefault();
    error = '';
    aviso = '';
    cargando = true;
    if (modo === 'entrar') {
      const { error: err } = await supabase.auth.signInWithPassword({ email, password: clave });
      if (err) error = err.message;
    } else {
      const { data, error: err } = await supabase.auth.signUp({ email, password: clave });
      if (err) error = err.message;
      else if (!data.session) aviso = 'Te mandamos un mail para confirmar la cuenta. Después entrá con tu clave.';
    }
    cargando = false;
  }

  async function olvide() {
    error = '';
    aviso = '';
    if (!email) {
      error = 'Escribí tu email arriba y volvé a tocar.';
      return;
    }
    enviando = true;
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${location.origin}/nueva-clave`
    });
    enviando = false;
    if (err) error = err.message;
    else aviso = 'Si el email existe, te mandamos un link para elegir una clave nueva.';
  }
</script>

<main class="pagina">
  <h1>{NOMBRE_APP}</h1>
  <form class="tarjeta" onsubmit={enviar}>
    <label>
      Email
      <input type="email" bind:value={email} autocomplete="email" required />
    </label>
    <label>
      Clave
      <input
        type="password"
        bind:value={clave}
        autocomplete={modo === 'entrar' ? 'current-password' : 'new-password'}
        minlength="8"
        required
      />
    </label>
    {#if error}<p class="error">{error}</p>{/if}
    {#if aviso}<p class="pos">{aviso}</p>{/if}
    <button class="principal" disabled={cargando}>{modo === 'entrar' ? 'Entrar' : 'Crear cuenta'}</button>
    {#if modo === 'entrar'}
      <button type="button" class="chico" disabled={enviando} onclick={olvide}>Olvidé mi clave</button>
    {/if}
    <button type="button" class="chico" onclick={() => (modo = modo === 'entrar' ? 'crear' : 'entrar')}>
      {modo === 'entrar' ? 'No tengo cuenta' : 'Ya tengo cuenta'}
    </button>
  </form>
</main>
