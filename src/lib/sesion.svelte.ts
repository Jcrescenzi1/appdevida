import type { User } from '@supabase/supabase-js';

/** Estado de login compartido por toda la app. */
export const auth = $state<{ user: User | null; listo: boolean }>({
  user: null,
  listo: false
});
