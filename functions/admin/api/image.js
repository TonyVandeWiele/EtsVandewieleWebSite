import { json } from '../../_lib/reponse.js';

const TAILLE_MAX = 1024 * 1024;

// Le type est lu dans les octets du fichier, jamais dans ce qu'annonce le navigateur.
const typeImage = (o) => {
  const ascii = (debut, fin) => String.fromCharCode(...o.slice(debut, fin));
  if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'image/jpeg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
};

export async function onRequestPost({ request, env }) {
  if (Number(request.headers.get('Content-Length')) > TAILLE_MAX) {
    return json({ erreurs: ['Image trop lourde (1 Mo au maximum).'] }, 413);
  }
  const tampon = await request.arrayBuffer();
  if (tampon.byteLength > TAILLE_MAX) return json({ erreurs: ['Image trop lourde (1 Mo au maximum).'] }, 413);

  const type = typeImage(new Uint8Array(tampon));
  if (!type) return json({ erreurs: ['Format non accepté : JPEG ou WebP seulement.'] }, 415);

  const id = crypto.randomUUID().replace(/-/g, '');
  await env.CONTENU.put(`image:${id}`, tampon, { metadata: { type } });
  return json({ image: `/api/image/${id}` }, 201);
}
