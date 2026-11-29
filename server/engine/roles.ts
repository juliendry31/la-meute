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
  salvateur: {
    id: 'salvateur', nom: 'Salvateur', camp: 'village', etapeNuit: 'salvateur', max: 1,
    pouvoir: "Chaque nuit, tu protèges un joueur des loups (toi compris), mais jamais le même deux nuits de suite.",
    victoire: "Gagne avec le village.",
  },
  cupidon: {
    id: 'cupidon', nom: 'Cupidon', camp: 'village', etapeNuit: 'cupidon', max: 1,
    pouvoir: "La première nuit, tu lies deux joueurs en amoureux. Si l'un meurt, l'autre meurt de chagrin.",
    victoire: "Gagne avec le village.",
  },
  petitefille: {
    id: 'petitefille', nom: 'Petite Fille', camp: 'village', max: 1,
    pouvoir: "Pendant le tour des loups, tu lis leur chat en cachette, sans savoir qui écrit.",
    victoire: "Gagne avec le village.",
  },
  corbeau: {
    id: 'corbeau', nom: 'Corbeau', camp: 'village', etapeNuit: 'corbeau', max: 1,
    pouvoir: "Chaque nuit, tu peux désigner un joueur : il commencera le vote du lendemain avec 2 voix contre lui.",
    victoire: "Gagne avec le village.",
  },
  ancien: {
    id: 'ancien', nom: 'Ancien', camp: 'village', max: 1,
    pouvoir: "Tu es robuste : tu survis à la première attaque des loups.",
    victoire: "Gagne avec le village.",
  },
  loupnoir: {
    id: 'loupnoir', nom: 'Loup Noir', camp: 'loups', etapeNuit: 'loupnoir', max: 1,
    pouvoir: "Tu chasses avec la meute. Une fois dans la partie, tu peux infecter la victime des loups au lieu de la tuer : elle devient loup-garou.",
    victoire: "Gagne quand les loups sont aussi nombreux que les villageois.",
  },
  flute: {
    id: 'flute', nom: 'Joueur de flûte', camp: 'solo', etapeNuit: 'flute', max: 1,
    pouvoir: "Chaque nuit, tu envoûtes deux joueurs. Les envoûtés se reconnaissent entre eux, mais ne savent pas qui tu es.",
    victoire: "Gagne seul quand tous les joueurs encore en vie sont envoûtés.",
  },
  voleur: {
    id: 'voleur', nom: 'Voleur', camp: 'village', etapeNuit: 'voleur', max: 1,
    pouvoir: "La première nuit, tu peux voler la carte d'un joueur : tu prends son rôle et il devient simple villageois.",
    victoire: "Gagne avec le camp du rôle volé (avec le village si tu ne voles rien).",
  },
  idiot: {
    id: 'idiot', nom: 'Idiot du village', camp: 'village', max: 1,
    pouvoir: "Si le village vote contre toi, ta carte est révélée et tu restes en vie, mais tu ne pourras plus voter.",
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
