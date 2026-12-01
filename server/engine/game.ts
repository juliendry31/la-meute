// Moteur de jeu : machine à états d'une partie. Le serveur est l'unique source
// de vérité ; les clients ne reçoivent que la vue filtrée qui leur est permise.
import { randomBytes, randomInt } from 'node:crypto';
import { ROLES, ORDRE_NUIT, FEMININ, estLoup, RoleId, EtapeNuit, Composition, construireDeck, compositionParDefaut } from './roles.ts';

export type Phase = 'lobby' | 'distribution' | 'nuit' | 'aube' | 'chasseur' | 'succession' | 'election' | 'debat' | 'vote' | 'verdict' | 'fin';
export type Canal = 'village' | 'loups' | 'morts';
export type Statut = 'joueur' | 'attente' | 'spectateur' | 'aucun';

export type Apparence = Record<string, string>; // garde-robe (public/js/garderobe.js), déjà validée
// fournisseur : moyen de connexion (pour le petit logo Discord à côté du nom) ; niveau : progression du joueur.
export interface Membre { id: string; nom: string; avatar: string | null; invite: boolean; apparence?: Apparence | null; fournisseur?: string; niveau?: number }
export interface Joueur extends Membre { role?: RoleId; vivant: boolean; connecte: boolean; muet: boolean }
interface EnAttente extends Membre { type: 'demande' | 'file'; depuis: number }
interface Message { id: number; canal: Canal; auteur: string; nom: string; texte: string; t: number; systeme?: boolean; genre?: string; cle?: string }
interface Evenement { t: number; type: string; texte: string; cible?: string; role?: RoleId }
// Récap de fin de partie : faits structurés, regroupés par tour (Nuit 1, Jour 1, Nuit 2…).
// Gardé côté serveur pendant la partie et envoyé aux clients seulement en phase « fin ».
export interface FaitRecap {
  k: string;                 // genre : voyante, loups, mort, vote, election…
  qui?: string;              // acteur
  cible?: string | null;
  cibles?: string[];
  role?: RoleId;             // rôle vu, volé ou révélé
  cause?: string;            // morts
  ok?: boolean;              // renard (loup trouvé), ours (grogne), élection au hasard…
  votes?: { de: string; pour: string; poids: number }[];
  absents?: string[];
  egalite?: boolean;
  corbeau?: string | null;
}
export interface TourRecap { moment: 'nuit' | 'jour'; n: number; faits: FaitRecap[] }
export interface Recap {
  vainqueur: string; nuits: number;
  joueurs: { id: string; nom: string; avatar: string | null; apparence: Apparence | null; roleDepart?: RoleId; role?: RoleId; vivant: boolean; gagnant: boolean }[];
  amoureux: [string, string] | null; maire: string | null;
  tours: TourRecap[];
}

export interface Reglages {
  nom: string;
  maxJoueurs: number;          // 5 à 16
  composition: Composition;    // villageois en complément
  compoAuto: boolean;          // composition ajustée automatiquement au nombre de joueurs
  dureeEtapeNuit: number;      // secondes
  dureeDebat: number;
  dureeVote: number;
  egalite: 'personne' | 'aleatoire';
  vocal: boolean;
  publique: boolean;
  motDePasse: string;          // '' = aucun
  modeStreamer: boolean;
  admission: 'auto' | 'manuelle';
  spectateurs: boolean;
  mortsVoientRoles: boolean;
  maire: boolean;              // élection d'un maire (voix double) le premier jour
}

export const REGLAGES_DEFAUT: Reglages = {
  nom: 'Partie du village', maxJoueurs: 12, composition: compositionParDefaut(12), compoAuto: true,
  dureeEtapeNuit: 30, dureeDebat: 90, dureeVote: 30, egalite: 'personne',
  vocal: true, publique: false, motDePasse: '', modeStreamer: false, admission: 'auto',
  spectateurs: true, mortsVoientRoles: true, maire: true,
};

export const DUREES_FIXES = { distribution: 9, aube: 8, verdict: 7, chasseur: 25 };
// Place du village : coordonnées au sol en rayons de la place (feu en 0,0 ; z vers le spectateur).
// Dans le salon, chacun peut marcher entre PLACE.min (pas dans le feu) et PLACE.max.
export const PLACE = { min: 0.3, max: 1.08 };
type Position = { x: number; z: number };
// Place n°i d'un cercle de n joueurs (même formule que le client)
export const placeCercle = (i: number, n: number): Position => {
  const a = Math.PI / 2 + ((i + 0.5) / Math.max(1, n)) * Math.PI * 2;
  return { x: +Math.cos(a).toFixed(3), z: +Math.sin(a).toFixed(3) };
};
export const RETOUR_SALON = 30; // secondes entre la fin de partie et le retour au salon
export const MIN_JOUEURS = 5;
// Délai (secondes) pour revenir après une déconnexion avant d'être considéré comme parti
export const DELAI_RETOUR_JEU = 180;
export const DELAI_RETOUR_SALON = 30;

export interface Bus {
  changement(): void;
  annonce(cle: string, texte: string, audio?: string): void;
  animation(type: string, data?: Record<string, unknown>): void;
  fin(p: Partie): void;
}

const jeton = (n = 6) => randomBytes(n).toString('base64url').replace(/[-_]/g, 'x').slice(0, n + 2).toUpperCase();
const melanger = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export class ErreurJeu extends Error {}
const refuser = (m: string): never => { throw new ErreurJeu(m); };

export class Partie {
  code = jeton(4);
  lien = jeton(6);
  lienActif = true;
  cleObs = randomBytes(18).toString('base64url');
  hoteId: string;
  reglages: Reglages;
  joueurs: Joueur[] = [];
  attente: EnAttente[] = [];
  spectateurs = new Map<string, Membre>();
  bannis = new Set<string>();
  verrouillee = false;

  phase: Phase = 'lobby';
  etape: EtapeNuit | null = null;
  finPhase = 0;
  tour = 0;
  vainqueur: 'village' | 'loups' | 'amoureux' | 'flute' | 'loupblanc' | null = null;

  private minuteur: NodeJS.Timeout | null = null;
  private votesLoups = new Map<string, string>();
  private cibleLoups: string | null = null;
  private voyanteFait = false;
  private soinUtilise = false;   // cette nuit
  private poisonCible: string | null = null;
  private sorcierePasse = false;
  // Nouveaux rôles
  amoureux: [string, string] | null = null;
  private cupidonChoix: string[] = [];
  private cupidonFait = false;
  private protege: string | null = null;
  private dernierProtege: string | null = null;
  private salvateurFait = false;
  private corbeauMarque: string | null = null;
  private corbeauFait = false;
  private voleurFait = false;
  private infectionUtilisee = false;
  pouvoirsPerdus = false; // l'Ancien a été tué par le village : les villageois perdent leurs pouvoirs
  private loupNoirFait = false;
  envoutes = new Set<string>();
  private fluteChoix: string[] = [];
  private fluteFait = false;
  private loupBlancFait = false; private loupBlancCible: string | null = null;
  private gmlFait = false; private gmlCible: string | null = null; private loupMort = false;
  private renardFait = false; private renardActif = true;
  private tetanos: string | null = null; // loup qui mourra à l'aube suivante (épée rouillée du chevalier)
  private enfantModele: string | null = null; private enfantFait = false;
  maire: string | null = null; private electionFaite = false; private votesMaire = new Map<string, string>();
  private successionEnAttente: string | null = null; // maire mort qui doit désigner son successeur
  private anciensBlesses = new Set<string>();
  idiotsReveles = new Set<string>();
  prets = new Set<string>();
  potions = { vie: true, mort: true };
  votes = new Map<string, string>();
  private eliminesVote: string | null = null;
  private mortsNuit: string[] = [];
  private chasseursEnAttente: string[] = [];
  private suiteApresMorts: (() => void) | null = null;
  journal: Evenement[] = [];
  // Récap de fin de partie (jamais dans les vues avant la phase « fin »)
  chronique: TourRecap[] = [];
  private momentRecap: 'nuit' | 'jour' = 'nuit';
  private rolesDepart: Record<string, RoleId> = {};
  private causesRecap: Record<string, string> = {}; // cause précise d'une mort à l'aube (loups, gml, tétanos…)
  recapFin: Recap | null = null;
  secrets = new Map<string, Evenement[]>();
  private messages: Message[] = [];
  private msgId = 0;
  private positions = new Map<string, Position>(); // salon uniquement
  private dernierMsg = new Map<string, number>();
  creeeLe = Date.now();

  constructor(hote: Membre, reglages: Partial<Reglages>, private bus: Bus) {
    this.hoteId = hote.id;
    this.reglages = { ...REGLAGES_DEFAUT, ...reglages };
    this.normaliserReglages();
    this.joueurs.push(this.nouveauJoueur(hote));
    this.ajusterCompo();
  }

  // ---------- Membres, invitations, admission ----------

  private nouveauJoueur(m: Membre): Joueur {
    return { id: m.id, nom: m.nom, avatar: m.avatar, invite: m.invite, apparence: m.apparence ?? null, fournisseur: m.fournisseur, niveau: m.niveau, vivant: true, connecte: true, muet: false };
  }
  joueur(id: string) { return this.joueurs.find(j => j.id === id); }
  statut(id: string): Statut {
    if (this.joueur(id)) return 'joueur';
    if (this.attente.some(a => a.id === id)) return 'attente';
    if (this.spectateurs.has(id)) return 'spectateur';
    return 'aucun';
  }
  private exigerHote(id: string) { if (id !== this.hoteId) refuser("Seul l'hôte peut faire ça."); }
  private complet() { return this.joueurs.length >= this.reglages.maxJoueurs; }

  entrer(m: Membre, motDePasse = ''): Statut {
    if (this.bannis.has(m.id)) refuser("Tu ne peux pas rejoindre cette partie.");
    const s = this.statut(m.id);
    if (s !== 'aucun') {
      const j = this.joueur(m.id);
      if (j) { this.annulerDepart(m.id); if (!j.connecte) this.systeme(`${m.nom} est revenu`, 'arrivee'); j.connecte = true; j.nom = m.nom; j.avatar = m.avatar; j.apparence = m.apparence ?? null; j.fournisseur = m.fournisseur; j.niveau = m.niveau; }
      return s;
    }
    if (this.reglages.motDePasse && motDePasse !== this.reglages.motDePasse) refuser('MOT_DE_PASSE');
    if (this.phase !== 'lobby') {
      if (!this.reglages.spectateurs) refuser('La partie a déjà commencé.');
      this.spectateurs.set(m.id, m);
      this.bus.changement();
      return 'spectateur';
    }
    if (this.verrouillee) refuser('Les inscriptions sont fermées pour le moment.');
    if (this.reglages.admission === 'manuelle' || this.complet()) {
      this.attente.push({ ...m, type: this.reglages.admission === 'manuelle' ? 'demande' : 'file', depuis: Date.now() });
      this.bus.changement();
      return 'attente';
    }
    this.joueurs.push(this.nouveauJoueur(m));
    this.ajusterCompo();
    this.systeme(`${m.nom} a rejoint la partie`, 'arrivee');
    this.bus.animation('arrivee', { id: m.id });
    this.bus.changement();
    return 'joueur';
  }

  // Garde-robe : le joueur a changé d'apparence, on la met à jour partout où il figure.
  majApparence(id: string, apparence: Apparence | null) {
    let vu = false;
    for (const m of [this.joueur(id), this.attente.find(a => a.id === id), this.spectateurs.get(id)]) if (m) { m.apparence = apparence; vu = true; }
    if (vu) this.bus.changement();
    return vu;
  }

  quitter(id: string) {
    this.annulerDepart(id);
    this.attente = this.attente.filter(a => a.id !== id);
    this.spectateurs.delete(id);
    const j = this.joueur(id);
    if (!j) { this.bus.changement(); return; }
    if (this.phase === 'lobby' || this.phase === 'fin') {
      this.joueurs = this.joueurs.filter(x => x.id !== id);
      this.prets.delete(id);
      this.systeme(`${j.nom} a quitté la partie`, 'arrivee');
      this.bus.animation('depart', { id });
      this.promouvoirFile();
      this.ajusterCompo();
    } else {
      // En pleine partie : le joueur qui part est éliminé (son rôle est révélé).
      j.connecte = false;
      this.systeme(`${j.nom} a quitté la partie`, 'arrivee');
      if (j.vivant) {
        this.tuer([id], 'abandon');
        this.verifierEtapeTerminee();
        const v = this.victoire();
        if (v) this.terminer(v);
      }
    }
    if (id === this.hoteId) {
      const suivant = this.joueurs.find(x => x.id !== id && x.connecte) || this.joueurs.find(x => x.id !== id);
      if (suivant) this.hoteId = suivant.id;
    }
    this.bus.changement();
  }

  // Ajoute un fait au récap, dans le bloc du tour en cours (Nuit n ou Jour n)
  private noter(f: FaitRecap) {
    if (this.phase === 'lobby' || this.phase === 'fin') return;
    const n = Math.max(1, this.tour), moment = this.momentRecap;
    let bloc = this.chronique.at(-1);
    if (!bloc || bloc.moment !== moment || bloc.n !== n) { bloc = { moment, n, faits: [] }; this.chronique.push(bloc); }
    bloc.faits.push(f);
  }
  private evenement(e: Evenement) {
    this.journal.push(e);
    this.systeme(e.texte, e.type === 'mort' ? 'mort' : 'info');
  }
  // audio : nom du fichier du conteur (public/audio/narrateur/<voix>/<audio>.mp3)
  private annoncer(cle: string, texte: string, audio = cle) {
    this.bus.annonce(cle, texte, audio);
    this.systeme(texte, 'annonce', cle);
  }

  // Déconnexion (onglet fermé, réseau coupé) : on laisse un délai pour revenir, puis le joueur quitte vraiment.
  private departs = new Map<string, NodeJS.Timeout>();
  private annulerDepart(id: string) { const t = this.departs.get(id); if (t) { clearTimeout(t); this.departs.delete(id); } }
  connexion(id: string, connecte: boolean) {
    const j = this.joueur(id);
    if (connecte) { this.annulerDepart(id); if (j && !j.connecte) { j.connecte = true; this.systeme(`${j.nom} est revenu`); this.bus.changement(); } return; }
    if (j && j.connecte) { j.connecte = false; this.bus.changement(); }
    if (!j && !this.attente.some(a => a.id === id) && !this.spectateurs.has(id)) return;
    this.annulerDepart(id);
    const enJeu = !['lobby', 'fin'].includes(this.phase);
    // En partie : 3 minutes (téléphone en arrière-plan, changement de réseau, page rechargée) ; au salon : 30 secondes.
    const delai = (this.joueur(id) && enJeu ? DELAI_RETOUR_JEU : DELAI_RETOUR_SALON) * 1000;
    const t = setTimeout(() => { this.departs.delete(id); const x = this.joueur(id); if (!x || !x.connecte) this.quitter(id); }, delai);
    t.unref?.();
    this.departs.set(id, t);
  }

  // Messages du village : annonces, morts, votes, arrivées et départs (un seul chat pour tout)
  private systeme(texte: string, genre = 'info', cle?: string) {
    this.messages.push({ id: ++this.msgId, canal: 'village', auteur: '', nom: '', texte, t: Date.now(), systeme: true, genre, cle });
    if (this.messages.length > 400) this.messages.splice(0, 100);
  }

  private promouvoirFile() {
    if (this.phase !== 'lobby' || this.reglages.admission !== 'auto') return;
    while (!this.complet()) {
      const i = this.attente.findIndex(a => a.type === 'file');
      if (i < 0) break;
      const [a] = this.attente.splice(i, 1);
      this.joueurs.push(this.nouveauJoueur(a));
      this.systeme(`${a.nom} a rejoint la partie`, 'arrivee');
      this.bus.animation('arrivee', { id: a.id });
    }
  }

  accepter(hote: string, id: string) {
    this.exigerHote(hote);
    if (this.phase !== 'lobby') refuser('La partie a déjà commencé.');
    if (this.complet()) refuser('La partie est complète.');
    const i = this.attente.findIndex(a => a.id === id);
    if (i < 0) refuser("Cette personne n'est plus dans la file.");
    const [a] = this.attente.splice(i, 1);
    this.joueurs.push(this.nouveauJoueur(a));
    this.ajusterCompo();
    this.systeme(`${a.nom} a rejoint la partie`, 'arrivee');
    this.bus.animation('arrivee', { id });
    this.bus.changement();
  }
  refuserDemande(hote: string, id: string) {
    this.exigerHote(hote);
    this.attente = this.attente.filter(a => a.id !== id);
    this.bus.changement();
  }
  tirerAuSort(hote: string, n: number) {
    this.exigerHote(hote);
    if (this.phase !== 'lobby') refuser('La partie a déjà commencé.');
    const places = this.reglages.maxJoueurs - this.joueurs.length;
    const tires = melanger([...this.attente]).slice(0, Math.max(0, Math.min(n, places)));
    for (const a of tires) {
      this.attente = this.attente.filter(x => x.id !== a.id);
      this.joueurs.push(this.nouveauJoueur(a));
      this.systeme(`${a.nom} a rejoint la partie`, 'arrivee');
      this.bus.animation('arrivee', { id: a.id });
    }
    this.ajusterCompo();
    this.bus.changement();
    return tires.length;
  }
  expulser(hote: string, id: string, bannir = false) {
    this.exigerHote(hote);
    if (id === this.hoteId) refuser("Tu ne peux pas t'expulser toi-même.");
    if (bannir) this.bannis.add(id);
    const j = this.joueur(id);
    if (j && this.phase !== 'lobby' && this.phase !== 'fin') {
      // En pleine partie, un joueur expulsé est éliminé (son rôle est révélé).
      this.tuer([id], 'expulsion');
      j.connecte = false;
      this.joueurs = this.joueurs.filter(x => x.id !== id || x.vivant === false);
      this.verifierEtapeTerminee();
      const v = this.victoire();
      if (v) this.terminer(v);
    } else {
      this.joueurs = this.joueurs.filter(x => x.id !== id);
      this.promouvoirFile();
      this.ajusterCompo();
    }
    this.attente = this.attente.filter(a => a.id !== id);
    this.spectateurs.delete(id);
    this.bus.changement();
  }
  debannir(hote: string, id: string) { this.exigerHote(hote); this.bannis.delete(id); this.bus.changement(); }
  verrouiller(hote: string, v: boolean) { this.exigerHote(hote); this.verrouillee = v; this.bus.changement(); }
  regenererLien(hote: string) { this.exigerHote(hote); this.lien = jeton(6); this.lienActif = true; this.bus.changement(); return this.lien; }
  revoquerLien(hote: string) { this.exigerHote(hote); this.lienActif = false; this.bus.changement(); }
  muet(hote: string, id: string, muet: boolean) {
    this.exigerHote(hote);
    const j = this.joueur(id); if (!j) refuser('Joueur introuvable.');
    j!.muet = muet; this.bus.changement();
  }
  transfererHote(hote: string, id: string) {
    this.exigerHote(hote);
    if (!this.joueur(id)) refuser('Joueur introuvable.');
    this.hoteId = id; this.bus.changement();
  }

  majReglages(hote: string, r: Partial<Reglages>) {
    this.exigerHote(hote);
    if (this.phase !== 'lobby') refuser('Les réglages se changent avant de lancer la partie.');
    const avant = this.reglages.admission;
    this.reglages = { ...this.reglages, ...r };
    this.normaliserReglages();
    if (avant === 'manuelle' && this.reglages.admission === 'auto') {
      for (const a of this.attente) a.type = 'file';
      this.promouvoirFile();
    }
    this.ajusterCompo();
    this.bus.changement();
  }

  private normaliserReglages() {
    const r = this.reglages;
    const borne = (v: unknown, a: number, b: number, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
    r.nom = String(r.nom || REGLAGES_DEFAUT.nom).slice(0, 40);
    r.maxJoueurs = borne(r.maxJoueurs, MIN_JOUEURS, 16, 12);
    r.dureeEtapeNuit = borne(r.dureeEtapeNuit, 5, 120, 30);
    r.dureeDebat = borne(r.dureeDebat, 10, 600, 90);
    r.dureeVote = borne(r.dureeVote, 10, 180, 30);
    r.motDePasse = String(r.motDePasse || '').slice(0, 40);
    r.egalite = r.egalite === 'aleatoire' ? 'aleatoire' : 'personne';
    r.admission = r.admission === 'manuelle' ? 'manuelle' : 'auto';
    const c: Composition = {};
    for (const id of Object.keys(ROLES) as RoleId[]) {
      const k = borne((r.composition || {})[id] ?? 0, 0, ROLES[id].max ?? 5, 0);
      if (k) c[id] = k;
    }
    if (!c.loup) c.loup = 1;
    r.composition = c;
  }
  private ajusterCompo() {
    if (this.reglages.compoAuto && this.phase === 'lobby') this.reglages.composition = compositionParDefaut(Math.max(MIN_JOUEURS, this.joueurs.length));
  }

  rejouer(hote: string) {
    this.exigerHote(hote);
    if (this.phase !== 'fin') refuser("La partie n'est pas terminée.");
    this.retourSalon();
  }
  private retourSalon() {
    this.remettreAZero();
    // Les spectateurs entrent dans la file pour la prochaine partie.
    for (const s of this.spectateurs.values()) this.attente.push({ ...s, type: 'file', depuis: Date.now() });
    this.spectateurs.clear();
    this.joueurs = this.joueurs.filter(j => j.connecte);
    this.promouvoirFile();
    this.ajusterCompo();
    this.bus.changement();
  }
  renouveler(hote: string) {
    this.exigerHote(hote);
    if (this.phase !== 'fin' && this.phase !== 'lobby') refuser('Attends la fin de la partie.');
    this.remettreAZero();
    const sortants = this.joueurs.filter(j => j.id !== this.hoteId && j.connecte);
    for (const s of this.spectateurs.values()) this.attente.push({ ...s, type: 'file', depuis: Date.now() });
    this.spectateurs.clear();
    // Les nouveaux d'abord, les joueurs sortants en fin de file.
    for (const j of sortants) this.attente.push({ id: j.id, nom: j.nom, avatar: j.avatar, invite: j.invite, apparence: j.apparence, fournisseur: j.fournisseur, niveau: j.niveau, type: 'file', depuis: Date.now() });
    this.joueurs = this.joueurs.filter(j => j.id === this.hoteId);
    this.ajusterCompo();
    this.bus.changement();
  }
  private remettreAZero() {
    this.arreterMinuteur();
    this.phase = 'lobby'; this.etape = null; this.tour = 0; this.vainqueur = null; this.finPhase = 0;
    this.potions = { vie: true, mort: true };
    this.journal = []; this.secrets.clear(); this.votes.clear(); this.messages = [];
    this.chronique = []; this.recapFin = null; this.rolesDepart = {}; this.causesRecap = {};
    this.chasseursEnAttente = []; this.suiteApresMorts = null;
    for (const j of this.joueurs) { j.role = undefined; j.vivant = true; }
    // Retour au salon : chacun reste à sa place du cercle de la partie
    this.positions.clear();
    this.joueurs.forEach((j, i) => this.positions.set(j.id, placeCercle(i, this.joueurs.length)));
  }

  // ---------- Déroulement ----------

  // Bouton « Prêt » du salon
  basculerPret(id: string) {
    const j = this.joueur(id);
    if (!j || this.phase !== 'lobby') refuser('Pas maintenant.');
    if (id === this.hoteId) refuser('Le chef lance la partie, il n\'a pas besoin de se mettre prêt.');
    // pas de message dans le chat (il serait inondé) : le bandeau du salon montre déjà qui est prêt
    if (this.prets.has(id)) this.prets.delete(id);
    else this.prets.add(id);
    this.bus.changement();
  }

  // Déplacement d'un joueur sur la place, pendant le salon uniquement.
  bouger(id: string, x: unknown, z: unknown) {
    if (!this.joueur(id) || this.phase !== 'lobby') refuser('Pas maintenant.');
    let px = Number(x), pz = Number(z);
    if (typeof x !== 'number' || typeof z !== 'number' || !Number.isFinite(px) || !Number.isFinite(pz) || Math.abs(px) > 3 || Math.abs(pz) > 3) refuser('Position invalide.');
    const r = Math.hypot(px, pz);
    if (r < 1e-6) { px = 0; pz = PLACE.min; }
    else if (r < PLACE.min || r > PLACE.max) { const k = Math.min(PLACE.max, Math.max(PLACE.min, r)) / r; px *= k; pz *= k; }
    this.positions.set(id, { x: +px.toFixed(3), z: +pz.toFixed(3) });
    this.bus.changement();
  }
  // Chaque joueur du salon a une position ; les nouveaux prennent la place libre du cercle la plus dégagée.
  private placer() {
    const ids = new Set(this.joueurs.map(j => j.id));
    for (const id of this.positions.keys()) if (!ids.has(id)) this.positions.delete(id);
    for (const j of this.joueurs) {
      if (this.positions.has(j.id)) continue;
      const autres = [...this.positions.values()];
      let meilleure = placeCercle(0, 24), score = -Infinity;
      for (let k = 0; k < 24; k++) {
        const c = placeCercle(k, 24);
        const d = autres.length ? Math.min(...autres.map(o => Math.hypot(o.x - c.x, o.z - c.z))) : 2;
        const sc = Math.min(d, 1.2) + c.z * 0.04; // à distance égale, on préfère le devant de la place
        if (sc > score + 1e-9) { score = sc; meilleure = c; }
      }
      this.positions.set(j.id, meilleure);
    }
  }
  private positionSalon(id: string) {
    if (this.phase !== 'lobby') return undefined;
    this.placer();
    return this.positions.get(id);
  }

  lancer(hote: string) {
    this.exigerHote(hote);
    if (this.phase !== 'lobby') refuser('La partie est déjà lancée.');
    if (this.joueurs.length < MIN_JOUEURS) refuser(`Il faut au moins ${MIN_JOUEURS} joueurs.`);
    const pasPrets = this.joueurs.filter(j => j.id !== this.hoteId && !this.prets.has(j.id));
    if (pasPrets.length) refuser(pasPrets.length === 1 ? `${pasPrets[0].nom} n'est pas encore prêt.` : `${pasPrets.length} joueurs ne sont pas encore prêts.`);
    this.ajusterCompo();
    let deck: RoleId[];
    try { deck = construireDeck(this.joueurs.length, this.reglages.composition); }
    catch (e) { refuser((e as Error).message); }
    melanger(deck!);
    melanger(this.joueurs);
    this.joueurs.forEach((j, i) => { j.role = deck[i]; j.vivant = true; });
    // Les demandes en attente deviennent spectatrices.
    if (this.reglages.spectateurs) for (const a of this.attente) this.spectateurs.set(a.id, a);
    this.attente = [];
    this.potions = { vie: true, mort: true };
    this.prets.clear();
    this.positions.clear();
    this.amoureux = null; this.cupidonChoix = []; this.cupidonFait = false; this.voleurFait = false; this.infectionUtilisee = false; this.envoutes.clear(); this.pouvoirsPerdus = false; this.dernierProtege = null;
    this.loupMort = false; this.renardActif = true; this.tetanos = null; this.enfantModele = null; this.enfantFait = false;
    this.maire = null; this.electionFaite = false; this.votesMaire.clear(); this.successionEnAttente = null;
    this.corbeauMarque = null; this.anciensBlesses.clear(); this.idiotsReveles.clear();
    this.chronique = []; this.recapFin = null; this.momentRecap = 'nuit'; this.causesRecap = {};
    this.rolesDepart = Object.fromEntries(this.joueurs.map(j => [j.id, j.role!]));
    this.passer('distribution', DUREES_FIXES.distribution, () => this.debutNuit());
    this.annoncer('distribution', 'Les cartes sont distribuées.');
    this.bus.animation('distribution');
    this.bus.changement();
  }

  private passer(phase: Phase, secondes: number, suite: () => void) {
    this.arreterMinuteur();
    this.phase = phase;
    this.finPhase = Date.now() + secondes * 1000;
    this.minuteur = setTimeout(() => { this.minuteur = null; suite(); }, secondes * 1000);
  }
  private arreterMinuteur() { if (this.minuteur) clearTimeout(this.minuteur); this.minuteur = null; }
  detruire() { this.arreterMinuteur(); for (const t of this.departs.values()) clearTimeout(t); this.departs.clear(); }

  private vivants() { return this.joueurs.filter(j => j.vivant); }
  private ciblesFlute(f?: Joueur) { return this.vivants().filter(j => j.id !== f?.id && !this.envoutes.has(j.id)).map(j => j.id); }
  private avecRole(r: RoleId) { return this.vivants().filter(j => j.role === r); }

  private debutNuit() {
    this.tour++; this.momentRecap = 'nuit';
    this.votesLoups.clear(); this.cibleLoups = null; this.voyanteFait = false;
    this.soinUtilise = false; this.poisonCible = null; this.sorcierePasse = false;
    this.protege = null; this.salvateurFait = false; this.corbeauMarque = null; this.corbeauFait = false;
    this.loupNoirFait = false; this.fluteChoix = []; this.fluteFait = false;
    this.loupBlancFait = false; this.loupBlancCible = null; this.gmlFait = false; this.gmlCible = null; this.renardFait = false;
    this.etape = null;
    this.phase = 'nuit';
    this.annoncer('nuit', 'La nuit tombe.');
    this.bus.animation('coucher');
    this.etapeSuivante();
  }

  private etapeSuivante() {
    const i = this.etape ? ORDRE_NUIT.indexOf(this.etape) + 1 : 0;
    for (const e of ORDRE_NUIT.slice(i)) {
      const acteurs = this.vivants().filter(j => j.role && (e === 'loups' ? estLoup(j.role) : ROLES[j.role].etapeNuit === e));
      if (!acteurs.length) continue;
      if (e === 'sorciere' && !this.potions.vie && !this.potions.mort) continue;
      if (e === 'cupidon' && (this.tour > 1 || this.amoureux)) continue;
      if (e === 'voleur' && (this.tour > 1 || this.voleurFait)) continue;
      if (this.pouvoirsPerdus && ROLES[acteurs[0].role!].camp === 'village') continue; // plus de pouvoirs pour le village
      if (e === 'loupnoir' && (this.infectionUtilisee || !this.cibleLoups)) continue;
      if (e === 'flute' && !this.ciblesFlute(acteurs[0]).length) continue;
      if (e === 'enfant' && (this.tour > 1 || this.enfantModele)) continue;
      if (e === 'renard' && !this.renardActif) continue;
      if (e === 'loupblanc' && (this.tour % 2 !== 0 || !this.vivants().some(j => estLoup(j.role) && j.role !== 'loupblanc'))) continue;
      if (e === 'gml' && (this.loupMort || !this.vivants().some(j => !estLoup(j.role) && j.id !== this.cibleLoups))) continue;
      this.etape = e;
      this.passer('nuit', this.reglages.dureeEtapeNuit + (e === 'loups' ? 15 : 0), () => this.finEtape());
      const textes: Record<EtapeNuit, string> = {
        loupnoir: 'Le loup noir peut infecter la victime.',
        flute: 'Le joueur de flûte envoûte deux joueurs.',
        voleur: 'Le voleur peut voler une carte.',
        cupidon: 'Cupidon désigne deux amoureux.',
        salvateur: 'Le salvateur protège un joueur.',
        corbeau: 'Le corbeau désigne un suspect.',
        voyante: 'La voyante découvre un rôle.',
        loups: 'Les loups-garous choisissent leur victime.',
        sorciere: 'La sorcière peut utiliser ses potions.',
        enfant: "L'enfant sauvage choisit son modèle.",
        renard: 'Le renard flaire un joueur.',
        loupblanc: 'Le loup blanc peut dévorer un loup.',
        gml: 'Le grand méchant loup choisit une seconde victime.',
      };
      this.annoncer(e, textes[e]);
      this.bus.changement();
      return;
    }
    this.aube();
  }

  private finEtape() {
    if (this.etape === 'loups') {
      this.cibleLoups = this.majorite(this.votesLoups, true);
      const loups = this.vivants().filter(j => estLoup(j.role)).map(j => j.id);
      this.noter({ k: 'loups', cibles: loups, cible: this.cibleLoups, votes: [...this.votesLoups].filter(([l]) => loups.includes(l)).map(([de, pour]) => ({ de, pour, poids: 1 })) });
    }
    if (this.etape === 'cupidon' && !this.amoureux) this.cupidonChoix = [];
    this.etapeSuivante();
  }

  private verifierEtapeTerminee() {
    if (this.phase === 'nuit') {
      let fini = false;
      if (this.etape === 'voyante') fini = this.voyanteFait || !this.avecRole('voyante').length;
      if (this.etape === 'loups') {
        const loups = this.vivants().filter(j => estLoup(j.role));
        const choix = loups.map(l => this.votesLoups.get(l.id));
        fini = !loups.length || (choix.every(Boolean) && new Set(choix).size === 1);
      }
      if (this.etape === 'sorciere') fini = this.sorcierePasse || !this.avecRole('sorciere').length;
      if (this.etape === 'cupidon') fini = this.cupidonFait || !this.avecRole('cupidon').length;
      if (this.etape === 'salvateur') fini = this.salvateurFait || !this.avecRole('salvateur').length;
      if (this.etape === 'corbeau') fini = this.corbeauFait || !this.avecRole('corbeau').length;
      if (this.etape === 'voleur') fini = this.voleurFait || !this.avecRole('voleur').length;
      if (this.etape === 'loupnoir') fini = this.loupNoirFait || !this.avecRole('loupnoir').length;
      if (this.etape === 'flute') fini = this.fluteFait || !this.avecRole('flute').length;
      if (this.etape === 'enfant') fini = this.enfantFait || !this.avecRole('enfant').length;
      if (this.etape === 'renard') fini = this.renardFait || !this.avecRole('renard').length;
      if (this.etape === 'loupblanc') fini = this.loupBlancFait || !this.avecRole('loupblanc').length;
      if (this.etape === 'gml') fini = this.gmlFait || !this.avecRole('gml').length;
      if (fini) { this.arreterMinuteur(); setTimeout(() => { if (this.phase === 'nuit') this.finEtape(); }, 1200); this.finPhase = Date.now() + 1200; }
    } else if (this.phase === 'vote') {
      const v = this.vivants().filter(j => !this.idiotsReveles.has(j.id));
      if (v.length && v.every(j => this.votes.has(j.id))) { this.arreterMinuteur(); this.finPhase = Date.now() + 2000; setTimeout(() => { if (this.phase === 'vote') this.finVote(); }, 2000); }
    } else if (this.phase === 'election') {
      const v = this.vivants();
      if (v.length && v.every(j => this.votesMaire.has(j.id))) { this.arreterMinuteur(); this.finPhase = Date.now() + 1500; setTimeout(() => { if (this.phase === 'election') this.finElection(); }, 1500); }
    } else if (this.phase === 'chasseur') {
      if (!this.chasseursEnAttente.length || !this.joueur(this.chasseursEnAttente[0])) { this.arreterMinuteur(); this.apresMorts(); }
    }
  }

  private majorite(votes: Map<string, string>, aleatoireSiEgalite: boolean, bonus?: string | null, double?: string | null): string | null {
    const compte = new Map<string, number>();
    for (const [votant, cible] of votes) if (this.joueur(votant)?.vivant && this.joueur(cible)?.vivant) compte.set(cible, (compte.get(cible) || 0) + (votant === double ? 2 : 1));
    if (bonus && this.joueur(bonus)?.vivant) compte.set(bonus, (compte.get(bonus) || 0) + 2);
    if (!compte.size) return null;
    const max = Math.max(...compte.values());
    const tete = [...compte].filter(([, n]) => n === max).map(([c]) => c);
    if (tete.length === 1) return tete[0];
    return aleatoireSiEgalite ? tete[randomInt(tete.length)] : null;
  }

  private tuer(ids: string[], cause: string, par?: string) {
    for (const id of ids) {
      const j = this.joueur(id);
      if (!j || !j.vivant) continue;
      j.vivant = false;
      const role = ROLES[j.role!];
      const raisons: Record<string, string> = {
        nuit: 'est mort cette nuit', poison: 'est mort cette nuit', vote: 'a été éliminé par le village',
        chasseur: 'a été abattu par le chasseur', expulsion: 'a quitté le village', abandon: 'a quitté la partie',
        chagrin: 'est mort de chagrin',
      };
      this.evenement({ t: Date.now(), type: 'mort', cible: id, role: j.role, texte: `${j.nom} ${raisons[cause] || 'est mort'}. C'était ${FEMININ[j.role!] ? 'la' : 'le'} ${role.nom}.` });
      this.noter({ k: 'mort', cible: id, role: j.role, cause: this.causesRecap[id] || cause, qui: par ?? (cause === 'chagrin' ? this.amoureux?.find(x => x !== id) : undefined) });
      delete this.causesRecap[id];
      this.bus.animation('mort', { id, role: j.role, cause, par: par ?? null, parRole: par ? this.joueur(par)?.role ?? null : null });
      if (j.role === 'chasseur' && cause !== 'expulsion' && cause !== 'abandon' && !this.pouvoirsPerdus) this.chasseursEnAttente.push(id);
      // L'Ancien tué par le village (vote, potion de mort, balle du chasseur) : tous les villageois perdent leurs pouvoirs
      if (j.role === 'ancien' && ['vote', 'poison', 'chasseur'].includes(cause) && !this.pouvoirsPerdus) {
        this.pouvoirsPerdus = true;
        this.noter({ k: 'pouvoirs', cible: id, role: 'ancien' });
        this.evenement({ t: Date.now(), type: 'info', cible: id, role: 'ancien', texte: "Le village a tué l'Ancien ! Accablés de honte, tous les villageois perdent leurs pouvoirs jusqu'à la fin de la partie." });
      }
      if (estLoup(j.role)) this.loupMort = true;
      if (id === this.maire && cause !== 'abandon' && cause !== 'expulsion') this.successionEnAttente = id;
      // Le modèle de l'enfant sauvage meurt : l'enfant rejoint la meute
      if (id === this.enfantModele) {
        const enfant = this.vivants().find(x => x.role === 'enfant');
        if (enfant) {
          enfant.role = 'loup';
          this.noter({ k: 'enfant-loup', qui: enfant.id, cible: id });
          this.secret(enfant.id, `Ton modèle ${j.nom} est mort. Tu deviens loup-garou et rejoins la meute.`);
          for (const l of this.vivants().filter(x => estLoup(x.role) && x.id !== enfant.id)) this.secret(l.id, `${enfant.nom} était l'enfant sauvage : il rejoint la meute.`);
        }
      }
      // L'amoureux survivant meurt de chagrin
      if (this.amoureux?.includes(id)) {
        const autre = this.amoureux.find(x => x !== id)!;
        if (this.joueur(autre)?.vivant) this.tuer([autre], 'chagrin');
      }
    }
  }

  private aube() {
    this.etape = null;
    const morts = new Set<string>();
    this.noter({ k: 'aube' });
    let victime = this.cibleLoups && !this.soinUtilise ? this.cibleLoups : null;
    if (victime && victime === this.protege) { victime = null; this.noter({ k: 'protection', cible: this.protege }); } // protégé par le salvateur
    if (this.gmlCible && this.gmlCible === this.protege && this.gmlCible !== this.cibleLoups) this.noter({ k: 'protection', cible: this.protege });
    if (victime && this.joueur(victime)?.role === 'ancien' && !this.anciensBlesses.has(victime)) {
      this.noter({ k: 'ancien', cible: victime, role: 'ancien' });
      this.anciensBlesses.add(victime);
      this.secret(victime, 'Les loups t\'ont attaqué cette nuit, mais tu as survécu. La prochaine attaque sera fatale.');
      victime = null;
    }
    this.dernierProtege = this.protege;
    // Tétanos : le loup blessé par l'épée rouillée la nuit d'avant meurt ce matin
    if (this.tetanos && this.joueur(this.tetanos)?.vivant) morts.add(this.tetanos);
    this.tetanos = null;
    if (victime) morts.add(victime);
    if (victime && this.joueur(victime)?.role === 'chevalier' && !this.pouvoirsPerdus) {
      const ordre = this.joueurs, i = ordre.findIndex(j => j.id === victime);
      for (let k = 1; k < ordre.length; k++) { const l = ordre[(i + k) % ordre.length]; if (l.vivant && estLoup(l.role)) { this.tetanos = l.id; break; } }
      if (this.tetanos) this.noter({ k: 'tetanos', qui: victime, cible: this.tetanos });
    }
    if (this.gmlCible && this.gmlCible !== this.protege && this.joueur(this.gmlCible)?.vivant) morts.add(this.gmlCible);
    if (this.loupBlancCible && this.joueur(this.loupBlancCible)?.vivant) morts.add(this.loupBlancCible);
    if (this.poisonCible) morts.add(this.poisonCible);
    this.mortsNuit = [...morts];
    // Cause précise de chaque mort pour le récap (les dernières affectations l'emportent)
    for (const [id, c] of [[this.gmlCible, 'gml'], [this.loupBlancCible, 'loupblanc'], [victime, 'loups']] as [string | null, string][]) if (id && morts.has(id)) this.causesRecap[id] = c;
    for (const id of morts) if (!this.causesRecap[id]) this.causesRecap[id] = 'tetanos';
    if (this.poisonCible) delete this.causesRecap[this.poisonCible];
    if (!morts.size) this.noter({ k: 'personne' });
    const nbMorts = Math.min(2, this.mortsNuit.length);
    this.annoncer('jour', ['Le jour se lève. Personne n\'est mort.', 'Le jour se lève. Un mort cette nuit.', 'Le jour se lève. Deux morts cette nuit.'][nbMorts], 'jour_' + nbMorts);
    this.tuer(this.mortsNuit.filter(x => x !== this.poisonCible), 'nuit');
    if (this.poisonCible) this.tuer([this.poisonCible], 'poison');
    this.causesRecap = {};
    this.momentRecap = 'jour';
    // Montreur d'ours : l'ours grogne si un loup est assis à côté de lui
    const ours = this.vivants().find(j => j.role === 'ours');
    if (ours && !this.pouvoirsPerdus) {
      const v = this.vivants(), i = v.findIndex(j => j.id === ours.id);
      const voisins = v.length > 1 ? [v[(i - 1 + v.length) % v.length], v[(i + 1) % v.length]] : [];
      this.noter({ k: 'ours', qui: ours.id, ok: voisins.some(j => estLoup(j.role)) });
      this.systeme(voisins.some(j => estLoup(j.role)) ? "L'ours du montreur grogne… Un loup rôde tout près de lui." : "L'ours du montreur reste calme ce matin.", 'annonce');
    }
    this.bus.animation('lever');
    this.suiteApresMorts = () => this.debat();
    this.passer('aube', DUREES_FIXES.aube, () => this.apresMorts());
    this.bus.changement();
  }

  private apresMorts() {
    const v = this.victoire();
    if (v) return this.terminer(v);
    while (this.chasseursEnAttente.length && !this.joueur(this.chasseursEnAttente[0])) this.chasseursEnAttente.shift();
    if (this.chasseursEnAttente.length) {
      this.passer('chasseur', DUREES_FIXES.chasseur, () => { const c = this.chasseursEnAttente.shift(); if (c) this.noter({ k: 'tir-rate', qui: c }); this.apresMorts(); });
      this.annoncer('chasseur', 'Le chasseur va tirer…');
      this.bus.changement();
      return;
    }
    if (this.successionEnAttente) {
      const ancien = this.successionEnAttente;
      this.passer('succession', DUREES_FIXES.chasseur, () => {
        const v = this.vivants(); if (this.successionEnAttente && v.length) { const s = v[randomInt(v.length)].id; this.nommerMaire(s, true); this.noter({ k: 'succession', qui: ancien, cible: s, ok: true }); }
        this.successionEnAttente = null; this.apresMorts();
      });
      this.annoncer('succession', `${this.joueur(ancien)?.nom || 'Le maire'} désigne son successeur…`);
      this.bus.changement();
      return;
    }
    const suite = this.suiteApresMorts; this.suiteApresMorts = null;
    (suite || (() => this.debat()))();
  }

  private nommerMaire(id: string, hasard = false) {
    this.maire = id;
    const j = this.joueur(id);
    this.systeme(`${j?.nom} est ${hasard ? 'désigné maire par le sort' : 'le nouveau maire'}. Sa voix comptera double.`, 'annonce');
    this.bus.animation('maire', { id });
  }
  private election() {
    this.electionFaite = true; this.votesMaire.clear();
    this.passer('election', this.reglages.dureeVote, () => this.finElection());
    this.annoncer('election', 'Élisez votre maire !');
    this.bus.changement();
  }
  private finElection() {
    const elu = this.majorite(this.votesMaire, true) || (() => { const v = this.vivants(); return v.length ? v[randomInt(v.length)].id : null; })();
    if (elu) this.nommerMaire(elu, !this.votesMaire.size);
    this.noter({ k: 'election', cible: elu, ok: !this.votesMaire.size, votes: [...this.votesMaire].filter(([v, c]) => this.joueur(v)?.vivant && this.joueur(c)?.vivant).map(([de, pour]) => ({ de, pour, poids: 1 })) });
    this.debat();
  }

  private debat() {
    if (this.reglages.maire && !this.electionFaite && !this.maire) return this.election();
    this.passer('debat', this.reglages.dureeDebat, () => this.debutVote());
    this.annoncer('debat', 'Place au débat.');
    const marque = this.corbeauMarque ? this.joueur(this.corbeauMarque) : null;
    if (marque?.vivant) this.systeme(`Le corbeau a désigné ${marque.nom} : il commencera le vote avec 2 voix contre lui.`, 'vote');
    this.bus.changement();
  }

  private debutVote() {
    this.votes.clear();
    this.passer('vote', this.reglages.dureeVote, () => this.finVote());
    this.annoncer('vote', 'Votez !');
    this.bus.animation('vote');
    this.bus.changement();
  }

  private finVote() {
    const bonus = this.corbeauMarque && this.joueur(this.corbeauMarque)?.vivant ? this.corbeauMarque : null;
    let elu = this.majorite(this.votes, this.reglages.egalite === 'aleatoire', bonus, this.maire && this.joueur(this.maire)?.vivant ? this.maire : null);
    // Récapitulatif public : qui a reçu combien de voix
    const compte = new Map<string, string[]>();
    for (const [votant, cible] of this.votes) {
      const v = this.joueur(votant), c = this.joueur(cible);
      if (v?.vivant && c?.vivant) compte.set(c.nom, [...(compte.get(c.nom) || []), v.nom]);
    }
    if (bonus) { const n = this.joueur(bonus)!.nom; compte.set(n, [...(compte.get(n) || []), 'corbeau', 'corbeau']); }
    const recap = [...compte].sort((x, y) => y[1].length - x[1].length).map(([nom, qui]) => `${nom} ${qui.length} voix (${[...new Set(qui)].map(q => q === 'corbeau' ? '+2 du corbeau' : q).join(', ')})`);
    this.systeme(recap.length ? `Résultat du vote : ${recap.join(' · ')}` : 'Personne n\'a voté.', 'vote');
    {
      const maire = this.maire && this.joueur(this.maire)?.vivant ? this.maire : null;
      const votes = [...this.votes].filter(([v, c]) => this.joueur(v)?.vivant && this.joueur(c)?.vivant).map(([de, pour]) => ({ de, pour, poids: de === maire ? 2 : 1 }));
      const total = new Map<string, number>();
      for (const v of votes) total.set(v.pour, (total.get(v.pour) || 0) + v.poids);
      if (bonus) total.set(bonus, (total.get(bonus) || 0) + 2);
      const max = Math.max(0, ...total.values());
      const egalite = [...total.values()].filter(n => n === max).length > 1;
      const absents = this.vivants().filter(j => !this.idiotsReveles.has(j.id) && !votes.some(v => v.de === j.id)).map(j => j.id);
      this.noter({ k: 'vote', votes, absents, corbeau: bonus, egalite, cible: elu, ok: egalite && !!elu });
    }
    this.annoncer('verdict', elu ? 'Le village a rendu son verdict.' : 'Pas de majorité.', elu ? 'verdict_oui' : 'verdict_non');
    // Égalité : le bouc émissaire est sacrifié
    const bouc = this.vivants().find(j => j.role === 'bouc');
    if (!elu && bouc && !this.pouvoirsPerdus && [...this.votes].some(([v, c]) => this.joueur(v)?.vivant && this.joueur(c)?.vivant)) {
      elu = bouc.id;
      this.noter({ k: 'bouc', cible: bouc.id, role: 'bouc' });
      this.systeme(`Égalité ! ${bouc.nom}, le bouc émissaire, est sacrifié.`, 'vote');
    }
    const idiot = elu ? this.joueur(elu) : null;
    if (idiot && idiot.role === 'idiot' && !this.idiotsReveles.has(idiot.id) && !this.pouvoirsPerdus) {
      this.idiotsReveles.add(idiot.id);
      this.noter({ k: 'idiot', cible: idiot.id, role: 'idiot' });
      this.evenement({ t: Date.now(), type: 'info', cible: idiot.id, role: 'idiot', texte: `${idiot.nom} était l'Idiot du village ! Le village l'épargne, mais il ne pourra plus voter.` });
      this.bus.animation('revelation', { id: idiot.id, role: 'idiot' });
      elu = null;
    }
    this.eliminesVote = elu;
    if (elu) this.tuer([elu], 'vote');
    else { this.evenement({ t: Date.now(), type: 'info', texte: 'Personne n\'est éliminé.' }); if (!idiot) this.noter({ k: 'epargne' }); }
    this.suiteApresMorts = () => this.debutNuit();
    this.passer('verdict', DUREES_FIXES.verdict, () => this.apresMorts());
    this.bus.changement();
  }

  // Couple mixte (un loup + un non-loup) : ils gagnent ensemble s'ils sont les deux derniers
  private coupleMixte() {
    if (!this.amoureux) return false;
    const [a, b] = this.amoureux.map(id => this.joueur(id));
    return !!a && !!b && estLoup(a.role) !== estLoup(b.role);
  }
  gagne(j: Joueur) {
    if (this.vainqueur === 'amoureux') return !!this.amoureux?.includes(j.id);
    if (this.vainqueur === 'flute') return j.role === 'flute';
    if (this.vainqueur === 'loupblanc') return j.role === 'loupblanc';
    if (ROLES[j.role!].camp === 'solo') return false;
    if (this.coupleMixte() && this.amoureux!.includes(j.id)) return false;
    return ROLES[j.role!].camp === this.vainqueur;
  }

  victoire(): 'village' | 'loups' | 'amoureux' | 'flute' | 'loupblanc' | null {
    const v = this.vivants();
    const loupBlanc = v.find(j => j.role === 'loupblanc');
    if (loupBlanc && v.length === 1) return 'loupblanc';
    const flutiste = v.find(j => j.role === 'flute');
    if (flutiste && v.every(j => j.id === flutiste.id || this.envoutes.has(j.id))) return 'flute';
    if (this.coupleMixte() && v.length === 2 && v.every(j => this.amoureux!.includes(j.id))) return 'amoureux';
    const loups = v.filter(j => estLoup(j.role)).length;
    if (!loups && !flutiste) return 'village'; // le village doit aussi s'être débarrassé du joueur de flûte
    if (loups >= v.length - loups && !loupBlanc) return 'loups'; // tant que le loup blanc vit, la meute n'a pas gagné
    return null;
  }

  private terminer(v: 'village' | 'loups' | 'amoureux' | 'flute' | 'loupblanc') {
    this.arreterMinuteur();
    this.phase = 'fin'; this.etape = null; this.vainqueur = v; this.finPhase = 0;
    this.chasseursEnAttente = [];
    // Récap figé à la fin : il reste complet même si des joueurs quittent l'écran de fin
    this.recapFin = {
      vainqueur: v, nuits: this.tour, amoureux: this.amoureux, maire: this.maire,
      joueurs: this.joueurs.map(j => ({ id: j.id, nom: j.nom, avatar: j.avatar, apparence: j.apparence ?? null, roleDepart: this.rolesDepart[j.id], role: j.role, vivant: j.vivant, gagnant: this.gagne(j) })),
      tours: this.chronique,
    };
    const textesFin = {
      village: 'Les villageois ont chassé tous les loups. Le village est sauvé !',
      loups: 'Les loups-garous ont dévoré le village. La meute l\'emporte !',
      amoureux: 'L\'amour a triomphé. Les deux amoureux sont les derniers survivants.',
      flute: 'Le joueur de flûte a envoûté tout le village. Il l\'emporte seul !',
      loupblanc: 'Le loup blanc a dévoré tout le monde. Il l\'emporte seul !',
    };
    this.annoncer('fin_' + v, textesFin[v]);
    this.bus.animation('fin', { vainqueur: v });
    this.bus.fin(this);
    // Retour automatique au salon : tout le monde peut de nouveau bouger et le chef peut relancer
    this.finPhase = Date.now() + RETOUR_SALON * 1000;
    this.minuteur = setTimeout(() => { this.minuteur = null; if (this.phase === 'fin') this.retourSalon(); }, RETOUR_SALON * 1000);
    this.bus.changement();
  }

  // ---------- Actions des joueurs (toutes validées ici) ----------

  agir(id: string, type: string, cible?: string) {
    const j = this.joueur(id);
    if (!j) refuser("Tu ne joues pas dans cette partie.");
    const moi = j!;
    const c = cible ? this.joueur(cible) : undefined;
    const exigerCibleVivante = () => { if (!c || !c.vivant) refuser('Cible invalide.'); };

    if (type === 'elire') {
      if (this.phase !== 'election') refuser("Ce n'est pas le moment.");
      if (!moi.vivant) refuser('Les morts ne votent pas.');
      exigerCibleVivante();
      if (this.votesMaire.get(id) !== cible) this.systeme(`${moi.nom} vote pour ${c!.nom} comme maire`, 'vote');
      this.votesMaire.set(id, cible!);
      this.verifierEtapeTerminee(); this.bus.changement(); return;
    }
    if (type === 'succeder') {
      if (this.phase !== 'succession' || this.successionEnAttente !== id) refuser("Ce n'est pas à toi de choisir.");
      exigerCibleVivante();
      this.successionEnAttente = null; this.nommerMaire(cible!); this.noter({ k: 'succession', qui: id, cible });
      this.arreterMinuteur(); this.apresMorts(); this.bus.changement(); return;
    }
    if (type === 'voter') {
      if (this.phase !== 'vote') refuser("Ce n'est pas le moment de voter.");
      if (!moi.vivant) refuser('Les morts ne votent pas.');
      if (this.idiotsReveles.has(id)) refuser('Tu as perdu ton droit de vote.');
      if (!cible) { if (this.votes.delete(id)) this.systeme(`${moi.nom} retire son vote`, 'vote'); this.bus.changement(); return; }
      exigerCibleVivante();
      if (cible === id) refuser('Tu ne peux pas voter contre toi-même.');
      const avant = this.votes.get(id);
      if (avant !== cible) this.systeme(`${moi.nom} vote contre ${c!.nom}`, 'vote');
      this.votes.set(id, cible!);
      this.bus.animation('voteVu', { de: id, pour: cible });
      this.verifierEtapeTerminee();
      this.bus.changement();
      return;
    }
    if (type === 'tirer') {
      if (this.phase !== 'chasseur' || this.chasseursEnAttente[0] !== id) refuser("Ce n'est pas à toi de tirer.");
      exigerCibleVivante();
      this.chasseursEnAttente.shift();
      this.tuer([cible!], 'chasseur', id);
      this.arreterMinuteur();
      this.bus.changement();
      setTimeout(() => this.apresMorts(), 2500);
      this.finPhase = Date.now() + 2500;
      return;
    }
    if (this.phase !== 'nuit') refuser("Ce n'est pas le moment.");
    if (!moi.vivant) refuser('Tu es mort.');

    if (type === 'voir') {
      if (this.etape !== 'voyante' || moi.role !== 'voyante') refuser("Ce n'est pas ton tour.");
      if (this.voyanteFait) refuser('Tu as déjà utilisé ta vision cette nuit.');
      exigerCibleVivante();
      if (cible === id) refuser('Choisis un autre joueur.');
      this.voyanteFait = true;
      this.secret(id, `Tu as vu que ${c!.nom} est ${ROLES[c!.role!].nom}.`, c!.id, c!.role);
      this.noter({ k: 'voyante', qui: id, cible: c!.id, role: c!.role });
    } else if (type === 'mordre') {
      if (this.etape !== 'loups' || !estLoup(moi.role)) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      if (estLoup(c!.role)) refuser('Un loup ne mord pas la meute.');
      this.votesLoups.set(id, cible!);
    } else if (type === 'soigner') {
      if (this.etape !== 'sorciere' || moi.role !== 'sorciere') refuser("Ce n'est pas ton tour.");
      if (!this.potions.vie) refuser('Ta potion de vie est déjà utilisée.');
      if (!this.cibleLoups) refuser("Personne n'a été attaqué cette nuit.");
      this.potions.vie = false; this.soinUtilise = true;
      this.noter({ k: 'sauve', qui: id, cible: this.cibleLoups });
      if (!this.potions.mort) this.sorcierePasse = true;
    } else if (type === 'empoisonner') {
      if (this.etape !== 'sorciere' || moi.role !== 'sorciere') refuser("Ce n'est pas ton tour.");
      if (!this.potions.mort) refuser('Ta potion de mort est déjà utilisée.');
      exigerCibleVivante();
      this.potions.mort = false; this.poisonCible = cible!;
      this.noter({ k: 'poison', qui: id, cible });
      this.sorcierePasse = true;
    } else if (type === 'passer') {
      if (this.etape === 'sorciere' && moi.role === 'sorciere') this.sorcierePasse = true;
      else if (this.etape === 'corbeau' && moi.role === 'corbeau') this.corbeauFait = true;
      else if (this.etape === 'loupnoir' && moi.role === 'loupnoir') this.loupNoirFait = true;
      else if (this.etape === 'flute' && moi.role === 'flute') this.fluteFait = true;
      else if (this.etape === 'voleur' && moi.role === 'voleur') { this.voleurFait = true; this.noter({ k: 'voleur-passe', qui: id }); this.secret(id, 'Tu ne voles personne : tu restes avec le village.'); }
      else refuser("Ce n'est pas ton tour.");
    } else if (type === 'unir') {
      if (this.etape !== 'cupidon' || moi.role !== 'cupidon' || this.cupidonFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      const i = this.cupidonChoix.indexOf(cible!);
      if (i >= 0) this.cupidonChoix.splice(i, 1); else this.cupidonChoix.push(cible!);
      if (this.cupidonChoix.length === 2) {
        const [a, b] = this.cupidonChoix.map(x => this.joueur(x)!);
        this.amoureux = [a.id, b.id]; this.cupidonFait = true;
        this.noter({ k: 'cupidon', qui: id, cibles: [a.id, b.id] });
        const nomRole = (x: Joueur) => `${x.nom} (${ROLES[x.role!].nom})`;
        this.secret(a.id, `Cupidon t'a lié à ${nomRole(b)}. Si l'un de vous meurt, l'autre meurt de chagrin.`);
        this.secret(b.id, `Cupidon t'a lié à ${nomRole(a)}. Si l'un de vous meurt, l'autre meurt de chagrin.`);
        this.secret(id, `Tu as uni ${a.nom} et ${b.nom}.`);
      }
    } else if (type === 'modele') {
      if (this.etape !== 'enfant' || moi.role !== 'enfant' || this.enfantFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      if (cible === id) refuser('Choisis un autre joueur.');
      this.enfantModele = cible!; this.enfantFait = true;
      this.noter({ k: 'modele', qui: id, cible });
      this.secret(id, `${c!.nom} est ton modèle. S'il meurt, tu deviendras loup-garou.`);
    } else if (type === 'flairer') {
      if (this.etape !== 'renard' || moi.role !== 'renard' || this.renardFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      const v = this.vivants(), i = v.findIndex(j => j.id === cible);
      const groupe = [...new Set([v[(i - 1 + v.length) % v.length], v[i], v[(i + 1) % v.length]])];
      const noms = groupe.map(j => j.nom).join(', ');
      this.renardFait = true;
      this.noter({ k: 'renard', qui: id, cible, cibles: groupe.map(j => j.id), ok: groupe.some(j => estLoup(j.role)) });
      if (groupe.some(j => estLoup(j.role))) this.secret(id, `Ton flair est formel : un loup se cache parmi ${noms}.`);
      else { this.renardActif = false; this.secret(id, `Aucun loup parmi ${noms}. Tu perds ton flair.`); }
    } else if (type === 'devorer') {
      if (this.etape !== 'loupblanc' || moi.role !== 'loupblanc' || this.loupBlancFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      if (!estLoup(c!.role) || cible === id) refuser('Le loup blanc ne peut dévorer qu\'un autre loup.');
      this.loupBlancCible = cible!; this.loupBlancFait = true;
      this.noter({ k: 'loupblanc', qui: id, cible });
      this.secret(id, `Tu dévores ${c!.nom} cette nuit.`);
    } else if (type === 'devorer2') {
      if (this.etape !== 'gml' || moi.role !== 'gml' || this.gmlFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      if (estLoup(c!.role) || cible === this.cibleLoups) refuser('Choisis une autre victime.');
      this.gmlCible = cible!; this.gmlFait = true;
      this.noter({ k: 'gml', qui: id, cible });
      this.secret(id, `Tu dévores aussi ${c!.nom} cette nuit.`);
    } else if (type === 'proteger') {
      if (this.etape !== 'salvateur' || moi.role !== 'salvateur' || this.salvateurFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      if (cible === this.dernierProtege) refuser('Tu ne peux pas protéger la même personne deux nuits de suite.');
      this.protege = cible!; this.salvateurFait = true;
      this.noter({ k: 'protege', qui: id, cible });
      this.secret(id, `Tu protèges ${c!.nom} cette nuit.`);
    } else if (type === 'marquer') {
      if (this.etape !== 'corbeau' || moi.role !== 'corbeau' || this.corbeauFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      if (cible === id) refuser('Choisis un autre joueur.');
      this.corbeauMarque = cible!; this.corbeauFait = true;
      this.noter({ k: 'corbeau', qui: id, cible });
      this.secret(id, `Tu as désigné ${c!.nom} : il aura 2 voix contre lui demain.`);
    } else if (type === 'infecter') {
      if (this.etape !== 'loupnoir' || moi.role !== 'loupnoir' || this.loupNoirFait || this.infectionUtilisee) refuser("Ce n'est pas ton tour.");
      if (!this.cibleLoups || cible !== this.cibleLoups) refuser('Tu ne peux infecter que la victime de la meute.');
      const v = this.joueur(this.cibleLoups)!;
      v.role = 'loup'; this.cibleLoups = null; this.infectionUtilisee = true; this.loupNoirFait = true;
      this.noter({ k: 'infection', qui: id, cible: v.id });
      this.secret(v.id, 'Le loup noir t\'a infecté : tu es maintenant Loup-Garou. Tu chasses avec la meute dès la nuit prochaine.', undefined, 'loup');
      for (const l of this.vivants().filter(x => estLoup(x.role) && x.id !== v.id)) this.secret(l.id, `${v.nom} a été infecté : il rejoint la meute.`);
    } else if (type === 'charmer') {
      if (this.etape !== 'flute' || moi.role !== 'flute' || this.fluteFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      if (!this.ciblesFlute(moi).includes(cible!) && !this.fluteChoix.includes(cible!)) refuser('Choisis un joueur qui n\'est pas encore envoûté.');
      const i = this.fluteChoix.indexOf(cible!);
      if (i >= 0) this.fluteChoix.splice(i, 1); else this.fluteChoix.push(cible!);
      const voulu = Math.min(2, this.fluteChoix.length + this.ciblesFlute(moi).filter(x => !this.fluteChoix.includes(x)).length);
      if (this.fluteChoix.length >= voulu) {
        for (const x of this.fluteChoix) this.envoutes.add(x);
        this.noter({ k: 'flute', qui: id, cibles: [...this.fluteChoix] });
        const noms = [...this.envoutes].map(x => this.joueur(x)?.nom).filter(Boolean).join(', ');
        for (const x of this.fluteChoix) this.secret(x, `La mélodie du joueur de flûte t'a envoûté. Les envoûtés : ${noms}.`);
        this.secret(id, `Tu as envoûté ${this.fluteChoix.map(x => this.joueur(x)!.nom).join(' et ')}.`);
        this.fluteChoix = []; this.fluteFait = true;
      }
    } else if (type === 'voler') {
      if (this.etape !== 'voleur' || moi.role !== 'voleur' || this.voleurFait) refuser("Ce n'est pas ton tour.");
      exigerCibleVivante();
      if (cible === id) refuser('Choisis un autre joueur.');
      const vole = c!.role!;
      moi.role = vole; c!.role = 'villageois'; this.voleurFait = true;
      this.noter({ k: 'voleur', qui: id, cible, role: vole });
      this.secret(id, `Tu as volé la carte de ${c!.nom} : tu es maintenant ${ROLES[vole].nom}.`, cible!, vole);
      this.secret(cible!, 'Pendant la nuit, le voleur a pris ta carte : tu es maintenant Villageois.', undefined, 'villageois');
    } else refuser('Action inconnue.');

    this.verifierEtapeTerminee();
    this.bus.changement();
  }

  private secret(id: string, texte: string, cible?: string, role?: RoleId) {
    this.secrets.set(id, [...(this.secrets.get(id) || []), { t: Date.now(), type: 'secret', texte, cible, role }]);
  }

  // ---------- Chat ----------

  canauxLecture(id: string): Canal[] {
    const j = this.joueur(id);
    const enJeu = !['lobby', 'fin'].includes(this.phase);
    if (!j) return this.statut(id) === 'spectateur' && enJeu ? ['village', 'morts'] : ['village'];
    if (!enJeu) return ['village'];
    const c: Canal[] = ['village'];
    if (estLoup(j.role) || (j.role === 'petitefille' && j.vivant && !this.pouvoirsPerdus) || (!j.vivant && this.reglages.mortsVoientRoles)) c.push('loups');
    if (!j.vivant) c.push('morts');
    return c;
  }
  canalEcriture(id: string): Canal | null {
    const j = this.joueur(id);
    if (!j) return null;
    if (['lobby', 'fin'].includes(this.phase)) return 'village';
    if (!j.vivant) return 'morts';
    if (this.phase === 'nuit') return estLoup(j.role) && this.etape === 'loups' ? 'loups' : null;
    return 'village';
  }
  ecrire(id: string, texte: string) {
    const canal = this.canalEcriture(id);
    if (!canal) refuser('Silence… tu ne peux pas parler maintenant.');
    const j = this.joueur(id)!;
    const t = Date.now();
    if (t - (this.dernierMsg.get(id) || 0) < 700) refuser('Doucement !');
    const propre = String(texte || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!propre) return;
    this.dernierMsg.set(id, t);
    this.messages.push({ id: ++this.msgId, canal: canal!, auteur: id, nom: j.nom, texte: propre, t });
    if (this.messages.length > 400) this.messages.splice(0, 100);
    this.bus.changement();
  }

  // ---------- Vocal (contrôlé par le serveur) ----------
  // Renvoie, pour chaque membre, le canal où il peut parler et ceux qu'il entend.
  voix(id: string): { parler: Canal | null; ecouter: Canal[]; brouille?: boolean } {
    if (!this.reglages.vocal) return { parler: null, ecouter: [] };
    const j = this.joueur(id);
    const ouvert = this.phase === 'lobby' || this.phase === 'fin' || this.phase === 'distribution';
    if (!j) {
      if (this.statut(id) !== 'spectateur') return { parler: null, ecouter: [] };
      return { parler: null, ecouter: this.phase === 'nuit' ? [] : ['village'] };
    }
    const parlerSi = (c: Canal | null) => (j.muet ? null : c);
    if (ouvert) return { parler: parlerSi(this.phase === 'distribution' ? null : 'village'), ecouter: ['village'] };
    if (!j.vivant) {
      const e: Canal[] = ['morts'];
      if (this.phase !== 'nuit') e.push('village');
      else if (this.reglages.mortsVoientRoles) e.push('loups');
      return { parler: parlerSi('morts'), ecouter: e };
    }
    if (this.phase === 'nuit') {
      if (estLoup(j.role) && this.etape === 'loups') return { parler: parlerSi('loups'), ecouter: ['loups'] };
      // La petite fille entend les loups, mais leurs voix lui arrivent brouillées (méconnaissables)
      if (j.role === 'petitefille' && this.etape === 'loups' && !this.pouvoirsPerdus) return { parler: null, ecouter: ['loups'], brouille: true };
      return { parler: null, ecouter: [] };
    }
    return { parler: parlerSi('village'), ecouter: ['village'] };
  }
  membresVocaux(): string[] { return [...this.joueurs.map(j => j.id), ...this.spectateurs.keys()]; }

  // ---------- Vues filtrées ----------

  private roleVisible(moi: Joueur | undefined, j: Joueur): RoleId | undefined {
    if (!j.role) return undefined;
    if (this.phase === 'fin' || !j.vivant) return j.role;
    if (!moi) return undefined;
    if (moi.id === j.id) return j.role;
    if (estLoup(moi.role) && estLoup(j.role)) return j.role;
    if (this.idiotsReveles.has(j.id)) return j.role;
    if (this.amoureux?.includes(moi.id) && this.amoureux.includes(j.id)) return j.role;
    if (!moi.vivant && this.reglages.mortsVoientRoles) return j.role;
    return undefined;
  }

  private action(moi: Joueur | undefined) {
    if (!moi || !moi.vivant && this.phase !== 'chasseur' && this.phase !== 'succession') return null;
    const vivants = this.vivants();
    const ids = (f: (j: Joueur) => boolean) => vivants.filter(f).map(j => j.id);
    if (this.phase === 'vote') return this.idiotsReveles.has(moi.id) ? null : { type: 'voter', cibles: ids(j => j.id !== moi.id), choix: this.votes.get(moi.id) || null };
    if (this.phase === 'election') return { type: 'elire', cibles: ids(() => true), choix: this.votesMaire.get(moi.id) || null };
    if (this.phase === 'succession') return this.successionEnAttente === moi.id ? { type: 'succeder', cibles: ids(() => true), choix: null } : null;
    if (this.phase === 'chasseur' && this.chasseursEnAttente[0] === moi.id) return { type: 'tirer', cibles: ids(j => j.id !== moi.id), choix: null };
    if (this.phase !== 'nuit') return null;
    if (this.etape === 'cupidon' && moi.role === 'cupidon' && !this.cupidonFait) return { type: 'unir', cibles: ids(() => true), choix: null, choixMultiples: [...this.cupidonChoix] };
    if (this.etape === 'salvateur' && moi.role === 'salvateur' && !this.salvateurFait) return { type: 'proteger', cibles: ids(j => j.id !== this.dernierProtege), choix: null };
    if (this.etape === 'loupnoir' && moi.role === 'loupnoir' && !this.loupNoirFait && this.cibleLoups) return { type: 'infecter', cibles: [this.cibleLoups], choix: null };
    if (this.etape === 'flute' && moi.role === 'flute' && !this.fluteFait) return { type: 'charmer', cibles: [...this.ciblesFlute(moi), ...this.fluteChoix], choix: null, choixMultiples: [...this.fluteChoix] };
    if (this.etape === 'voleur' && moi.role === 'voleur' && !this.voleurFait) return { type: 'voler', cibles: ids(j => j.id !== moi.id), choix: null };
    if (this.etape === 'corbeau' && moi.role === 'corbeau' && !this.corbeauFait) return { type: 'marquer', cibles: ids(j => j.id !== moi.id), choix: null };
    if (this.etape === 'enfant' && moi.role === 'enfant' && !this.enfantFait) return { type: 'modele', cibles: ids(j => j.id !== moi.id), choix: null };
    if (this.etape === 'renard' && moi.role === 'renard' && !this.renardFait) return { type: 'flairer', cibles: ids(() => true), choix: null };
    if (this.etape === 'loupblanc' && moi.role === 'loupblanc' && !this.loupBlancFait) return { type: 'devorer', cibles: ids(j => estLoup(j.role) && j.id !== moi.id), choix: null };
    if (this.etape === 'gml' && moi.role === 'gml' && !this.gmlFait) return { type: 'devorer2', cibles: ids(j => !estLoup(j.role) && j.id !== this.cibleLoups), choix: null };
    if (this.etape === 'voyante' && moi.role === 'voyante' && !this.voyanteFait) return { type: 'voir', cibles: ids(j => j.id !== moi.id), choix: null };
    if (this.etape === 'loups' && estLoup(moi.role)) return { type: 'mordre', cibles: ids(j => !estLoup(j.role)), choix: this.votesLoups.get(moi.id) || null };
    if (this.etape === 'sorciere' && moi.role === 'sorciere' && !this.sorcierePasse) {
      return { type: 'sorciere', cibles: ids(() => true), choix: null, victime: this.cibleLoups, potions: { ...this.potions, vie: this.potions.vie && !!this.cibleLoups } };
    }
    return null;
  }

  vue(id: string) {
    const moi = this.joueur(id);
    const estHote = id === this.hoteId;
    const statut = this.statut(id);
    const lisibles = this.canauxLecture(id);
    const voteVisible = this.phase === 'vote' || this.phase === 'verdict';
    const loupsVoient = estLoup(moi?.role) && this.phase === 'nuit' || (!moi?.vivant && moi && this.reglages.mortsVoientRoles && this.phase === 'nuit');
    const { motDePasse, ...reglagesPublics } = this.reglages;
    return {
      moi: { id, statut, estHote, role: moi?.role, vivant: moi?.vivant ?? false, canalEcriture: this.canalEcriture(id), voix: this.voix(id),
        positionFile: statut === 'attente' ? this.attente.findIndex(a => a.id === id) + 1 : 0,
        typeAttente: this.attente.find(a => a.id === id)?.type },
      partie: {
        code: this.code, phase: this.phase, etape: this.etape, finPhase: this.finPhase, maintenant: Date.now(), tour: this.tour,
        vainqueur: this.vainqueur, verrouillee: this.verrouillee, hoteId: this.hoteId, pouvoirsPerdus: this.pouvoirsPerdus || undefined, maire: this.maire || undefined,
        reglages: { ...reglagesPublics, motDePasse: estHote ? motDePasse : undefined, protegee: !!motDePasse },
        lien: estHote ? this.lien : undefined, lienActif: this.lienActif, cleObs: estHote ? this.cleObs : undefined,
        potions: moi?.role === 'sorciere' || this.phase === 'fin' ? this.potions : undefined,
        joueurs: this.joueurs.map(j => ({
          id: j.id, nom: j.nom, avatar: j.avatar, apparence: j.apparence ?? null, invite: j.invite, fournisseur: j.fournisseur, niveau: j.niveau, vivant: j.vivant, connecte: j.connecte, muet: j.muet, pret: this.phase === 'lobby' && this.prets.has(j.id),
          pos: this.positionSalon(j.id),
          role: this.roleVisible(moi, j),
          vote: voteVisible ? this.votes.get(j.id) || null : null,
          voteMaire: this.phase === 'election' ? this.votesMaire.get(j.id) || null : null, // public : déjà annoncé dans le chat
          envoute: (moi?.role === 'flute' || (moi && this.envoutes.has(moi.id)) || this.phase === 'fin') && this.envoutes.has(j.id) ? true : undefined,
          choixLoup: loupsVoient && estLoup(j.role) ? this.votesLoups.get(j.id) || null : null,
        })),
        attente: estHote ? this.attente.map(a => ({ id: a.id, nom: a.nom, avatar: a.avatar, apparence: a.apparence ?? null, fournisseur: a.fournisseur, niveau: a.niveau, type: a.type })) : undefined,
        nbAttente: this.attente.length,
        nbSpectateurs: this.spectateurs.size,
        bannis: estHote ? [...this.bannis] : undefined,
        chasseur: this.phase === 'chasseur' ? this.chasseursEnAttente[0] ?? null : null,
        journal: this.journal.slice(-30),
        secrets: this.secrets.get(id) || [],
        action: this.action(moi),
        messages: this.messages.filter(m => lisibles.includes(m.canal)).slice(-120)
          .map(m => moi?.role === 'petitefille' && moi.vivant && m.canal === 'loups' ? { ...m, auteur: '', nom: 'Un loup' } : m),
        amoureux: moi && this.amoureux?.includes(moi.id) ? this.amoureux : this.phase === 'fin' ? this.amoureux : undefined,
        idiots: [...this.idiotsReveles],
        gagnants: this.phase === 'fin' ? this.joueurs.filter(j => this.gagne(j)).map(j => j.id) : undefined,
        // Récap complet (actions secrètes comprises) : uniquement une fois la partie terminée
        recap: this.phase === 'fin' ? this.recapFin ?? undefined : undefined,
      },
    };
  }

  // Vue publique (overlay OBS, spectateurs de stream) : aucune information secrète.
  vuePublique() {
    const voteVisible = this.phase === 'vote' || this.phase === 'verdict';
    return {
      code: this.code, nom: this.reglages.nom, phase: this.phase, etape: this.etape, finPhase: this.finPhase, maintenant: Date.now(),
      tour: this.tour, vainqueur: this.vainqueur, hoteId: this.hoteId,
      joueurs: this.joueurs.map(j => ({
        id: j.id, nom: j.nom, avatar: j.avatar, apparence: j.apparence ?? null, invite: j.invite, fournisseur: j.fournisseur, niveau: j.niveau, vivant: j.vivant, connecte: j.connecte,
        pos: this.positionSalon(j.id),
        role: this.phase === 'fin' || !j.vivant || this.idiotsReveles.has(j.id) ? j.role : undefined,
        vote: voteVisible ? this.votes.get(j.id) || null : null,
        voteMaire: this.phase === 'election' ? this.votesMaire.get(j.id) || null : null,
      })),
      journal: this.journal.slice(-8),
      amoureux: this.phase === 'fin' ? this.amoureux : undefined,
      gagnants: this.phase === 'fin' ? this.joueurs.filter(j => this.gagne(j)).map(j => j.id) : undefined,
      // Chat public pour OBS : masqué pendant la nuit
      messages: this.phase === 'nuit' ? [] : this.messages.filter(m => m.canal === 'village').slice(-40),
    };
  }

  resumeLobby() {
    return {
      code: this.code, nom: this.reglages.nom, joueurs: this.joueurs.length, max: this.reglages.maxJoueurs,
      phase: this.phase, vocal: this.reglages.vocal, protegee: !!this.reglages.motDePasse, streamer: this.reglages.modeStreamer,
      hote: this.joueur(this.hoteId)?.nom ?? '', idHote: this.hoteId, avatarHote: this.joueur(this.hoteId)?.avatar ?? null, apparenceHote: this.joueur(this.hoteId)?.apparence ?? null,
      admission: this.reglages.admission, nbAttente: this.attente.length,
    };
  }
}
