// Définition modulaire des rôles. Ajouter un rôle = ajouter une entrée ici
// (+ son étape de nuit dans game.ts si son pouvoir agit la nuit).

export type Camp = 'village' | 'loups' | 'solo';
export type RoleId = 'loup' | 'villageois' | 'voyante' | 'sorciere' | 'chasseur' | 'salvateur' | 'cupidon' | 'petitefille' | 'corbeau' | 'ancien' | 'idiot' | 'voleur' | 'loupnoir' | 'flute';
export type EtapeNuit = 'voleur' | 'loupnoir' | 'flute' | 'cupidon' | 'salvateur' | 'voyante' | 'loups' | 'corbeau' | 'sorciere';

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
  idiot: {
    id: 'idiot', nom: 'Idiot du village', camp: 'village', max: 1,
    pouvoir: "Si le village vote contre lui, il est révélé et survit, mais ne vote plus.",
    victoire: "Gagne avec le village.",
  },
};

export const ORDRE_NUIT: EtapeNuit[] = ['voleur', 'cupidon', 'salvateur', 'voyante', 'loups', 'loupnoir', 'corbeau', 'sorciere', 'flute'];
export const estLoup = (r?: RoleId | null) => !!r && ROLES[r].camp === 'loups';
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
