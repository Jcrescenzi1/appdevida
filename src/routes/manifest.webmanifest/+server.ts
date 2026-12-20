import { NOMBRE_APP, NOMBRE_CORTO } from '$lib/marca';

// Se genera al compilar, así el nombre sale de $lib/marca.ts y no hay que editar un JSON aparte.
export const prerender = true;

export function GET() {
  const manifest = {
    name: NOMBRE_APP,
    short_name: NOMBRE_CORTO,
    lang: 'es-AR',
    start_url: '/',
    display: 'standalone',
    background_color: '#0b0b0c',
    theme_color: '#0b0b0c',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
    ]
  };
  return new Response(JSON.stringify(manifest, null, 2), {
    headers: { 'content-type': 'application/manifest+json' }
  });
}
