// Lancer depuis la racine du projet : node --test tests/admin.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest as garde } from '../functions/admin/_middleware.js';
import * as admin from '../functions/admin/api/contenu.js';
import * as image from '../functions/admin/api/image.js';
import * as pub from '../functions/api/contenu.js';
import * as imagePub from '../functions/api/image/[id].js';
import { CONTENU_INITIAL, valider } from '../functions/_lib/contenu.js';

const SITE = 'https://exemple.be';
const EQUIPE = 'https://equipe.cloudflareaccess.com';
const RSA = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
const paire = await crypto.subtle.generateKey(RSA, true, ['sign', 'verify']);
const autre = await crypto.subtle.generateKey(RSA, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', paire.publicKey)), kid: 'k1' };
globalThis.fetch = async () => Response.json({ keys: [jwk] });

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const jeton = async (infos = {}, { cle = paire.privateKey, entete = { alg: 'RS256', kid: 'k1' } } = {}) => {
  const s = Math.floor(Date.now() / 1000);
  const base = `${b64(entete)}.${b64({ iss: EQUIPE, aud: ['app'], exp: s + 600, nbf: s - 5, email: 'Eric@exemple.be', ...infos })}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', cle, new TextEncoder().encode(base));
  return `${base}.${Buffer.from(sig).toString('base64url')}`;
};

const kv = () => {
  const m = new Map();
  return {
    m,
    async get(k, o) { const v = m.get(k)?.v ?? null; return v && (o === 'json' || o?.type === 'json') ? JSON.parse(v) : v; },
    async put(k, v, o) { m.set(k, { v, metadata: o?.metadata ?? null }); },
    async getWithMetadata(k) { const e = m.get(k); return { value: e?.v ?? null, metadata: e?.metadata ?? null }; }
  };
};
const environnement = (plus = {}) => ({ ACCESS_TEAM_DOMAIN: EQUIPE, ACCESS_AUD: 'app', ADMIN_EMAILS: 'eric@exemple.be', CONTENU: kv(), ...plus });

const appeler = async (t, { env = environnement(), method = 'GET', body, origin = SITE, suite } = {}) => {
  const headers = {};
  if (t) headers['Cf-Access-Jwt-Assertion'] = t;
  if (origin && method !== 'GET') headers.Origin = origin;
  const ctx = { request: new Request(`${SITE}/admin/api/contenu`, { method, headers, body }), env, data: {}, params: {} };
  ctx.next = () => (suite ? suite(ctx) : new Response('page'));
  return garde(ctx);
};
const publier = (t, env, contenu) => appeler(t, { env, method: 'PUT', body: JSON.stringify(contenu), suite: admin.onRequestPut });

test('un jeton valide entre, avec les en-têtes de sécurité', async () => {
  const r = await appeler(await jeton());
  assert.equal(r.status, 200);
  assert.match(r.headers.get('Content-Security-Policy'), /default-src 'none'/);
  assert.equal(r.headers.get('Cache-Control'), 'no-store');
});

test('les jetons absents, falsifiés, périmés ou destinés à autre chose sont refusés', async () => {
  const bon = await jeton();
  const [h, , s] = bon.split('.');
  const cas = {
    absent: null,
    illisible: 'a.b.c',
    'autre clé': await jeton({}, { cle: autre.privateKey }),
    'contenu modifié': `${h}.${b64({ iss: EQUIPE, aud: ['app'], exp: 9e9, email: 'eric@exemple.be' })}.${s}`,
    'alg none': `${b64({ alg: 'none', kid: 'k1' })}.${bon.split('.')[1]}.`,
    'alg HS256': await jeton({}, { entete: { alg: 'HS256', kid: 'k1' } }),
    'clé inconnue': await jeton({}, { entete: { alg: 'RS256', kid: 'zz' } }),
    périmé: await jeton({ exp: 1000 }),
    'sans expiration': await jeton({ exp: undefined }),
    'pas encore valide': await jeton({ nbf: 9e9 }),
    'autre application': await jeton({ aud: ['x'] }),
    'autre équipe': await jeton({ iss: 'https://pirate.cloudflareaccess.com' }),
    'autre e-mail': await jeton({ email: 'inconnu@exemple.be' }),
    'sans e-mail': await jeton({ email: undefined })
  };
  for (const [nom, t] of Object.entries(cas)) assert.equal((await appeler(t)).status, 403, nom);
});

test('un réglage manquant ferme la porte', async () => {
  const t = await jeton();
  for (const cle of ['ACCESS_TEAM_DOMAIN', 'ACCESS_AUD', 'ADMIN_EMAILS']) {
    assert.equal((await appeler(t, { env: environnement({ [cle]: '' }) })).status, 403, cle);
  }
});

test("une écriture venant d'un autre site est refusée", async () => {
  const t = await jeton();
  for (const origin of ['https://pirate.be', null]) {
    assert.equal((await appeler(t, { method: 'PUT', body: '{}', origin })).status, 403);
  }
});

test('publication, lecture publique et conflit de version', async () => {
  const t = await jeton();
  const env = environnement();
  assert.equal(await (await pub.onRequestGet({ env })).json(), null);

  const contenu = { ...CONTENU_INITIAL, version: '', fermetures: [{ du: '2026-12-24', au: '2027-01-02', motif: 'Congés' }] };
  const r = await publier(t, env, contenu);
  assert.equal(r.status, 200);

  const visible = await (await pub.onRequestGet({ env })).json();
  assert.equal(visible.fermetures[0].motif, 'Congés');
  assert.ok(!JSON.stringify(visible).includes('eric@'), "l'e-mail ne doit pas être public");

  assert.equal((await publier(t, env, contenu)).status, 409, 'version périmée');
  const { version } = await r.json();
  assert.equal((await publier(t, env, { ...contenu, version })).status, 200);
  assert.ok(env.CONTENU.m.has(`historique:${version}`));
});

test('le contenu douteux est refusé', () => {
  const offre = CONTENU_INITIAL.offres[0];
  const avec = (plus) => valider({ ...CONTENU_INITIAL, offres: [{ ...offre, ...plus }] });
  assert.ok(valider(CONTENU_INITIAL).contenu);
  for (const plus of [
    { lien: 'javascript:alert(1)' }, { lien: 'http://exemple.be' }, { image: 'https://pirate.be/x.png' },
    { image: 'images/../admin' }, { titre: '' }, { au: '2026-02-31' }, { du: '2026-12-31', au: '2026-01-01' }
  ]) assert.ok(avec(plus).erreurs, JSON.stringify(plus));
  assert.ok(valider({ ...CONTENU_INITIAL, fermetures: [{ du: 'demain' }] }).erreurs);
  assert.ok(valider(null).erreurs);
  assert.equal(avec({ intrus: 1 }).contenu.offres[0].intrus, undefined);
});

test('horaires spéciaux et message général : heures vérifiées, anciens contenus acceptés', () => {
  const avec = (plages) => valider({ ...CONTENU_INITIAL, horaires: [{ jour: '2026-12-24', plages }] });
  assert.deepEqual(avec([['09:00', '12:00'], ['13:00', '16:00']]).contenu.horaires[0].plages.length, 2);
  for (const p of [[], [['12:00', '09:00']], [['09:00', '13:00'], ['12:00', '16:00']], [['9h', '12:00']], [['09:00', '25:00']], 'x', [null]]) {
    assert.ok(avec(p).erreurs, JSON.stringify(p));
  }
  const { horaires, message, ...ancien } = CONTENU_INITIAL;
  assert.deepEqual(valider(ancien).contenu.horaires, []);
  assert.ok(valider({ ...CONTENU_INITIAL, message: { actif: true, texte: '' } }).erreurs);
});

test('images : type vérifié dans les octets', async () => {
  const env = environnement();
  const envoyer = (o) => image.onRequestPost({ env, request: new Request(`${SITE}/admin/api/image`, { method: 'POST', body: o }) });
  assert.equal((await envoyer(new TextEncoder().encode('<svg onload=alert(1)>'))).status, 415);
  assert.equal((await envoyer(new Uint8Array(1024 * 1024 + 1))).status, 413);
  const r = await envoyer(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1]));
  assert.equal(r.status, 201);
  const id = (await r.json()).image.split('/').pop();
  assert.equal((await imagePub.onRequestGet({ env, params: { id } })).headers.get('Content-Type'), 'image/jpeg');
  assert.equal((await imagePub.onRequestGet({ env, params: { id: '../contenu' } })).status, 404);
});
