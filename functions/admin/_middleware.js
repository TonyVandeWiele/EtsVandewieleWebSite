import { verifierAcces } from '../_lib/acces.js';

// Protège la page /admin et son API. _headers ne s'applique pas aux réponses des
// fonctions : les en-têtes de sécurité sont donc posés ici.
const ENTETES = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' blob:; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'same-origin',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow'
};

const securiser = (reponse) => {
  const copie = new Response(reponse.body, reponse);
  Object.entries(ENTETES).forEach(([nom, valeur]) => copie.headers.set(nom, valeur));
  return copie;
};

export async function onRequest(context) {
  const { request, env, data } = context;

  const email = await verifierAcces(request, env);
  if (!email) {
    return securiser(new Response('Accès refusé.', {
      status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    }));
  }

  // Une autre page web ouverte dans le même navigateur ne doit pas pouvoir écrire ici
  const lecture = request.method === 'GET' || request.method === 'HEAD';
  if (!lecture && request.headers.get('Origin') !== new URL(request.url).origin) {
    return securiser(new Response('Origine refusée.', { status: 403 }));
  }

  data.email = email;
  return securiser(await context.next());
}
