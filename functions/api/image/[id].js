// Images envoyées depuis l'admin. L'identifiant change à chaque envoi : cache d'un an sans risque.
export async function onRequestGet({ params, env }) {
  const introuvable = () => new Response('Image introuvable', { status: 404 });
  if (!env.CONTENU || !/^[0-9a-f]{32}$/.test(params.id)) return introuvable();

  const { value, metadata } = await env.CONTENU.getWithMetadata(`image:${params.id}`, 'arrayBuffer');
  if (!value || !metadata) return introuvable();
  return new Response(value, {
    headers: {
      'Content-Type': metadata.type,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
