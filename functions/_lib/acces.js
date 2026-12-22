// Vérifie le jeton signé que Cloudflare Access ajoute à chaque requête connectée.
// Cette vérification reste nécessaire derrière Access : l'adresse *.pages.dev du projet
// peut être appelée directement, sans passer par la page de connexion.
// Tout réglage manquant refuse l'accès.

const DUREE_CLES_MS = 60 * 60 * 1000;
const DELAI_RELECTURE_MS = 60 * 1000;
let cache = { url: '', lu: 0, cles: [] };

const octets = (b64url) => {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
};
const lireJson = (b64url) => JSON.parse(new TextDecoder().decode(octets(b64url)));

async function trouverCle(domaine, kid) {
  const url = `${domaine}/cdn-cgi/access/certs`;
  const age = Date.now() - cache.lu;
  const connue = cache.url === url ? cache.cles.find((c) => c.kid === kid) : undefined;
  if (connue && age < DUREE_CLES_MS) return connue;
  // Un kid inconnu peut venir d'une rotation des clés, mais aussi d'un faux jeton :
  // on limite donc les relectures.
  if (cache.url === url && age < DELAI_RELECTURE_MS) return undefined;

  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error('Clés Access indisponibles');
  const { keys } = await reponse.json();
  cache = { url, lu: Date.now(), cles: keys };
  return keys.find((c) => c.kid === kid);
}

/** Renvoie l'adresse e-mail autorisée, ou null si l'accès doit être refusé. */
export async function verifierAcces(request, env) {
  const domaine = (env.ACCESS_TEAM_DOMAIN || '').trim().replace(/\/+$/, '');
  const audience = (env.ACCESS_AUD || '').trim();
  const emails = (env.ADMIN_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!domaine || !audience || !emails.length) return null;

  const jeton = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!jeton) return null;

  try {
    const [entete, corps, signature, ...reste] = jeton.split('.');
    if (!signature || reste.length) return null;

    const { alg, kid } = lireJson(entete);
    if (alg !== 'RS256' || !kid) return null;

    const jwk = await trouverCle(domaine, kid);
    if (!jwk) return null;
    const cle = await crypto.subtle.importKey(
      'jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']
    );
    const valide = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5', cle, octets(signature), new TextEncoder().encode(`${entete}.${corps}`)
    );
    if (!valide) return null;

    const infos = lireJson(corps);
    const maintenant = Date.now() / 1000;
    const audiences = [].concat(infos.aud || []);
    if (infos.iss !== domaine || !audiences.includes(audience)) return null;
    if (typeof infos.exp !== 'number' || infos.exp <= maintenant) return null;
    if (infos.nbf !== undefined && !(infos.nbf <= maintenant + 60)) return null;

    // Deuxième barrière : une règle Access trop large (« tout le monde ») ne suffit pas à entrer
    const email = String(infos.email || '').toLowerCase();
    return emails.includes(email) ? email : null;
  } catch {
    return null;
  }
}
