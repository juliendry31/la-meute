// Définition modulaire des rôles. Ajouter un rôle = ajouter une entrée ici
// (+ son étape de nuit dans game.ts si son pouvoir agit la nuit).

export type Camp = 'village' | 'loups';
export type RoleId = 'loup' | 'villageois' | 'voyante' | 'sorciere' | 'chasseur';
export type EtapeNuit = 'voyante' | 'loups' | 'sorciere';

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
    pouvoir: "Chaque nuit, tu retrouves la meute et vous désignez ensemble une victime.",
    victoire: "Gagne quand les loups sont aussi nombreux que les villageois.",
  },
  villageois: {
    id: 'villageois', nom: 'Villageois', camp: 'village',
    pouvoir: "Aucun pouvoir, mais ta voix compte : débats et vote pour démasquer les loups.",
    victoire: "Gagne quand tous les loups sont éliminés.",
  },
  voyante: {
    id: 'voyante', nom: 'Voyante', camp: 'village', etapeNuit: 'voyante', max: 1,
    pouvoir: "Chaque nuit, tu découvres le vrai rôle d'un joueur de ton choix.",
    victoire: "Gagne avec le village.",
  },
  sorciere: {
    id: 'sorciere', nom: 'Sorcière', camp: 'village', etapeNuit: 'sorciere', max: 1,
    pouvoir: "Tu as une potion de vie pour sauver la victime des loups et une potion de mort pour éliminer un joueur. Une seule fois chacune.",
    victoire: "Gagne avec le village.",
  },
  chasseur: {
    id: 'chasseur', nom: 'Chasseur', camp: 'village', max: 1,
    pouvoir: "Quand tu meurs, tu tires une dernière balle et emportes un joueur avec toi.",
    victoire: "Gagne avec le village.",
  },
};

export const ORDRE_NUIT: EtapeNuit[] = ['voyante', 'loups', 'sorciere'];

export type Composition = Partial<Record<RoleId, number>>;

// Composition conseillée selon le nombre de joueurs (les villageois complètent).
export function compositionParDefaut(n: number): Composition {
  const loups = n >= 12 ? 3 : n >= 7 ? 2 : 1;
  const c: Composition = { loup: loups, voyante: 1 };
  if (n >= 6) c.sorciere = 1;
  if (n >= 8) c.chasseur = 1;
  return c;
}

export function construireDeck(n: number, compo: Composition): RoleId[] {
  const deck: RoleId[] = [];
  for (const [r, k] of Object.entries(compo) as [RoleId, number][]) {
    if (r === 'villageois') continue;
    const max = ROLES[r].max ?? 99;
    for (let i = 0; i < Math.min(k, max); i++) deck.push(r);
  }
  if (deck.length > n) throw new Error('Trop de rôles pour le nombre de joueurs');
  if (!deck.includes('loup')) throw new Error('Il faut au moins un loup-garou');
  while (deck.length < n) deck.push('villageois');
  return deck;
}
