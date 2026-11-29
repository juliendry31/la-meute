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
    pouvoir: "Chaque nuit, tu te réveilles avec la meute : vous vous reconnaissez, discutez en secret (chat et vocal) et votez ensemble pour une victime. En cas d'égalité, le sort tranche. Le jour, tu te fais passer pour un villageois.",
    victoire: "Gagne quand les loups sont aussi nombreux que les autres joueurs encore en vie.",
  },
  villageois: {
    id: 'villageois', nom: 'Villageois', camp: 'village',
    pouvoir: "Aucun pouvoir la nuit. Le jour, tu débats, tu observes et tu votes pour éliminer celui que tu soupçonnes d'être un loup.",
    victoire: "Gagne quand tous les loups (et le joueur de flûte s'il y en a un) sont éliminés.",
  },
  voyante: {
    id: 'voyante', nom: 'Voyante', camp: 'village', etapeNuit: 'voyante', max: 1,
    pouvoir: "Chaque nuit, tu choisis un joueur et tu découvres son vrai rôle, en secret. À toi de guider le village sans te faire repérer par les loups.",
    victoire: "Gagne avec le village.",
  },
  sorciere: {
    id: 'sorciere', nom: 'Sorcière', camp: 'village', etapeNuit: 'sorciere', max: 1,
    pouvoir: "Chaque nuit, tu vois qui les loups ont attaqué. Tu as deux potions, utilisables une seule fois chacune : la potion de vie sauve la victime (même toi), la potion de mort élimine le joueur de ton choix. Tu peux utiliser les deux la même nuit.",
    victoire: "Gagne avec le village.",
  },
  chasseur: {
    id: 'chasseur', nom: 'Chasseur', camp: 'village', max: 1,
    pouvoir: "Quand tu meurs, de nuit comme de jour, tu tires une dernière balle : tu choisis un joueur qui meurt avec toi.",
    victoire: "Gagne avec le village.",
  },
  salvateur: {
    id: 'salvateur', nom: 'Salvateur', camp: 'village', etapeNuit: 'salvateur', max: 1,
    pouvoir: "Chaque nuit, tu protèges un joueur (toi compris) : s'il est attaqué par les loups, il survit. Tu ne peux pas protéger la même personne deux nuits de suite, et ta protection ne bloque pas la potion de mort de la sorcière.",
    victoire: "Gagne avec le village.",
  },
  cupidon: {
    id: 'cupidon', nom: 'Cupidon', camp: 'village', etapeNuit: 'cupidon', max: 1,
    pouvoir: "La première nuit, tu désignes deux amoureux (tu peux te choisir). Ils découvrent qui est l'autre et son rôle. Si l'un meurt, l'autre meurt aussitôt de chagrin.",
    victoire: "Gagne avec le village. Si les amoureux sont un loup et un non-loup, ils gagnent ensemble en étant les deux derniers survivants.",
  },
  petitefille: {
    id: 'petitefille', nom: 'Petite Fille', camp: 'village', max: 1,
    pouvoir: "Pendant le tour des loups, tu lis leur chat en cachette, sans savoir qui écrit. Sers-t'en pour les démasquer sans te trahir.",
    victoire: "Gagne avec le village.",
  },
  corbeau: {
    id: 'corbeau', nom: 'Corbeau', camp: 'village', etapeNuit: 'corbeau', max: 1,
    pouvoir: "Chaque nuit, tu peux désigner un suspect. Au matin, tout le village l'apprend, et ce joueur commence le vote avec 2 voix contre lui. Tu peux aussi ne désigner personne.",
    victoire: "Gagne avec le village.",
  },
  ancien: {
    id: 'ancien', nom: 'Ancien', camp: 'village', max: 1,
    pouvoir: "Tu es robuste : la première fois que les loups t'attaquent, tu survis et tu es prévenu en secret ; la deuxième attaque des loups est fatale. Mais si c'est le village qui te tue (vote, potion de mort de la sorcière ou balle du chasseur), tous les villageois perdent leurs pouvoirs jusqu'à la fin de la partie : la voyante, la sorcière, le chasseur, le salvateur, le corbeau, la petite fille et l'idiot ne servent plus à rien.",
    victoire: "Gagne avec le village.",
  },
  loupnoir: {
    id: 'loupnoir', nom: 'Loup Noir', camp: 'loups', etapeNuit: 'loupnoir', max: 1,
    pouvoir: "Tu es un loup : tu chasses, discutes et votes avec la meute. Une seule fois dans la partie, juste après l'attaque, tu peux infecter la victime au lieu de la tuer : elle survit, devient loup-garou et rejoint la meute. Elle et les loups en sont prévenus.",
    victoire: "Gagne avec les loups, quand ils sont aussi nombreux que les autres joueurs encore en vie.",
  },
  flute: {
    id: 'flute', nom: 'Joueur de flûte', camp: 'solo', etapeNuit: 'flute', max: 1,
    pouvoir: "Tu joues seul. Chaque nuit, tu envoûtes deux joueurs qui ne le sont pas encore. Les envoûtés se reconnaissent entre eux (une marque apparaît sur eux), mais ne savent pas qui tu es.",
    victoire: "Gagne seul quand tous les joueurs encore en vie sont envoûtés. Le village doit t'éliminer pour gagner.",
  },
  voleur: {
    id: 'voleur', nom: 'Voleur', camp: 'village', etapeNuit: 'voleur', max: 1,
    pouvoir: "La première nuit seulement, avant tous les autres, tu peux voler la carte d'un joueur : tu prends son rôle et tu l'utilises dès cette nuit, lui devient simple villageois. Vous êtes prévenus tous les deux. Tu peux aussi garder ta carte.",
    victoire: "Gagne avec le camp du rôle volé (avec le village si tu ne voles rien).",
  },
  idiot: {
    id: 'idiot', nom: 'Idiot du village', camp: 'village', max: 1,
    pouvoir: "Si le village vote contre toi, ta carte est révélée à tous et tu restes en vie, mais tu ne pourras plus jamais voter. Les loups, eux, peuvent te tuer normalement.",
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
