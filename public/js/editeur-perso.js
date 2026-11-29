// Garde-robe : éditeur du personnage (modale). Ouvert par window.ouvrirGarderobe().
// Une ligne par catégorie (flèches gauche / droite), couleurs en pastilles,
// éléments verrouillés grisés avec leur condition de déblocage.
import { perso, apparenceComplete } from './perso.js';
import * as G from './garderobe.js';
import * as art from './art.js';
import * as sons from './sons.js';

const CLE_LOCALE = 'lm_apparence';
const h = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const chevron = (sens) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${sens < 0 ? 'M14.5 5.5 8 12l6.5 6.5' : 'M9.5 5.5 16 12l-6.5 6.5'}"/></svg>`;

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

const pastilleStyle = (e) => Array.isArray(e.c) ? `--c:${e.c[0]};--c2:${e.c[1]}` : `--c:${e.c};--c2:${e.c}`;

export async function ouvrirGarderobe() {
  if (document.querySelector('.garderobe-fond')) return;
  let moi = null, stats = null;
  try { const r = await (await fetch('/api/moi')).json(); moi = r.utilisateur; stats = r.stats; } catch {}
  const id = moi?.id || 'moi';
  const initiale = moi ? (moi.apparence || apparenceComplete(moi.id)) : (apparenceLocale() || G.apparenceAleatoire({}));
  let a = { ...apparenceComplete(id, initiale) };
  const verrouilles = () => G.CATEGORIES.flatMap(c => c.elements).filter(e => e.condition);
  const nbLibres = verrouilles().filter(e => G.debloque(e, stats)).length;

  const f = document.createElement('div'); f.className = 'modale-fond garderobe-fond';
  const lignes = G.CATEGORIES.filter(c => !c.sous).map(c => {
    const sous = G.CATEGORIES.find(x => x.sous === c.id);
    const pastilles = (cat) => `<div class="gr-pastilles" data-cat="${cat.id}" role="radiogroup" aria-label="${h(cat.nom)}">${cat.elements.map(e =>
      `<button type="button" class="gr-pastille" data-v="${e.id}" title="${h(e.nom)}" aria-label="${h(e.nom)}" style="${pastilleStyle(e)}"></button>`).join('')}</div>`;
    if (c.id === 'genre') return `<div class="gr-ligne gr-genre" data-cat="genre"><span class="gr-label">${h(c.nom)}</span>
      <div class="gr-bascule">${c.elements.map(e => `<button type="button" data-v="${e.id}">${h(e.nom)}</button>`).join('')}<i class="gr-curseur"></i></div></div>`;
    if (c.type === 'couleur') return `<div class="gr-ligne gr-seule" data-cat="${c.id}"><span class="gr-label">${h(c.nom)}</span>${pastilles(c)}</div>`;
    return `<div class="gr-ligne" data-cat="${c.id}" tabindex="0">
      <span class="gr-label">${h(c.nom)}</span>
      <div class="gr-selecteur">
        <button type="button" class="gr-fleche" data-d="-1" aria-label="Précédent">${chevron(-1)}</button>
        <div class="gr-valeur"></div>
        <button type="button" class="gr-fleche" data-d="1" aria-label="Suivant">${chevron(1)}</button>
      </div>
      ${sous ? pastilles(sous) : ''}</div>`;
  }).join('');
  f.innerHTML = `<div class="garderobe verre" role="dialog" aria-label="Mon personnage">
    <button type="button" class="btn-ico gr-fermer" data-a="fermer" aria-label="Fermer">${art.icone('croix')}</button>
    <div class="gr-scene">
      <div class="gr-lueur"></div>
      <div class="gr-podium"><div class="perso gr-apercu exp-coucou"></div><div class="gr-socle"></div></div>
      <div class="gr-actions">
        <button type="button" class="btn clair" data-a="hasard">${art.icone('des')} Aléatoire</button>
        <button type="button" class="btn braise" data-a="ok">Enregistrer</button>
      </div>
    </div>
    <div class="gr-reglages">
      <div class="gr-entete"><h2>Mon personnage</h2><span class="gr-compteur" title="Éléments débloqués">${art.icone('cadenas')} ${nbLibres} / ${verrouilles().length}</span></div>
      <div class="gr-lignes">${lignes}</div>
    </div>
  </div>`;
  document.body.append(f);
  const $ = (s) => f.querySelector(s);
  const apercu = $('.gr-apercu');
  setTimeout(() => apercu.classList.remove('exp-coucou'), 1600);

  const indexDe = (cat) => G.PAR_CATEGORIE[cat].elements.findIndex(e => e.id === a[cat]);
  const elementsBloques = () => G.CATEGORIES.map(c => G.element(c.id, a[c.id])).filter(e => !G.debloque(e, stats));

  function majApercu(anim = true) {
    apercu.innerHTML = perso(id, a);
    if (anim) { apercu.classList.remove('gr-pop'); void apercu.offsetWidth; apercu.classList.add('gr-pop'); }
    apercu.classList.toggle('gr-verrouille', elementsBloques().length > 0);
  }
  function majLigne(cat, sens = 0) {
    const ligne = f.querySelector(`.gr-ligne[data-cat="${cat}"]`);
    if (cat === 'genre') {
      ligne.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('actif', b.dataset.v === a.genre));
      ligne.querySelector('.gr-bascule').dataset.v = a.genre;
      return;
    }
    if (ligne) {
      const el = G.element(cat, a[cat]);
      const libre = G.debloque(el, stats);
      ligne.classList.toggle('gr-bloque', !libre);
      if (cat === 'bas') ligne.classList.toggle('gr-inactif', G.estLong(a.haut));
      const v = ligne.querySelector('.gr-valeur');
      if (v) {
        const pr = libre ? null : G.progression(el.condition, stats);
        const n = G.PAR_CATEGORIE[cat].elements.length;
        v.innerHTML = `<span class="gr-nom" style="--sens:${sens}">${!libre ? art.icone('cadenas') : ''}${h(el.nom)}</span>
          ${libre ? `<span class="gr-points">${G.PAR_CATEGORIE[cat].elements.map((e, i) => `<i class="${i === indexDe(cat) ? 'on' : ''} ${G.debloque(e, stats) ? '' : 'ferme'}"></i>`).join('')}</span>`
            : `<span class="gr-condition">${h(G.texteCondition(el.condition))}<b>${pr.fait} / ${pr.n}</b></span><span class="gr-barre"><i style="width:${Math.round(pr.fait / pr.n * 100)}%"></i></span>`}`;
        v.title = `${indexDe(cat) + 1} / ${n}`;
      }
    }
    f.querySelectorAll(`.gr-pastilles[data-cat="${cat}"] .gr-pastille`).forEach(b => b.classList.toggle('actif', b.dataset.v === a[cat]));
  }
  const toutMaj = () => { for (const c of G.CATEGORIES) majLigne(c.id); majApercu(); majBouton(); };
  function majBouton() {
    const bloques = elementsBloques();
    const b = $('[data-a=ok]');
    b.disabled = bloques.length > 0;
    b.innerHTML = bloques.length ? `${art.icone('cadenas')} Verrouillé` : 'Enregistrer';
  }
  function changer(cat, val, sens = 0) {
    if (a[cat] === val) return;
    a = { ...a, [cat]: val };
    majLigne(cat, sens);
    if (cat === 'haut') majLigne('bas');
    majApercu(); majBouton();
  }
  function decaler(cat, d) {
    const l = G.PAR_CATEGORIE[cat].elements;
    const i = (indexDe(cat) + d + l.length) % l.length;
    changer(cat, l[i].id, d);
    sons.sonInterface('clic');
  }
  toutMaj();

  // Le personnage s'anime de temps en temps (sans gêner la lecture)
  const EXPRESSIONS = ['exp-coucou', 'exp-rire', 'exp-louche', 'exp-choc'];
  const minuterie = setInterval(() => {
    if (apercu.className.includes('exp-')) return;
    const e = EXPRESSIONS[Math.floor(Math.random() * EXPRESSIONS.length)];
    apercu.classList.add(e); setTimeout(() => apercu.classList.remove(e), 1500);
  }, 6500);
  const expression = (e, ms = 1400) => { EXPRESSIONS.forEach(x => apercu.classList.remove(x)); apercu.classList.add(e); setTimeout(() => apercu.classList.remove(e), ms); };

  const fermer = () => { clearInterval(minuterie); removeEventListener('keydown', clavier); f.classList.add('gr-sortie'); setTimeout(() => f.remove(), 180); };
  function clavier(e) {
    if (e.key === 'Escape') fermer();
    const ligne = document.activeElement?.closest?.('.gr-ligne[data-cat]');
    if (ligne && f.contains(ligne) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); decaler(ligne.dataset.cat, e.key === 'ArrowLeft' ? -1 : 1); }
  }
  addEventListener('keydown', clavier);

  f.addEventListener('click', async (e) => {
    if (e.target === f) return fermer();
    const fl = e.target.closest('.gr-fleche');
    if (fl) return decaler(fl.closest('.gr-ligne').dataset.cat, +fl.dataset.d);
    const pa = e.target.closest('.gr-pastille');
    if (pa) { changer(pa.closest('.gr-pastilles').dataset.cat, pa.dataset.v); sons.sonInterface('clic'); return; }
    const ge = e.target.closest('.gr-genre [data-v]');
    if (ge) {
      if (ge.dataset.v === 'femme' && a.pilosite !== 'rien') { a = { ...a, pilosite: 'rien' }; majLigne('pilosite'); }
      changer('genre', ge.dataset.v); majLigne('genre'); sons.sonInterface('bascule'); return;
    }
    const act = e.target.closest('[data-a]')?.dataset.a;
    if (act === 'fermer') return fermer();
    if (act === 'hasard') {
      a = { ...apparenceComplete(id, G.apparenceAleatoire(stats)) };
      for (const c of G.CATEGORIES) majLigne(c.id, 1);
      majApercu(); majBouton(); expression('exp-rire');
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
        expression('exp-coucou', 900);
        setTimeout(fermer, 650);
      } catch (err) { toast(err.message, true); bouton.disabled = false; }
    }
  });
}

window.ouvrirGarderobe = ouvrirGarderobe;
