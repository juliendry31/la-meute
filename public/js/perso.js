// Personnages de La Meute : un villageois par joueur. Par défaut son apparence est générée depuis
// son identifiant (traits(id)) ; le joueur peut la personnaliser dans la garde-robe (apparence explicite).
// Toutes les parties (yeux, bouches, sourcils, bras) existent dans le SVG ;
// le CSS choisit lesquelles afficher selon l'état (parle, dort, mort, réactions…) et les anime.
import { CATEGORIES, PAR_CATEGORIE, element } from './garderobe.js';

const TRAIT = '#221822';
// Tirages par défaut (mêmes listes et mêmes ordres qu'avant la garde-robe : les villageois ne changent pas)
const D_PEAUX = ['claire', 'doree', 'halee', 'cuivree', 'brune', 'ebene'];
const D_CHEVEUX = ['noir', 'brun', 'chatain', 'blond', 'roux', 'blanc', 'ardoise', 'prune'];
const D_TENUES = ['garance', 'indigo', 'mousse', 'cuir', 'ocre', 'sarcelle', 'lie', 'cendre'];
const D_HABITS = ['tunique', 'tablier', 'gilet', 'cape', 'robe', 'bure', 'gilet', 'tablier'];
const D_OBJETS = ['rien', 'fourche', 'lanterne', 'panier', 'baton', 'livre', 'rien', 'fourche'];
const D_PILOSITE = ['rien', 'rien', 'rien', 'moustache', 'barbe-courte', 'rien'];
const D_PANTALONS = ['ardoise', 'terre', 'marine', 'sapin'];
const D_IRIS = ['marron', 'bleu', 'vert', 'noisette', 'violet', 'canard'];
const D_COIFFURES = ['court', 'meche', 'long', 'chignon', 'herisse', 'boucle', 'tresses', 'rase'];
const D_ACCESSOIRES = ['aucun', 'aucun', 'paille', 'beret', 'capuche', 'coiffe', 'fichu', 'barbe', 'bonnet', 'paille', 'lunettes', 'capuche'];

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const choix = (t, h, k) => t[(h >>> (k * 3)) % t.length];

// Apparence par défaut d'un joueur (ids du catalogue), générée depuis son identifiant.
export function apparenceParDefaut(id) {
  const h = hash(id), h2 = hash(id + '#');
  const acc = choix(D_ACCESSOIRES, h2, 2);
  const habit = choix(D_HABITS, h2, 5);
  const coiffure = choix(D_COIFFURES, h, 4);
  let pilosite = choix(D_PILOSITE, h, 6);
  if (acc === 'barbe') pilosite = 'barbe';
  const femme = pilosite === 'rien' && (['long', 'chignon', 'tresses'].includes(coiffure) || habit === 'robe');
  return {
    genre: femme ? 'femme' : 'homme', peau: choix(D_PEAUX, h, 0), coiffure, cheveux: choix(D_CHEVEUX, h, 1),
    yeux: 'ronds', iris: choix(D_IRIS, h2, 4), pilosite,
    visage: acc === 'lunettes' ? 'lunettes' : (h2 >>> 20) % 5 === 0 ? 'taches' : 'rien',
    haut: habit, couleurHaut: habit === 'bure' ? 'cuir' : choix(D_TENUES, h, 2), bas: 'pantalon', couleurBas: choix(D_PANTALONS, h2, 0),
    couvreChef: ['barbe', 'lunettes'].includes(acc) ? 'aucun' : acc, objet: choix(D_OBJETS, h2, 6),
  };
}

// Apparence complète : celle du joueur si elle existe (ids connus uniquement), sinon celle par défaut.
export function apparenceComplete(id, apparence) {
  const a = apparenceParDefaut(id);
  if (apparence && typeof apparence === 'object') for (const c of CATEGORIES) if (element(c.id, apparence[c.id])) a[c.id] = apparence[c.id];
  return a;
}

// Traits de rendu (couleurs résolues) d'un joueur.
export function traits(id, apparence) {
  const a = apparenceComplete(id, apparence);
  const h = hash(id);
  const c = (cat) => element(cat, a[cat]).c;
  return {
    ...a, peauC: c('peau'), cheveuxC: c('cheveux'), irisC: c('iris'), tenue: c('couleurHaut'), pantalon: c('couleurBas'),
    delai: (h % 1000) / 1000, uid: 'p' + (hash(id + JSON.stringify(a)) % 1e8).toString(36),
  };
}

// ---------- Cheveux ----------
function coiffure(t, c) {
  const s = `fill="${c}" stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round"`;
  const reflet = `<path d="M40 36 Q50 28 64 29" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="3" stroke-linecap="round"/>`;
  const meches = `<path d="M46 34 Q50 40 48 46 M60 30 Q62 37 58 42 M72 33 Q75 39 72 44" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.8" stroke-linecap="round"/>`;
  switch (t) {
    case 'court': return { avant: `<path ${s} d="M29 58 C26 34 40 22 60 22 C80 22 94 34 91 58 C88 46 82 40 74 38 C70 45 62 47 55 41 C50 46 42 45 38 41 C33 46 31 51 29 58 Z"/>${meches}${reflet}` };
    case 'meche': return { avant: `<path ${s} d="M28 62 C22 36 38 21 62 21 C84 21 96 36 91 58 C86 42 76 34 62 34 C58 44 50 52 40 55 C35 57 31 59 28 62 Z"/>${meches}${reflet}` };
    case 'long': return {
      arriere: `<path ${s} d="M27 56 Q24 22 60 22 Q96 22 93 56 L96 100 Q87 106 80 98 L80 62 L40 62 L40 98 Q33 106 24 100 Z"/>`,
      avant: `<path ${s} d="M29 56 C29 34 42 24 60 24 C78 24 91 34 91 56 C84 46 74 42 66 44 C62 40 58 40 54 44 C46 42 36 46 29 56 Z"/>${meches}${reflet}` };
    case 'carre': return {
      arriere: `<path ${s} d="M27 56 Q24 22 60 22 Q96 22 93 56 L94 80 Q90 85 83 82 L82 62 L38 62 L37 82 Q30 85 26 80 Z"/>`,
      avant: `<path ${s} d="M29 57 C28 33 42 23 60 23 C78 23 92 33 91 57 C88 50 86 46 84 44 Q72 47 60 46 Q48 47 36 44 C34 46 32 50 29 57 Z"/><path d="M42 44 L43 38 M52 46 L52 39 M62 46 L63 39 M73 45 L73 38" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1.6" stroke-linecap="round"/>${reflet}` };
    case 'queue': return {
      arriere: `<g ${s}><path d="M76 30 Q102 30 100 62 Q99 84 90 98 Q84 86 87 68 Q89 46 72 38 Z"/></g><path d="M90 60 Q94 74 90 88" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1.6" stroke-linecap="round"/>`,
      avant: `<path ${s} d="M29 57 C28 34 42 24 60 24 C78 24 92 34 91 57 C87 45 76 37 62 37 C48 37 36 44 29 57 Z"/><path d="M40 44 Q52 34 70 34 M46 48 Q58 39 76 38" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1.6" stroke-linecap="round"/><path d="M79 27.5 L86 30.5 L83.5 36 L76.5 33 Z" fill="#7e2c24" stroke="${TRAIT}" stroke-width="1.6" stroke-linejoin="round"/>${reflet}` };
    case 'chignon': return { avant: `<circle ${s} cx="60" cy="20" r="11"/><path d="M53 16 Q60 12 66 17" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1.6"/><path ${s} d="M29 57 C29 35 42 26 60 26 C78 26 91 35 91 57 C84 45 72 40 60 40 C48 40 36 45 29 57 Z"/>${reflet}` };
    case 'herisse': return { avant: `<path ${s} d="M30 57 C28 42 33 31 41 27 Q41 21 47 22 Q51 17 57 21 Q62 16 67 21 Q73 18 76 24 Q83 25 82 31 C89 37 92 46 90 58 Q86 46 74 41 Q66 46 58 42 Q48 47 40 43 Q33 48 30 57 Z"/>` };
    case 'boucle': return { avant: `<g ${s}>${[[30, 52, 7], [90, 52, 7], [36, 40, 10], [84, 40, 10], [46, 30, 11], [74, 30, 11], [60, 26, 12]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g><g fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2" stroke-linecap="round"><path d="M41 36 q4 -4 8 -3"/><path d="M55 22 q4 -4 9 -2"/><path d="M70 26 q4 -3 8 -1"/></g>` };
    case 'tresses': return {
      arriere: `<g ${s}><path d="M30 60 Q22 80 30 104 Q36 108 38 100 Q32 82 38 64 Z"/><path d="M90 60 Q98 80 90 104 Q84 108 82 100 Q88 82 82 64 Z"/></g>`,
      avant: `<path ${s} d="M29 57 C29 35 42 25 60 25 C78 25 91 35 91 57 C80 44 70 40 60 47 C50 40 40 44 29 57 Z"/>${meches}${reflet}` };
    case 'chauve': return { avant: `<path d="M42 38 Q50 31 62 31" fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="3" stroke-linecap="round"/>` };
    default: return { avant: `<path fill="${c}" opacity=".5" d="M34 46 Q42 30 60 29 Q78 30 86 46 Q74 38 60 38 Q46 38 34 46 Z"/>` };
  }
}

// ---------- Couvre-chefs ----------
// Hauteur au-dessus de la tête : la couronne du chef se pose plus haut sur les grands chapeaux.
const HAUTEUR_CHAPEAU = { sorciere: 10, plume: 12, chasseur: 8, loup: 10, paille: 4, casque: 4, bonnet: 2 };
const CACHE_CHEVEUX = { capuche: 'tout', loup: 'tout', casque: 'avant' };

function fleur(x, y, c, r = 3.4) {
  const p = [0, 72, 144, 216, 288].map(a => { const t = a * Math.PI / 180; return `<circle cx="${(x + Math.cos(t) * r * .8).toFixed(1)}" cy="${(y + Math.sin(t) * r * .8).toFixed(1)}" r="${r * .62}"/>`; }).join('');
  return `<g fill="${c}" stroke="${TRAIT}" stroke-width="1.1">${p}</g><circle cx="${x}" cy="${y}" r="${r * .45}" fill="#f2c94c" stroke="${TRAIT}" stroke-width=".9"/>`;
}

function couvreChef(a, tenue) {
  const s = `stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round"`;
  switch (a) {
    case 'paille': return `<g ${s}><ellipse cx="60" cy="33" rx="42" ry="9" fill="#d8b562"/><path fill="#c9a24a" d="M38 33 Q40 12 60 12 Q80 12 82 33 Z"/><path fill="#7e2c24" stroke="none" d="M39 27 H81 V32 H39 Z"/></g>`;
    case 'beret': return `<g ${s}><path fill="${tenue[1]}" d="M28 40 Q30 16 62 16 Q92 18 92 36 Q80 30 62 32 Q42 33 28 40 Z"/><circle cx="62" cy="15" r="3" fill="${tenue[1]}"/></g>`;
    case 'capuche': return `<path ${s} fill="${tenue[1]}" d="M22 74 Q16 16 60 14 Q104 16 98 74 Q92 62 90 50 Q86 30 60 30 Q34 30 30 50 Q28 62 22 74 Z"/><path d="M34 30 Q60 18 86 30" fill="none" stroke="#fff" stroke-opacity=".15" stroke-width="3" stroke-linecap="round"/>`;
    case 'bandana': return `<g ${s}><path fill="#8e2f28" d="M29 47 Q31 26 60 24 Q89 26 91 47 Q76 38 60 38 Q44 38 29 47 Z"/><path fill="#8e2f28" d="M90 44 L103 40 L99 52 Z"/></g><g fill="#fff" opacity=".3"><circle cx="46" cy="33" r="1.6"/><circle cx="60" cy="29" r="1.6"/><circle cx="74" cy="33" r="1.6"/></g>`;
    case 'bonnet': return `<g ${s}><path fill="${tenue[0]}" d="M30 44 Q30 14 60 14 Q90 14 90 44 Z"/><rect x="27" y="38" width="66" height="10" rx="5" fill="#d8cfbd"/></g>`;
    case 'coiffe': return `<g ${s}><path fill="#ece4d2" d="M27 58 C24 30 40 18 60 18 C80 18 96 30 93 58 C88 44 78 36 60 36 C42 36 32 44 27 58 Z"/><path d="M36 32 Q60 24 84 32" fill="none" stroke="#c9bea8" stroke-width="2"/><path fill="#ece4d2" d="M30 60 L26 74 L33 72 Z M90 60 L94 74 L87 72 Z"/></g>`;
    case 'fichu': return `<g ${s}><path fill="${tenue[0]}" d="M28 52 C26 28 42 20 60 20 C78 20 94 28 92 52 C86 42 76 38 60 38 C44 38 34 42 28 52 Z"/><path fill="${tenue[1]}" d="M84 44 L98 58 L88 60 Z"/><g fill="#fff" opacity=".35" stroke="none"><circle cx="44" cy="30" r="2"/><circle cx="58" cy="26" r="2"/><circle cx="72" cy="28" r="2"/><circle cx="52" cy="34" r="1.6"/><circle cx="66" cy="33" r="1.6"/></g></g>`;
    case 'chasseur': return `<g ${s}><path fill="#4f3a2a" d="M16 38 Q30 28 60 29 Q92 28 104 34 Q96 42 60 41 Q28 42 16 38 Z"/><path fill="#5e4632" d="M40 34 Q38 14 52 12 Q60 17 68 12 Q82 14 80 34 Q60 37 40 34 Z"/><path fill="#2e211a" stroke="none" d="M40.5 28 Q60 31 79.5 28 L80 33.5 Q60 36.5 40 33.5 Z"/></g><path d="M76 31 Q90 16 100 4" fill="none" stroke="${TRAIT}" stroke-width="5" stroke-linecap="round"/><path d="M76 31 Q90 16 100 4" fill="none" stroke="#3f7a4a" stroke-width="3" stroke-linecap="round"/><path d="M80 26 l-3 -4 M85 20 l-3 -5 M90 14 l-2 -5 M83 25 l4 1 M88 19 l4 0 M93 13 l4 -1" stroke="#2c5a36" stroke-width="1.3" stroke-linecap="round"/><path d="M50 16 Q52 22 50 28" fill="none" stroke="#000" stroke-opacity=".25" stroke-width="1.6"/>`;
    case 'fleurs': return `<path d="M30 42 Q34 30 60 28 Q86 30 90 42" fill="none" stroke="${TRAIT}" stroke-width="6" stroke-linecap="round"/><path d="M30 42 Q34 30 60 28 Q86 30 90 42" fill="none" stroke="#4f7d3c" stroke-width="3.4" stroke-linecap="round"/>`
      + [[33, 38, -40], [46, 30, -15], [74, 30, 15], [87, 38, 40]].map(([x, y, r]) => { const k = r * Math.PI / 180, dx = Math.cos(k) * 4.6, dy = Math.sin(k) * 4.6, nx = -Math.sin(k) * 2.4, ny = Math.cos(k) * 2.4, f = (v) => v.toFixed(1);
        return `<path d="M${f(x - dx)} ${f(y - dy)} Q${f(x + nx)} ${f(y + ny)} ${f(x + dx)} ${f(y + dy)} Q${f(x - nx)} ${f(y - ny)} ${f(x - dx)} ${f(y - dy)} Z" fill="#6c9e4c" stroke="${TRAIT}" stroke-width="1.1"/>`; }).join('')
      + fleur(39, 34, '#f4f0e6') + fleur(52, 28.5, '#e58fa6', 3.8) + fleur(60, 27, '#f4f0e6', 3) + fleur(68, 28.5, '#8fb0e5', 3.8) + fleur(81, 34, '#e58fa6');
    case 'sorciere': return `<g ${s}><ellipse cx="60" cy="34" rx="45" ry="9" fill="#2c2238"/><path fill="#352a45" d="M38 34 Q44 8 56 -6 Q64 -16 78 -20 Q70 -8 72 6 Q74 22 82 34 Q60 38 38 34 Z"/><path fill="#6b2f6e" d="M39.5 27 Q60 31 80.5 27 L82 33.5 Q60 37.5 38.5 33.5 Z"/><rect x="55" y="27.5" width="9" height="7.5" rx="1.5" fill="#d9b04f" stroke-width="1.6"/></g><rect x="57.8" y="29.6" width="3.4" height="3.2" fill="#2c2238"/><path d="M48 12 Q56 2 64 -6" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="3" stroke-linecap="round"/>`;
    case 'loup': return `<g ${s}><path fill="#6f6a6a" d="M22 76 Q14 18 60 14 Q106 18 98 76 Q92 62 90 50 Q86 32 60 32 Q34 32 30 50 Q28 62 22 76 Z"/><path fill="#6f6a6a" d="M30 30 L28 4 L46 20 Z M90 30 L92 4 L74 20 Z"/><path fill="#c9a6a0" stroke="none" d="M32 24 L31 11 L41 20 Z M88 24 L89 11 L79 20 Z"/><path fill="#5a5556" d="M40 30 Q60 16 80 30 Q74 42 60 44 Q46 42 40 30 Z"/><ellipse cx="60" cy="40" rx="4.4" ry="3" fill="#1d1618" stroke-width="1.4"/></g><path d="M48 30 L53 32 M72 30 L67 32" stroke="#f2c14e" stroke-width="2" stroke-linecap="round"/><path d="M26 60 l5 -6 l1 8 l5 -6 M94 60 l-5 -6 l-1 8 l-5 -6" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.4"/><path d="M36 30 Q60 16 84 30" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="3" stroke-linecap="round"/>`;
    case 'casque': return `<g ${s}><path fill="#8f98a3" d="M29 52 Q28 16 60 15 Q92 16 91 52 Q76 44 60 44 Q44 44 29 52 Z"/><path fill="#6f7782" d="M27.5 46 Q60 36 92.5 46 L93 53 Q60 44 27 53 Z"/><path fill="#6f7782" d="M57 43 H63 V66 Q60 69 57 66 Z"/><path d="M60 16 V40" stroke="#6f7782" stroke-width="3"/></g><g fill="#d6dbe0" stroke="${TRAIT}" stroke-width="1"><circle cx="36" cy="47" r="1.5"/><circle cx="48" cy="43.5" r="1.5"/><circle cx="72" cy="43.5" r="1.5"/><circle cx="84" cy="47" r="1.5"/></g><path d="M38 34 Q46 22 58 20" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="3" stroke-linecap="round"/>`;
    case 'plume': return `<path d="M70 26 Q60 2 28 -2 Q42 8 46 16 Q36 14 30 18 Q46 22 54 28 Z" fill="#efe9dc" stroke="${TRAIT}" stroke-width="1.8" stroke-linejoin="round"/><path d="M68 26 Q56 10 34 2" fill="none" stroke="#bdb4a2" stroke-width="1.4"/><g ${s}><path fill="${tenue[1]}" d="M14 36 Q24 26 60 28 Q98 26 106 32 Q100 44 60 42 Q22 44 14 36 Z"/><path fill="${tenue[1]}" d="M40 34 Q40 14 60 13 Q80 14 80 34 Q60 37 40 34 Z"/><path fill="#d9b04f" d="M40.5 28.5 Q60 31.5 79.5 28.5 L80 33.5 Q60 36.5 40 33.5 Z"/></g><path d="M46 18 Q54 15 62 15" fill="none" stroke="#fff" stroke-opacity=".14" stroke-width="3" stroke-linecap="round"/>`;
    default: return '';
  }
}

// ---------- Visage ----------
function visage(v, peau) {
  const s = `stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round"`;
  switch (v) {
    case 'taches': return `<g fill="#9a5a3a" opacity=".5">${[[40, 67], [43, 70], [45, 66], [75, 66], [77, 70], [80, 67]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r=".9"/>`).join('')}</g>`;
    case 'lunettes': return `<g class="lunettes" fill="rgba(200,230,255,.25)" ${s}><circle cx="47" cy="60" r="8.5"/><circle cx="73" cy="60" r="8.5"/><path d="M55.5 60 H64.5" fill="none"/></g>`;
    case 'cicatrice': return `<path d="M75 45 L81 70" stroke="#7a3a2e" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/><path d="M75 51 l4 -1 M77 57 l4 -1 M78.6 63 l4 -1" stroke="#7a3a2e" stroke-opacity=".45" stroke-width="1.3" stroke-linecap="round"/>`;
    case 'bandeau': return `<path d="M30 46 Q60 40 90 56" fill="none" stroke="${TRAIT}" stroke-width="3.4"/><path d="M30 46 Q60 40 90 56" fill="none" stroke="#2a2124" stroke-width="1.8"/><path fill="#2a2124" ${s} d="M65 55 Q73 52 81 56 Q82 65 73 67 Q65 66 65 55 Z"/>`;
    default: return '';
  }
}

// ---------- Pilosité ----------
function pilosite(p, c) {
  const fin = `stroke="${TRAIT}" stroke-width="1.6" stroke-linejoin="round"`;
  const moustache = `<path fill="${c}" ${fin} d="M51 72.5 Q55 69 60 71 Q65 69 69 72.5 Q65 74.5 60 73 Q55 74.5 51 72.5 Z"/>`;
  switch (p) {
    case 'moustache': return { apres: moustache };
    case 'gauloise': return { apres: `<path fill="${c}" ${fin} d="M50 72 Q55 68 60 70.5 Q65 68 70 72 Q72.5 77 71.5 83 Q68 76 60 73.5 Q52 76 48.5 83 Q47.5 77 50 72 Z"/>` };
    case 'barbe-courte': return { avant: `<path fill="${c}" opacity=".35" d="M34 64 Q36 86 60 87 Q84 86 86 64 Q82 78 72 80 Q60 84 48 80 Q38 78 34 64 Z"/>` };
    case 'bouc': return { avant: `<path fill="${c}" ${fin} d="M54 80.5 Q57 82.5 60 82.5 Q63 82.5 66 80.5 Q66 90 60 93 Q54 90 54 80.5 Z"/>`, apres: moustache };
    case 'barbe': return { avant: `<path fill="${c}" stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round" d="M32 62 Q33 97 60 100 Q87 97 88 62 Q84 75 73 77 Q67 82 60 82 Q53 82 47 77 Q36 75 32 62 Z"/><path d="M46 86 Q50 92 54 94 M74 86 Q70 92 66 94 M60 88 V96" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="1.5" stroke-linecap="round"/>`, apres: moustache };
    case 'favoris': return { avant: `<path fill="${c}" ${fin} d="M30.5 50 Q30 64 36 75 Q39.5 66 37.5 51 Z M89.5 50 Q90 64 84 75 Q80.5 66 82.5 51 Z"/>` };
    default: return {};
  }
}

// ---------- Objets ----------
function objetDroite(o) {
  const s = `stroke="${TRAIT}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
  const manche = (d, c = '#8a6238') => `<path d="${d}" stroke="${TRAIT}" stroke-width="6" stroke-linecap="round" fill="none"/><path d="${d}" stroke="${c}" stroke-width="3.2" stroke-linecap="round" fill="none"/>`;
  switch (o) {
    case 'fourche': return `${manche('M88 40 L85 150')}<path fill="none" ${s} stroke-width="5" d="M78 44 Q88 50 98 44 M78 44 L77 26 M88 46 L88 24 M98 44 L99 26"/><path fill="none" stroke="#b9c0c8" stroke-width="2.4" stroke-linecap="round" d="M78 44 Q88 50 98 44 M78 44 L77 26 M88 46 L88 24 M98 44 L99 26"/>`;
    case 'lanterne': return `<g><path d="M86.5 126 V132" stroke="${TRAIT}" stroke-width="2"/><path fill="#3a2e22" ${s} d="M80 132 H93 L91.5 135 H81.5 Z"/><rect x="81.5" y="135" width="10" height="13" rx="1.5" fill="#ffd27a" ${s}/><path d="M86.5 135 V148 M81.5 141.5 H91.5" stroke="${TRAIT}" stroke-width="1.4"/><path fill="#3a2e22" ${s} d="M81 148 H92 L90.5 151 H82.5 Z"/><circle class="halo-lanterne" cx="86.5" cy="141" r="18" fill="#ffcf7a" opacity=".22"/></g>`;
    case 'baton': return `${manche('M90 60 L86 152', '#7a5432')}${manche('M90 60 Q96 54 92 48', '#7a5432')}`;
    case 'hache': return `${manche('M89 74 L86 146', '#7a5432')}<path fill="#a9b1ba" ${s} d="M88 72 Q99 63 106 70 Q104 82 96 88 Q93 80 88 82 Z"/><path d="M98 68 Q104 76 98 85" fill="none" stroke="#e6ebef" stroke-width="1.6" stroke-linecap="round"/><path fill="#5a3f28" ${s} d="M85.5 70 H91.5 V84 H85.5 Z"/>`;
    case 'arbalete': return `${manche('M88 92 L87 140', '#6e4a2c')}<path d="M72 104 Q88 92 104 104" fill="none" stroke="${TRAIT}" stroke-width="5.4" stroke-linecap="round"/><path d="M72 104 Q88 92 104 104" fill="none" stroke="#5a3f28" stroke-width="3" stroke-linecap="round"/><path d="M72 104 L88 110 L104 104" fill="none" stroke="#e6dcc6" stroke-width="1.2"/><path d="M88 110 L88 84" stroke="${TRAIT}" stroke-width="3.6" stroke-linecap="round"/><path d="M88 110 L88 84" stroke="#c9b27a" stroke-width="1.8" stroke-linecap="round"/><path fill="#b9c0c8" ${s} stroke-width="1.4" d="M85 86 L88 79 L91 86 Z"/>`;
    default: return '';
  }
}
function objetGauche(o) {
  const s = `stroke="${TRAIT}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"`;
  switch (o) {
    case 'panier': return `<g><path fill="none" ${s} stroke-width="3" d="M24 118 Q34 100 44 118"/><path fill="#b98a4e" ${s} d="M20 118 H48 L45 134 Q34 137 23 134 Z"/><path d="M22 124 H46 M23 129 H45 M30 118 L31 135 M38 118 L37 135" stroke="#7a5428" stroke-width="1.3"/><circle cx="29" cy="116" r="4" fill="#c0392b" ${s} stroke-width="1.4"/><circle cx="38" cy="115" r="4" fill="#d9a441" ${s} stroke-width="1.4"/></g>`;
    case 'livre': return `<g><path fill="#6e2a22" ${s} d="M23 115 L42.5 110.8 L45.6 125.5 L26.1 129.6 Z"/><path d="M26.3 117.6 L40 114.7 M28.2 126.4 L41.9 123.5" stroke="#d9b062" stroke-width="1.4"/><path d="M42.5 110.8 L45.6 125.5" stroke="#efe3c8" stroke-width="1.2"/></g>`;
    case 'bougie': return `<g><circle class="halo-lanterne" cx="33" cy="100" r="14" fill="#ffcf7a" opacity=".22"/><path fill="#b9a27a" ${s} d="M24 120 Q33 125 42 120 L40 117 H26 Z"/><rect x="29.5" y="104" width="7" height="14" rx="1.5" fill="#efe6cf" ${s}/><path fill="#ffb547" ${s} stroke-width="1.2" d="M33 94 Q37 99 33 103 Q29 99 33 94 Z"/><path d="M33 103 V105" stroke="${TRAIT}" stroke-width="1.2"/></g>`;
    case 'boule': return `<g><circle class="halo-lanterne" cx="33" cy="110" r="15" fill="#9b8cff" opacity=".22"/><path fill="#6e4a2c" ${s} d="M25 121 L41 121 L38 116 H28 Z"/><circle cx="33" cy="109" r="8.5" fill="#7d8cf0" ${s}/><circle cx="33" cy="109" r="8.5" fill="#d7e2ff" opacity=".35"/><path d="M29 105 Q31 103 34 103" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></g>`;
    case 'fiole': return `<g><path fill="#cfe9df" ${s} d="M30 100 H36 V106 Q42 109 42 115 Q42 123 33 123 Q24 123 24 115 Q24 109 30 106 Z"/><path fill="#35b37a" d="M25.6 114 Q33 111 40.4 114 Q41 121.6 33 121.6 Q25 121.6 25.6 114 Z"/><rect x="29" y="96.5" width="8" height="4.5" rx="1.2" fill="#8a6238" ${s} stroke-width="1.4"/><circle cx="30" cy="116" r="1.3" fill="#fff" opacity=".6"/></g>`;
    default: return '';
  }
}

// ---------- Silhouettes ----------
const TORSE = {
  homme: 'M37 128 Q34 104 39 93 Q46 85 60 84 Q74 85 81 93 Q86 104 83 128 Q83 133 77 133 L43 133 Q37 133 37 128 Z',
  femme: 'M39 129 Q39 120 43 112 Q38 102 41 93 Q47 85 60 84 Q73 85 79 93 Q82 102 77 112 Q81 120 81 129 Q81 133 76 133 L44 133 Q39 133 39 129 Z',
};
const VISAGE_F = {
  homme: 'M30 55 C30 33 44 26 60 26 C76 26 90 33 90 55 C90 72 80 87 60 87 C40 87 30 72 30 55 Z',
  femme: 'M31 55 C31 33 44 26 60 26 C76 26 89 33 89 55 C89 71 79 85 60 86.5 C41 85 31 71 31 55 Z',
};
// Formes d'yeux : [rx, ry, paupière gauche (dessinée pour l'œil gauche, symétrisée)]
const FORMES_YEUX = {
  ronds: { rx: 5.4, ry: 6, iris: 4, lid: (x, d) => `M${x - 6 * d} 57 Q${x} 53.5 ${x + 6 * d} 57` },
  amande: { rx: 6, ry: 4.6, iris: 3.8, lid: (x, d) => `M${x - 7 * d} 58.5 Q${x - 1 * d} 54.2 ${x + 6 * d} 57.6` },
  percants: { rx: 5.8, ry: 4.2, iris: 3.6, lid: (x, d) => `M${x - 6.6 * d} 57 Q${x - 1 * d} 55.6 ${x + 6.4 * d} 58.6` },
  tombants: { rx: 5.4, ry: 5, iris: 3.9, lid: (x, d) => `M${x - 6.4 * d} 59.4 Q${x - 1 * d} 54.4 ${x + 6 * d} 57.2` },
};

// ---------- Bras articulés ----------
// Dessinés pour le bras droit de l'image (le gauche en est le miroir), en pose « bras le long du corps ».
// Épaule, coude et poignet sont de vrais pivots (groupes translate → rotation CSS → translate inverse) :
// les rotations ne dépendent donc ni de la boîte englobante ni de l'objet tenu.
// Contours d'abord, remplissages ensuite : l'articulation du coude reste sans couture quel que soit l'angle.
const EPAULE = [77.5, 95], COUDE = [86.5, 107.5], POIGNET = [86.5, 119];
const MIROIR = 'matrix(-1 0 0 1 120 0)';
const pivot = (p, cls, contenu) => `<g transform="translate(${p[0]} ${p[1]})"><g class="${cls}"><g transform="translate(${-p[0]} ${-p[1]})">${contenu}</g></g></g>`;
function bras(cote, o) {
  const { manche, ombre, peau, motif, derriere = '', dessus = '', salue } = o;
  const [ex, ey] = EPAULE, [cx, cy] = COUDE, [px, py] = POIGNET;
  const hautD = `M${ex} ${ey} Q${ex + 5.5} ${ey + 5} ${cx} ${cy}`, avantD = `M${cx} ${cy} L${px} ${py}`;
  const trait = (d, w, c, extra = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"${extra}/>`;
  const doigts = [[82.6, 126.6, 81.3, 131.4], [85.2, 127.6, 84.8, 133.4], [87.9, 127.6, 88.4, 133.2], [90.3, 126.6, 91.6, 131.4], [91.4, 122.6, 95.6, 120.6]]
    .map(([x1, y1, x2, y2]) => `M${x1} ${y1} L${x2} ${y2}`);
  const mainOuverte = `<g class="main-ouverte"><ellipse cx="${px}" cy="124" rx="5.6" ry="5" fill="${peau}" stroke="${TRAIT}" stroke-width="2"/>`
    + doigts.map(d => trait(d, 6, TRAIT) + trait(d, 2.8, peau)).join('')
    + `<ellipse cx="${px}" cy="124" rx="4.7" ry="4.1" fill="${peau}"/><path d="M83.6 124.6 Q86.5 126.6 89.4 124.6" fill="none" stroke="${TRAIT}" stroke-opacity=".28" stroke-width="1.2" stroke-linecap="round"/></g>`;
  const mainFermee = `<path class="main-fermee" fill="${peau}" stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round" d="M91.5 120 Q92 128 86.5 128.5 Q81 128 81 121.5 Q86 124 91.5 120 Z"/>`;
  const avant = (contenu) => pivot(COUDE, 'avant-bras', contenu);
  const corps = pivot(EPAULE, 'haut-bras',
    (derriere ? avant(derriere) : '')
    + trait(hautD, 15.4, TRAIT) + avant(trait(avantD, 15.4, TRAIT))
    + trait(hautD, 11, manche) + (motif ? trait(hautD, 11, motif) : '')
    + avant(trait(avantD, 11, manche) + (motif ? trait(avantD, 11, motif) : '')
      + `<path fill="${ombre}" opacity=".6" d="M81 114 H92 V119 A5.5 5.5 0 0 1 81 119 Z"/>`
      + dessus + pivot(POIGNET, 'main', mainFermee + (salue ? mainOuverte : ''))));
  return `<g class="bras-${cote} bras${salue ? ' salue' : ''}">${cote === 'g' ? `<g transform="${MIROIR}">${corps}</g>` : corps}</g>`;
}

function zigzag(x1, x2, y, n, amp) {
  const pas = (x2 - x1) / n; let d = '';
  for (let i = 1; i <= n; i++) d += ` L${(x2 - pas * (i - .5)).toFixed(1)} ${y + amp} L${(x2 - pas * i).toFixed(1)} ${y}`;
  return d;
}

export function perso(id, apparence) {
  const t = traits(id, apparence); const u = t.uid;
  const [tenue, tenueOmbre] = t.tenue;
  const femme = t.genre === 'femme';
  const cache = CACHE_CHEVEUX[t.couvreChef];
  const c = coiffure(t.coiffure, t.cheveuxC);
  const pil = pilosite(t.pilosite, t.cheveuxC === '#d9d2c4' ? '#bdb5a6' : t.cheveuxC);
  const s = `stroke="${TRAIT}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"`;
  const fin = `stroke="${TRAIT}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"`;
  const fy = FORMES_YEUX[t.yeux] || FORMES_YEUX.ronds;
  const oeil = (x, d) => `<g class="oeil"><ellipse cx="${x}" cy="60" rx="${fy.rx}" ry="${fy.ry}" fill="#fff" ${fin}/><circle cx="${x + .6}" cy="61" r="${fy.iris}" fill="${t.irisC}"/><circle cx="${x + .6}" cy="61" r="${fy.iris * .55}" fill="#140c18"/><circle cx="${x + 2}" cy="59" r="1.4" fill="#fff"/><path d="${fy.lid(x, d)}" fill="none" stroke="${TRAIT}" stroke-width="2.8" stroke-linecap="round"/>${femme ? `<path d="M${x - (fy.rx + .6) * d} ${57.4 + (t.yeux === 'tombants' ? 1.6 : 0)} l${-2.6 * d} -1.8 M${x - (fy.rx - 1.4) * d} ${55.6 + (t.yeux === 'tombants' ? 1 : 0)} l${-1.8 * d} -2.2" stroke="${TRAIT}" stroke-width="1.6" stroke-linecap="round"/>` : ''}</g>`;
  const sourcil = t.cheveuxC === '#d9d2c4' ? '#8a8072' : t.cheveuxC;
  const longue = !!element('haut', t.haut)?.long;
  const lin = '#e3d6bd', maille = '#8d949c';
  const torseD = TORSE[femme ? 'femme' : 'homme'];
  const visageD = VISAGE_F[femme ? 'femme' : 'homme'];
  const torseCouleur = t.haut === 'gilet' || t.haut === 'corsage' ? lin : t.haut === 'cotte' ? maille : tenue;
  const manche = torseCouleur;
  const ceinture = ['tunique', 'chemise', 'tablier', 'gilet', 'cape', 'fourrure', 'cotte'].includes(t.haut);
  const [bx1, bx2] = femme ? [41.6, 78.4] : [37.5, 82.5];
  const by = femme ? 110 : 112; // ceinture à la taille
  const bourse = ['tunique', 'gilet', 'chemise'].includes(t.haut);
  const col = `<path fill="#e9dfcf" ${fin} d="M51 86 L60 100 L69 86 Q64 88 60 88 Q56 88 51 86 Z"/><path fill="${tenueOmbre}" ${fin} d="M48 85 L60 100 L56 102 L45 88 Z M72 85 L60 100 L64 102 L75 88 Z"/>`;
  const fourrureBord = `M32 100 Q33 84 60 82 Q87 84 88 100${zigzag(32, 88, 100, 12, 5)} Z`;
  const habit = {
    tunique: col,
    tablier: `${col}<path fill="#e9dfca" ${fin} d="M47 96 H73 V106 Q80 108 79 132 Q60 136 41 132 Q40 108 47 106 Z"/><path d="M47 96 L44 88 M73 96 L76 88" stroke="${TRAIT}" stroke-width="1.6"/><path d="M52 112 H68 V122 H52 Z" fill="none" stroke="#b9ab8e" stroke-width="1.4"/>`,
    chemise: `<path fill="${t.peauC}" ${fin} d="M53 85.5 L60 103 L67 85.5 Q60 88 53 85.5 Z"/><path d="M56 91 L64 94 M64 91 L56 94 M57 97 L63 99.5 M63 97 L57 99.5" stroke="#5e4630" stroke-width="1.2"/><path fill="${tenueOmbre}" ${fin} d="M50 84.5 L58 99 L55 100 L47 87 Z M70 84.5 L62 99 L65 100 L73 87 Z"/>`,
    gilet: `<path fill="${tenue}" ${fin} d="M39 93 Q46 86 53 86 L56 131 L43 133 Q37 133 37 128 Q34 104 39 93 Z"/><path fill="${tenueOmbre}" ${fin} d="M81 93 Q74 86 67 86 L64 131 L77 133 Q83 133 83 128 Q86 104 81 93 Z"/><circle cx="54.5" cy="100" r="1.6" fill="#d9b04f"/><circle cx="54.8" cy="110" r="1.6" fill="#d9b04f"/>`,
    corsage: `<path d="M50 87 Q60 92 70 87" fill="none" stroke="#b9ab8e" stroke-width="1.4"/><path fill="${tenue}" ${fin} d="M39 103 Q60 109 81 103 L82 133 H38 Z"/><path d="M56 106 L64 110 M64 106 L56 110 M56 113 L64 117 M64 113 L56 117 M56 120 L64 124 M64 120 L56 124" stroke="#efe3c8" stroke-width="1.2"/><path d="M44 106 Q46 120 44 132 M76 106 Q74 120 76 132" fill="none" stroke="${tenueOmbre}" stroke-width="1.8"/>`,
    cape: `<path fill="${tenueOmbre}" ${fin} d="M33 98 Q35 84 60 82 Q85 84 87 98 Q87 106 80 108 L60 99 L40 108 Q33 106 33 98 Z"/><circle cx="60" cy="96" r="3.4" fill="#d9b04f" ${fin}/>`,
    manteau: `<path fill="${lin}" ${fin} d="M52 86 L60 104 L68 86 Q60 89 52 86 Z"/><path fill="${tenueOmbre}" ${fin} d="M48 85 L60 108 L55 110 L44 89 Z M72 85 L60 108 L65 110 L76 89 Z"/><g fill="#d9b04f" ${fin} stroke-width="1"><circle cx="60" cy="114" r="1.8"/><circle cx="60" cy="122" r="1.8"/><circle cx="60" cy="130" r="1.8"/></g>`,
    robe: `<path fill="${lin}" ${fin} d="M51 86 L60 100 L69 86 Q64 88 60 88 Q56 88 51 86 Z"/><path d="M45 96 Q60 102 75 96" fill="none" stroke="${tenueOmbre}" stroke-width="2"/>`,
    bure: `<path fill="${tenueOmbre}" ${fin} d="M36 98 Q38 84 60 82 Q82 84 84 98 Q74 104 60 104 Q46 104 36 98 Z"/><path d="M38 116 Q60 121 82 116" fill="none" stroke="#c9b27a" stroke-width="3"/><path d="M60 118 L57 132 M60 118 L63 130" stroke="#c9b27a" stroke-width="2.2" stroke-linecap="round"/>`,
    fourrure: `${col}<path fill="#7d6b5a" ${fin} d="${fourrureBord}"/><path d="M38 92 l3 4 M46 88 l2 5 M56 86 l1 5 M66 86 l-1 5 M75 88 l-2 5 M83 92 l-3 4" stroke="#5a4a3c" stroke-width="1.4" stroke-linecap="round"/><path d="M40 88 Q60 80 80 88" fill="none" stroke="#a8957f" stroke-width="2" stroke-linecap="round"/><circle cx="60" cy="97" r="3" fill="#e6dcc6" ${fin}/>`,
    cotte: `<path fill="url(#${u}m)" d="${torseD}"/><g clip-path="url(#${u}c)"><path fill="${tenue}" ${fin} d="M47 84 L73 84 L75 134 L45 134 Z"/><path d="M49 88 L49 132 M71 88 L71 132" stroke="${tenueOmbre}" stroke-width="2"/><path fill="#d9b04f" ${fin} stroke-width="1.2" d="M60 94 L63 99 L60 104 L57 99 Z"/></g><path fill="${maille}" ${fin} d="M50 84.5 Q60 90 70 84.5 L69 88 Q60 93 51 88 Z"/>`,
  }[t.haut] || '';
  const bas = t.bas;
  const jambesPantalon = (col) => `<path fill="${col}" ${s} d="M46 104 L45 137 Q45 140 50 140 Q55 140 55 137 L57 106 Z"/><path fill="${col}" ${s} d="M74 104 L75 137 Q75 140 70 140 Q65 140 65 137 L63 106 Z"/>`;
  let jambes;
  if (longue) jambes = `<path fill="${tenue}" ${s} d="M40 104 L35 136 Q60 142 85 136 L80 104 Z"/><path d="M50 110 L47 137 M70 110 L73 137" stroke="#000" stroke-opacity=".22" stroke-width="1.6"/>`;
  else if (bas === 'jupe-longue') jambes = `<path fill="${t.pantalon}" ${s} d="M42 102 L35 137 Q60 143 85 137 L78 102 Z"/><path d="M50 108 L46 138 M60 108 V140 M70 108 L74 138" stroke="#000" stroke-opacity=".22" stroke-width="1.6"/><path d="M36 133 Q60 139 84 133" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="2"/>`;
  else if (bas === 'jupe') jambes = `${jambesPantalon('#3a2c28')}<path fill="${t.pantalon}" ${s} d="M43 102 L37 128 Q60 134 83 128 L77 102 Z"/><path d="M51 108 L48 130 M69 108 L72 130" stroke="#000" stroke-opacity=".22" stroke-width="1.6"/>`;
  else if (bas === 'bottes') jambes = `${jambesPantalon(t.pantalon)}<path fill="#3b2a1e" ${s} d="M44.4 120 L44.6 139 H55.6 L56.2 120 Z M75.6 120 L75.4 139 H64.4 L63.8 120 Z"/><path fill="#5a4030" ${s} d="M43.2 117 H57.2 V123 H43.2 Z M76.8 117 H62.8 V123 H76.8 Z"/>`;
  else jambes = jambesPantalon(t.pantalon);
  const derriere = t.haut === 'cape' ? `<path fill="${tenueOmbre}" ${s} d="M38 80 L30 140 Q60 147 90 140 L82 80 Z"/><path d="M42 96 L37 138 M78 96 L83 138" stroke="#000" stroke-opacity=".25" stroke-width="1.6"/>`
    : t.haut === 'fourrure' ? `<path fill="#6a5a4b" ${s} d="M37 80 L83 80 L89 128${zigzag(31, 89, 128, 10, 5)} Z"/>`
    : '';
  const pans = t.haut === 'manteau' ? `<path fill="${tenue}" ${s} d="M38 122 L33 152 Q45 155 57 153 L58 126 Z"/><path fill="${tenueOmbre}" ${s} d="M82 122 L87 152 Q75 155 63 153 L62 126 Z"/>` : '';
  const hautChapeau = HAUTEUR_CHAPEAU[t.couvreChef] || 0;
  // Le perso salue (coucou) et désigne (vise) avec sa main libre : la gauche si la droite tient un objet.
  const objD = objetDroite(t.objet), objG = objetGauche(t.objet);
  const salutGauche = !!objD;
  const brasCommun = { manche, ombre: tenueOmbre, peau: t.peauC, motif: t.haut === 'cotte' ? `url(#${u}m)` : '' };
  // Proportions plus « héroïques » : tête un peu plus petite, buste et jambes allongés.
  return `<svg class="perso-svg ${femme ? 'femme' : 'homme'} ${salutGauche ? 'salut-g' : 'salut-d'}" viewBox="0 -16 120 166" style="--d:${t.delai}" aria-hidden="true">
  <defs>
    <radialGradient id="${u}v" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>
    <linearGradient id="${u}t" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></linearGradient>
    ${t.haut === 'cotte' ? `<pattern id="${u}m" width="4" height="3.4" patternUnits="userSpaceOnUse"><path d="M0 1.7 a2 1.7 0 0 0 4 0 M-2 0 a2 1.7 0 0 0 4 0 M2 0 a2 1.7 0 0 0 4 0" fill="none" stroke="#5d646d" stroke-width=".8"/></pattern><clipPath id="${u}c"><path d="${torseD}"/></clipPath>` : ''}
  </defs>
  <g class="tombe"><path fill="#8a93a3" ${s} d="M40 146 V100 Q40 80 60 80 Q80 80 80 100 V146 Z"/><path fill="#6c7484" d="M70 84 Q80 90 80 100 V146 H72 V100 Q72 90 70 84 Z"/><path d="M60 94 V120 M50 102 H70" stroke="#4b5260" stroke-width="4" stroke-linecap="round"/><path d="M36 146 Q44 138 50 146 M70 146 Q78 138 84 146" fill="#4f8a43" stroke="${TRAIT}" stroke-width="1.6"/></g>
  <ellipse class="ombre" cx="60" cy="144" rx="28" ry="5.5" fill="rgba(0,0,0,.4)"/>
  <g transform="translate(60 145)"><g class="corps"><g transform="translate(-60 -145)">
    ${derriere}
    <g class="jambes">
      ${jambes}
      <path fill="#2e211a" ${s} d="M41 140 Q41 134 50 134 Q57 134 57 140 Q57 145 49 145 Q41 145 41 140 Z"/><path fill="#2e211a" ${s} d="M79 140 Q79 134 70 134 Q63 134 63 140 Q63 145 71 145 Q79 145 79 140 Z"/>
      <path d="M44 138 Q49 136 54 138 M66 138 Q71 136 76 138" stroke="#fff" stroke-opacity=".2" stroke-width="1.5" fill="none"/>
    </g>
    <g transform="translate(0 -14)">
      ${pans}
      ${bras('g', { ...brasCommun, dessus: objG ? `<g transform="${MIROIR}">${objG}</g>` : '', salue: salutGauche })}
      ${bras('d', { ...brasCommun, derriere: objD, salue: !salutGauche })}
      <path class="torse" fill="${torseCouleur}" ${s} d="${torseD}"/>
      <path fill="url(#${u}t)" d="${torseD}"/>
      <path d="M47 100 Q46 114 48 130 M72 102 Q74 116 72 130" fill="none" stroke="${tenueOmbre}" stroke-width="1.8" stroke-linecap="round" opacity=".8"/>
      ${habit}
      ${ceinture ? `<path fill="#4a2f20" ${fin} d="M${bx1} ${by} Q60 ${by + 4} ${bx2} ${by} L${bx2 + .3} ${by + 7} Q60 ${by + 11} ${bx1 - .3} ${by + 7} Z"/><rect x="55.5" y="${by + .5}" width="9" height="8.5" rx="2.2" fill="#d9b04f" ${fin}/><rect x="58" y="${by + 3}" width="4" height="3.4" rx="1" fill="#4a2f20"/>` : ''}
      ${bourse ? `<path fill="#6e4528" ${fin} d="M68 ${by + 8} h9 v8 q0 3 -3 3 h-3 q-3 0 -3 -3 z"/><path d="M68 ${by + 10.5} h9" stroke="${TRAIT}" stroke-width="1.4"/>` : ''}
      <g transform="translate(60 88)"><g class="tete"><g transform="translate(-54 -79) scale(.9)">
        ${c.arriere && cache !== 'tout' ? c.arriere : ''}
        ${cache === 'tout' ? couvreChef(t.couvreChef, t.tenue) : ''}
        <path fill="${t.peauC}" ${s} d="M54 80 L54 92 Q60 95 66 92 L66 80 Z"/>
        <path fill="${t.peauC}" ${s} d="M31 58 Q25 57 25 63 Q26 70 33 69 Z M89 58 Q95 57 95 63 Q94 70 87 69 Z"/>
        <path fill="${t.peauC}" ${s} d="${visageD}"/>
        <path fill="url(#${u}v)" d="${visageD}"/>
        <ellipse cx="42" cy="71" rx="6" ry="3.5" fill="#e07a6a" opacity="${femme ? .26 : .18}"/><ellipse cx="78" cy="71" rx="6" ry="3.5" fill="#e07a6a" opacity="${femme ? .26 : .18}"/>
        <path d="M59 62.5 Q56.6 68.5 59.6 69.6 Q61.6 70 63 68.6" fill="none" stroke="${TRAIT}" stroke-opacity=".6" stroke-width="1.8" stroke-linecap="round"/>
        ${pil.avant || ''}
        <g class="yeux-ouverts">${oeil(47, 1)}${oeil(73, -1)}</g>
        <g class="yeux-fermes"><path d="M41.5 61 Q47 65 52.5 61 M67.5 61 Q73 65 78.5 61" fill="none" ${s} stroke-width="2.6"/></g>
        <g class="yeux-heureux"><path d="M41.5 63 Q47 56 52.5 63 M67.5 63 Q73 56 78.5 63" fill="none" ${s} stroke-width="2.8"/></g>
        <g class="yeux-mi"><ellipse cx="47" cy="61.5" rx="5.4" ry="3.8" fill="#fff" ${fin}/><ellipse cx="73" cy="61.5" rx="5.4" ry="3.8" fill="#fff" ${fin}/><circle cx="50" cy="62" r="2.6" fill="#140c18"/><circle cx="76" cy="62" r="2.6" fill="#140c18"/><path d="M40.5 58.5 H53.5 M66.5 58.5 H79.5" ${s} stroke-width="2.8"/></g>
        <g class="yeux-x"><path d="M43 56 L51 64 M51 56 L43 64 M69 56 L77 64 M77 56 L69 64" ${s} stroke-width="2.6"/></g>
        <g class="yeux-loup"><ellipse cx="47" cy="60.5" rx="6" ry="4.6" fill="#ffd34d"/><ellipse cx="73" cy="60.5" rx="6" ry="4.6" fill="#ffd34d"/><ellipse cx="47" cy="60.5" rx="1.6" ry="4.2" fill="#2a0606"/><ellipse cx="73" cy="60.5" rx="1.6" ry="4.2" fill="#2a0606"/><path d="M40 54 L54 58 M80 54 L66 58" ${s} stroke-width="2.8"/></g>
        <g class="sourcils">${femme ? `<path d="M41.5 50 Q47 46 53 48.6 M67 48.6 Q73 46 78.5 50" fill="none" stroke="${sourcil}" stroke-width="2.6" stroke-linecap="round"/>` : `<path d="M41 50.5 Q47 47.5 53.5 49.5 M66.5 49.5 Q73 47.5 79 50.5" fill="none" stroke="${sourcil}" stroke-width="3.6" stroke-linecap="round"/>`}</g>
        <g class="sourcils-colere"><path d="M41 46 L53 51.5 M79 46 L67 51.5" fill="none" ${s} stroke-width="3.2"/></g>
        <g class="sourcils-hauts"><path d="M41.5 45 Q47 40.5 53 44.5 M67 44.5 Q73 40.5 78.5 45" fill="none" ${s} stroke-width="3.2"/></g>
        <g class="sourcils-tristes"><path d="M41 51 L53 46.5 M79 51 L67 46.5" fill="none" ${s} stroke-width="3.2"/></g>
        <path class="b-sourire" d="M54.5 74.5 Q60 77 65.5 74.5" fill="none" ${femme ? s.replace(TRAIT, '#5a2430') : s} stroke-width="2.4"/>
        <g class="b-parle"><ellipse cx="60" cy="75" rx="5" ry="4.4" fill="#5e1c28" ${fin}/><ellipse cx="60" cy="77" rx="3" ry="1.6" fill="#d9707c"/></g>
        <g class="b-rire"><path d="M50.5 71 Q60 72.5 69.5 71 Q68 84 60 84 Q52 84 50.5 71 Z" fill="#5e1c28" ${fin}/><path d="M52 72 Q60 73.5 68 72 L67.5 75 Q60 76.5 52.5 75 Z" fill="#fff"/></g>
        <g class="b-o"><ellipse cx="60" cy="76" rx="3.6" ry="4.4" fill="#5e1c28" ${fin}/></g>
        <path class="b-triste" d="M54 78 Q60 73 66 78" fill="none" ${s} stroke-width="2.4"/>
        <path class="b-louche" d="M54 76 Q61 74 67 75.5" fill="none" ${s} stroke-width="2.4"/>
        ${pil.apres || ''}
        ${t.visage !== 'lunettes' ? visage(t.visage, t.peauC) : ''}
        ${cache ? '' : c.avant}
        ${cache === 'tout' ? '' : couvreChef(t.couvreChef, t.tenue)}
        ${t.visage === 'lunettes' ? visage('lunettes') : ''}
        <g class="couronne"${hautChapeau ? ` transform="translate(0 ${-hautChapeau})"` : ''}><path fill="#e2b93f" ${s} d="M42 26 L45 7 L53.5 17 L60 3 L66.5 17 L75 7 L78 26 Q60 29 42 26 Z"/><path d="M44 22 Q60 25 76 22" stroke="#a87e12" stroke-width="2" fill="none"/><circle cx="60" cy="15" r="2.6" fill="#c8323f" ${fin}/></g>
        <ellipse class="halo" cx="60" cy="${16 - hautChapeau}" rx="20" ry="5" fill="none" stroke="#fff3b0" stroke-width="3"/>
      </g></g></g>
    </g>
  </g></g></g>
  <g class="zzz" fill="#d9e6ff" font-family="Fredoka, sans-serif" font-weight="700" stroke="${TRAIT}" stroke-width="1" paint-order="stroke"><text x="90" y="20" font-size="15">z</text><text x="98" y="8" font-size="12">z</text><text x="104" y="-2" font-size="9">z</text></g>
  <g class="ondes" fill="none" stroke="#ffd36b" stroke-width="3" stroke-linecap="round"><path d="M98 34 Q104 44 98 54"/><path d="M105 28 Q114 44 105 60"/></g>
</svg>`;
}

// Petite tête seule (listes, chat, file d'attente)
export function tete(id, apparence) {
  return perso(id, apparence).replace('viewBox="0 -16 120 166"', 'viewBox="23 8 74 74"').replace('class="perso-svg', 'class="perso-svg perso-tete');
}

export { CATEGORIES, PAR_CATEGORIE };
