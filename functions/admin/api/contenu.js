import { CLE_CONTENU, CONTENU_INITIAL, valider } from '../../_lib/contenu.js';
import { json } from '../../_lib/reponse.js';

const TAILLE_MAX = 64 * 1024;
const HISTORIQUE_SECONDES = 180 * 24 * 3600;

export async function onRequestGet({ env, data }) {
  const enregistre = await env.CONTENU.get(CLE_CONTENU, 'json');
  return json({ ...(enregistre || { ...CONTENU_INITIAL, version: '' }), email: data.email });
}

export async function onRequestPut({ request, env, data }) {
  const corps = await request.text();
  if (corps.length > TAILLE_MAX) return json({ erreurs: ['Contenu trop volumineux.'] }, 413);

  let brut;
  try { brut = JSON.parse(corps); } catch { return json({ erreurs: ['Contenu illisible.'] }, 400); }

  const { contenu, erreurs } = valider(brut);
  if (erreurs) return json({ erreurs }, 422);

  const actuel = await env.CONTENU.get(CLE_CONTENU, 'json');
  // KV peut relire une version un peu ancienne juste après une écriture : seule une version
  // plus récente que celle de la page est un vrai conflit
  if ((actuel?.version || '') > String(brut.version || '')) {
    return json({ erreurs: ['Le contenu a été modifié ailleurs entre-temps. Rechargez la page avant de publier.'] }, 409);
  }

  const version = new Date().toISOString();
  // Copie de secours de l'ancien contenu, consultable dans le tableau de bord Cloudflare
  if (actuel) {
    await env.CONTENU.put(`historique:${actuel.version}`, JSON.stringify(actuel), { expirationTtl: HISTORIQUE_SECONDES });
  }
  await env.CONTENU.put(CLE_CONTENU, JSON.stringify({ ...contenu, version, auteur: data.email }));
  return json({ ...contenu, version });
}
