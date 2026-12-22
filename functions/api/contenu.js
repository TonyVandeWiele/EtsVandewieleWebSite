import { CLE_CONTENU } from '../_lib/contenu.js';
import { json } from '../_lib/reponse.js';

// Contenu public. Tant que rien n'est publié (ou sans stockage relié), le site garde
// les offres écrites dans index.html.
export async function onRequestGet({ env }) {
  const contenu = env.CONTENU ? await env.CONTENU.get(CLE_CONTENU, { type: 'json', cacheTtl: 60 }) : null;
  if (!contenu) return json(null, 200, { 'Cache-Control': 'public, max-age=60' });
  // L'adresse e-mail de l'auteur reste privée
  const { fermetures, horaires = [], offres, message = null, notification } = contenu;
  return json({ fermetures, horaires, offres, message, notification }, 200, { 'Cache-Control': 'public, max-age=60' });
}
