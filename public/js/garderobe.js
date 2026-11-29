// Garde-robe de La Meute : catalogue central des apparences (client ET serveur).
// Chaque élément : id, nom (français), catégorie, et éventuellement une condition de déblocage
// calculée depuis les statistiques du joueur (db.statistiques).

// ---- Couleurs ----
export const PEAUX = [
  { id: 'porcelaine', nom: 'Porcelaine', c: '#f7dcc2' },
  { id: 'claire', nom: 'Claire', c: '#f2d0b1' },
  { id: 'doree', nom: 'Dorée', c: '#e6b993' },
  { id: 'halee', nom: 'Hâlée', c: '#d29c74' },
  { id: 'cuivree', nom: 'Cuivrée', c: '#b47a52' },
  { id: 'brune', nom: 'Brune', c: '#8d5a3b' },
  { id: 'ebene', nom: 'Ébène', c: '#66402a' },
  { id: 'nuit', nom: 'Nuit', c: '#4a2e1f' },
];
export const CHEVEUX = [
  { id: 'noir', nom: 'Noir', c: '#221712' },
  { id: 'brun', nom: 'Brun', c: '#4a2e1e' },
  { id: 'chatain', nom: 'Châtain', c: '#7a4c28' },
  { id: 'blond', nom: 'Blond', c: '#c99a48' },
  { id: 'paille', nom: 'Blond paille', c: '#e0c27a' },
  { id: 'roux', nom: 'Roux', c: '#9a3a24' },
  { id: 'cuivre', nom: 'Cuivre', c: '#c2602f' },
  { id: 'gris', nom: 'Gris', c: '#8f8a84' },
  { id: 'blanc', nom: 'Blanc', c: '#d9d2c4' },
  { id: 'ardoise', nom: 'Ardoise', c: '#2f3346' },
  { id: 'prune', nom: 'Prune', c: '#5a2f52' },
];
export const IRIS = [
  { id: 'marron', nom: 'Marron', c: '#5b3a1e' },
  { id: 'noisette', nom: 'Noisette', c: '#7a5a2a' },
  { id: 'bleu', nom: 'Bleu', c: '#3b6fb0' },
  { id: 'vert', nom: 'Vert', c: '#3f8a4f' },
  { id: 'gris', nom: 'Gris', c: '#6b7682' },
  { id: 'violet', nom: 'Violet', c: '#5a4a8a' },
  { id: 'canard', nom: 'Bleu canard', c: '#2e5e6e' },
  { id: 'ambre', nom: 'Ambre', c: '#b07a1e' },
];
// Étoffes : [couleur, ombre]
export const ETOFFES = [
  { id: 'garance', nom: 'Garance', c: ['#9c4436', '#6e2c22'] },
  { id: 'indigo', nom: 'Indigo', c: ['#4a6386', '#33475f'] },
  { id: 'mousse', nom: 'Mousse', c: ['#5c7448', '#3f5131'] },
  { id: 'cuir', nom: 'Cuir', c: ['#7a5a3a', '#553d26'] },
  { id: 'ocre', nom: 'Ocre', c: ['#a8803e', '#7a5b28'] },
  { id: 'sarcelle', nom: 'Sarcelle', c: ['#4e7a78', '#355755'] },
  { id: 'lie', nom: 'Lie-de-vin', c: ['#7a4256', '#552c3b'] },
  { id: 'cendre', nom: 'Cendre', c: ['#6a6a5e', '#4a4a41'] },
  { id: 'nuit', nom: 'Bleu nuit', c: ['#2f3a5a', '#1f2740'] },
  { id: 'corbeau', nom: 'Noir corbeau', c: ['#34303a', '#221f27'] },
  { id: 'lin', nom: 'Lin', c: ['#d8ccb2', '#b0a283'] },
  { id: 'pourpre', nom: 'Pourpre', c: ['#6b2f6e', '#4a1f4c'] },
];
export const TEINTES_BAS = [
  { id: 'ardoise', nom: 'Ardoise', c: '#2e2a38' },
  { id: 'terre', nom: 'Terre', c: '#3d3026' },
  { id: 'marine', nom: 'Marine', c: '#26324a' },
  { id: 'sapin', nom: 'Sapin', c: '#33402f' },
  { id: 'brique', nom: 'Brique', c: '#5e2e26' },
  { id: 'sable', nom: 'Sable', c: '#8a7656' },
  { id: 'gris', nom: 'Gris', c: '#4b4b52' },
  { id: 'prune', nom: 'Prune', c: '#46283f' },
];

// ---- Formes ----
// g : genre suggéré (pour le tirage aléatoire uniquement : tout reste choisissable)
const L = (id, nom, extra = {}) => ({ id, nom, ...extra });
const COIFFURES = [
  L('court', 'Court'), L('meche', 'Mèche'), L('herisse', 'Ébouriffé', { g: 'homme' }), L('boucle', 'Bouclé'),
  L('rase', 'Ras', { g: 'homme' }), L('chauve', 'Crâne nu', { g: 'homme' }), L('long', 'Long', { g: 'femme' }),
  L('carre', 'Carré', { g: 'femme' }), L('queue', 'Queue', { g: 'femme' }), L('chignon', 'Chignon', { g: 'femme' }),
  L('tresses', 'Tresses', { g: 'femme' }),
];
const YEUX = [L('ronds', 'Ronds'), L('amande', 'En amande'), L('percants', 'Perçants'), L('tombants', 'Tombants')];
const PILOSITE = [
  L('rien', 'Aucune'), L('moustache', 'Moustache', { g: 'homme' }), L('gauloise', 'Moustache tombante', { g: 'homme' }),
  L('barbe-courte', 'Barbe de trois jours', { g: 'homme' }), L('bouc', 'Bouc', { g: 'homme' }), L('barbe', 'Barbe', { g: 'homme' }),
  L('favoris', 'Favoris', { g: 'homme' }),
];
const VISAGE = [
  L('rien', 'Rien'), L('taches', 'Taches de rousseur'), L('lunettes', 'Lunettes'), L('cicatrice', 'Cicatrice'),
  L('bandeau', 'Bandeau', { condition: { type: 'parties', n: 15 } }),
];
const HAUTS = [
  L('tunique', 'Tunique'), L('chemise', 'Chemise lacée'), L('tablier', 'Tablier'), L('gilet', 'Gilet'),
  L('corsage', 'Corsage', { g: 'femme' }), L('cape', 'Cape'), L('manteau', 'Manteau long'),
  L('robe', 'Robe', { g: 'femme', long: true }), L('bure', 'Bure', { long: true }),
  L('fourrure', 'Manteau de fourrure', { condition: { type: 'role-victoires', role: 'loup', n: 5 } }),
  L('cotte', 'Cotte de mailles', { condition: { type: 'camp-victoires', camp: 'village', n: 5 } }),
];
const BAS = [L('pantalon', 'Pantalon'), L('bottes', 'Bottes hautes'), L('jupe', 'Jupe', { g: 'femme' }), L('jupe-longue', 'Jupe longue', { g: 'femme' })];
const COUVRE_CHEFS = [
  L('aucun', 'Aucun'), L('paille', 'Chapeau de paille'), L('beret', 'Béret'), L('capuche', 'Capuche'),
  L('coiffe', 'Coiffe', { g: 'femme' }), L('fichu', 'Fichu', { g: 'femme' }), L('bonnet', 'Bonnet'), L('bandana', 'Foulard'),
  L('chasseur', 'Chapeau de chasseur', { condition: { type: 'parties', n: 5 } }),
  L('fleurs', 'Couronne de fleurs', { condition: { type: 'victoires', n: 3 } }),
  L('sorciere', 'Chapeau pointu', { condition: { type: 'role-parties', role: 'sorciere', n: 3 } }),
  L('loup', 'Capuche de loup', { condition: { type: 'role-victoires', role: 'loup', n: 3 } }),
  L('casque', 'Casque', { condition: { type: 'victoires', n: 10 } }),
  L('plume', 'Chapeau à plume', { condition: { type: 'parties', n: 25 } }),
];
const OBJETS = [
  L('rien', 'Rien'), L('fourche', 'Fourche'), L('lanterne', 'Lanterne'), L('panier', 'Panier'), L('baton', 'Bâton'),
  L('livre', 'Livre'), L('hache', 'Hache'), L('bougie', 'Bougie'),
  L('arbalete', 'Arbalète', { condition: { type: 'role-parties', role: 'chasseur', n: 3 } }),
  L('boule', 'Boule de cristal', { condition: { type: 'role-parties', role: 'voyante', n: 3 } }),
  L('fiole', 'Fiole', { condition: { type: 'role-victoires', role: 'sorciere', n: 2 } }),
];
const GENRES = [L('homme', 'Homme'), L('femme', 'Femme')];

// Catégories, dans l'ordre de l'éditeur. type 'liste' : flèches ; 'couleur' : pastilles.
export const CATEGORIES = [
  { id: 'genre', nom: 'Silhouette', type: 'liste', elements: GENRES },
  { id: 'peau', nom: 'Peau', type: 'couleur', elements: PEAUX },
  { id: 'coiffure', nom: 'Coupe', type: 'liste', elements: COIFFURES },
  { id: 'cheveux', nom: 'Cheveux', type: 'couleur', elements: CHEVEUX, sous: 'coiffure' },
  { id: 'yeux', nom: 'Yeux', type: 'liste', elements: YEUX },
  { id: 'iris', nom: 'Iris', type: 'couleur', elements: IRIS, sous: 'yeux' },
  { id: 'pilosite', nom: 'Pilosité', type: 'liste', elements: PILOSITE },
  { id: 'visage', nom: 'Visage', type: 'liste', elements: VISAGE },
  { id: 'haut', nom: 'Haut', type: 'liste', elements: HAUTS },
  { id: 'couleurHaut', nom: 'Étoffe', type: 'couleur', elements: ETOFFES, sous: 'haut' },
  { id: 'bas', nom: 'Bas', type: 'liste', elements: BAS },
  { id: 'couleurBas', nom: 'Teinte', type: 'couleur', elements: TEINTES_BAS, sous: 'bas' },
  { id: 'couvreChef', nom: 'Couvre-chef', type: 'liste', elements: COUVRE_CHEFS },
  { id: 'objet', nom: 'Objet', type: 'liste', elements: OBJETS },
];
export const PAR_CATEGORIE = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));
export const element = (cat, id) => PAR_CATEGORIE[cat]?.elements.find(e => e.id === id);
export const estLong = (haut) => !!element('haut', haut)?.long;

// ---- Déblocages ----
const NOMS_ROLES = { loup: 'loup', sorciere: 'sorcière', voyante: 'voyante', chasseur: 'chasseur' };
export function texteCondition(c) {
  if (!c) return '';
  const p = (n, s, pl) => `${n} ${n > 1 ? pl : s}`;
  switch (c.type) {
    case 'parties': return `Joue ${p(c.n, 'partie', 'parties')}`;
    case 'victoires': return `Gagne ${p(c.n, 'partie', 'parties')}`;
    case 'role-parties': return `Joue ${p(c.n, 'partie', 'parties')} en ${NOMS_ROLES[c.role] || c.role}`;
    case 'role-victoires': return `Gagne ${p(c.n, 'partie', 'parties')} en ${NOMS_ROLES[c.role] || c.role}`;
    case 'camp-victoires': return `Gagne ${p(c.n, 'partie', 'parties')} avec le village`;
    default: return '';
  }
}
// Progression vers une condition : { fait, n }
export function progression(c, stats) {
  const s = stats || {};
  const role = (r) => (s.parRole || []).find(x => x.role === r) || { parties: 0, victoires: 0 };
  const camp = (k) => (s.parCamp || []).find(x => x.camp === k) || { parties: 0, victoires: 0 };
  let fait = 0;
  switch (c?.type) {
    case 'parties': fait = s.parties || 0; break;
    case 'victoires': fait = s.victoires || 0; break;
    case 'role-parties': fait = role(c.role).parties; break;
    case 'role-victoires': fait = role(c.role).victoires; break;
    case 'camp-victoires': fait = camp(c.camp).victoires; break;
    default: return { fait: 0, n: 0 };
  }
  return { fait: Math.min(fait, c.n), n: c.n };
}
export const debloque = (el, stats) => !el?.condition || progression(el.condition, stats).fait >= el.condition.n;

// ---- Apparence par défaut / aléatoire ----
export const APPARENCE_VIDE = {
  genre: 'homme', peau: 'claire', coiffure: 'court', cheveux: 'brun', yeux: 'ronds', iris: 'marron', pilosite: 'rien', visage: 'rien',
  haut: 'tunique', couleurHaut: 'garance', bas: 'pantalon', couleurBas: 'ardoise', couvreChef: 'aucun', objet: 'rien',
};

// Nettoie une apparence reçue : ne garde que des catégories et ids connus.
// Avec stats, refuse (erreur) un élément verrouillé. Sans stats : contrôle de forme seulement.
export function validerApparence(a, stats) {
  if (!a || typeof a !== 'object' || Array.isArray(a)) throw new Error('Apparence invalide.');
  const out = {};
  for (const cat of CATEGORIES) {
    const v = a[cat.id];
    if (v === undefined) { out[cat.id] = APPARENCE_VIDE[cat.id]; continue; }
    const el = typeof v === 'string' ? element(cat.id, v) : undefined;
    if (!el) throw new Error(`Élément inconnu (${cat.nom}).`);
    if (stats !== undefined && !debloque(el, stats)) throw new Error(`« ${el.nom} » n'est pas encore débloqué : ${texteCondition(el.condition).toLowerCase()}.`);
    out[cat.id] = el.id;
  }
  return out;
}

// Tirage aléatoire parmi les éléments débloqués, cohérent avec le genre (sans l'imposer).
export function apparenceAleatoire(stats, rnd = Math.random, base = {}) {
  const pioche = (cat, genre) => {
    const libres = PAR_CATEGORIE[cat].elements.filter(e => debloque(e, stats));
    const adaptes = genre ? libres.filter(e => !e.g || e.g === genre) : libres;
    const l = adaptes.length ? adaptes : libres;
    return l[Math.floor(rnd() * l.length)].id;
  };
  const genre = base.genre || pioche('genre');
  const a = { genre };
  for (const c of CATEGORIES) if (c.id !== 'genre') a[c.id] = pioche(c.id, genre);
  if (genre === 'femme' || rnd() < .45) a.pilosite = 'rien';
  if (rnd() < .4) a.couvreChef = 'aucun';
  if (rnd() < .35) a.visage = 'rien';
  return a;
}
