// Contenu modifiable depuis /admin : format, limites et valeurs de départ.

export const CLE_CONTENU = 'contenu';
export const MAX_FERMETURES = 30;
export const MAX_HORAIRES = 30;
export const MAX_OFFRES = 6;

const IMAGE = /^(images\/[a-z0-9-]+\.(webp|avif|jpe?g|png)|\/api\/image\/[0-9a-f]{32})$/;

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

const estDate = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const estLien = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && !u.username && !u.password;
  } catch {
    return false;
  }
};

/** Ne garde que les champs connus. Renvoie { contenu } ou { erreurs } (messages pour l'admin). */
export function valider(brut) {
  const erreurs = [];
  const objet = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const liste = (v, max, nom) => {
    if (!Array.isArray(v)) { erreurs.push(`${nom} : liste absente.`); return []; }
    if (v.length > max) erreurs.push(`${nom} : ${max} au maximum.`);
    return v.slice(0, max).map(objet);
  };
  const texte = (v, max, nom, requis = false) => {
    const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
    if (requis && !t) erreurs.push(`${nom} : à remplir.`);
    if (t.length > max) erreurs.push(`${nom} : ${max} caractères au maximum.`);
    return t;
  };
  const date = (v, nom, requis = false) => {
    if (!v && !requis) return '';
    if (!estDate(v)) { erreurs.push(`${nom} : date invalide.`); return ''; }
    return v;
  };
  const ordre = (du, au, nom) => {
    if (du && au && au < du) erreurs.push(`${nom} : la date de fin précède la date de début.`);
  };

  const source = objet(brut);

  const fermetures = liste(source.fermetures, MAX_FERMETURES, 'Fermetures').map((f, i) => {
    const nom = `Fermeture ${i + 1}`;
    const du = date(f.du, `${nom}, premier jour`, true);
    const au = date(f.au || f.du, `${nom}, dernier jour`, true);
    ordre(du, au, nom);
    return { du, au, motif: texte(f.motif, 80, `${nom}, motif`) };
  }).sort((a, b) => a.du.localeCompare(b.du));

  // Champs ajoutés après la première mise en ligne : absents des anciens contenus
  const horaires = liste(source.horaires ?? [], MAX_HORAIRES, 'Horaires spéciaux').map((h, i) => {
    const nom = `Horaire spécial ${i + 1}`;
    const plages = Array.isArray(h.plages) ? h.plages : [];
    const heures = plages.flat();
    const valides = plages.length >= 1 && plages.length <= 2
      && plages.every((p) => Array.isArray(p) && p.length === 2)
      && heures.every((v) => typeof v === 'string' && HEURE.test(v))
      && heures.every((v, n) => n === 0 || v > heures[n - 1]);
    if (!valides) erreurs.push(`${nom} : heures invalides.`);
    return { jour: date(h.jour, `${nom}, jour`, true), plages: valides ? plages : [], motif: texte(h.motif, 80, `${nom}, motif`) };
  }).sort((a, b) => a.jour.localeCompare(b.jour));

  const offres = liste(source.offres, MAX_OFFRES, 'Promotions').map((o, i) => {
    const nom = `Promotion ${i + 1}`;
    const du = date(o.du, `${nom}, début`);
    const au = date(o.au, `${nom}, fin`);
    ordre(du, au, nom);
    const image = typeof o.image === 'string' ? o.image : '';
    if (image && !IMAGE.test(image)) erreurs.push(`${nom} : image non reconnue.`);
    const lien = texte(o.lien, 500, `${nom}, lien`);
    if (lien && !estLien(lien)) erreurs.push(`${nom} : le lien doit commencer par https://`);
    const points = (Array.isArray(o.points) ? o.points : []).slice(0, 4)
      .map((p) => texte(p, 120, `${nom}, point fort`)).filter(Boolean);
    return {
      titre: texte(o.titre, 90, `${nom}, titre`, true),
      etiquette: texte(o.etiquette, 30, `${nom}, étiquette`),
      texte: texte(o.texte, 300, `${nom}, description`),
      points,
      prix: texte(o.prix, 20, `${nom}, prix`),
      ancienPrix: texte(o.ancienPrix, 20, `${nom}, ancien prix`),
      prixDetail: texte(o.prixDetail, 80, `${nom}, détail du prix`),
      image,
      imageAlt: texte(o.imageAlt, 150, `${nom}, description de l'image`),
      pleinCadre: o.pleinCadre === true,
      lien,
      lienTexte: texte(o.lienTexte, 40, `${nom}, texte du lien`),
      du,
      au
    };
  });

  const a = objet(source.message);
  const message = {
    actif: a.actif === true,
    texte: texte(a.texte, 120, "Message général", a.actif === true),
    au: date(a.au, "Message général, fin")
  };

  const n = objet(source.notification);
  const notification = {
    active: n.active === true,
    texte: texte(n.texte, 60, 'Notification, texte', n.active === true),
    au: date(n.au, 'Notification, fin')
  };

  return erreurs.length ? { erreurs } : { contenu: { fermetures, horaires, offres, message, notification } };
}

// Repris de index.html : point de départ de l'admin tant que rien n'a été publié.
export const CONTENU_INITIAL = {
  fermetures: [],
  horaires: [],
  message: { actif: false, texte: '', au: '' },
  offres: [
    {
      titre: "Batterie AS offerte à l'achat d'un set",
      etiquette: 'Batterie offerte',
      texte: 'Achetez un set AS participant et recevez une batterie supplémentaire, compatible avec toutes les machines du système AS.',
      points: ['Taille-haies, sécateurs, souffleurs, coupe-bordures…', '2 batteries offertes avec les sets GTA 30 et GTA 40'],
      prix: '', ancienPrix: '', prixDetail: '',
      image: 'images/stihl-promo-batterie-as.webp',
      imageAlt: "Gamme d'outils sur batterie STIHL AS sur une terrasse de jardin",
      pleinCadre: true,
      lien: 'https://www.stihl.be/fr/batterie-as-offerte',
      lienTexte: 'Voir les sets participants',
      du: '2026-09-01', au: '2026-12-31'
    },
    {
      titre: 'Sets avantageux AP 20 et AP 30',
      etiquette: '',
      texte: "Autres combinaisons machine + batterie à prix réduit. Jusqu'à épuisement des stocks.",
      points: [],
      prix: '499 €', ancienPrix: '598 €', prixDetail: 'taille-haie HSA 100 + batterie AP 20',
      image: 'images/stihl-ap-300.webp', imageAlt: '', pleinCadre: false,
      lien: 'https://www.stihl.be/fr/campaign/one-time-campaigns/ap-sets',
      lienTexte: 'Voir tous les sets',
      du: '', au: '2026-12-31'
    },
    {
      titre: 'On coupe les prix',
      etiquette: 'Prix spéciaux',
      texte: "Des réductions sur de nombreux best-sellers STIHL. N'attendez pas trop longtemps !",
      points: [],
      prix: '', ancienPrix: '', prixDetail: '',
      image: 'images/conseil-prix-magasin.webp', imageAlt: '', pleinCadre: true,
      lien: 'https://www.stihl.be/fr/actualites/offres-et-promotions/articles-a-prix-reduit',
      lienTexte: 'Voir les articles',
      du: '', au: ''
    }
  ],
  notification: { active: true, texte: "Batterie AS offerte jusqu'au 31/12", au: '2026-12-31' }
};
