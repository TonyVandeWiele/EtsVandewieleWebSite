const $ = (id) => document.getElementById(id);

const MAX_OFFRES = 6;
const LARGEUR_PHOTO = 1200;
// Semaine habituelle, comme SCHEDULE dans js/script.js. 0 = dimanche … 6 = samedi.
const JOURNEE = [['09:00', '12:00'], ['13:00', '18:30']];
const SEMAINE = [[], [], JOURNEE, JOURNEE, JOURNEE, JOURNEE, [['09:00', '12:00'], ['13:00', '16:00']]];
const SESSION_FINIE = 'Vous avez été déconnecté. Ouvrez /admin dans un nouvel onglet pour vous reconnecter, puis revenez publier ici : rien n\'est perdu.';

let publie = null;   // ce qui est sur le site
let etat = null;     // ce qui est à l'écran
let version = '';
let occupe = false;
let dernierEnvoi = 0;

const copie = (v) => JSON.parse(JSON.stringify(v));
const creer = (tag, classe, texte) => {
  const el = document.createElement(tag);
  if (classe) el.className = classe;
  if (texte) el.textContent = texte;
  return el;
};
const bouton = (texte, action, classe) => {
  const b = creer('button', classe, texte);
  b.type = 'button';
  b.addEventListener('click', action);
  return b;
};

// ---------- Dates (toujours au format AAAA-MM-JJ, calculées en UTC) ----------
const aujourdhui = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
const enDate = (iso) => new Date(`${iso}T12:00:00Z`);
const enISO = (d) => d.toISOString().slice(0, 10);
const plus = (iso, n) => { const d = enDate(iso); d.setUTCDate(d.getUTCDate() + n); return enISO(d); };
const ecrire = (iso, options) => enDate(iso).toLocaleDateString('fr-BE', { timeZone: 'UTC', ...options });
const premier = (t) => t.replace(/(^|\s)1 (?=\p{L})/u, '$11er ');
const avecAnnee = (iso) => (iso.slice(0, 4) === aujourdhui().slice(0, 4) ? {} : { year: 'numeric' });
const jourMois = (iso) => premier(ecrire(iso, { day: 'numeric', month: 'long', ...avecAnnee(iso) }));
const jourComplet = (iso) => premier(ecrire(iso, { weekday: 'long', day: 'numeric', month: 'long', ...avecAnnee(iso) }));
const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const periode = ({ du, au }) => {
  if (du === au) return majuscule(jourComplet(du));
  const debut = du.slice(0, 7) === au.slice(0, 7) ? (du.endsWith('-01') ? '1er' : String(Number(du.slice(8)))) : jourMois(du);
  return `Du ${debut} au ${jourMois(au)}`;
};
const fermetureDu = (iso) => etat.fermetures.find((f) => iso >= f.du && iso <= f.au);
const horaireDu = (iso) => (fermetureDu(iso) ? undefined : etat.horaires.find((h) => h.jour === iso));
const semaineDu = (iso) => SEMAINE[enDate(iso).getUTCDay()];
const ecrireHeures = (plages) => plages.map((p) => p.map((h) => h.replace(/^0/, '')).join(' à ')).join(' et de ');

// ---------- Serveur ----------
async function appeler(url, options = {}) {
  let r;
  try {
    r = await fetch(url, { ...options, redirect: 'manual' });
  } catch {
    throw new Error('Pas de connexion internet. Vérifiez puis réessayez.');
  }
  // Session expirée : Cloudflare redirige vers sa page de connexion
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) throw new Error(SESSION_FINIE);
  const donnees = await r.json().catch(() => null);
  if (!r.ok || !donnees) throw new Error(donnees?.erreurs?.join(' ') || 'Le site ne répond pas. Réessayez dans un instant.');
  return donnees;
}

// ---------- Mise en ligne ----------
// Chaque bouton publie tout de suite : il n'y a pas d'étape « Publier » à oublier.
const afficherTout = () => {
  afficherJour();
  afficherCalendrier();
  afficherFermetures();
  afficherOffres();
  Object.values(MESSAGES).forEach((m) => m.afficher());
};

let minuterie = 0;
let actionPrincipale = null;
let actionAnnuler = null;
const barre = (type, texte, { principale, annuler } = {}) => {
  clearTimeout(minuterie);
  $('barre').className = `barre ${type}`;
  $('message').textContent = texte;
  actionPrincipale = principale;
  actionAnnuler = annuler;
  $('barre-reessayer').hidden = !principale;
  $('barre-annuler').hidden = !annuler;
  $('barre').hidden = false;
  if (type === 'succes') minuterie = setTimeout(() => { $('barre').hidden = true; }, 15000);
};
$('barre-reessayer').addEventListener('click', () => actionPrincipale?.());
$('barre-annuler').addEventListener('click', () => actionAnnuler?.());

const enLigne = () => JSON.stringify(etat) === JSON.stringify(publie);
const revenirA = (ancien) => {
  etat = copie(ancien);
  fermerChoix();
  Object.values(MESSAGES).forEach((m) => m.remplir());
  afficherTout();
};

async function publier(texte) {
  afficherTout();
  if (occupe) return; // la boucle en cours enverra aussi ce changement
  occupe = true;
  const avant = copie(publie);
  barre('', 'Mise en ligne…');
  try {
    while (!enLigne()) {
      // Cloudflare KV accepte une écriture par seconde
      const attente = dernierEnvoi + 1100 - Date.now();
      if (attente > 0) await new Promise((ok) => setTimeout(ok, attente));
      const envoye = copie(etat);
      const r = await appeler('/admin/api/contenu', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...envoye, version })
      });
      dernierEnvoi = Date.now();
      version = r.version;
      publie = envoye;
    }
    barre('succes', `${texte} Comptez deux minutes pour le voir sur le site.`, {
      annuler: () => { revenirA(avant); publier("C'est annulé. Le site est revenu comme avant."); }
    });
  } catch (e) {
    barre('erreur', `Pas encore en ligne. ${e.message}`, {
      principale: () => publier(texte),
      annuler: () => { revenirA(publie); $('barre').hidden = true; }
    });
  } finally {
    occupe = false;
  }
}

window.addEventListener('beforeunload', (e) => {
  if (etat && (!enLigne() || choixModifie() || Object.values(MESSAGES).some((m) => m.modifie()) || fiche.open)) e.preventDefault();
});

// ---------- Onglets ----------
const VUES = ['horaires', 'promotions', 'messages'];
const ouvrirVue = () => {
  const vue = VUES.includes(location.hash.slice(1)) ? location.hash.slice(1) : VUES[0];
  VUES.forEach((v) => { $(`vue-${v}`).hidden = v !== vue; });
  document.querySelectorAll('.onglets a').forEach((a) => {
    if (a.hash === `#${vue}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
};
window.addEventListener('hashchange', () => {
  if (!etat) return;
  // Changer d'onglet ne doit pas faire oublier un travail commencé
  if (location.hash !== '#horaires' && choixModifie()) {
    if (!confirm(`Mettre en ligne ce changement : ${periode(choix).toLowerCase()} ?`)) { fermerChoix(); afficherCalendrier(); }
    else if (!validerChoix()) location.hash = '#horaires';
  }
  if (location.hash !== '#messages') {
    Object.values(MESSAGES).filter((m) => m.modifie()).forEach((m) => {
      if (!confirm(`Mettre en ligne ${m.nom} ?`)) m.remplir();
      else if (!m.publier()) location.hash = '#messages';
    });
  }
  ouvrirVue();
});

// ---------- Pancarte du jour ----------
function afficherJour() {
  const jour = aujourdhui();
  const fermeture = fermetureDu(jour);
  const special = horaireDu(jour);
  const plages = fermeture ? [] : special ? special.plages : semaineDu(jour);
  const prochaine = etat.fermetures.filter((f) => f.du > jour).sort((a, b) => a.du.localeCompare(b.du))[0];

  $('jour').textContent = `Aujourd'hui, ${jourComplet(jour)}`;
  $('etat-jour').textContent = plages.length ? 'Ouvert' : 'Fermé';
  $('etat-jour').className = plages.length ? 'ouvert' : 'ferme';
  $('detail-jour').textContent = fermeture ? `${fermeture.motif || 'Fermeture'} : ${periode(fermeture).toLowerCase()}`
    : special ? `Horaires spéciaux : de ${ecrireHeures(plages)}`
      : prochaine ? `Prochaine fermeture : ${periode(prochaine).toLowerCase()}`
        : plages.length ? `De ${ecrireHeures(plages)}` : 'Jour de fermeture habituel';
  $('fermer-aujourdhui').textContent = fermeture || special ? 'Modifier' : plages.length ? "Changer aujourd'hui" : "Ouvrir aujourd'hui";
}

$('fermer-aujourdhui').addEventListener('click', () => {
  const jour = aujourdhui();
  location.hash = '#horaires';
  ouvrirVue();
  mois = jour.slice(0, 7);
  fermerChoix();
  toucherJour(jour);
});

// ---------- Fermetures ----------
let mois = aujourdhui().slice(0, 7);
// { du, au, origine } : jours choisis. origine = la fermeture ou l'horaire spécial que l'on modifie
let choix = null;
let depart = '';
let attendFin = false;

const changerMois = (n) => {
  const d = enDate(`${mois}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  mois = enISO(d).slice(0, 7);
  afficherCalendrier();
};
$('mois-avant').addEventListener('click', () => changerMois(-1));
$('mois-apres').addEventListener('click', () => changerMois(1));

function afficherCalendrier() {
  const jour = aujourdhui();
  const actif = document.activeElement?.dataset?.jour;
  $('mois-titre').textContent = majuscule(ecrire(`${mois}-01`, { month: 'long', year: 'numeric' }));
  $('mois-avant').disabled = mois <= jour.slice(0, 7);

  const cases = [];
  for (let iso = `${mois}-01`; iso.startsWith(mois); iso = plus(iso, 1)) {
    const semaine = enDate(iso).getUTCDay();
    const repos = !SEMAINE[semaine].length;
    const special = horaireDu(iso);
    const fermeture = fermetureDu(iso);
    const choisi = choix && iso >= choix.du && iso <= choix.au;
    const plage = choisi ? choix : fermeture;

    const b = bouton(String(Number(iso.slice(8))), () => toucherJour(iso));
    b.dataset.jour = iso;
    b.disabled = iso < jour;
    if (iso.endsWith('-01')) b.style.gridColumnStart = ((semaine + 6) % 7) + 1;
    b.classList.toggle('repos', repos && !plage && !special);
    b.classList.toggle('special', Boolean(special) && !choisi);
    b.classList.toggle('ferme', Boolean(fermeture) && !choisi);
    b.classList.toggle('choisi', Boolean(choisi));
    b.classList.toggle('aujourdhui', iso === jour);
    if (plage) {
      b.classList.toggle('bord-debut', iso === plage.du || semaine === 1);
      b.classList.toggle('bord-fin', iso === plage.au || semaine === 0);
    }
    b.setAttribute('aria-label', `${jourComplet(iso)}${fermeture ? ', fermeture prévue' : special ? `, ouvert de ${ecrireHeures(special.plages)}` : repos ? ', fermé chaque semaine' : ''}`);
    b.setAttribute('aria-pressed', String(Boolean(choisi)));
    cases.push(b);
  }
  $('jours').replaceChildren(...cases);
  if (actif) $('jours').querySelector(`[data-jour="${actif}"]`)?.focus();
}

function toucherJour(iso) {
  if (choix && attendFin && iso !== choix.du && typeChoisi() === 'ferme') {
    // Deuxième jour touché : la période est complète, dans un sens ou dans l'autre
    const [du, au] = [choix.du, iso].sort();
    attendFin = false;
    choix = { ...choix, du, au };
    afficherChoix();
    return;
  }
  const existant = fermetureDu(iso) || horaireDu(iso);
  if (existant && existant !== choix?.origine) {
    modifierExistant(existant);
    return;
  }
  // Toucher un autre jour pendant une modification déplace ce que l'on modifie
  if (choix?.origine) choix = { ...choix, du: iso, au: iso };
  else {
    choix = { du: iso, au: iso };
    $('motif').value = '';
    // Un jour habituellement fermé : on vient sans doute pour l'ouvrir
    remplirType(semaineDu(iso).length ? 'ferme' : 'horaires', semaineDu(iso).length ? semaineDu(iso) : JOURNEE);
    depart = '';
  }
  attendFin = true;
  afficherChoix();
}

const typeChoisi = () => $('choix').elements.type.value;
const remplirType = (type, plages) => {
  $('choix').elements.type.value = type;
  // Une seule plage peut être un matin ou un après-midi
  const matin = plages.find(([de]) => de < '12:30');
  const aprem = plages.find(([de]) => de >= '12:30');
  $('matin').checked = Boolean(matin);
  $('aprem').checked = Boolean(aprem);
  [$('matin-de').value, $('matin-a').value] = matin || JOURNEE[0];
  [$('aprem-de').value, $('aprem-a').value] = aprem || JOURNEE[1];
};
const lirePlages = () => ['matin', 'aprem'].filter((m) => $(m).checked).map((m) => [$(`${m}-de`).value, $(`${m}-a`).value]);
const photoChoix = () => JSON.stringify([choix.du, choix.au, typeChoisi(), typeChoisi() === 'horaires' ? lirePlages() : [], $('motif').value.trim()]);
const choixModifie = () => Boolean(choix) && photoChoix() !== depart;

function modifierExistant(x) {
  const du = x.jour || x.du;
  const au = x.jour || x.au;
  choix = { du, au, origine: x };
  attendFin = false;
  $('motif').value = x.motif;
  remplirType(x.jour ? 'horaires' : 'ferme', x.plages || (semaineDu(du).length ? semaineDu(du) : JOURNEE));
  depart = photoChoix();
  if (du.slice(0, 7) > mois || au.slice(0, 7) < mois) mois = (du > aujourdhui() ? du : aujourdhui()).slice(0, 7);
  afficherChoix();
}
function fermerChoix() {
  choix = null;
  attendFin = false;
  $('motif').value = '';
  $('choix').hidden = true;
}

function afficherChoix() {
  const unJour = choix.du === choix.au;
  if (!unJour) $('choix').elements.type.value = 'ferme';
  const horaires = typeChoisi() === 'horaires';
  $('choix').hidden = false;
  $('choix-titre').textContent = periode(choix);
  $('types').hidden = !unJour;
  $('plages').hidden = !horaires;
  ['matin', 'aprem'].forEach((m) => {
    $(`${m}-de`).disabled = !$(m).checked;
    $(`${m}-a`).disabled = !$(m).checked;
  });
  $('choix-erreur').textContent = '';
  $('choix-aide').textContent = horaires ? 'Décochez le matin ou l\'après-midi si vous êtes fermé à ce moment-là.'
    : attendFin ? 'Fermé plusieurs jours ? Touchez aussi le dernier jour dans le calendrier.'
      : 'Pour choisir d\'autres dates, touchez un nouveau premier jour.';
  $('choix-supprimer').hidden = !choix.origine;
  afficherCalendrier();
  // Tant qu'on attend le dernier jour, le calendrier doit rester à l'écran
  (attendFin ? $('choix-aide') : $('choix')).scrollIntoView({ block: 'nearest' });
}
$('types').addEventListener('change', afficherChoix);
$('plages').addEventListener('change', (e) => {
  if (e.target.type === 'checkbox') afficherChoix();
  $('choix-erreur').textContent = '';
});

$('idees').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) $('motif').value = b.textContent;
});
$('choix-annuler').addEventListener('click', () => { fermerChoix(); afficherCalendrier(); });
const enlever = (x) => {
  etat.fermetures = etat.fermetures.filter((f) => f !== x);
  etat.horaires = etat.horaires.filter((h) => h !== x);
};
$('choix-supprimer').addEventListener('click', () => {
  enlever(choix.origine);
  fermerChoix();
  publier("C'est supprimé : retour aux horaires habituels.");
});

function validerChoix() {
  const { du, au, origine } = choix;
  const motif = $('motif').value.trim();
  const plages = lirePlages();
  const horaires = typeChoisi() === 'horaires';
  if (horaires) {
    const heures = plages.flat();
    const erreur = !plages.length ? 'Cochez le matin ou l\'après-midi, ou choisissez « Fermé toute la journée ».'
      : heures.some((h) => !h) ? 'Remplissez toutes les heures.'
        : heures.some((h, i) => i > 0 && h <= heures[i - 1]) ? 'Ces heures ne se suivent pas. Vérifiez-les.' : '';
    if (erreur) {
      $('choix-erreur').textContent = erreur;
      return false;
    }
  }
  const jour = aujourdhui();
  if (origine) enlever(origine);
  // Le passé ne sert plus ; une fermeture remplace les horaires spéciaux des mêmes jours
  etat.fermetures = etat.fermetures.filter((f) => f.au >= jour);
  etat.horaires = etat.horaires.filter((h) => h.jour >= jour && (h.jour < du || h.jour > au));
  if (horaires) etat.horaires = [...etat.horaires, { jour: du, plages, motif }].sort((a, b) => a.jour.localeCompare(b.jour));
  else etat.fermetures = [...etat.fermetures, { du, au, motif }].sort((a, b) => a.du.localeCompare(b.du));
  fermerChoix();
  publier(`C'est en ligne. ${periode({ du, au })} : ${horaires ? `ouvert de ${ecrireHeures(plages)}` : 'fermé'}.`);
  return true;
}
$('choix').addEventListener('submit', (e) => {
  e.preventDefault();
  validerChoix();
});

function afficherFermetures() {
  const jour = aujourdhui();
  const aVenir = [
    ...etat.fermetures.filter((f) => f.au >= jour).map((f) => ({ x: f, du: f.du, titre: periode(f), detail: 'Fermé' })),
    ...etat.horaires.filter((h) => h.jour >= jour && !fermetureDu(h.jour))
      .map((h) => ({ x: h, du: h.jour, titre: periode({ du: h.jour, au: h.jour }), detail: `Ouvert de ${ecrireHeures(h.plages)}` }))
  ].sort((a, b) => a.du.localeCompare(b.du));
  $('fermetures-vide').hidden = aVenir.length > 0;
  $('fermetures-liste').replaceChildren(...aVenir.map(({ x, titre, detail }) => {
    const li = creer('li');
    const texte = creer('div');
    texte.append(creer('strong', '', titre), x.motif ? `${detail} (${x.motif})` : detail);
    const b = bouton('Modifier', () => modifierExistant(x));
    b.setAttribute('aria-label', `Modifier ${titre.toLowerCase()}`);
    li.append(texte, b);
    return li;
  }));
}

// ---------- Promotions ----------
const adresseImage = (image) => (image.startsWith('/') ? image : `/${image}`);
const situation = (o) => {
  const jour = aujourdhui();
  if (o.au && o.au < jour) return ['terminee', `Terminée depuis le ${jourMois(o.au)}, invisible sur le site`];
  if (o.du && o.du > jour) return ['a-venir', `Commence le ${jourMois(o.du)}`];
  return ['en-ligne', o.au ? `En cours jusqu'au ${jourMois(o.au)}` : 'En cours, sans date de fin'];
};

function afficherOffres() {
  const principale = etat.offres.find((o) => situation(o)[0] === 'en-ligne');
  $('offres-vide').hidden = etat.offres.length > 0;
  $('ajout-offre').disabled = etat.offres.length >= MAX_OFFRES;
  $('ajout-offre').textContent = etat.offres.length >= MAX_OFFRES ? `${MAX_OFFRES} promotions au maximum` : 'Ajouter une promotion';
  $('offres-liste').replaceChildren(...etat.offres.map((o) => {
    const [classe, quand] = situation(o);
    const li = creer('li', classe);
    li.classList.toggle('en-grand', o === principale);
    if (o.image) {
      const img = creer('img', o.pleinCadre ? 'vignette' : 'vignette entiere');
      img.src = adresseImage(o.image);
      img.alt = '';
      li.append(img);
    } else li.append(creer('div', 'vignette'));

    const texte = creer('div');
    texte.append(creer('h3', '', o.titre), creer('p', 'quand', quand));
    if (o === principale) texte.append(creer('p', 'place', 'Affichée en grand sur le site'));

    const actions = creer('div', 'actions');
    if (o !== principale && classe === 'en-ligne') {
      actions.append(bouton('Mettre en grand', () => {
        etat.offres = [o, ...etat.offres.filter((x) => x !== o)];
        publier(`C'est en ligne. « ${o.titre} » est affichée en grand.`);
      }));
    }
    if (classe === 'terminee') actions.append(bouton('Remettre en ligne', () => ouvrirFiche(o, true)));
    const modifier = bouton('Modifier', () => ouvrirFiche(o));
    modifier.setAttribute('aria-label', `Modifier ${o.titre}`);
    actions.append(modifier);
    li.append(texte, actions);
    return li;
  }));
}

const fiche = $('fiche');
const formulaire = $('fiche-form');
const TEXTES = ['titre', 'texte', 'prix', 'ancienPrix', 'du', 'au', 'lien', 'lienTexte', 'etiquette', 'prixDetail', 'imageAlt'];
let offreOuverte = null;
let imageFiche = '';
let departFiche = '';
let numeroFiche = 0;

const lireFiche = () => {
  const champs = formulaire.elements;
  const o = Object.fromEntries(TEXTES.map((n) => [n, champs[n].value.trim()]));
  if (o.lien && !/^[a-z]+:/i.test(o.lien)) o.lien = `https://${o.lien}`;
  o.lien = o.lien.replace(/^http:/i, 'https:');
  return {
    titre: o.titre, etiquette: o.etiquette, texte: o.texte,
    points: champs.points.value.split('\n').map((p) => p.trim()).filter(Boolean),
    prix: o.prix, ancienPrix: o.ancienPrix, prixDetail: o.prixDetail,
    image: imageFiche, imageAlt: o.imageAlt, pleinCadre: !champs.produitSeul.checked,
    lien: o.lien, lienTexte: o.lienTexte, du: o.du, au: o.au
  };
};

const afficherPhoto = () => {
  $('photo').hidden = !imageFiche;
  if (imageFiche) $('photo').src = adresseImage(imageFiche);
  $('photo-texte').textContent = imageFiche ? 'Changer la photo' : 'Ajouter une photo';
};

const signaler = (message = '', champ = null) => {
  [...formulaire.elements].forEach((el) => el.removeAttribute('aria-invalid'));
  $('fiche-erreur').textContent = message;
  if (!champ) return;
  const el = formulaire.elements[champ];
  el.setAttribute('aria-invalid', 'true');
  const details = el.closest('details');
  if (details) details.open = true;
  el.focus();
};

function ouvrirFiche(o, reprise = false) {
  numeroFiche += 1;
  offreOuverte = o;
  const d = o || { pleinCadre: true, points: [], image: '' };
  TEXTES.forEach((n) => { formulaire.elements[n].value = d[n] || ''; });
  formulaire.elements.points.value = d.points.join('\n');
  formulaire.elements.produitSeul.checked = !d.pleinCadre;
  formulaire.querySelector('details').open = false;
  imageFiche = d.image;
  afficherPhoto();
  signaler();
  $('photo-etat').textContent = '';
  $('fiche-titre').textContent = o ? 'Modifier la promotion' : 'Nouvelle promotion';
  $('fiche-supprimer').hidden = !o;
  $('fiche-valider').disabled = false;
  departFiche = JSON.stringify(lireFiche());
  fiche.showModal();
  formulaire.querySelector('.fiche-corps').scrollTop = 0;
  if (reprise) {
    // Tout est gardé sauf les dates : il ne reste qu'à donner le nouveau dernier jour
    formulaire.elements.du.value = '';
    formulaire.elements.au.value = '';
    $('fiche-titre').textContent = 'Remettre la promotion en ligne';
    formulaire.elements.au.focus();
  }
}

const quitterFiche = () => {
  if (JSON.stringify(lireFiche()) !== departFiche && !confirm('Quitter sans mettre en ligne ce que vous avez changé ?')) return;
  fiche.close();
};
$('ajout-offre').addEventListener('click', () => ouvrirFiche(null));
$('fiche-fermer').addEventListener('click', quitterFiche);
fiche.addEventListener('cancel', (e) => {
  // Fermer le sélecteur de fichier déclenche aussi « cancel »
  if (e.target !== fiche) return;
  e.preventDefault();
  quitterFiche();
});

$('fiche-supprimer').addEventListener('click', () => {
  if (!confirm(`Supprimer « ${offreOuverte.titre} » du site ?`)) return;
  etat.offres = etat.offres.filter((o) => o !== offreOuverte);
  fiche.close();
  publier('Promotion supprimée du site.');
});

formulaire.addEventListener('submit', (e) => {
  e.preventDefault();
  if ($('fiche-valider').disabled) return;
  const o = lireFiche();
  if (!o.titre) return signaler('Donnez un titre à la promotion.', 'titre');
  if (o.du && o.au && o.au < o.du) return signaler('Le dernier jour doit venir après le premier jour.', 'au');
  if (o.lien && !(URL.canParse(o.lien) && /^https:\/\/[^/]+\.[^/]+/.test(o.lien))) return signaler("Ce lien n'est pas une adresse de site valable.", 'lien');
  if (o.points.length > 4) return signaler('Gardez 4 points forts au maximum.', 'points');
  if (o.points.some((p) => p.length > 120)) return signaler('Un point fort est trop long (120 caractères au maximum).', 'points');
  etat.offres = offreOuverte ? etat.offres.map((x) => (x === offreOuverte ? o : x)) : [...etat.offres, o];
  fiche.close();
  const [situee, quand] = situation(o);
  publier(situee === 'en-ligne' ? `C'est en ligne : « ${o.titre} ».` : `Enregistré : « ${o.titre} ». ${quand}.`);
});

formulaire.addEventListener('input', () => { if ($('fiche-erreur').textContent) signaler(); });

const enBlob = (canvas, type) => new Promise((ok) => canvas.toBlob(ok, type, 0.82));
async function reduirePhoto(fichier) {
  let source;
  try {
    source = await createImageBitmap(fichier);
  } catch {
    throw new Error("Cette photo ne s'ouvre pas. Essayez avec une photo JPEG ou PNG.");
  }
  const ratio = Math.min(1, LARGEUR_PHOTO / source.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(source.width * ratio);
  canvas.height = Math.round(source.height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const webp = await enBlob(canvas, 'image/webp');
  // Safari ne sait pas créer de WebP et renvoie un PNG, bien plus lourd
  return webp?.type === 'image/webp' ? webp : enBlob(canvas, 'image/jpeg');
}

$('photo-fichier').addEventListener('change', async (e) => {
  const fichier = e.target.files[0];
  if (!fichier) return;
  const numero = numeroFiche;
  const encoreOuverte = () => numero === numeroFiche && fiche.open;
  $('photo-etat').textContent = 'Envoi de la photo…';
  $('fiche-valider').disabled = true;
  e.target.disabled = true;
  try {
    const { image } = await appeler('/admin/api/image', { method: 'POST', body: await reduirePhoto(fichier) });
    if (!encoreOuverte()) return;
    imageFiche = image;
    afficherPhoto();
    $('photo-etat').textContent = '';
  } catch (err) {
    if (encoreOuverte()) $('photo-etat').textContent = err.message;
  } finally {
    e.target.value = '';
    e.target.disabled = false;
    if (encoreOuverte()) $('fiche-valider').disabled = false;
  }
});

// ---------- Annonce ----------
// Deux messages, même fonctionnement : case, texte, dernier jour, bouton
const creerMessage = ({ cle, actif, prefixe, formulaire: idForm, nom, apres }) => {
  const el = (n) => $(`${prefixe}-${n}`);
  const m = {
    nom,
    lire: () => ({ [actif]: el(actif).checked, texte: el('texte').value.trim(), au: el('au').value }),
    modifie: () => JSON.stringify(m.lire()) !== JSON.stringify(etat[cle]),
    remplir: () => {
      el(actif).checked = etat[cle][actif];
      el('texte').value = etat[cle].texte;
      el('au').value = etat[cle].au;
      el('erreur').textContent = '';
      m.afficher();
    },
    afficher: () => {
      const v = m.lire();
      const finie = Boolean(v.au) && v.au < aujourdhui();
      el('etat').textContent = !v[actif] ? 'Ce message est masqué.'
        : finie ? `Terminé depuis le ${jourMois(v.au)} : il n'apparaît plus.`
          : v.au ? `Visible jusqu'au ${jourMois(v.au)}.` : 'Visible, sans date de fin.';
      el('publier').disabled = !m.modifie();
      apres?.(v, v[actif] && !finie);
    },
    publier: () => {
      const v = m.lire();
      if (v[actif] && !v.texte) {
        el('erreur').textContent = 'Écrivez un message, ou décochez la case.';
        el('texte').focus();
        return false;
      }
      if (v[actif] && v.au && v.au < aujourdhui()) {
        el('erreur').textContent = `Le ${jourMois(v.au)} est déjà passé : le message ne s'afficherait pas. Choisissez un jour à venir, ou effacez la date.`;
        el('au').focus();
        return false;
      }
      etat[cle] = v;
      publier(v[actif] ? "C'est en ligne : le message est à jour." : "C'est fait : le message est masqué.");
      return true;
    }
  };
  $(idForm).addEventListener('input', () => { el('erreur').textContent = ''; m.afficher(); });
  $(idForm).addEventListener('submit', (e) => { e.preventDefault(); if (m.modifie()) m.publier(); });
  return m;
};
const MESSAGES = {
  message: creerMessage({ cle: 'message', actif: 'actif', prefixe: 'g', formulaire: 'general-form', nom: 'le message en haut du site' }),
  annonce: creerMessage({
    cle: 'notification', actif: 'active', prefixe: 'n', formulaire: 'annonce-form', nom: "l'annonce en bas de l'écran",
    apres: (v, visible) => {
      $('apercu-texte').textContent = v.texte || 'Votre message';
      $('apercu-annonce').classList.toggle('masquee', !visible);
    }
  })
};

// ---------- Démarrage ----------
appeler('/admin/api/contenu').then((c) => {
  version = c.version;
  publie = {
    fermetures: c.fermetures, horaires: c.horaires || [], offres: c.offres,
    message: c.message || { actif: false, texte: '', au: '' }, notification: c.notification
  };
  etat = copie(publie);
  Object.values(MESSAGES).forEach((m) => m.remplir());
  afficherTout();
  ouvrirVue();
  $('chargement').hidden = true;
  $('pancarte').hidden = false;
  $('onglets').hidden = false;
}).catch((e) => { $('chargement').textContent = e.message; });
