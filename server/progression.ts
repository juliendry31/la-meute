// Progression des joueurs : expérience (XP), niveaux et succès.
// Tout est recalculé à partir des parties enregistrées : rien à migrer si on change les règles.

/** XP gagnée pour une partie : 10 pour avoir joué, +20 si victoire, +5 si on est encore en vie à la fin. */
export const xpPartie = (gagne: boolean, survivant: boolean) => 10 + (gagne ? 20 : 0) + (survivant ? 5 : 0);

/** XP nécessaire pour passer du niveau n au niveau n + 1 (60, 80, 100, …). */
export const xpPourNiveau = (n: number) => 60 + 20 * (n - 1);

export function niveauDepuisXp(xp: number) {
  let niveau = 1, reste = Math.max(0, Math.floor(xp));
  while (reste >= xpPourNiveau(niveau) && niveau < 999) { reste -= xpPourNiveau(niveau); niveau++; }
  return { niveau, xpNiveau: reste, xpSuivant: xpPourNiveau(niveau) };
}

interface StatsSucces {
  parties: number; victoires: number; survies: number; chef: number; victoiresAmoureux: number;
  parRole: { role: string; parties: number; victoires: number }[];
}
const victoiresEn = (s: StatsSucces, role: string) => s.parRole.find(r => r.role === role)?.victoires || 0;

export const SUCCES: { cle: string; nom: string; description: string; icone: string; test: (s: StatsSucces) => boolean }[] = [
  { cle: 'premiere-partie', nom: 'Premier feu', description: 'Jouer ta première partie', icone: 'feu', test: s => s.parties >= 1 },
  { cle: 'premiere-victoire', nom: 'Premier triomphe', description: 'Gagner ta première partie', icone: 'trophee', test: s => s.victoires >= 1 },
  { cle: 'habitue', nom: 'Habitué du village', description: 'Jouer 10 parties', icone: 'gens', test: s => s.parties >= 10 },
  { cle: 'pilier', nom: 'Pilier du village', description: 'Jouer 50 parties', icone: 'couronne', test: s => s.parties >= 50 },
  { cle: 'dix-victoires', nom: 'Dix victoires', description: 'Gagner 10 parties', icone: 'trophee2', test: s => s.victoires >= 10 },
  { cle: 'croc', nom: 'Croc victorieux', description: 'Gagner en Loup-Garou', icone: 'loup', test: s => victoiresEn(s, 'loup') >= 1 },
  { cle: 'troisieme-oeil', nom: 'Troisième œil', description: 'Gagner en Voyante', icone: 'voyante', test: s => victoiresEn(s, 'voyante') >= 1 },
  { cle: 'potions', nom: 'Maîtresse des potions', description: 'Gagner en Sorcière', icone: 'sorciere', test: s => victoiresEn(s, 'sorciere') >= 1 },
  { cle: 'increvable', nom: 'Increvable', description: 'Être encore en vie à la fin de 5 parties', icone: 'coeur', test: s => s.survies >= 5 },
  { cle: 'chef', nom: 'Chef de meute', description: 'Mener une partie jusqu\'au bout en tant que chef', icone: 'couronne', test: s => s.chef >= 1 },
  { cle: 'coeurs-lies', nom: 'Cœurs liés', description: 'Gagner avec ton amoureux', icone: 'cupidon', test: s => s.victoiresAmoureux >= 1 },
  { cle: 'touche-a-tout', nom: 'Touche-à-tout', description: 'Jouer 5 rôles différents', icone: 'des', test: s => s.parRole.length >= 5 },
];

export const calculerSucces = (s: StatsSucces) => SUCCES.filter(x => x.test(s)).map(x => x.cle);
export const SUCCES_PUBLICS = SUCCES.map(({ cle, nom, description, icone }) => ({ cle, nom, description, icone }));
