// Base de données persistante.
// - En ligne (Render) : PostgreSQL gratuit (Neon), via la variable DATABASE_URL.
// - Sur ton ordinateur : SQLite intégré à Node (fichier data/lameute.db), aucune installation.
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

export interface Utilisateur {
  id: string; type: 'invite' | 'discord'; discord_id: string | null;
  pseudo: string; nom_affiche: string; avatar: string | null;
  apparence: string | null; // JSON de la garde-robe (null : apparence générée depuis l'id)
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
CREATE INDEX IF NOT EXISTS idx_part_user ON participations(utilisateur_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(utilisateur_id);`;

async function moteurPostgres(url: string): Promise<Moteur> {
  const { default: pg } = await import('pg');
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 5, ssl: local ? undefined : { rejectUnauthorized: false } });
  const conv = (sql: string) => { let i = 0; return sql.replace(/\?/g, () => '$' + ++i); };
  await pool.query(SCHEMA(true));
  // Migrations douces : colonnes ajoutées après coup
  await pool.query('ALTER TABLE utilisateurs ADD COLUMN IF NOT EXISTS apparence TEXT');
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
  // Migrations douces : colonnes ajoutées après coup
  const colonnes = (db.prepare('PRAGMA table_info(utilisateurs)').all() as { name: string }[]).map(c => c.name);
  if (!colonnes.includes('apparence')) db.exec('ALTER TABLE utilisateurs ADD COLUMN apparence TEXT');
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
const CHAMPS = 'id, type, discord_id, pseudo, nom_affiche, avatar, apparence';
const nombre = (x: unknown) => Number(x || 0);

export async function creerInvite(pseudo: string, apparence: string | null = null): Promise<Utilisateur> {
  const u: Utilisateur = { id: id(), type: 'invite', discord_id: null, pseudo, nom_affiche: pseudo, avatar: null, apparence };
  await m.run('INSERT INTO utilisateurs (id, type, discord_id, pseudo, nom_affiche, avatar, apparence, cree_le, vu_le) VALUES (?,?,?,?,?,?,?,?,?)',
    [u.id, u.type, null, u.pseudo, u.nom_affiche, null, apparence, maintenant(), maintenant()]);
  return u;
}

// Garde-robe : apparence choisie par le joueur (JSON déjà validé)
export async function majApparence(utilisateurId: string, apparence: string | null) {
  await m.run('UPDATE utilisateurs SET apparence=? WHERE id=?', [apparence, utilisateurId]);
}

// Crée ou met à jour (synchronisation à chaque connexion) un compte Discord.
export async function upsertDiscord(d: { discord_id: string; pseudo: string; nom_affiche: string; avatar: string | null }): Promise<Utilisateur> {
  const existant = await m.get(`SELECT ${CHAMPS} FROM utilisateurs WHERE discord_id = ?`, [d.discord_id]) as Utilisateur | undefined;
  if (existant) {
    await m.run('UPDATE utilisateurs SET pseudo=?, nom_affiche=?, avatar=?, vu_le=? WHERE id=?', [d.pseudo, d.nom_affiche, d.avatar, maintenant(), existant.id]);
    return { ...existant, ...d };
  }
  const u: Utilisateur = { id: id(), type: 'discord', apparence: null, ...d };
  await m.run('INSERT INTO utilisateurs (id, type, discord_id, pseudo, nom_affiche, avatar, cree_le, vu_le) VALUES (?,?,?,?,?,?,?,?)',
    [u.id, u.type, u.discord_id, u.pseudo, u.nom_affiche, u.avatar, maintenant(), maintenant()]);
  return u;
}

// Dissocier Discord : le compte reste (stats conservées) mais devient un compte invité.
export async function dissocierDiscord(utilisateurId: string) {
  await m.run("UPDATE utilisateurs SET type='invite', discord_id=NULL, avatar=NULL WHERE id=?", [utilisateurId]);
}

export async function utilisateur(idU: string) {
  return await m.get(`SELECT ${CHAMPS} FROM utilisateurs WHERE id=?`, [idU]) as Utilisateur | undefined;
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

export async function enregistrerPartie(code: string, vainqueur: string, lignes: { utilisateur_id: string; role: string; camp: string; gagne: boolean; survivant: boolean }[]) {
  const { id: pid } = await m.run('INSERT INTO parties_terminees (code, vainqueur, joueurs, fini_le) VALUES (?,?,?,?)', [code, vainqueur, lignes.length, maintenant()]);
  for (const l of lignes) await m.run('INSERT INTO participations VALUES (?,?,?,?,?,?)', [pid, l.utilisateur_id, l.role, l.camp, l.gagne ? 1 : 0, l.survivant ? 1 : 0]);
}

export async function statistiques(utilisateurId: string) {
  const g = await m.get('SELECT COUNT(*) AS parties, COALESCE(SUM(gagne),0) AS victoires FROM participations WHERE utilisateur_id=?', [utilisateurId]);
  const parRole = await m.all('SELECT role, COUNT(*) AS parties, SUM(gagne) AS victoires FROM participations WHERE utilisateur_id=? GROUP BY role', [utilisateurId]);
  const parCamp = await m.all('SELECT camp, COUNT(*) AS parties, SUM(gagne) AS victoires FROM participations WHERE utilisateur_id=? GROUP BY camp', [utilisateurId]);
  return {
    parties: nombre(g?.parties), victoires: nombre(g?.victoires),
    parRole: parRole.map(r => ({ role: r.role, parties: nombre(r.parties), victoires: nombre(r.victoires) })),
    parCamp: parCamp.map(r => ({ camp: r.camp, parties: nombre(r.parties), victoires: nombre(r.victoires) })),
  };
}

export async function classement(limite = 20) {
  const l = await m.all(`
    SELECT u.id, u.nom_affiche, u.avatar, u.apparence, COUNT(*) AS parties, SUM(p.gagne) AS victoires
    FROM participations p JOIN utilisateurs u ON u.id = p.utilisateur_id
    GROUP BY u.id, u.nom_affiche, u.avatar, u.apparence ORDER BY victoires DESC, parties ASC LIMIT ?`, [limite]);
  return l.map(r => ({ ...r, parties: nombre(r.parties), victoires: nombre(r.victoires) }));
}
