<script lang="ts">
  import { supabase } from '$lib/supabase';

  let email = $state('');
  let clave = $state('');
  let modo = $state<'entrar' | 'crear'>('entrar');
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
</script>

<main class="pagina">
  <h1>App de Vida</h1>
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
    <button type="button" class="chico" onclick={() => (modo = modo === 'entrar' ? 'crear' : 'entrar')}>
      {modo === 'entrar' ? 'No tengo cuenta' : 'Ya tengo cuenta'}
    </button>
  </form>
</main>
