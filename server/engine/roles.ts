// Définition modulaire des rôles. Ajouter un rôle = ajouter une entrée ici
// (+ son étape de nuit dans game.ts si son pouvoir agit la nuit).

export type Camp = 'village' | 'loups' | 'solo';
export type RoleId = 'loup' | 'villageois' | 'voyante' | 'sorciere' | 'chasseur' | 'salvateur' | 'cupidon' | 'petitefille' | 'corbeau' | 'ancien' | 'idiot' | 'voleur' | 'loupnoir' | 'flute' | 'loupblanc' | 'gml' | 'renard' | 'ours' | 'bouc' | 'chevalier' | 'enfant';
export type EtapeNuit = 'voleur' | 'loupnoir' | 'flute' | 'cupidon' | 'salvateur' | 'voyante' | 'loups' | 'corbeau' | 'sorciere' | 'enfant' | 'renard' | 'loupblanc' | 'gml';

export interface RoleDef {
  id: RoleId;
  nom: string;
  camp: Camp;
  pouvoir: string;
  victoire: string;
  etapeNuit?: EtapeNuit;
  max?: number; // nombre maximum dans une composition
}

export const ROLES: Record<RoleId, RoleDef> = {
  loup: {
    id: 'loup', nom: 'Loup-Garou', camp: 'loups', etapeNuit: 'loups',
    pouvoir: "Chaque nuit, la meute se réveille, discute en secret et dévore un joueur.",
    victoire: "Gagne quand les loups sont aussi nombreux que les autres.",
  },
  villageois: {
    id: 'villageois', nom: 'Villageois', camp: 'village',
    pouvoir: "Aucun pouvoir. Débats et votes pour éliminer les loups.",
    victoire: "Gagne quand les loups (et le flûtiste) sont éliminés.",
  },
  voyante: {
    id: 'voyante', nom: 'Voyante', camp: 'village', etapeNuit: 'voyante', max: 1,
    pouvoir: "Chaque nuit, découvre le rôle d'un joueur.",
    victoire: "Gagne avec le village.",
  },
  sorciere: {
    id: 'sorciere', nom: 'Sorcière', camp: 'village', etapeNuit: 'sorciere', max: 1,
    pouvoir: "Voit la victime des loups. Une potion de vie pour la sauver, une potion de mort pour tuer : une fois chacune.",
    victoire: "Gagne avec le village.",
  },
  chasseur: {
    id: 'chasseur', nom: 'Chasseur', camp: 'village', max: 1,
    pouvoir: "Quand il meurt, il tire sur un joueur qui meurt avec lui.",
    victoire: "Gagne avec le village.",
  },
  salvateur: {
    id: 'salvateur', nom: 'Salvateur', camp: 'village', etapeNuit: 'salvateur', max: 1,
    pouvoir: "Chaque nuit, protège un joueur des loups (lui compris), jamais le même deux nuits de suite.",
    victoire: "Gagne avec le village.",
  },
  cupidon: {
    id: 'cupidon', nom: 'Cupidon', camp: 'village', etapeNuit: 'cupidon', max: 1,
    pouvoir: "La première nuit, rend deux joueurs amoureux. Si l'un meurt, l'autre meurt aussi.",
    victoire: "Un couple loup + villageois gagne s'il reste seul.",
  },
  petitefille: {
    id: 'petitefille', nom: 'Petite Fille', camp: 'village', max: 1,
    pouvoir: "Lit en cachette le chat des loups, sans savoir qui écrit.",
    victoire: "Gagne avec le village.",
  },
  corbeau: {
    id: 'corbeau', nom: 'Corbeau', camp: 'village', etapeNuit: 'corbeau', max: 1,
    pouvoir: "Chaque nuit, désigne un suspect qui aura 2 voix contre lui au vote.",
    victoire: "Gagne avec le village.",
  },
  ancien: {
    id: 'ancien', nom: 'Ancien', camp: 'village', max: 1,
    pouvoir: "Survit à la première attaque des loups. S'il est tué par le village (vote, sorcière ou chasseur), tous les villageois perdent leurs pouvoirs.",
    victoire: "Gagne avec le village.",
  },
  loupnoir: {
    id: 'loupnoir', nom: 'Loup Noir', camp: 'loups', etapeNuit: 'loupnoir', max: 1,
    pouvoir: "Chasse avec la meute. Une fois par partie, peut transformer la victime en loup au lieu de la tuer.",
    victoire: "Gagne avec les loups.",
  },
  flute: {
    id: 'flute', nom: 'Joueur de flûte', camp: 'solo', etapeNuit: 'flute', max: 1,
    pouvoir: "Joue seul. Chaque nuit, envoûte deux joueurs, qui se reconnaissent entre eux.",
    victoire: "Gagne quand tous les survivants sont envoûtés.",
  },
  voleur: {
    id: 'voleur', nom: 'Voleur', camp: 'village', etapeNuit: 'voleur', max: 1,
    pouvoir: "La première nuit, peut voler le rôle d'un joueur, qui devient villageois.",
    victoire: "Gagne avec le camp du rôle volé.",
  },
  loupblanc: {
    id: 'loupblanc', nom: 'Loup Blanc', camp: 'solo', etapeNuit: 'loupblanc', max: 1,
    pouvoir: "Chasse avec la meute, qui le croit des leurs. Une nuit sur deux, peut aussi dévorer un loup.",
    victoire: "Gagne s'il est le dernier survivant.",
  },
  gml: {
    id: 'gml', nom: 'Grand Méchant Loup', camp: 'loups', etapeNuit: 'gml', max: 1,
    pouvoir: "Chasse avec la meute. Tant qu'aucun loup n'est mort, dévore une seconde victime chaque nuit.",
    victoire: "Gagne avec les loups.",
  },
  renard: {
    id: 'renard', nom: 'Renard', camp: 'village', etapeNuit: 'renard', max: 1,
    pouvoir: "Chaque nuit, flaire un joueur et ses deux voisins : apprend si un loup s'y cache. Sinon, il perd son flair.",
    victoire: "Gagne avec le village.",
  },
  ours: {
    id: 'ours', nom: "Montreur d'ours", camp: 'village', max: 1,
    pouvoir: "Chaque matin, son ours grogne si l'un de ses deux voisins est un loup.",
    victoire: "Gagne avec le village.",
  },
  bouc: {
    id: 'bouc', nom: 'Bouc émissaire', camp: 'village', max: 1,
    pouvoir: "En cas d'égalité au vote, c'est lui qui est éliminé.",
    victoire: "Gagne avec le village.",
  },
  chevalier: {
    id: 'chevalier', nom: "Chevalier à l'épée rouillée", camp: 'village', max: 1,
    pouvoir: "S'il est dévoré par les loups, le premier loup à sa gauche meurt du tétanos le lendemain.",
    victoire: "Gagne avec le village.",
  },
  enfant: {
    id: 'enfant', nom: 'Enfant sauvage', camp: 'village', etapeNuit: 'enfant', max: 1,
    pouvoir: "La première nuit, choisit un modèle. Si ce modèle meurt, il devient loup-garou.",
    victoire: "Gagne avec le village, ou avec les loups s'il en devient un.",
  },
  idiot: {
    id: 'idiot', nom: 'Idiot du village', camp: 'village', max: 1,
    pouvoir: "Si le village vote contre lui, il est révélé et survit, mais ne vote plus.",
    victoire: "Gagne avec le village.",
  },
};

export const ORDRE_NUIT: EtapeNuit[] = ['voleur', 'cupidon', 'enfant', 'salvateur', 'voyante', 'renard', 'loups', 'gml', 'loupblanc', 'loupnoir', 'corbeau', 'sorciere', 'flute'];
// Le Loup Blanc joue seul mais se réveille avec la meute, qui le prend pour un des siens
export const estLoup = (r?: RoleId | null) => !!r && (ROLES[r].camp === 'loups' || r === 'loupblanc');
export const FEMININ: Partial<Record<RoleId, boolean>> = { voyante: true, sorciere: true, petitefille: true };

export type Composition = Partial<Record<RoleId, number>>;

// Composition conseillée selon le nombre de joueurs (les villageois complètent).
export function compositionParDefaut(n: number): Composition {
  const loups = n >= 12 ? 3 : n >= 7 ? 2 : 1;
  const c: Composition = { loup: loups, voyante: 1 };
  if (n >= 6) c.sorciere = 1;
  if (n >= 8) c.chasseur = 1;
  if (n >= 10) c.salvateur = 1;
  return c;
}

export function construireDeck(n: number, compo: Composition): RoleId[] {
  const deck: RoleId[] = [];
  for (const [r, k] of Object.entries(compo) as [RoleId, number][]) {
    if (r === 'villageois') continue;
    const max = ROLES[r].max ?? 99;
    for (let i = 0; i < Math.min(k, max); i++) deck.push(r);
  }
  if (deck.length > n) throw new Error(`Trop de rôles : ${deck.length} rôles pour ${n} joueurs. Retire un rôle dans la composition.`);
  if (!deck.some(x => ROLES[x].camp === 'loups')) throw new Error('Il faut au moins un loup-garou');
  while (deck.length < n) deck.push('villageois');
  return deck;
}
