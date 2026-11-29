// Base de données persistante.
// - En ligne (Render) : PostgreSQL gratuit (Neon), via la variable DATABASE_URL.
// - Sur ton ordinateur : SQLite intégré à Node (fichier data/lameute.db), aucune installation.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { calculerSucces, niveauDepuisXp, xpPartie } from './progression.ts';

export type Fournisseur = 'invite' | 'discord' | 'google' | 'email';
export interface Utilisateur {
  id: string; type: Fournisseur; discord_id: string | null; discord_nom: string | null;
  google_id: string | null; email: string | null;
  pseudo: string; nom_affiche: string; avatar: string | null; cree_le?: number;
  apparence?: string | null; // JSON de la garde-robe (null : apparence générée depuis l'id)
}

type Ligne = Record<string, any>;
interface Moteur {
  run(sql: string, p?: unknown[]): Promise<{ id?: number }>;
  get(sql: string, p?: unknown[]): Promise<Ligne | undefined>;
  all(sql: string, p?: unknown[]): Promise<Ligne[]>;
}

const SCHEMA = (pg: boolean) => `
CREATE TABLE IF NOT EXISTS utilisateurs (
  id TEXT PRIMARY KEY, type TEXT NOT NULL, discord_id TEXT UNIQUE, pseudo TEXT NOT NULL,
  nom_affiche TEXT NOT NULL, avatar TEXT, cree_le BIGINT NOT NULL, vu_le BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (jeton TEXT PRIMARY KEY, utilisateur_id TEXT NOT NULL, cree_le BIGINT NOT NULL, expire_le BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS parties_terminees (
  id ${pg ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT'}, code TEXT NOT NULL, vainqueur TEXT NOT NULL, joueurs INTEGER NOT NULL, fini_le BIGINT NOT NULL);
CREATE TABLE IF NOT EXISTS participations (
  partie_id INTEGER NOT NULL, utilisateur_id TEXT NOT NULL, role TEXT NOT NULL, camp TEXT NOT NULL, gagne INTEGER NOT NULL, survivant INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS succes (utilisateur_id TEXT NOT NULL, cle TEXT NOT NULL, obtenu_le BIGINT NOT NULL, PRIMARY KEY (utilisateur_id, cle));
CREATE INDEX IF NOT EXISTS idx_part_user ON participations(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_part_partie ON participations(partie_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_succes_date ON succes(obtenu_le);`;

// Migrations douces : colonnes ajoutées après la première version (ajoutées seulement si absentes).
const COLONNES: [string, string, string][] = [
  ['utilisateurs', 'email', 'TEXT'],
  ['utilisateurs', 'mdp', 'TEXT'],
  ['utilisateurs', 'google_id', 'TEXT'],
  ['utilisateurs', 'discord_nom', 'TEXT'],
  ['participations', 'hote', 'INTEGER NOT NULL DEFAULT 0'],
  ['utilisateurs', 'apparence', 'TEXT'],
];
const INDEX_APRES = `
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_email ON utilisateurs(email);
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_google ON utilisateurs(google_id);`;

async function moteurPostgres(url: string): Promise<Moteur> {
  const { default: pg } = await import('pg');
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 5, ssl: local ? undefined : { rejectUnauthorized: false } });
  const conv = (sql: string) => { let i = 0; return sql.replace(/\?/g, () => '$' + ++i); };
  await pool.query(SCHEMA(true));
  for (const [t, c, def] of COLONNES) await pool.query(`ALTER TABLE ${t} ADD COLUMN IF NOT EXISTS ${c} ${def}`);
  await pool.query(INDEX_APRES);
  return {
    async run(sql, p = []) { const r = await pool.query(conv(sql) + (/^\s*INSERT INTO parties_terminees/i.test(sql) ? ' RETURNING id' : ''), p); return { id: r.rows[0]?.id }; },
    async get(sql, p = []) { return (await pool.query(conv(sql), p)).rows[0]; },
    async all(sql, p = []) { return (await pool.query(conv(sql), p)).rows; },
  };
}

async function moteurSqlite(): Promise<Moteur> {
  const { DatabaseSync } = await import('node:sqlite');
  const dossier = process.env.DATA_DIR || path.join(process.cwd(), 'data');
  mkdirSync(dossier, { recursive: true });
  const db = new DatabaseSync(process.env.DB_FILE || path.join(dossier, 'lameute.db'));
  db.exec('PRAGMA journal_mode = WAL;' + SCHEMA(false));
  for (const [t, c, def] of COLONNES) {
    const existe = (db.prepare(`PRAGMA table_info(${t})`).all() as { name: string }[]).some(x => x.name === c);
    if (!existe) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${def}`);
  }
  db.exec(INDEX_APRES);
  return {
    async run(sql, p = []) { const r = db.prepare(sql).run(...(p as any[])); return { id: Number(r.lastInsertRowid) }; },
    async get(sql, p = []) { return db.prepare(sql).get(...(p as any[])) as Ligne | undefined; },
    async all(sql, p = []) { return db.prepare(sql).all(...(p as any[])) as Ligne[]; },
  };
}

let m: Moteur;
export const typeBase = () => (process.env.DATABASE_URL ? 'PostgreSQL' : 'SQLite (fichier local)');
export async function ouvrir() { m = process.env.DATABASE_URL ? await moteurPostgres(process.env.DATABASE_URL) : await moteurSqlite(); }

const id = () => randomBytes(9).toString('base64url');
const maintenant = () => Date.now();
const DUREE_SESSION = 1000 * 60 * 60 * 24 * 30;
const CHAMPS = 'id, type, discord_id, discord_nom, google_id, email, pseudo, nom_affiche, avatar, apparence, cree_le';
const nombre = (x: unknown) => Number(x || 0);
const normal = (l: Ligne | undefined) => l ? { ...l, cree_le: nombre(l.cree_le) } as Utilisateur : undefined;

async function inserer(u: Utilisateur, mdp: string | null = null) {
  await m.run('INSERT INTO utilisateurs (id, type, discord_id, discord_nom, google_id, email, mdp, pseudo, nom_affiche, avatar, apparence, cree_le, vu_le) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [u.id, u.type, u.discord_id, u.discord_nom, u.google_id, u.email, mdp, u.pseudo, u.nom_affiche, null, u.apparence ?? null, maintenant(), maintenant()]);
  return { ...u, cree_le: maintenant() };
}
const vide = (pseudo: string): Utilisateur => ({ id: id(), type: 'invite', discord_id: null, discord_nom: null, google_id: null, email: null, pseudo, nom_affiche: pseudo, avatar: null, apparence: null });

export async function creerInvite(pseudo: string, apparence: string | null = null): Promise<Utilisateur> {
  return inserer({ ...vide(pseudo), apparence });
}

// Garde-robe : apparence choisie par le joueur (JSON déjà validé)
export async function majApparence(utilisateurId: string, apparence: string | null) {
  await m.run('UPDATE utilisateurs SET apparence=? WHERE id=?', [apparence, utilisateurId]);
}

// ----- Comptes e-mail -----
export async function utilisateurParEmail(email: string) {
  return await m.get(`SELECT ${CHAMPS}, mdp FROM utilisateurs WHERE email = ?`, [email]) as (Utilisateur & { mdp: string | null }) | undefined;
}
/** Crée un compte e-mail, ou transforme l'invité courant en compte (il garde ses stats). */
export async function creerCompteEmail(d: { email: string; mdp: string; pseudo: string }, inviteId?: string): Promise<Utilisateur> {
  if (inviteId) {
    await m.run("UPDATE utilisateurs SET type='email', email=?, mdp=?, pseudo=?, nom_affiche=?, vu_le=? WHERE id=? AND type='invite'",
      [d.email, d.mdp, d.pseudo, d.pseudo, maintenant(), inviteId]);
    const u = await utilisateur(inviteId);
    if (u?.type === 'email') return u;
  }
  return inserer({ ...vide(d.pseudo), type: 'email', email: d.email }, d.mdp);
}
export async function changerPseudo(utilisateurId: string, pseudo: string) {
  await m.run('UPDATE utilisateurs SET pseudo=?, nom_affiche=? WHERE id=?', [pseudo, pseudo, utilisateurId]);
}

// ----- Discord -----
// Crée ou met à jour (synchronisation du nom à chaque connexion) un compte Discord.
// La photo de profil Discord n'est pas utilisée : chaque joueur garde son personnage dessiné.
// Si un invité se connecte avec Discord pour la première fois, son compte invité devient le compte Discord.
export async function upsertDiscord(d: { discord_id: string; discord_nom: string; nom_affiche: string }, inviteId?: string): Promise<Utilisateur> {
  const existant = normal(await m.get(`SELECT ${CHAMPS} FROM utilisateurs WHERE discord_id = ?`, [d.discord_id]));
  if (existant) {
    await m.run('UPDATE utilisateurs SET discord_nom=?, nom_affiche=?, avatar=NULL, vu_le=? WHERE id=?', [d.discord_nom, d.nom_affiche, maintenant(), existant.id]);
    return { ...existant, ...d, avatar: null };
  }
  const invite = inviteId ? await utilisateur(inviteId) : undefined;
  if (invite && (invite.type === 'invite' || !invite.discord_id)) {
    await m.run("UPDATE utilisateurs SET type=CASE WHEN type='invite' THEN 'discord' ELSE type END, discord_id=?, discord_nom=?, nom_affiche=?, avatar=NULL, vu_le=? WHERE id=?",
      [d.discord_id, d.discord_nom, d.nom_affiche, maintenant(), invite.id]);
    return (await utilisateur(invite.id))!;
  }
  return inserer({ ...vide(d.discord_nom), type: 'discord', discord_id: d.discord_id, discord_nom: d.discord_nom, nom_affiche: d.nom_affiche });
}

// Dissocier Discord : le compte reste (stats conservées) mais devient un compte invité (ou reste un compte e-mail/Google).
export async function dissocierDiscord(utilisateurId: string) {
  await m.run("UPDATE utilisateurs SET type=CASE WHEN type='discord' THEN 'invite' ELSE type END, discord_id=NULL, discord_nom=NULL, avatar=NULL WHERE id=?", [utilisateurId]);
}

// ----- Google -----
export async function upsertGoogle(d: { google_id: string; email: string | null; nom: string }, inviteId?: string): Promise<Utilisateur> {
  const existant = normal(await m.get(`SELECT ${CHAMPS} FROM utilisateurs WHERE google_id = ?`, [d.google_id]));
  if (existant) { await m.run('UPDATE utilisateurs SET vu_le=? WHERE id=?', [maintenant(), existant.id]); return existant; }
  // Même adresse e-mail (vérifiée par Google) qu'un compte e-mail existant : on relie les deux.
  if (d.email) {
    const parEmail = await utilisateurParEmail(d.email);
    if (parEmail) { await m.run('UPDATE utilisateurs SET google_id=?, vu_le=? WHERE id=?', [d.google_id, maintenant(), parEmail.id]); return (await utilisateur(parEmail.id))!; }
  }
  const invite = inviteId ? await utilisateur(inviteId) : undefined;
  if (invite?.type === 'invite') {
    await m.run("UPDATE utilisateurs SET type='google', google_id=?, email=COALESCE(email, ?), vu_le=? WHERE id=?", [d.google_id, d.email, maintenant(), invite.id]);
    return (await utilisateur(invite.id))!;
  }
  return inserer({ ...vide(d.nom), type: 'google', google_id: d.google_id, email: d.email });
}

export async function utilisateur(idU: string) {
  return normal(await m.get(`SELECT ${CHAMPS} FROM utilisateurs WHERE id=?`, [idU]));
}

export async function creerSession(utilisateurId: string) {
  const jeton = randomBytes(32).toString('base64url');
  await m.run('INSERT INTO sessions (jeton, utilisateur_id, cree_le, expire_le) VALUES (?,?,?,?)', [jeton, utilisateurId, maintenant(), maintenant() + DUREE_SESSION]);
  return jeton;
}

export async function utilisateurDeSession(jeton: string | undefined) {
  if (!jeton) return undefined;
  const s = await m.get('SELECT utilisateur_id, expire_le FROM sessions WHERE jeton=?', [jeton]);
  if (!s || nombre(s.expire_le) < maintenant()) return undefined;
  return utilisateur(s.utilisateur_id);
}

export async function supprimerSession(jeton: string) { await m.run('DELETE FROM sessions WHERE jeton=?', [jeton]); }

// ----- Parties, statistiques, progression -----
export interface LigneParticipation { utilisateur_id: string; role: string; camp: string; gagne: boolean; survivant: boolean; hote?: boolean }
export async function enregistrerPartie(code: string, vainqueur: string, lignes: LigneParticipation[]) {
  const { id: pid } = await m.run('INSERT INTO parties_terminees (code, vainqueur, joueurs, fini_le) VALUES (?,?,?,?)', [code, vainqueur, lignes.length, maintenant()]);
  for (const l of lignes) await m.run('INSERT INTO participations (partie_id, utilisateur_id, role, camp, gagne, survivant, hote) VALUES (?,?,?,?,?,?,?)',
    [pid, l.utilisateur_id, l.role, l.camp, l.gagne ? 1 : 0, l.survivant ? 1 : 0, l.hote ? 1 : 0]);
}

const XP_SQL = 'SUM(10 + 20 * p.gagne + 5 * p.survivant)';

export async function statistiques(utilisateurId: string) {
  const g = await m.get(`SELECT COUNT(*) AS parties, COALESCE(SUM(p.gagne),0) AS victoires, COALESCE(SUM(p.survivant),0) AS survies,
    COALESCE(SUM(p.hote),0) AS chef, COALESCE(${XP_SQL},0) AS xp FROM participations p WHERE p.utilisateur_id=?`, [utilisateurId]);
  const parRole = await m.all('SELECT role, COUNT(*) AS parties, SUM(gagne) AS victoires FROM participations WHERE utilisateur_id=? GROUP BY role', [utilisateurId]);
  const parCamp = await m.all('SELECT camp, COUNT(*) AS parties, SUM(gagne) AS victoires FROM participations WHERE utilisateur_id=? GROUP BY camp', [utilisateurId]);
  const amour = await m.get("SELECT COUNT(*) AS n FROM participations p JOIN parties_terminees t ON t.id = p.partie_id WHERE p.utilisateur_id=? AND p.gagne=1 AND t.vainqueur='amoureux'", [utilisateurId]);
  const xp = nombre(g?.xp);
  return {
    parties: nombre(g?.parties), victoires: nombre(g?.victoires), survies: nombre(g?.survies), chef: nombre(g?.chef),
    victoiresAmoureux: nombre(amour?.n), xp, ...niveauDepuisXp(xp),
    parRole: parRole.map(r => ({ role: r.role, parties: nombre(r.parties), victoires: nombre(r.victoires) })),
    parCamp: parCamp.map(r => ({ camp: r.camp, parties: nombre(r.parties), victoires: nombre(r.victoires) })),
  };
}
export type Stats = Awaited<ReturnType<typeof statistiques>>;

export async function niveau(utilisateurId: string) {
  const g = await m.get(`SELECT COALESCE(${XP_SQL},0) AS xp FROM participations p WHERE p.utilisateur_id=?`, [utilisateurId]);
  return niveauDepuisXp(nombre(g?.xp)).niveau;
}

export async function dernieresParties(utilisateurId: string, limite = 8) {
  const l = await m.all(`SELECT p.role, p.camp, p.gagne, p.survivant, t.vainqueur, t.joueurs, t.fini_le
    FROM participations p JOIN parties_terminees t ON t.id = p.partie_id WHERE p.utilisateur_id=? ORDER BY t.fini_le DESC LIMIT ?`, [utilisateurId, limite]);
  return l.map(r => ({ role: r.role, camp: r.camp, gagne: !!nombre(r.gagne), survivant: !!nombre(r.survivant), vainqueur: r.vainqueur, joueurs: nombre(r.joueurs), fini_le: nombre(r.fini_le), xp: xpPartie(!!nombre(r.gagne), !!nombre(r.survivant)) }));
}

/** Succès : enregistre ceux qui viennent d'être débloqués et renvoie leurs clés. */
export async function majSucces(utilisateurId: string, stats?: Stats) {
  const s = stats || await statistiques(utilisateurId);
  const obtenus = await succesDe(utilisateurId);
  const nouveaux = calculerSucces(s).filter(c => !obtenus.has(c));
  for (const c of nouveaux) await m.run('INSERT INTO succes (utilisateur_id, cle, obtenu_le) VALUES (?,?,?)', [utilisateurId, c, maintenant()]);
  return nouveaux;
}
export async function succesDe(utilisateurId: string) {
  const l = await m.all('SELECT cle, obtenu_le FROM succes WHERE utilisateur_id=?', [utilisateurId]);
  return new Map(l.map(r => [r.cle as string, nombre(r.obtenu_le)]));
}
export async function succesRecents(limite = 6) {
  const l = await m.all(`SELECT s.cle, s.obtenu_le, u.id, u.nom_affiche, u.type, u.discord_id FROM succes s JOIN utilisateurs u ON u.id = s.utilisateur_id
    ORDER BY s.obtenu_le DESC LIMIT ?`, [limite]);
  return l.map(r => ({ cle: r.cle, obtenu_le: nombre(r.obtenu_le), id: r.id, nom: r.nom_affiche, fournisseur: r.type, discord: !!r.discord_id }));
}

/** Classement : depuis toujours, ou sur une période (depuis = horodatage). Trié par XP gagnée. */
export async function classement(limite = 20, depuis = 0) {
  const l = await m.all(`
    SELECT u.id, u.nom_affiche, u.type, u.discord_id, u.apparence, COUNT(*) AS parties, SUM(p.gagne) AS victoires, ${XP_SQL} AS xp
    FROM participations p JOIN utilisateurs u ON u.id = p.utilisateur_id JOIN parties_terminees t ON t.id = p.partie_id
    WHERE t.fini_le >= ?
    GROUP BY u.id, u.nom_affiche, u.type, u.discord_id, u.apparence ORDER BY xp DESC, victoires DESC, parties ASC LIMIT ?`, [depuis, limite]);
  const out = [];
  for (const r of l) {
    const xpPeriode = nombre(r.xp);
    out.push({ id: r.id, nom: r.nom_affiche, apparence: r.apparence ?? null, fournisseur: r.type, discord: !!r.discord_id, parties: nombre(r.parties), victoires: nombre(r.victoires), xp: xpPeriode,
      niveau: depuis ? await niveau(r.id) : niveauDepuisXp(xpPeriode).niveau });
  }
  return out;
}
