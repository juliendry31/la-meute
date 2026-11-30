// Garde-robe : éditeur du personnage (modale). Ouvert par window.ouvrirGarderobe().
// À gauche, le grand aperçu animé ; à droite, des onglets (Corps, Cheveux, Visage, Tenue, Accessoires)
// avec, pour chaque réglage, une grille de vignettes qui montrent le personnage avec l'élément choisi.
// Les éléments verrouillés restent essayables, avec leur condition de déblocage.
import { perso, apparenceComplete } from './perso.js';
import * as G from './garderobe.js';
import * as art from './art.js';
import * as sons from './sons.js';

const CLE_LOCALE = 'lm_apparence';
const h = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Apparence choisie avant d'avoir un compte (accueil) : gardée dans le navigateur
export function apparenceLocale() {
  try { const a = JSON.parse(localStorage.getItem(CLE_LOCALE)); return a ? G.validerApparence(a) : null; } catch { return null; }
}
export function oublierApparenceLocale() { try { localStorage.removeItem(CLE_LOCALE); } catch {} }

function toast(t, erreur = false) {
  const z = document.getElementById('toasts'); if (!z) return;
  const d = document.createElement('div'); d.className = 'toast' + (erreur ? ' erreur' : ''); d.textContent = t;
  z.append(d); setTimeout(() => d.remove(), 3800);
}

// Onglets et réglages qu'ils regroupent
const ONGLETS = [
  { id: 'corps', nom: 'Corps', cats: ['genre', 'peau'] },
  { id: 'cheveux', nom: 'Cheveux', cats: ['coiffure', 'cheveux'] },
  { id: 'visage', nom: 'Visage', cats: ['yeux', 'iris', 'pilosite', 'visage'] },
  { id: 'tenue', nom: 'Tenue', cats: ['haut', 'couleurHaut', 'bas', 'couleurBas'] },
  { id: 'accessoires', nom: 'Accessoires', cats: ['couvreChef', 'objet'] },
];
const LIBELLES = {
  genre: 'Silhouette', peau: 'Teint', coiffure: 'Coupe', cheveux: 'Couleur', yeux: 'Forme des yeux', iris: 'Couleur des yeux',
  pilosite: 'Pilosité', visage: 'Détails', haut: 'Haut', couleurHaut: 'Étoffe', bas: 'Bas', couleurBas: 'Teinte',
  couvreChef: 'Couvre-chef', objet: 'Objet tenu',
};
// Cadrage des vignettes (viewBox dans le repère du personnage) : on montre la zone concernée
const CADRES = {
  genre: '6 -12 108 162', coiffure: '17 -1 86 86', yeux: '30 30 60 48', pilosite: '26 24 68 68', visage: '26 24 68 68',
  haut: '16 64 88 88', bas: '20 84 80 66', couvreChef: '4 -26 112 112', objet: '-4 6 128 128',
};

const pastilleStyle = (e) => Array.isArray(e.c) ? `--c:${e.c[0]};--c2:${e.c[1]}` : `--c:${e.c};--c2:${e.c}`;

export async function ouvrirGarderobe() {
  if (document.querySelector('.garderobe-fond')) return;
  let moi = null, stats = null;
  try { const r = await (await fetch('/api/moi')).json(); moi = r.utilisateur; stats = r.stats; } catch {}
  const id = moi?.id || 'moi';
  const initiale = moi ? (moi.apparence || apparenceComplete(moi.id)) : (apparenceLocale() || G.apparenceAleatoire({}));
  let a = { ...apparenceComplete(id, initiale) };
  let onglet = ONGLETS[0].id;
  const verrouilles = G.CATEGORIES.flatMap(c => c.elements).filter(e => e.condition);
  const nbLibres = verrouilles.filter(e => G.debloque(e, stats)).length;

  const f = document.createElement('div'); f.className = 'modale-fond garderobe-fond';
  f.innerHTML = `<div class="garderobe" role="dialog" aria-modal="true" aria-label="Mon personnage">
    <button type="button" class="btn-ico gr-fermer" data-a="fermer" aria-label="Fermer">${art.icone('croix')}</button>
    <section class="gr-scene">
      <header class="gr-entete">
        <h2>Mon personnage</h2>
        <span class="gr-compteur" title="Éléments débloqués">${art.icone('cadenas')} ${nbLibres} / ${verrouilles.length}</span>
      </header>
      <div class="gr-estrade"><div class="gr-podium"><div class="gr-socle"></div><div class="perso gr-apercu exp-coucou"></div></div></div>
    </section>
    <section class="gr-reglages">
      <nav class="gr-onglets" role="tablist" aria-label="Catégories">${ONGLETS.map(o =>
        `<button type="button" role="tab" class="gr-onglet" data-o="${o.id}" id="gr-o-${o.id}" aria-controls="gr-panneau">${h(o.nom)}<i class="gr-alerte" aria-hidden="true">${art.icone('cadenas')}</i></button>`).join('')}<span class="gr-souligne" aria-hidden="true"></span></nav>
      <div class="gr-panneau" id="gr-panneau" role="tabpanel"></div>
    </section>
    <div class="gr-actions">
      <button type="button" class="btn gr-hasard" data-a="hasard">${art.icone('des')} Aléatoire</button>
      <button type="button" class="btn braise gr-ok" data-a="ok">Enregistrer</button>
    </div>
  </div>`;
  document.body.append(f);
  const $ = (s) => f.querySelector(s);
  const apercu = $('.gr-apercu');
  const panneau = $('.gr-panneau');
  setTimeout(() => apercu.classList.remove('exp-coucou'), 1600);

  const elementsBloques = () => G.CATEGORIES.map(c => G.element(c.id, a[c.id])).filter(e => !G.debloque(e, stats));
  const catBloquee = (cat) => !G.debloque(G.element(cat, a[cat]), stats);

  // ----- Rendu -----
  function vignette(cat, e) {
    let essai = { ...a, [cat]: e.id };
    if (cat !== 'objet') essai.objet = 'rien'; // l'objet tenu (halo de lanterne…) gênerait la lecture des autres vignettes
    if (cat === 'bas' && G.estLong(a.haut)) essai = { ...essai, haut: 'tunique' }; // on montre quand même le bas
    if (cat === 'genre' && e.id === 'femme') essai = { ...essai, pilosite: 'rien' };
    const svg = perso(id, essai).replace('viewBox="0 -16 120 166"', `viewBox="${CADRES[cat]}"`).replace('class="perso-svg', 'class="perso-svg gr-mini');
    const libre = G.debloque(e, stats);
    const titre = libre ? e.nom : `${e.nom} : ${G.texteCondition(e.condition).toLowerCase()}`;
    return `<button type="button" class="gr-vignette${libre ? '' : ' bloque'}${a[cat] === e.id ? ' actif' : ''}" role="radio" aria-checked="${a[cat] === e.id}" data-v="${e.id}" title="${h(titre)}" aria-label="${h(titre)}">
      <span class="perso">${svg}</span>${cat === 'genre' ? `<span class="gr-legende">${h(e.nom)}</span>` : ''}${libre ? '' : `<i class="gr-cadenas">${art.icone('cadenas')}</i>`}</button>`;
  }
  function verrou(cat) {
    const el = G.element(cat, a[cat]);
    if (G.debloque(el, stats)) return '';
    const pr = G.progression(el.condition, stats);
    return `<div class="gr-verrou">${art.icone('cadenas')}<span><b>${h(el.nom)}</b> · ${h(G.texteCondition(el.condition))}</span>
      <span class="gr-barre"><i style="width:${Math.round(pr.fait / pr.n * 100)}%"></i></span><em>${pr.fait} / ${pr.n}</em></div>`;
  }
  function section(catId) {
    const cat = G.PAR_CATEGORIE[catId];
    const el = G.element(catId, a[catId]);
    const inactif = catId === 'bas' || catId === 'couleurBas' ? G.estLong(a.haut) : false;
    const corps = cat.type === 'couleur'
      ? `<div class="gr-pastilles">${cat.elements.map(e => `<button type="button" class="gr-pastille${a[catId] === e.id ? ' actif' : ''}" role="radio" aria-checked="${a[catId] === e.id}" data-v="${e.id}" title="${h(e.nom)}" aria-label="${h(e.nom)}" style="${pastilleStyle(e)}"></button>`).join('')}</div>`
      : `<div class="gr-grille${catId === 'genre' ? ' gr-grille-genre' : ''}">${cat.elements.map(e => vignette(catId, e)).join('')}</div>`;
    return `<div class="gr-section${inactif ? ' gr-inactif' : ''}${cat.type === 'couleur' ? ' gr-couleurs' : ''}" data-cat="${catId}" role="radiogroup" aria-label="${h(LIBELLES[catId])}">
      <div class="gr-titre"><span>${h(LIBELLES[catId])}</span><b>${h(el.nom)}</b></div>${verrou(catId)}${corps}</div>`;
  }
  function majPanneau() {
    const o = ONGLETS.find(x => x.id === onglet);
    const haut = panneau.scrollTop;
    panneau.innerHTML = o.cats.map(section).join('');
    panneau.scrollTop = haut;
  }
  function majOnglets() {
    f.querySelectorAll('.gr-onglet').forEach(b => {
      const o = ONGLETS.find(x => x.id === b.dataset.o);
      b.classList.toggle('actif', o.id === onglet);
      b.setAttribute('aria-selected', o.id === onglet);
      b.tabIndex = o.id === onglet ? 0 : -1;
      b.classList.toggle('a-bloque', o.cats.some(catBloquee));
    });
    const actif = $('.gr-onglet.actif'), barre = $('.gr-souligne');
    barre.style.width = actif.offsetWidth + 'px';
    barre.style.transform = `translateX(${actif.offsetLeft}px)`;
  }
  function majApercu(anim = true) {
    const exp = [...apercu.classList].filter(c => c.startsWith('exp-'));
    apercu.innerHTML = perso(id, a);
    if (anim) { apercu.classList.remove('gr-pop'); void apercu.offsetWidth; apercu.classList.add('gr-pop'); }
    exp.forEach(c => apercu.classList.add(c));
  }
  function majBouton() {
    const bloques = elementsBloques();
    const b = $('[data-a=ok]');
    b.disabled = bloques.length > 0;
    b.innerHTML = bloques.length ? `${art.icone('cadenas')} Verrouillé` : 'Enregistrer';
  }
  const toutMaj = (anim = true) => { majPanneau(); majOnglets(); majApercu(anim); majBouton(); };

  function changer(cat, val) {
    if (a[cat] === val) return;
    a = { ...a, [cat]: val };
    if (cat === 'genre' && val === 'femme' && a.pilosite !== 'rien') a.pilosite = 'rien';
    toutMaj();
  }
  function decaler(cat, d) {
    const l = G.PAR_CATEGORIE[cat].elements;
    const i = (l.findIndex(e => e.id === a[cat]) + d + l.length) % l.length;
    changer(cat, l[i].id);
    sons.sonInterface('clic');
    f.querySelector(`.gr-section[data-cat="${cat}"] [data-v="${l[i].id}"]`)?.focus();
  }
  function choisirOnglet(o, focus = false) {
    if (o === onglet) return;
    onglet = o; panneau.scrollTop = 0;
    majPanneau(); majOnglets();
    sons.sonInterface('clic');
    if (focus) $(`.gr-onglet[data-o="${o}"]`).focus();
  }
  toutMaj(false);
  requestAnimationFrame(majOnglets); // la largeur des onglets dépend des polices chargées
  document.fonts?.ready.then(() => f.isConnected && majOnglets());

  // Le personnage s'anime de temps en temps (sans gêner la lecture)
  const EXPRESSIONS = ['exp-coucou', 'exp-rire', 'exp-louche', 'exp-choc'];
  const minuterie = setInterval(() => {
    if (apercu.className.includes('exp-')) return;
    const e = EXPRESSIONS[Math.floor(Math.random() * EXPRESSIONS.length)];
    apercu.classList.add(e); setTimeout(() => apercu.classList.remove(e), e === 'exp-coucou' ? 1700 : 1500);
  }, 6500);
  const expression = (e, ms = 1400) => { EXPRESSIONS.forEach(x => apercu.classList.remove(x)); apercu.classList.add(e); setTimeout(() => apercu.classList.remove(e), ms); };
  const auRedim = () => majOnglets();
  addEventListener('resize', auRedim);

  const fermer = () => { clearInterval(minuterie); removeEventListener('keydown', clavier); removeEventListener('resize', auRedim); f.classList.add('gr-sortie'); setTimeout(() => f.remove(), 180); };
  function clavier(e) {
    if (e.key === 'Escape') return fermer();
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const d = e.key === 'ArrowLeft' ? -1 : 1;
    const ici = document.activeElement;
    if (!ici || !f.contains(ici)) return;
    if (ici.classList.contains('gr-onglet')) {
      e.preventDefault();
      const i = ONGLETS.findIndex(o => o.id === onglet);
      return choisirOnglet(ONGLETS[(i + d + ONGLETS.length) % ONGLETS.length].id, true);
    }
    const sec = ici.closest('.gr-section[data-cat]');
    if (sec) { e.preventDefault(); decaler(sec.dataset.cat, d); }
  }
  addEventListener('keydown', clavier);

  f.addEventListener('click', async (e) => {
    if (e.target === f) return fermer();
    const og = e.target.closest('.gr-onglet');
    if (og) return choisirOnglet(og.dataset.o);
    const choix = e.target.closest('.gr-vignette, .gr-pastille');
    if (choix) {
      const cat = choix.closest('.gr-section').dataset.cat;
      changer(cat, choix.dataset.v);
      sons.sonInterface(cat === 'genre' ? 'bascule' : 'clic');
      f.querySelector(`.gr-section[data-cat="${cat}"] [data-v="${choix.dataset.v}"]`)?.focus({ preventScroll: true });
      return;
    }
    const act = e.target.closest('[data-a]')?.dataset.a;
    if (act === 'fermer') return fermer();
    if (act === 'hasard') {
      a = { ...apparenceComplete(id, G.apparenceAleatoire(stats)) };
      toutMaj(); expression('exp-rire');
      return;
    }
    if (act === 'ok') {
      const bouton = e.target.closest('[data-a]');
      if (bouton.disabled) return;
      bouton.disabled = true;
      try {
        let enregistree = a;
        if (moi) {
          const r = await fetch('/api/apparence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ apparence: a }) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.erreur || 'Erreur réseau');
          enregistree = j.apparence;
        } else {
          localStorage.setItem(CLE_LOCALE, JSON.stringify(a));
        }
        dispatchEvent(new CustomEvent('apparence', { detail: enregistree }));
        expression('exp-coucou', 1100);
        setTimeout(fermer, 900);
      } catch (err) { toast(err.message, true); bouton.disabled = false; }
    }
  });
}

window.ouvrirGarderobe = ouvrirGarderobe;
