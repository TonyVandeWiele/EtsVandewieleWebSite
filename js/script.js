// Ets Van de Wiele — interactions du site
document.addEventListener('DOMContentLoaded', () => {

  // Toujours repartir du haut au rechargement (comportement souhaité)
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }
  if (!location.hash) {
    setTimeout(() => window.scrollTo(0, 0), 10);
  }

  // Fermetures et promotions publiées depuis /admin. En cas de panne ou tant que rien n'est
  // publié, contenuPublie vaut null et la page garde ce qui est écrit dans le HTML.
  const contenuPublie = document.getElementById('actu')
    ? fetch('/api/contenu', { signal: AbortSignal.timeout?.(5000) })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null)
    : Promise.resolve(null);

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // =======================================================
  // 1. En-tête au scroll + bouton retour en haut
  // =======================================================
  const header = document.getElementById('header');
  const backToTopBtn = document.getElementById('backToTopBtn');

  const handleScroll = () => {
    const y = window.scrollY;
    if (header) header.classList.toggle('scrolled', y > 40);
    if (backToTopBtn) backToTopBtn.classList.toggle('show', y > 600);
  };

  window.addEventListener('scroll', handleScroll, { passive: true });
  // Au chargement la page est en haut (voir plus haut) : on ne lit la position que
  // si on arrive sur une ancre, et après le premier rendu, pour éviter un recalcul forcé
  if (location.hash) requestAnimationFrame(() => setTimeout(handleScroll, 0));

  // =======================================================
  // 2. Menu actif selon la section visible
  // =======================================================
  const navLinksList = document.querySelectorAll('.nav-links a[href^="#"]');
  const setActiveLink = (id) => {
    navLinksList.forEach(link => {
      const isActive = link.getAttribute('href') === `#${id}`;
      link.classList.toggle('active', isActive);
      if (isActive) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });
  };

  const spyObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const id = entry.target.id;
      if (Array.from(navLinksList).some(l => l.getAttribute('href') === `#${id}`)) {
        setActiveLink(id);
      }
    });
  }, { rootMargin: '-45% 0px -50% 0px' });

  document.querySelectorAll('main section[id]').forEach(s => spyObserver.observe(s));

  // =======================================================
  // 3. Menu mobile
  // =======================================================
  const hamburger = document.querySelector('.hamburger');
  const navLinks = document.querySelector('.nav-links');

  if (hamburger && navLinks) {
    const icon = hamburger.querySelector('use');

    const setMenu = (open) => {
      navLinks.classList.toggle('active', open);
      hamburger.setAttribute('aria-expanded', String(open));
      hamburger.setAttribute('aria-label', open ? 'Fermer le menu' : 'Ouvrir le menu');
      if (icon) icon.setAttribute('href', open ? '#s-xmark' : '#s-bars');
      if (header) header.classList.toggle('menu-open', open);
    };

    hamburger.addEventListener('click', () => {
      setMenu(hamburger.getAttribute('aria-expanded') !== 'true');
    });

    navLinks.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => setMenu(false));
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && navLinks.classList.contains('active')) {
        setMenu(false);
        hamburger.focus();
      }
    });

    window.matchMedia('(min-width: 1081px)').addEventListener('change', (e) => {
      if (e.matches) setMenu(false);
    });
  }

  // =======================================================
  // 4. Apparition discrète des titres de section
  // =======================================================
  const revealEls = document.querySelectorAll('.reveal');
  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(el => el.classList.add('is-visible'));
  } else {
    const revealObserver = new IntersectionObserver((entries, obs) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.2 });
    revealEls.forEach(el => revealObserver.observe(el));
  }

  // =======================================================
  // 5. Avis : copie de la liste pour une boucle continue
  // =======================================================
  const reviewLists = document.querySelectorAll('.marquee .review-list');
  // Sur téléphone / tactile, la CSS remplace le bandeau par un carrousel : pas de copie
  const swipeReviews = window.matchMedia('(max-width: 720px), (hover: none)');
  if (reviewLists.length === 2 && !reduceMotion && 'IntersectionObserver' in window) {
    // Copie faite seulement à l'approche de la section : moins de travail au chargement
    let cloned = false;
    const cloneReviews = () => {
      if (cloned) return;
      cloned = true;
      reviewLists[1].innerHTML = reviewLists[0].innerHTML;
      reviewLists[1].querySelectorAll('img').forEach(img => img.setAttribute('alt', ''));
    };
    const watchMarquee = () => {
      const marqueeObserver = new IntersectionObserver((entries, obs) => {
        if (entries.some(e => e.isIntersecting)) {
          cloneReviews();
          obs.disconnect();
        }
      }, { rootMargin: '600px 0px' });
      marqueeObserver.observe(reviewLists[0]);
    };
    if (!swipeReviews.matches) {
      watchMarquee();
    } else if (swipeReviews.addEventListener) {
      // Rotation / fenêtre agrandie : le bandeau défilant revient, il lui faut la copie
      swipeReviews.addEventListener('change', e => { if (!e.matches) cloneReviews(); });
    }
  }

  // =======================================================
  // 5b. Offres datées : masquées automatiquement hors période
  //     (attributs data-from / data-until au format AAAA-MM-JJ, bornes incluses)
  // =======================================================
  // Date du jour à l'heure belge, au format AAAA-MM-JJ
  const todayISO = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
  const enPeriode = (from, until) => (!from || todayISO >= from) && (!until || todayISO <= until);
  const isActive = (el) => enPeriode(el.dataset.from, el.dataset.until);

  const offersBlock = document.getElementById('promo-offers');
  const filterOffers = () => {
    document.querySelectorAll('[data-offer]').forEach(el => {
      if (!isActive(el)) el.remove();
    });
    if (!offersBlock) return;
    offersBlock.querySelectorAll('.actu-sidebar').forEach(aside => {
      if (!aside.querySelector('[data-offer]')) aside.remove();
    });
    const hasOffers = Boolean(offersBlock.querySelector('[data-offer]'));
    if (!hasOffers) offersBlock.querySelector('.actu-grid')?.remove();
    const empty = document.getElementById('offer-empty');
    if (empty) empty.hidden = hasOffers;
  };
  filterOffers();

  // Le texte vient d'un formulaire : toujours textContent, jamais innerHTML
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  const makeIcon = (id, viewBox) => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(NS, 'use');
    use.setAttribute('href', `#${id}`);
    svg.appendChild(use);
    return svg;
  };
  const makeImage = (offer) => {
    const img = make('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = offer.imageAlt;
    img.src = offer.image;
    return img;
  };
  const shortDate = (iso) => iso.split('-').reverse().slice(0, 2).join('/');
  const fullDate = (iso) => iso.split('-').reverse().join('/');
  const newTabNote = () => make('span', 'sr-only', ' (nouvel onglet)');
  const openInNewTab = (link, url) => {
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  };
  const makePrice = (offer) => {
    const price = make('p', 'news-price');
    price.append(make('strong', '', offer.prix));
    if (offer.ancienPrix) price.append(' ', make('s', '', offer.ancienPrix));
    if (offer.prixDetail) price.append(' ', make('span', '', offer.prixDetail));
    return price;
  };

  const makeMainOffer = (offer) => {
    const card = make('article', 'actu-main-card');
    if (offer.image) {
      const visual = make('div', `actu-visual ${offer.pleinCadre ? 'is-photo' : 'is-product'}`);
      visual.append(makeImage(offer));
      if (offer.etiquette) {
        const badge = make('span', 'actu-badge');
        badge.append(makeIcon('s-gift', '0 0 512 512'), ` ${offer.etiquette}`);
        visual.append(badge);
      }
      card.append(visual);
    }

    const content = make('div', 'actu-content');
    if (!offer.image && offer.etiquette) content.append(make('span', 'actu-tag', offer.etiquette));
    content.append(make('h4', '', offer.titre));
    if (offer.texte) content.append(make('p', '', offer.texte));
    if (offer.prix) content.append(makePrice(offer));
    if (offer.points.length) {
      const list = make('ul', 'actu-features');
      offer.points.forEach(point => {
        const li = make('li');
        li.append(makeIcon('s-check', '0 0 448 512'), ` ${point}`);
        list.append(li);
      });
      content.append(list);
    }
    if (offer.au) {
      const start = offer.du ? `du ${fullDate(offer.du)} au` : "jusqu'au";
      content.append(make('p', 'actu-period', `Période de l'action\u00a0: ${start} ${fullDate(offer.au)}`));
    }
    const actions = make('div', 'actu-actions');
    if (offer.lien) {
      const link = make('a', 'btn btn-primary', offer.lienTexte || 'En savoir plus');
      openInNewTab(link, offer.lien);
      link.append(newTabNote());
      actions.append(link);
    }
    const contact = make('a', 'text-link', 'Passer au magasin');
    contact.href = '#contact';
    actions.append(contact);
    content.append(actions);
    card.append(content);
    return card;
  };

  const makeSideOffer = (offer) => {
    const card = make(offer.lien ? 'a' : 'div', 'news-item');
    if (offer.lien) openInNewTab(card, offer.lien);
    if (offer.image) {
      const thumb = make('span', offer.pleinCadre ? 'news-thumb is-photo' : 'news-thumb');
      thumb.append(makeImage(offer));
      card.append(thumb);
    }
    const info = make('span', 'news-info');
    const label = offer.etiquette || (offer.au ? `Jusqu'au ${shortDate(offer.au)}` : '');
    if (label) info.append(make('span', 'news-date', label));
    info.append(make('span', 'news-title', offer.titre));
    if (offer.prix) {
      const price = make('span', 'news-price');
      price.append(...makePrice(offer).childNodes);
      info.append(price);
    }
    if (offer.texte) info.append(make('span', 'news-text', offer.texte));
    if (offer.lien) {
      const more = make('span', 'news-more', offer.lienTexte || 'En savoir plus');
      more.append(newTabNote());
      info.append(more);
    }
    card.append(info);
    return card;
  };

  const renderOffers = (offers) => {
    if (!offersBlock) return;
    const [main, ...others] = offers.filter(o => enPeriode(o.du, o.au));
    const grid = make('div', 'actu-grid');
    if (main) {
      const card = makeMainOffer(main);
      card.dataset.offer = '';
      grid.append(card);
    }
    if (others.length) {
      const aside = make('aside', 'actu-sidebar');
      aside.setAttribute('aria-label', 'Autres offres');
      const list = make('div', 'news-list');
      others.forEach(offer => {
        const card = makeSideOffer(offer);
        card.dataset.offer = '';
        list.append(card);
      });
      aside.append(list);
      grid.append(aside);
    }
    offersBlock.querySelector('.actu-grid')?.remove();
    offersBlock.querySelector('.promo-block-title').after(grid);
    filterOffers();
    // La hauteur de la page a changé : les animations recalculent leurs repères
    window.ScrollTrigger?.refresh();
  };

  contenuPublie.then(contenu => { if (contenu) renderOffers(contenu.offres); });

  // =======================================================
  // 6. Notification promo
  // =======================================================
  const promoToast = document.getElementById('promoToast');
  const promoSection = document.getElementById('actu');
  const storage = {
    get(key) { try { return sessionStorage.getItem(key); } catch { return null; } },
    set(key, val) { try { sessionStorage.setItem(key, val); } catch { /* stockage indisponible */ } }
  };

  const initToast = (contenu) => {
    if (!promoToast || !promoSection) return;
    const reglage = contenu?.notification;
    const toastActive = reglage ? reglage.active && enPeriode('', reglage.au) : isActive(promoToast);
    if (!toastActive) {
      promoToast.hidden = true;
      return;
    }
    if (reglage) promoToast.querySelector('.toast-sub').textContent = reglage.texte;

    const dismiss = () => {
      storage.set('promoSeen', 'true');
      promoToast.classList.remove('show');
    };

    if (storage.get('promoSeen')) {
      promoToast.hidden = true;
    } else {
      // La notification n'apparaît qu'après le hero (pour ne pas masquer les boutons)
      // et disparaît quand la section promo est à l'écran.
      let promoInView = false;
      const updateToast = () => {
        if (storage.get('promoSeen')) return;
        const pastHero = window.scrollY > window.innerHeight * 0.7;
        promoToast.classList.toggle('show', pastHero && !promoInView);
      };

      promoToast.querySelector('.toast-action')?.addEventListener('click', dismiss);
      promoToast.querySelector('.toast-close')?.addEventListener('click', dismiss);

      new IntersectionObserver((entries) => {
        entries.forEach(entry => { promoInView = entry.isIntersecting; });
        updateToast();
      }, { threshold: 0.2 }).observe(promoSection);

      window.addEventListener('scroll', updateToast, { passive: true });
    }
  };
  contenuPublie.then(initToast);

  // =======================================================
  // 7. FAQ : afficher plus de questions
  // =======================================================
  const faqList = document.getElementById('faq-list');
  const faqBtn = document.getElementById('faq-show-more');

  if (faqList && faqBtn) {
    const total = faqList.querySelectorAll('.faq-item').length;
    if (total <= 5) {
      faqBtn.hidden = true;
      faqList.classList.remove('is-collapsed');
    }

    faqBtn.addEventListener('click', () => {
      const expanded = faqList.classList.toggle('is-collapsed') === false;
      faqBtn.setAttribute('aria-expanded', String(expanded));
      faqBtn.querySelector('span').textContent = expanded ? 'Voir moins de questions' : 'Voir plus de questions';
      if (!expanded) {
        faqList.querySelectorAll('.faq-item:nth-child(n + 6)').forEach(d => d.removeAttribute('open'));
      }
    });
  }

  // =======================================================
  // 8. Statut du magasin en direct (ouvert / fermé)
  // =======================================================
  // Minutes depuis minuit. 0 = dimanche … 6 = samedi.
  const SCHEDULE = {
    0: [],
    1: [],
    2: [[540, 720], [780, 1110]],
    3: [[540, 720], [780, 1110]],
    4: [[540, 720], [780, 1110]],
    5: [[540, 720], [780, 1110]],
    6: [[540, 720], [780, 960]]
  };
  const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

  const fmt = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;

  // Publié depuis /admin. Fermetures : { du, au, motif }, bornes incluses.
  // Horaires spéciaux d'un jour : { jour, plages: [["09:00", "12:00"], …], motif }
  let fermetures = [];
  let horaires = [];
  const enMinutes = (h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
  const fermetureDu = (iso) => fermetures.find(f => iso >= f.du && iso <= f.au);
  const horaireDu = (iso) => horaires.find(h => h.jour === iso);
  const dayOf = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
  const slotsOf = (iso) => {
    if (fermetureDu(iso)) return [];
    const special = horaireDu(iso);
    return special ? special.plages.map(p => p.map(enMinutes)) : SCHEDULE[dayOf(iso)];
  };
  const hoursText = (slots) => slots.map(([s, e]) => `${fmt(s)}–${fmt(e)}`).join(' · ');
  const addDays = (iso, n) => {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const longDate = (iso) => new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', timeZone: 'UTC' })
    .replace(/^1 /, '1er ')
    .replace(' ', '\u00a0');
  const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1);

  // Heure belge, quel que soit le fuseau du visiteur
  const belgianNow = () => {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Brussels', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(new Date());
      const get = (t) => parts.find(p => p.type === t).value;
      const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
      return { day, minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10) };
    } catch {
      const d = new Date();
      return { day: d.getDay(), minutes: d.getHours() * 60 + d.getMinutes() };
    }
  };

  const computeStatus = () => {
    const { day, minutes } = belgianNow();
    const iso = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Brussels' });
    const today = slotsOf(iso);
    const slot = today.find(([s, e]) => minutes >= s && minutes < e);
    const base = { iso, day, minutes };

    if (slot) {
      return { ...base, open: true, short: `jusqu'à ${fmt(slot[1])}` };
    }

    const laterToday = today.find(([s]) => s > minutes);
    if (laterToday) {
      return { ...base, open: false, short: `rouvre à ${fmt(laterToday[0])}` };
    }

    for (let i = 1; i <= 120; i++) {
      const date = addDays(iso, i);
      const slots = slotsOf(date);
      if (slots.length) {
        const when = i === 1 ? 'demain' : i < 7 ? DAY_NAMES[dayOf(date)] : `le ${longDate(date)}`;
        return { ...base, open: false, short: `rouvre ${when} à ${fmt(slots[0][0])}` };
      }
    }
    return { ...base, open: false, short: '' };
  };

  // Remplit un indicateur « mot + détail » (barre du haut, carte contact)
  const fillBadge = (el, status) => {
    if (!el) return;
    el.classList.toggle('is-open', status.open);
    el.classList.toggle('is-closed', !status.open);
    el.querySelector('.status-word').textContent = status.open ? 'Ouvert' : 'Fermé';
    el.querySelector('.status-detail').textContent = status.short;
  };

  // Frise de la journée : plages d'ouverture + repère « maintenant » (de 8:00 à 19:30)
  const DAY_START = 480;
  const DAY_END = 1170;
  const pct = (min) => `${((Math.min(Math.max(min, DAY_START), DAY_END) - DAY_START) / (DAY_END - DAY_START)) * 100}%`;

  // Jour choisi dans la semaine de la pancarte ; null = aujourd'hui
  let chosenDay = null;

  const renderDayBar = (status) => {
    const bar = document.getElementById('hero-daybar');
    if (!bar) return;
    const iso = chosenDay || status.iso;
    const isToday = iso === status.iso;
    const slots = slotsOf(iso);
    bar.hidden = false;
    bar.replaceChildren();

    if (slots.length) {
      const track = make('div', 'day-bar-track');
      track.setAttribute('aria-hidden', 'true');
      slots.forEach(([s, e]) => {
        const seg = make('span', 'day-bar-slot');
        if (isToday && status.minutes >= e) seg.classList.add('is-past');
        seg.style.left = pct(s);
        seg.style.width = `calc(${pct(e)} - ${pct(s)})`;
        track.appendChild(seg);
      });
      if (isToday && status.minutes > DAY_START && status.minutes < DAY_END) {
        const now = make('span', 'day-bar-now');
        now.style.left = pct(status.minutes);
        track.appendChild(now);
      }
      bar.appendChild(track);
    }

    const name = isToday ? "Aujourd'hui" : `${capital(DAY_NAMES[dayOf(iso)])} ${longDate(iso)}`;
    bar.appendChild(make('p', 'day-bar-labels', `${name}\u00a0: ${slots.length ? hoursText(slots) : 'fermé'}`));
  };

  // Les 7 prochains jours : toucher un jour montre ses heures dans la frise
  const renderWeek = (status) => {
    const week = document.getElementById('hero-week');
    if (!week) return;
    const days = Array.from({ length: 7 }, (_, i) => addDays(status.iso, i));
    if (!days.includes(chosenDay)) chosenDay = null;
    const key = JSON.stringify([days[0], fermetures, horaires]);
    // Mise à jour chaque minute : ne pas recréer les boutons, le focus clavier serait perdu
    if (week.dataset.key !== key) {
      week.dataset.key = key;
      week.replaceChildren(...days.map(iso => {
        const slots = slotsOf(iso);
        const special = fermetureDu(iso) || horaireDu(iso);
        const btn = make('button', `week-day${slots.length ? '' : ' is-off'}${special ? ' is-special' : ''}`);
        btn.type = 'button';
        btn.dataset.day = iso;
        const name = DAY_NAMES[dayOf(iso)];
        btn.setAttribute('aria-label', `${capital(name)} ${longDate(iso)} : ${slots.length ? hoursText(slots) : 'fermé'}`);
        btn.append(make('span', 'week-name', name.slice(0, 3)), make('span', 'week-date', String(Number(iso.slice(8)))), make('span', 'week-mark'));
        btn.addEventListener('click', () => {
          chosenDay = iso;
          updateShopStatus();
        });
        return btn;
      }));
      week.hidden = false;
    }
    week.querySelectorAll('.week-day').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.day === (chosenDay || status.iso)));
    });
  };

  const updateShopStatus = () => {
    const status = computeStatus();
    const dayName = DAY_NAMES[status.day];

    // Pancarte du hero
    const sign = document.querySelector('.shop-sign');
    if (sign) {
      sign.classList.toggle('is-open', status.open);
      sign.classList.toggle('is-closed', !status.open);
      document.getElementById('hero-day').textContent = `Aujourd'hui, ${dayName}`;
      document.getElementById('hero-state').textContent = status.open ? 'Ouvert' : 'Fermé';
      const detail = document.getElementById('hero-status-detail');
      if (detail) detail.textContent = capital(status.short);
      renderWeek(status);
      renderDayBar(status);
    }

    fillBadge(document.getElementById('shop-status-badge'), status);
    fillBadge(document.getElementById('shop-status'), status);

    // Ligne du jour dans les horaires ; une exception remplace la ligne habituelle
    const exception = fermetureDu(status.iso) || horaireDu(status.iso);
    document.querySelectorAll('.schedule-row').forEach(row => {
      const { days, from, until } = row.dataset;
      row.classList.toggle('is-today', from
        ? status.iso >= from && status.iso <= until
        : !exception && days.split(',').map(Number).includes(status.day));
    });
  };
  updateShopStatus();
  setInterval(updateShopStatus, 60000);

  // Exceptions des deux prochaines semaines, y compris celle en cours, dans l'ordre
  const showExceptions = () => {
    const prochaines = [
      ...fermetures.map(f => ({ ...f, slots: [] })),
      ...horaires.filter(h => !fermetureDu(h.jour)).map(h => ({ du: h.jour, au: h.jour, motif: h.motif, slots: slotsOf(h.jour) }))
    ].filter(x => x.au >= todayISO && x.du <= addDays(todayISO, 14)).sort((a, b) => a.du.localeCompare(b.du));
    if (!prochaines.length) return;

    const datesOf = ({ du, au }) => {
      if (du === au) return `${DAY_NAMES[dayOf(du)]} ${longDate(du)}`;
      const debut = du.slice(0, 7) === au.slice(0, 7) ? longDate(du).split('\u00a0')[0] : longDate(du);
      return `du ${debut} au ${longDate(au)}`;
    };

    // Pancarte : seulement ce qui est à venir, le haut de la carte dit déjà tout sur aujourd'hui
    const hero = document.getElementById('hero-closure');
    const x = prochaines.find(p => p.du > todayISO);
    if (hero && x) {
      const dates = datesOf(x);
      const motif = x.motif ? ` (${x.motif})` : '';
      hero.querySelector('span').textContent = x.slots.length ? `${capital(dates)}\u00a0: ${hoursText(x.slots)}${motif}`
        : `Fermé ${dates}${motif}`;
      hero.hidden = false;
    }

    document.getElementById('contact-schedule')?.append(...prochaines.map(x => {
      const row = make('div', 'schedule-row schedule-exception');
      row.dataset.from = x.du;
      row.dataset.until = x.au;
      const dt = make('dt', '', capital(datesOf(x)));
      if (x.motif) dt.append(make('span', '', x.motif));
      row.append(dt, make('dd', x.slots.length ? '' : 'schedule-closed', x.slots.length ? hoursText(x.slots) : 'Fermé'));
      return row;
    }));
  };

  // Même information pour Google, au format prévu pour les horaires exceptionnels
  const addExceptionsToStructuredData = () => {
    const script = document.querySelector('script[type="application/ld+json"]');
    const spec = (opens, closes, validFrom, validThrough) => (
      { '@type': 'OpeningHoursSpecification', opens, closes, validFrom, validThrough });
    const exceptions = [
      ...fermetures.filter(f => f.au >= todayISO).map(f => spec('00:00', '00:00', f.du, f.au)),
      ...horaires.filter(h => h.jour >= todayISO && !fermetureDu(h.jour))
        .flatMap(h => h.plages.map(([s, e]) => spec(s, e, h.jour, h.jour)))
    ];
    if (!script || !exceptions.length) return;
    const data = JSON.parse(script.textContent);
    data.openingHoursSpecification.push(...exceptions);
    script.textContent = JSON.stringify(data);
  };

  contenuPublie.then(contenu => {
    if (!contenu) return;
    ({ fermetures, horaires = [] } = contenu);
    if (fermetures.length || horaires.length) {
      showExceptions();
      updateShopStatus();
      addExceptionsToStructuredData();
    }

    // Message général, tout en haut : sa hauteur décale le reste de la page (--message-h)
    const bandeau = document.getElementById('site-message');
    if (bandeau && contenu.message?.actif && enPeriode('', contenu.message.au)) {
      bandeau.textContent = contenu.message.texte.replace(/ (?=[:;!?€»])/g, '\u00a0');
      bandeau.hidden = false;
      const mesurer = () => document.documentElement.style.setProperty('--message-h', `${bandeau.offsetHeight}px`);
      mesurer();
      new ResizeObserver(mesurer).observe(bandeau);
    }
  });

  // =======================================================
  // 9. Conseils de saison : saison du jour ouverte d'office,
  //    puis onglets (souris + clavier)
  // =======================================================
  const tabList = document.querySelector('.season-tabs');
  const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
  const month = Number(todayISO.slice(5, 7));
  const currentSeason = month === 12 || month <= 2 ? 'winter'
    : month <= 5 ? 'spring'
      : month <= 8 ? 'summer'
        : 'autumn';

  if (tabList) {
    // Ordre : saison en cours d'abord, puis les suivantes
    const start = SEASONS.indexOf(currentSeason);
    SEASONS.slice(start).concat(SEASONS.slice(0, start)).forEach(season => {
      const btn = tabList.querySelector(`.tab-btn[data-season="${season}"]`);
      if (btn) tabList.appendChild(btn);
    });
    // Pastille « En ce moment » sur la bonne saison
    const nowBadge = tabList.querySelector('.tab-now');
    const currentBtn = tabList.querySelector(`.tab-btn[data-season="${currentSeason}"]`);
    if (nowBadge && currentBtn) currentBtn.appendChild(nowBadge);
  }

  const tabs = Array.from(document.querySelectorAll('.season-tabs .tab-btn'));

  const activateTab = (tab, focus = false) => {
    tabs.forEach(t => {
      const selected = t === tab;
      t.classList.toggle('active', selected);
      t.setAttribute('aria-selected', String(selected));
      t.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.classList.toggle('active', selected);
    });

    // Ambiance de la section : couleurs et grand nom de la saison
    const section = document.getElementById('actu');
    if (section && tab.dataset.season) section.dataset.season = tab.dataset.season;
    const ghost = document.getElementById('season-ghost');
    if (ghost && tab.dataset.label) ghost.textContent = tab.dataset.label;

    if (focus) tab.focus();
  };

  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (e) => {
      let next = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (e.key === 'Home') next = tabs[0];
      if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) {
        e.preventDefault();
        activateTab(next, true);
      }
    });
  });

  const initialTab = tabs.find(t => t.dataset.season === currentSeason);
  if (initialTab) activateTab(initialTab);
});
