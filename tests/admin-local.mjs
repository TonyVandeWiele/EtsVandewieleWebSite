// Essayer le site et l'admin sur ce PC : node tests/admin-local.mjs
// Le stockage est en mémoire (tout s'efface à l'arrêt) et la connexion Cloudflare Access est
// simulée avec une clé créée au démarrage : le code en ligne n'a aucun passe-droit.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequest as garde } from '../functions/admin/_middleware.js';
import * as adminContenu from '../functions/admin/api/contenu.js';
import * as adminImage from '../functions/admin/api/image.js';
import * as contenu from '../functions/api/contenu.js';
import * as image from '../functions/api/image/[id].js';

const PORT = Number(process.env.PORT) || 8790;
const RACINE = fileURLToPath(new URL('..', import.meta.url));
const EQUIPE = 'https://local.invalid';
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.avif': 'image/avif', '.jpg': 'image/jpeg', '.png': 'image/png',
  '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.xml': 'application/xml', '.txt': 'text/plain'
};

const paire = await crypto.subtle.generateKey(
  { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
  true, ['sign', 'verify']
);
const jwk = { ...(await crypto.subtle.exportKey('jwk', paire.publicKey)), kid: 'local' };
globalThis.fetch = async () => Response.json({ keys: [jwk] });
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const base = `${b64({ alg: 'RS256', kid: 'local' })}.${b64({
  iss: EQUIPE, aud: ['local'], exp: Date.now() / 1000 + 7 * 86400, email: 'essai@local.invalid'
})}`;
const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', paire.privateKey, new TextEncoder().encode(base));
const jeton = `${base}.${Buffer.from(signature).toString('base64url')}`;

const memoire = new Map();
const env = {
  ACCESS_TEAM_DOMAIN: EQUIPE, ACCESS_AUD: 'local', ADMIN_EMAILS: 'essai@local.invalid',
  CONTENU: {
    async get(cle, options) {
      const v = memoire.get(cle)?.value ?? null;
      return v && (options === 'json' || options?.type === 'json') ? JSON.parse(v) : v;
    },
    async put(cle, value, options) { memoire.set(cle, { value, metadata: options?.metadata ?? null }); },
    async getWithMetadata(cle) { return memoire.get(cle) ?? { value: null, metadata: null }; }
  }
};

async function fichier(chemin) {
  const cible = normalize(join(RACINE, chemin.endsWith('/') ? `${chemin}index.html` : chemin));
  const prive = cible.slice(RACINE.length).split(sep).some((p) => p.startsWith('.'));
  try {
    if (!cible.startsWith(RACINE) || prive) throw new Error('hors du site');
    return new Response(await readFile(cible), { headers: { 'Content-Type': TYPES[extname(cible)] || 'application/octet-stream' } });
  } catch {
    return new Response(await readFile(join(RACINE, '404.html')), { status: 404, headers: { 'Content-Type': TYPES['.html'] } });
  }
}

const appeler = (module, ctx) => {
  const methode = ctx.request.method;
  const f = module[`onRequest${methode[0]}${methode.slice(1).toLowerCase()}`];
  return f ? f(ctx) : new Response(null, { status: 405 });
};

function repondre(request) {
  const chemin = decodeURIComponent(new URL(request.url).pathname);
  const ctx = { request, env, data: {}, params: {} };
  if (chemin === '/admin') return Response.redirect(new URL('/admin/', request.url), 308);
  if (chemin.startsWith('/admin/')) {
    request.headers.set('Cf-Access-Jwt-Assertion', jeton);
    ctx.next = () => {
      if (chemin === '/admin/api/contenu') return appeler(adminContenu, ctx);
      if (chemin === '/admin/api/image') return appeler(adminImage, ctx);
      return fichier(chemin);
    };
    return garde(ctx);
  }
  if (chemin === '/api/contenu') return appeler(contenu, ctx);
  if (chemin.startsWith('/api/image/')) {
    ctx.params.id = chemin.slice('/api/image/'.length);
    return appeler(image, ctx);
  }
  return fichier(chemin);
}

http.createServer(async (req, res) => {
  try {
    // Seul ce PC peut entrer, puisque la connexion est simulée
    if (![`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host)) throw new Error('hôte refusé');
    const morceaux = [];
    for await (const m of req) morceaux.push(m);
    const corps = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(morceaux);
    const r = await repondre(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: corps }));
    const entetes = Object.fromEntries(r.headers);
    entetes['cache-control'] = 'no-store';
    res.writeHead(r.status, entetes);
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch (e) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Erreur : ${e.message}`);
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Admin : http://localhost:${PORT}/admin/\nSite  : http://localhost:${PORT}/\nCtrl+C pour arrêter.`);
});
