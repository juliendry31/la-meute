import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import { randomBytes, createHash, createHmac, scrypt, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import QRCode from 'qrcode';
import { config, securise } from './config.ts';
import { pseudoInterdit } from './pseudos.ts';
import * as db from './db.ts';
import { Partie, ErreurJeu, Membre, Reglages } from './engine/game.ts';
import { ROLES } from './engine/roles.ts';
// Catalogue de la garde-robe, partagé avec le navigateur
import { validerApparence } from '../public/js/garderobe.js';
import { SUCCES_PUBLICS, xpPartie } from './progression.ts';

const racine = process.cwd();
const app = express();
// ---------- Adresse IP du client (sert aux limites anti-abus) ----------
// Les en-têtes X-Forwarded-For et CF-Connecting-IP peuvent être écrits par n'importe qui : on ne les croit
// que s'ils viennent d'un proxy de confiance. TRUST_PROXY = nombre de proxys devant le serveur
// (Render : 1 par défaut ; ailleurs : aucun). TRUST_CF=1 : on croit CF-Connecting-IP (tunnel Cloudflare),
// seulement si la connexion arrive d'une adresse locale ou privée (le tunnel ou le proxy de l'hébergeur).
const reglageProxy = (() => {
  const v = (process.env.TRUST_PROXY ?? (process.env.RENDER ? '1' : '')).trim();
  if (!v || v === 'false' || v === '0') return false;
  if (/^\d+$/.test(v)) return Number(v);
  if (v === 'true') { console.warn('[ip] TRUST_PROXY=true ignoré (toutes les adresses seraient falsifiables) : indique un nombre de proxys, ex. 1.'); return false; }
  return v; // liste d'adresses ou de plages (ex. « loopback, 10.0.0.0/8 »)
})();
// Sur Render, le trafic passe par Cloudflare, qui réécrit lui-même CF-Connecting-IP (vraie IP du joueur). TRUST_CF=0 pour désactiver.
const CROIRE_CF = process.env.TRUST_CF === '1' || (!!process.env.RENDER && process.env.TRUST_CF !== '0');
app.set('trust proxy', reglageProxy);
app.disable('x-powered-by');
const confiance = app.get('trust proxy fn') as (adresse: string, i: number) => boolean;
const sansPrefixe = (a: string) => a.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, '');
const adresseInterne = (a: string) => /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:)/i.test(sansPrefixe(a));
/** Même calcul que req.ip d'Express : on remonte X-Forwarded-For de droite à gauche tant que le saut est de confiance. */
function ipClient(distante: string | undefined, entetes: Record<string, string | string[] | undefined>) {
  const directe = sansPrefixe(String(distante || ''));
  const cf = String(entetes['cf-connecting-ip'] || '').trim();
  if (CROIRE_CF && cf && adresseInterne(directe)) return cleIp(cf);
  const chaine = [directe, ...String(entetes['x-forwarded-for'] || '').split(',').map(s => sansPrefixe(s.trim())).filter(Boolean).reverse()];
  let i = 0;
  while (i < chaine.length - 1 && confiance(chaine[i], i)) i++;
  return cleIp(chaine[i]);
}
/** IPv6 : un abonné dispose de tout un bloc /64 ; on compte par bloc pour qu'il ne puisse pas changer d'adresse à volonté. */
function cleIp(a: string) {
  a = sansPrefixe(a.trim().replace(/^\[|\](:\d+)?$/g, ''));
  if (!a.includes(':')) return a.replace(/:\d+$/, '');
  const [tete, queue = ''] = a.toLowerCase().split('::');
  const g = tete ? tete.split(':') : []; const d = queue ? queue.split(':') : [];
  const blocs = a.includes('::') ? [...g, ...Array(Math.max(0, 8 - g.length - d.length)).fill('0'), ...d] : g;
  return blocs.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
// Empreintes CSP des cartes d'imports (moteur 3D) écrites en ligne dans les pages
const EMPREINTES_SCRIPTS = (() => {
  const out = new Set<string>();
  for (const f of ['index.html', 'test3d.html']) {
    if (!fs.existsSync(path.join(racine, 'public', f))) continue;
    const html = fs.readFileSync(path.join(racine, 'public', f), 'utf8');
    for (const m of html.matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)) out.add(`'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  }
  return [...out].join(' ');
})();

app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=()');
  res.setHeader('Content-Security-Policy', `default-src 'self'; img-src 'self' data: blob: https://cdn.discordapp.com; media-src 'self' blob:; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; script-src 'self' ${EMPREINTES_SCRIPTS}; font-src 'self'; frame-ancestors 'self'`);
  next();
});

const COOKIE = 'lm_session';
const optionsCookie = () => ({ httpOnly: true, sameSite: 'lax' as const, secure: securise(), maxAge: 1000 * 60 * 60 * 24 * 30, path: '/' });
const ipDe = (req: express.Request) => ipClient(req.socket.remoteAddress, req.headers);

// Limiteur simple contre les abus (connexions répétées, robots).
const compteurs = new Map<string, { n: number; t: number }>();
function limite(cle: string, max: number, fenetreMs: number) {
  const now = Date.now(); const c = compteurs.get(cle);
  if (!c || now - c.t > fenetreMs) { compteurs.set(cle, { n: 1, t: now }); return true; }
  c.n++; return c.n <= max;
}
setInterval(() => { const now = Date.now(); for (const [k, c] of compteurs) if (now - c.t > 600_000) compteurs.delete(k); }, 300_000).unref();

const lireApparence = (j: string | null | undefined) => {
  if (!j) return null;
  try { return validerApparence(JSON.parse(j)) as Record<string, string>; } catch { return null; }
};
// Ce que les autres joueurs peuvent savoir d'un compte. L'adresse e-mail n'est jamais envoyée aux autres.
const publicUtilisateur = (u: db.Utilisateur) => ({
  id: u.id, type: u.type, fournisseur: u.type, pseudo: u.pseudo, nom: u.nom_affiche, avatar: null as string | null,
  discord: u.discord_id ? u.discord_nom || u.pseudo : null, google: !!u.google_id,
  apparence: lireApparence(u.apparence),
});
type UPublic = ReturnType<typeof publicUtilisateur>;
// Pour soi-même : on ajoute l'adresse e-mail (masquée en partie dans l'interface).
const priveUtilisateur = (u: db.Utilisateur) => ({ ...publicUtilisateur(u), email: u.email });

// ---------- Présence : joueurs actifs ces 2 dernières minutes ----------
const actifs = new Map<string, { t: number; u: UPublic; niveau: number }>();
const niveaux = new Map<string, number>();
async function niveauDe(id: string) {
  if (!niveaux.has(id)) niveaux.set(id, await db.niveau(id));
  return niveaux.get(id)!;
}
async function marquerActif(u: UPublic) {
  actifs.set(u.id, { t: Date.now(), u, niveau: await niveauDe(u.id) });
}
function joueursEnLigne() {
  const limiteT = Date.now() - 2 * 60_000;
  const vus = new Map<string, { u: UPublic; niveau: number }>();
  for (const [id, a] of actifs) { if (a.t < limiteT) actifs.delete(id); else vus.set(id, a); }
  for (const s of io.sockets.sockets.values()) {
    const u = s.data.u as UPublic | null;
    if (u && !vus.has(u.id)) vus.set(u.id, { u, niveau: niveaux.get(u.id) ?? 1 });
  }
  return [...vus.values()];
}
// Petit cache jeton -> utilisateur, pour que le rafraîchissement de l'accueil ne lise pas la base à chaque fois.
const cacheSessions = new Map<string, { u: db.Utilisateur | undefined; t: number }>();
async function moiRapide(req: express.Request) {
  const jeton = req.cookies[COOKIE]; if (!jeton) return undefined;
  const c = cacheSessions.get(jeton);
  if (c && Date.now() - c.t < 60_000) return c.u;
  const u = await db.utilisateurDeSession(jeton);
  if (cacheSessions.size > 5000) cacheSessions.clear();
  cacheSessions.set(jeton, { u, t: Date.now() });
  return u;
}
const oublierSession = (jeton?: string) => { if (jeton) cacheSessions.delete(jeton); };

// ---------- Lien OBS permanent : lié au compte, il suit la partie où l'on se trouve ----------
const SECRET_OBS = process.env.OBS_SECRET || process.env.DATABASE_URL || 'la-meute-obs';
const signatureObs = (id: string) => createHmac('sha256', SECRET_OBS).update('obs:' + id).digest('base64url').slice(0, 16);
const jetonObs = (id: string) => `${id}.${signatureObs(id)}`;
const cleObsDe = (u: { id: string; discord_id?: string | null; google_id?: string | null }) => u.discord_id ? 'd' + u.discord_id : u.google_id ? 'g' + u.google_id : u.id;
const comptesObs = new Map<string, string>(); // clé OBS → identifiant du compte actuel
function idDeJetonObs(jeton: string): string | null {
  const i = String(jeton || '').lastIndexOf('.'); if (i < 1) return null;
  const id = jeton.slice(0, i), sig = jeton.slice(i + 1);
  const attendu = signatureObs(id);
  return sig.length === attendu.length && timingSafeEqual(Buffer.from(sig), Buffer.from(attendu)) ? id : null;
}
app.get('/api/obs-perso', async (req, res) => {
  const u = await db.utilisateurDeSession(req.cookies[COOKIE]);
  if (!u) return res.status(401).json({ erreur: 'Connecte-toi pour avoir ton lien OBS.' });
  comptesObs.set(cleObsDe(u), u.id);
  res.json({ url: `${PUBLIC_URL_OBS(req)}/obs-perso/${jetonObs(cleObsDe(u))}` });
});
const PUBLIC_URL_OBS = (req: express.Request) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

// ---------- Authentification ----------

app.get('/api/moi', async (req, res) => {
  const u = await db.utilisateurDeSession(req.cookies[COOKIE]);
  let stats = null, mesSucces: string[] = [];
  if (u) {
    await marquerActif(publicUtilisateur(u));
    stats = await db.statistiques(u.id);
    niveaux.set(u.id, stats.niveau);
    await db.majSucces(u.id, stats);
    mesSucces = [...(await db.succesDe(u.id)).keys()];
  }
  res.json({ utilisateur: u ? priveUtilisateur(u) : null, partieEnCours: u ? partieEnCours(u.id) : null, discordDispo: !!config.discord, googleDispo: !!config.google, stats, mesSucces, roles: ROLES, succes: SUCCES_PUBLICS });
});
app.get('/api/sante', (_req, res) => res.json({ ok: true }));

const PSEUDO_OK = /^[\p{L}\p{N} _.\-']{2,20}$/u;
const nettoyerPseudo = (x: unknown) => String(x || '').replace(/\s+/g, ' ').trim();
/** Renvoie un message d'erreur si le pseudo n'est pas valable, sinon null. */
function erreurPseudo(pseudo: string) {
  if (!PSEUDO_OK.test(pseudo)) return 'Choisis un pseudo de 2 à 20 caractères (lettres, chiffres, espaces, - _ .).';
  if (pseudoInterdit(pseudo)) return 'Ce pseudo n\'est pas autorisé. Choisis-en un autre.';
  return null;
}
/** Nom venant de Discord ou Google : on garde les caractères autorisés, et un nom neutre s'il est interdit. */
function pseudoExterne(nom: string, secours: string) {
  const propre = nettoyerPseudo(String(nom || '').replace(/[^\p{L}\p{N} _.\-']/gu, '')).slice(0, 20).trim();
  return propre.length >= 2 && !pseudoInterdit(propre) ? propre : 'Villageois ' + secours.slice(-4);
}

app.post('/api/invite', async (req, res) => {
  if (!limite('inv:' + ipDe(req), 30, 60_000)) return res.status(429).json({ erreur: 'Trop de tentatives, réessaie dans une minute.' });
  const pseudo = nettoyerPseudo(req.body?.pseudo);
  const err = erreurPseudo(pseudo); if (err) return res.status(400).json({ erreur: err });
  // Apparence choisie avant de créer le compte invité (garde-robe ouverte depuis l'accueil)
  let apparence: string | null = null;
  if (req.body?.apparence) { try { apparence = JSON.stringify(validerApparence(req.body.apparence, {})); } catch { apparence = null; } }
  const u = await db.creerInvite(pseudo, apparence);
  res.cookie(COOKIE, await db.creerSession(u.id), optionsCookie()).json({ utilisateur: priveUtilisateur(u) });
});

// ----- Comptes e-mail + mot de passe (haché avec scrypt et un sel, jamais stocké en clair) -----
const EMAIL_OK = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const scryptP = (mdp: string, sel: Buffer, n: number) => new Promise<Buffer>((ok, ko) => scrypt(mdp, sel, 64, { N: n, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (e, k) => e ? ko(e) : ok(k)));
async function hacher(mdp: string) {
  const sel = randomBytes(16); const n = 16384;
  return `scrypt$${n}$${sel.toString('base64')}$${(await scryptP(mdp, sel, n)).toString('base64')}`;
}
async function verifier(mdp: string, stocke: string | null | undefined) {
  const [algo, n, sel, h] = String(stocke || 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$').split('$');
  const attendu = Buffer.from(h || '', 'base64');
  const calcule = await scryptP(mdp, Buffer.from(sel, 'base64'), Number(n) || 16384); // calcul fait même sans compte (temps constant)
  return algo === 'scrypt' && attendu.length === calcule.length && timingSafeEqual(attendu, calcule);
}

app.post('/api/inscription', async (req, res) => {
  if (!limite('insc:' + ipDe(req), 8, 10 * 60_000)) return res.status(429).json({ erreur: 'Trop de comptes créés depuis ta connexion. Réessaie dans quelques minutes.' });
  const pseudo = nettoyerPseudo(req.body?.pseudo);
  const email = String(req.body?.email || '').trim().toLowerCase();
  const mdp = String(req.body?.mdp || '');
  const err = erreurPseudo(pseudo); if (err) return res.status(400).json({ erreur: err });
  if (!EMAIL_OK.test(email)) return res.status(400).json({ erreur: 'Cette adresse e-mail ne semble pas valide.' });
  if (mdp.length < 8) return res.status(400).json({ erreur: 'Ton mot de passe doit faire au moins 8 caractères.' });
  if (mdp.length > 200) return res.status(400).json({ erreur: 'Ton mot de passe est trop long (200 caractères maximum).' });
  if (await db.utilisateurParEmail(email)) return res.status(409).json({ erreur: 'Un compte existe déjà avec cette adresse. Connecte-toi plutôt.' });
  const actuel = await db.utilisateurDeSession(req.cookies[COOKIE]);
  try {
    const u = await db.creerCompteEmail({ email, mdp: await hacher(mdp), pseudo }, actuel?.type === 'invite' ? actuel.id : undefined);
    oublierSession(req.cookies[COOKIE]);
    res.cookie(COOKIE, await db.creerSession(u.id), optionsCookie()).json({ utilisateur: priveUtilisateur(u) });
  } catch (e) {
    console.error('[inscription]', (e as Error).message);
    res.status(409).json({ erreur: 'Un compte existe déjà avec cette adresse. Connecte-toi plutôt.' });
  }
});

app.post('/api/connexion', async (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!limite('cx:' + ipDe(req), 10, 10 * 60_000) || !limite('cxm:' + email, 6, 10 * 60_000))
    return res.status(429).json({ erreur: 'Trop de tentatives. Patiente 10 minutes avant de réessayer.' });
  const mdp = String(req.body?.mdp || '').slice(0, 200);
  const u = EMAIL_OK.test(email) ? await db.utilisateurParEmail(email) : undefined;
  const ok = await verifier(mdp, u?.mdp);
  if (!u || !ok) return res.status(401).json({ erreur: 'E-mail ou mot de passe incorrect.' });
  oublierSession(req.cookies[COOKIE]);
  res.cookie(COOKIE, await db.creerSession(u.id), optionsCookie()).json({ utilisateur: priveUtilisateur(u) });
});

app.post('/api/pseudo', async (req, res) => {
  const u = await db.utilisateurDeSession(req.cookies[COOKIE]);
  if (!u) return res.status(401).json({ erreur: 'Non connecté.' });
  if (u.discord_id && u.type === 'discord') return res.status(400).json({ erreur: 'Ton pseudo vient de Discord : change-le sur Discord, il sera mis à jour à ta prochaine connexion.' });
  if (!limite('ps:' + u.id, 5, 10 * 60_000)) return res.status(429).json({ erreur: 'Tu as changé de pseudo plusieurs fois, patiente un peu.' });
  const pseudo = nettoyerPseudo(req.body?.pseudo);
  const err = erreurPseudo(pseudo); if (err) return res.status(400).json({ erreur: err });
  await db.changerPseudo(u.id, pseudo);
  oublierSession(req.cookies[COOKIE]);
  res.json({ utilisateur: priveUtilisateur((await db.utilisateur(u.id))!) });
});

app.post('/api/deconnexion', async (req, res) => {
  if (req.cookies[COOKIE]) { oublierSession(req.cookies[COOKIE]); await db.supprimerSession(req.cookies[COOKIE]); }
  res.clearCookie(COOKIE, { path: '/' }).json({ ok: true });
});

// ----- OAuth (Discord et Google) : même principe, code d'autorisation + état anti-falsification -----
const etatsOAuth = new Map<string, { suite: string; expire: number; nonce?: string }>();
const suiteSure = (s: unknown) => { const v = String(s || '/'); return /^\/[A-Za-z0-9/_\-?=&]*$/.test(v) && !v.startsWith('//') ? v : '/'; };
const urlRetourDiscord = () => `${config.urlPublique}/auth/discord/retour`;
const urlRetourGoogle = () => `${config.urlPublique}/auth/google/retour`;
function nouvelEtat(req: express.Request, res: express.Response, nonce?: string) {
  const etat = randomBytes(18).toString('base64url');
  etatsOAuth.set(etat, { suite: suiteSure(req.query.suite), expire: Date.now() + 10 * 60_000, nonce });
  for (const [k, v] of etatsOAuth) if (v.expire < Date.now()) etatsOAuth.delete(k);
  res.cookie('lm_etat', etat, { ...optionsCookie(), maxAge: 10 * 60_000 });
  return etat;
}
// Flux implicite (sans clé secrète) : le jeton revient dans le fragment de l'adresse ; une petite page le renvoie au serveur
function lireEtatJeton(req: express.Request) {
  const etat = String(req.body?.state || '');
  const info = etatsOAuth.get(etat);
  etatsOAuth.delete(etat);
  return info && info.expire >= Date.now() && req.cookies.lm_etat === etat ? info : null;
}
const pageFragment = (cible: string) => `<!doctype html><meta charset="utf-8"><title>Connexion…</title><body style="background:#0b0d1c;color:#eee;font-family:sans-serif;display:grid;place-items:center;height:100vh">Connexion…<script src="/js/retour-oauth.js" data-cible="${cible}"></script>`;
async function connecterDiscord(req: express.Request, res: express.Response, access_token: string) {
  const r = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${access_token}` } });
  if (!r.ok) throw new Error('profil ' + r.status);
  const d = await r.json() as { id: string; username: string; global_name: string | null };
  const nomDiscord = pseudoExterne(d.global_name || d.username, String(d.id));
  const identifiant = pseudoInterdit(d.username) ? null : String(d.username).slice(0, 32);
  const actuel = await db.utilisateurDeSession(req.cookies[COOKIE]);
  const u = await db.upsertDiscord({ discord_id: d.id, discord_nom: identifiant || nomDiscord, nom_affiche: nomDiscord }, actuel?.id);
  niveaux.delete(u.id); oublierSession(req.cookies[COOKIE]);
  res.clearCookie('lm_etat', { path: '/' });
  res.cookie(COOKIE, await db.creerSession(u.id), optionsCookie());
}
function lireEtat(req: express.Request) {
  const etat = String(req.query.state || '');
  const info = etatsOAuth.get(etat);
  etatsOAuth.delete(etat);
  return info && info.expire >= Date.now() && req.cookies.lm_etat === etat && req.query.code ? info : null;
}

app.get('/auth/discord', (req, res) => {
  if (!config.discord) return res.redirect('/?erreur=discord-non-configure');
  if (!limite('dc:' + ipDe(req), 15, 60_000)) return res.status(429).send('Trop de tentatives.');
  const p = new URLSearchParams({ client_id: config.discord.id, response_type: config.discord.secret ? 'code' : 'token', redirect_uri: urlRetourDiscord(), scope: 'identify', state: nouvelEtat(req, res), prompt: 'none' });
  res.redirect('https://discord.com/oauth2/authorize?' + p);
});

app.post('/auth/discord/jeton', async (req, res) => {
  const info = lireEtatJeton(req);
  if (!config.discord || !info || !req.body?.access_token) return res.json({ suite: '/?erreur=discord' });
  try { await connecterDiscord(req, res, String(req.body.access_token)); res.json({ suite: info.suite }); }
  catch (e) { console.error('[discord]', (e as Error).message); res.json({ suite: '/?erreur=discord' }); }
});
app.get('/auth/discord/retour', async (req, res) => {
  if (!req.query.code && !req.query.error) return res.send(pageFragment('/auth/discord/jeton')); // flux implicite
  const info = lireEtat(req);
  if (!config.discord || !info) return res.redirect('/?erreur=discord');
  try {
    const t = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: String(req.query.code), redirect_uri: urlRetourDiscord(), client_id: config.discord.id, client_secret: config.discord.secret }),
    });
    if (!t.ok) throw new Error('jeton ' + t.status);
    const { access_token } = await t.json() as { access_token: string };
    const r = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${access_token}` } });
    if (!r.ok) throw new Error('profil ' + r.status);
    const d = await r.json() as { id: string; username: string; global_name: string | null };
    // On prend le nom Discord (pas la photo : chaque joueur garde son personnage dessiné).
    const nomDiscord = pseudoExterne(d.global_name || d.username, String(d.id));
    const identifiant = pseudoInterdit(d.username) ? null : String(d.username).slice(0, 32);
    const actuel = await db.utilisateurDeSession(req.cookies[COOKIE]);
    const u = await db.upsertDiscord({ discord_id: d.id, discord_nom: identifiant || nomDiscord, nom_affiche: nomDiscord }, actuel?.id);
    niveaux.delete(u.id); oublierSession(req.cookies[COOKIE]);
    res.clearCookie('lm_etat', { path: '/' });
    res.cookie(COOKIE, await db.creerSession(u.id), optionsCookie()).redirect(info.suite);
  } catch (e) {
    console.error('[discord]', (e as Error).message);
    res.redirect('/?erreur=discord');
  }
});

// Garde-robe : enregistre l'apparence du joueur (éléments verrouillés refusés selon ses statistiques)
app.post('/api/apparence', async (req, res) => {
  const u = await db.utilisateurDeSession(req.cookies[COOKIE]);
  if (!u) return res.status(401).json({ erreur: 'Non connecté.' });
  if (!limite('app:' + u.id, 20, 60_000)) return res.status(429).json({ erreur: 'Doucement ! Réessaie dans un instant.' });
  let apparence: Record<string, string>;
  try { apparence = validerApparence(req.body?.apparence, await db.statistiques(u.id)); }
  catch (e) { return res.status(400).json({ erreur: (e as Error).message }); }
  await db.majApparence(u.id, JSON.stringify(apparence));
  // En direct : les sockets du joueur et les parties où il se trouve
  for (const s of io.sockets.adapter.rooms.get('u:' + u.id) || []) { const sock = io.sockets.sockets.get(s); if (sock?.data.u) sock.data.u.apparence = apparence; }
  for (const p of parties.values()) p.majApparence(u.id, apparence);
  res.json({ apparence });
});

app.post('/api/discord/dissocier', async (req, res) => {
  const u = await db.utilisateurDeSession(req.cookies[COOKIE]);
  if (!u) return res.status(401).json({ erreur: 'Non connecté.' });
  await db.dissocierDiscord(u.id);
  oublierSession(req.cookies[COOKIE]);
  res.json({ utilisateur: priveUtilisateur((await db.utilisateur(u.id))!) });
});

app.get('/auth/google', (req, res) => {
  if (!config.google) return res.redirect('/?erreur=google-non-configure');
  if (!limite('gg:' + ipDe(req), 15, 60_000)) return res.status(429).send('Trop de tentatives.');
  const nonce = randomBytes(16).toString('base64url');
  const p = new URLSearchParams({ client_id: config.google.id, response_type: config.google.secret ? 'code' : 'id_token', redirect_uri: urlRetourGoogle(), scope: 'openid email profile', state: nouvelEtat(req, res, nonce), prompt: 'select_account', nonce });
  res.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + p);
});

app.post('/auth/google/jeton', async (req, res) => {
  const info = lireEtatJeton(req);
  if (!config.google || !info || !req.body?.id_token) return res.json({ suite: '/?erreur=google' });
  try {
    // Jeton d'identité signé par Google : vérifié auprès de Google (destinataire, émetteur, nonce, expiration)
    const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(String(req.body.id_token)));
    if (!r.ok) throw new Error('jeton ' + r.status);
    const d = await r.json() as { aud: string; iss: string; sub: string; nonce?: string; exp: string; name?: string; given_name?: string; email?: string; email_verified?: string | boolean };
    if (d.aud !== config.google.id || !['accounts.google.com', 'https://accounts.google.com'].includes(d.iss) || d.nonce !== info.nonce || Number(d.exp) * 1000 < Date.now()) throw new Error('jeton invalide');
    const nom = pseudoExterne(d.given_name || d.name || '', String(d.sub));
    const email = d.email && (d.email_verified === true || d.email_verified === 'true') ? d.email.toLowerCase() : null;
    const actuel = await db.utilisateurDeSession(req.cookies[COOKIE]);
    const u = await db.upsertGoogle({ google_id: String(d.sub), email, nom }, actuel?.id);
    niveaux.delete(u.id); oublierSession(req.cookies[COOKIE]);
    res.clearCookie('lm_etat', { path: '/' });
    res.cookie(COOKIE, await db.creerSession(u.id), optionsCookie()).json({ suite: info.suite });
  } catch (e) { console.error('[google]', (e as Error).message); res.json({ suite: '/?erreur=google' }); }
});
app.get('/auth/google/retour', async (req, res) => {
  if (!req.query.code && !req.query.error) return res.send(pageFragment('/auth/google/jeton')); // flux implicite
  const info = lireEtat(req);
  if (!config.google || !info) return res.redirect('/?erreur=google');
  try {
    const t = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: String(req.query.code), redirect_uri: urlRetourGoogle(), client_id: config.google.id, client_secret: config.google.secret }),
    });
    if (!t.ok) throw new Error('jeton ' + t.status);
    const { access_token } = await t.json() as { access_token: string };
    const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${access_token}` } });
    if (!r.ok) throw new Error('profil ' + r.status);
    const d = await r.json() as { sub: string; name?: string; given_name?: string; email?: string; email_verified?: boolean };
    const nom = pseudoExterne(d.given_name || d.name || '', String(d.sub));
    const email = d.email && d.email_verified ? d.email.toLowerCase() : null;
    const actuel = await db.utilisateurDeSession(req.cookies[COOKIE]);
    const u = await db.upsertGoogle({ google_id: String(d.sub), email, nom }, actuel?.id);
    niveaux.delete(u.id); oublierSession(req.cookies[COOKIE]);
    res.clearCookie('lm_etat', { path: '/' });
    res.cookie(COOKIE, await db.creerSession(u.id), optionsCookie()).redirect(info.suite);
  } catch (e) {
    console.error('[google]', (e as Error).message);
    res.redirect('/?erreur=google');
  }
});

// Vue privée sur téléphone : lien à usage unique qui connecte le téléphone au même compte.
const liensTel = new Map<string, { utilisateur: string; code: string; expire: number }>();
app.post('/api/lien-telephone', async (req, res) => {
  const u = await db.utilisateurDeSession(req.cookies[COOKIE]);
  if (!u) return res.status(401).json({ erreur: 'Non connecté.' });
  const code = String(req.body?.code || '');
  const t = randomBytes(18).toString('base64url');
  liensTel.set(t, { utilisateur: u.id, code, expire: Date.now() + 5 * 60_000 });
  const url = `${config.urlPublique}/prive/${encodeURIComponent(code)}?t=${t}`;
  res.json({ url, qr: await qrSvg(url) });
});
const qrSvg = (url: string) => QRCode.toString(url, { type: 'svg', margin: 1, color: { dark: '#1d1a17', light: '#efe3c8' } });
app.post('/api/telephone', async (req, res) => {
  const t = String(req.body?.t || ''); const l = liensTel.get(t); liensTel.delete(t);
  if (!l || l.expire < Date.now()) return res.status(400).json({ erreur: 'Ce lien a expiré. Génère un nouveau QR code depuis ton ordinateur.' });
  res.cookie(COOKIE, await db.creerSession(l.utilisateur), optionsCookie()).json({ ok: true, code: l.code });
});

// ---------- Parties, lobby, classement ----------

const parties = new Map<string, Partie>();
const partieParLien = (lien: string) => [...parties.values()].find(p => p.lien === lien);
// Reprise : dernière partie rejointe par chaque compte (oubliée quand on la quitte volontairement ou qu'on est retiré).
// Si on rouvre le site pendant la partie (onglet fermé, téléphone redémarré…), l'accueil y ramène directement.
const partieDe = new Map<string, string>();
function partieEnCours(uid: string) {
  const code = partieDe.get(uid); const p = code ? parties.get(code) : undefined;
  const j = p?.joueur(uid);
  if (!p || !j || p.phase === 'fin') return null;
  return { code: p.code, nom: p.reglages.nom, phase: p.phase, enJeu: p.phase !== 'lobby', vivant: j.vivant };
}

app.get('/api/parties', async (req, res) => {
  // Le rafraîchissement régulier de l'accueil sert aussi de signal de présence.
  const u = await moiRapide(req).catch(() => undefined);
  if (u) await marquerActif(publicUtilisateur(u)).catch(() => {});
  const liste = [...parties.values()].filter(p => p.reglages.publique && p.joueurs.some(j => j.connecte)).map(p => p.resumeLobby());
  res.json({ parties: liste, partieEnCours: u ? partieEnCours(u.id) : null, enLigne: joueursEnLigne().length, enCours: [...parties.values()].filter(p => !['lobby', 'fin'].includes(p.phase)).length });
});

// Blocs « communauté » de l'accueil : joueurs en ligne, meilleurs de la semaine, derniers succès.
let cacheCommu: { t: number; semaine: unknown; succes: unknown } | null = null;
app.get('/api/communaute', async (_req, res) => {
  if (!cacheCommu || Date.now() - cacheCommu.t > 20_000) {
    cacheCommu = { t: Date.now(), semaine: await db.classement(5, Date.now() - 7 * 24 * 3600_000), succes: await db.succesRecents(6) };
  }
  const enLigne = joueursEnLigne().sort((a, b) => b.niveau - a.niveau).slice(0, 24)
    .map(({ u, niveau }) => ({ id: u.id, nom: u.nom, apparence: u.apparence, fournisseur: u.fournisseur, discord: !!u.discord, niveau }));
  res.json({ enLigne, nbEnLigne: joueursEnLigne().length, semaine: cacheCommu.semaine, succes: cacheCommu.succes, enCours: [...parties.values()].filter(p => !['lobby', 'fin'].includes(p.phase)).length });
});

app.get('/api/profil/:id', async (req, res) => {
  const u = await db.utilisateur(String(req.params.id));
  if (!u) return res.status(404).json({ erreur: 'Ce joueur est introuvable.' });
  const stats = await db.statistiques(u.id);
  await db.majSucces(u.id, stats); // succès gagnés avant leur création : rattrapés ici
  const obtenus = await db.succesDe(u.id);
  const p = publicUtilisateur(u);
  res.json({
    utilisateur: { id: p.id, nom: p.nom, apparence: p.apparence, fournisseur: p.fournisseur, discord: p.discord, cree_le: u.cree_le },
    enLigne: joueursEnLigne().some(x => x.u.id === u.id),
    stats, succes: SUCCES_PUBLICS.map(x => ({ ...x, obtenu_le: obtenus.get(x.cle) || null })),
    parties: await db.dernieresParties(u.id, 8),
  });
});
app.get('/api/invitation/:lien', (req, res) => {
  const p = partieParLien(String(req.params.lien).toUpperCase());
  if (!p || !p.lienActif) return res.status(404).json({ erreur: "Ce lien d'invitation n'est plus valide." });
  res.json({ code: p.code, resume: p.resumeLobby() });
});
app.get('/api/partie/:code', (req, res) => {
  const p = parties.get(String(req.params.code).toUpperCase());
  if (!p) return res.status(404).json({ erreur: 'Partie introuvable.' });
  res.json({ resume: p.resumeLobby() });
});
app.get('/api/classement', async (req, res) => {
  const semaine = req.query.periode === 'semaine';
  const l = await db.classement(30, semaine ? Date.now() - 7 * 24 * 3600_000 : 0);
  res.json({ classement: l.map(x => ({ ...x, apparence: lireApparence(x.apparence) })) });
});

// ---------- Fichiers ----------
app.use('/polices/grenze-gotisch', express.static(path.join(racine, 'node_modules/@fontsource/grenze-gotisch'), { maxAge: '7d' }));
app.use('/polices/grenze', express.static(path.join(racine, 'node_modules/@fontsource/grenze'), { maxAge: '7d' }));
app.use('/polices/fell-sc', express.static(path.join(racine, 'node_modules/@fontsource/im-fell-english-sc'), { maxAge: '7d' }));
app.use('/polices/fell', express.static(path.join(racine, 'node_modules/@fontsource/im-fell-english'), { maxAge: '7d' }));
app.use('/polices/alegreya', express.static(path.join(racine, 'node_modules/@fontsource/alegreya'), { maxAge: '7d' }));
app.use('/polices/fredoka', express.static(path.join(racine, 'node_modules/@fontsource/fredoka'), { maxAge: '7d' }));
app.use('/polices/nunito', express.static(path.join(racine, 'node_modules/@fontsource/nunito'), { maxAge: '7d' }));
// Moteur 3D (libres) : three.js et feu volumétrique
app.use('/lib/three', express.static(path.join(racine, 'node_modules/three'), { maxAge: '7d' }));
app.use('/lib/three-fire', express.static(path.join(racine, 'node_modules/@wolffo/three-fire/dist'), { maxAge: '7d' }));
app.use(express.static(path.join(racine, 'public'), { index: false, maxAge: 0 }));
const page = (_req: express.Request, res: express.Response) => res.sendFile(path.join(racine, 'public/index.html'));
for (const r of ['/', '/join/:lien', '/partie/:code', '/obs/:code', '/obs-perso/:jeton', '/prive/:code', '/classement', '/profil', '/profil/:id']) app.get(r, page);

// ---------- Temps réel ----------

const serveur = createServer(app);
const io = new Server(serveur, { cors: { origin: false }, maxHttpBufferSize: 64_000, pingInterval: 10_000, pingTimeout: 15_000 });

const lireCookie = (h = '', nom: string) => h.split(';').map(s => s.trim()).find(s => s.startsWith(nom + '='))?.slice(nom.length + 1);
io.use(async (socket, next) => {
  // Même règle que pour les requêtes HTTP : les en-têtes de la poignée de main ne sont crus que derrière un proxy de confiance.
  socket.data.ip = ipClient(socket.request.socket.remoteAddress, socket.handshake.headers);
  try {
    const u = await db.utilisateurDeSession(decodeURIComponent(lireCookie(socket.handshake.headers.cookie, COOKIE) || ''));
    socket.data.u = u ? publicUtilisateur(u) : null;
    if (u) { socket.data.cleObs = cleObsDe(u); comptesObs.set(socket.data.cleObs, u.id); }
    if (u) socket.data.niveau = await niveauDe(u.id);
  } catch (e) { console.error('[session]', e); socket.data.u = null; }
  next();
});

const enAttenteDiffusion = new Set<string>();
const voixMembres = new Map<string, Map<string, string>>(); // code -> (utilisateur -> socket)
const dernieresPaires = new Map<string, string>();

function diffuser(p: Partie) {
  if (enAttenteDiffusion.has(p.code)) return;
  enAttenteDiffusion.add(p.code);
  setImmediate(() => {
    enAttenteDiffusion.delete(p.code);
    if (!parties.has(p.code)) return;
    const vues = new Map<string, unknown>();
    for (const s of io.sockets.adapter.rooms.get('p:' + p.code) || []) {
      const sock = io.sockets.sockets.get(s); const uid = sock?.data.u?.id;
      if (!sock || !uid) continue;
      if (!vues.has(uid)) vues.set(uid, p.vue(uid));
      sock.emit('etat', vues.get(uid));
    }
    io.to('obs:' + p.code).emit('etat-public', p.vuePublique());
    majVoix(p);
  });
}

function pairesVocales(p: Partie, uid: string) {
  const membres = p.membresVocaux();
  const v = (id: string) => p.voix(id);
  const moi = v(uid);
  const envoyer = membres.filter(b => b !== uid && moi.parler && v(b).ecouter.includes(moi.parler));
  const recevoir = membres.filter(b => b !== uid && v(b).parler && moi.ecouter.includes(v(b).parler!));
  return { envoyer, recevoir };
}
function majVoix(p: Partie) {
  const m = voixMembres.get(p.code); if (!m) return;
  for (const [uid, sid] of m) {
    const sock = io.sockets.sockets.get(sid);
    if (!sock) { m.delete(uid); continue; }
    const actifs = new Set(m.keys());
    const { envoyer, recevoir } = pairesVocales(p, uid);
    const paquet = { envoyer: envoyer.filter(x => actifs.has(x)), recevoir: recevoir.filter(x => actifs.has(x)), canal: p.voix(uid) };
    const cle = p.code + ':' + uid; const s = JSON.stringify(paquet);
    if (dernieresPaires.get(cle) !== s) { dernieresPaires.set(cle, s); sock.emit('voix:paires', paquet); }
  }
}

const bus = (pRef: { p?: Partie }) => ({
  changement: () => pRef.p && diffuser(pRef.p),
  annonce: (cle: string, texte: string, audio?: string) => { if (!pRef.p) return; io.to('p:' + pRef.p.code).to('obs:' + pRef.p.code).emit('annonce', { cle, texte, audio }); },
  animation: (type: string, data?: Record<string, unknown>) => { if (!pRef.p) return; io.to('p:' + pRef.p.code).to('obs:' + pRef.p.code).emit('animation', { type, ...data }); },
  fin: (p: Partie) => {
    (async () => {
      await db.enregistrerPartie(p.code, p.vainqueur!, p.joueurs.map(j => ({
        utilisateur_id: j.id, role: j.role!, camp: ROLES[j.role!].camp, gagne: p.gagne(j), survivant: j.vivant, hote: j.id === p.hoteId,
      })));
      // Progression : XP, niveau et succès débloqués, envoyés à chaque joueur.
      for (const j of p.joueurs) {
        const st = await db.statistiques(j.id);
        const avant = niveaux.get(j.id) ?? j.niveau ?? 1;
        niveaux.set(j.id, st.niveau); j.niveau = st.niveau;
        for (const s of io.sockets.sockets.values()) if (s.data.u?.id === j.id) s.data.niveau = st.niveau;
        const nouveaux = await db.majSucces(j.id, st);
        io.to('u:' + j.id).emit('progression', {
          xp: st.xp, niveau: st.niveau, xpNiveau: st.xpNiveau, xpSuivant: st.xpSuivant, monte: st.niveau > avant,
          gain: xpPartie(p.gagne(j), j.vivant),
          succes: SUCCES_PUBLICS.filter(x => nouveaux.includes(x.cle)),
        });
      }
      cacheCommu = null;
      diffuser(p);
    })().catch(e => console.error('[stats]', e));
  },
});

function creerPartie(hote: Membre, reglages: Partial<Reglages>) {
  const ref: { p?: Partie } = {};
  const p = new Partie(hote, reglages, bus(ref));
  while (parties.has(p.code)) p.code = randomBytes(3).toString('hex').toUpperCase();
  ref.p = p;
  parties.set(p.code, p);
  return p;
}

const membreDe = (u: UPublic, niveau?: number): Membre => ({ id: u.id, nom: u.nom, avatar: null, invite: u.type === 'invite', apparence: u.apparence, fournisseur: u.discord ? 'discord' : u.fournisseur, niveau: niveau ?? niveaux.get(u.id) ?? 1 });
type Ack = (r: unknown) => void;
const sur = (socket: Socket, evt: string, f: (data: any) => unknown) => {
  socket.on(evt, async (data: any, ack?: Ack) => {
    try {
      if (!limite('s:' + socket.id, 40, 5000)) throw new ErreurJeu('Trop de requêtes.');
      const r = await f(data || {});
      if (typeof ack === 'function') ack({ ok: true, ...(r as object || {}) });
    } catch (e) {
      const msg = e instanceof ErreurJeu ? e.message : 'Erreur inattendue.';
      if (!(e instanceof ErreurJeu)) console.error(`[${evt}]`, e);
      if (typeof ack === 'function') ack({ ok: false, erreur: msg });
    }
  });
};

io.on('connection', (socket) => {
  const u = socket.data.u as UPublic | null;

  // Overlay OBS : accès avec la clé secrète de la partie, vue publique uniquement.
  sur(socket, 'obs', ({ code, cle }) => {
    const p = parties.get(String(code).toUpperCase());
    if (!p || p.cleObs !== cle) throw new ErreurJeu('Lien OBS invalide.');
    socket.join('obs:' + p.code);
    socket.emit('etat-public', p.vuePublique());
  });

  // Overlay OBS permanent : suit automatiquement la partie du compte
  sur(socket, 'obs-perso', ({ jeton }) => {
    const cle = idDeJetonObs(String(jeton || ''));
    if (!cle) throw new ErreurJeu('Lien OBS invalide.');
    socket.join('obsu:' + cle);
    const id = comptesObs.get(cle) || cle;
    const p = [...parties.values()].find(x => x.joueur(id)) || [...parties.values()].find(x => x.statut(id) !== 'aucun');
    if (p) { socket.join('obs:' + p.code); socket.emit('obs-code', { code: p.code }); socket.emit('etat-public', p.vuePublique()); }
    else socket.emit('obs-code', { code: null });
  });

  if (!u) return; // le reste exige d'être connecté (invité ou Discord)
  socket.join('u:' + u.id);

  const partieCourante = () => { const c = socket.data.code as string | undefined; return c ? parties.get(c) : undefined; };
  const exigerPartie = () => { const p = partieCourante(); if (!p) throw new ErreurJeu("Tu n'es dans aucune partie."); return p; };

  sur(socket, 'creer', ({ reglages }) => {
    if (!limite('creer:' + u.id, 6, 60_000) || !limite('creerip:' + socket.data.ip, 20, 60_000)) throw new ErreurJeu('Tu crées beaucoup de parties, patiente un peu.');
    const p = creerPartie(membreDe(u, socket.data.niveau), { ...(reglages || {}), nom: reglages?.nom || `Partie de ${u.nom}` });
    return { code: p.code };
  });

  sur(socket, 'rejoindre', ({ code, motDePasse, prive }) => {
    const p = parties.get(String(code || '').toUpperCase());
    if (!p) throw new ErreurJeu("Cette partie n'existe plus.");
    const ancienne = partieCourante();
    if (ancienne && ancienne !== p) socket.leave('p:' + ancienne.code);
    const statut = p.entrer(membreDe(u, socket.data.niveau), String(motDePasse || ''));
    socket.data.code = p.code;
    socket.data.prive = !!prive;
    if (!prive) partieDe.set(u.id, p.code);
    socket.join('p:' + p.code);
    // Les overlays OBS permanents de ce compte passent sur cette partie
    const salleObs = 'obsu:' + (socket.data.cleObs || u.id);
    if (ancienne && ancienne !== p) io.in(salleObs).socketsLeave('obs:' + ancienne.code);
    io.in(salleObs).socketsJoin('obs:' + p.code);
    io.to(salleObs).emit('obs-code', { code: p.code });
    diffuser(p);
    return { statut, code: p.code };
  });

  sur(socket, 'quitter', () => {
    const p = partieCourante(); if (!p) return;
    socket.leave('p:' + p.code); socket.data.code = undefined;
    if (partieDe.get(u.id) === p.code) partieDe.delete(u.id);
    voixMembres.get(p.code)?.delete(u.id);
    p.quitter(u.id);
    if (!p.joueurs.length) supprimerPartie(p.code); // plus personne : la partie disparaît du lobby
  });

  sur(socket, 'hote', ({ action, id, valeur, n, reglages }) => {
    const p = exigerPartie();
    const a: Record<string, () => unknown> = {
      accepter: () => p.accepter(u.id, id),
      refuser: () => p.refuserDemande(u.id, id),
      tirer: () => ({ tires: p.tirerAuSort(u.id, Number(n) || 1) }),
      expulser: () => { p.expulser(u.id, id); ejecter(p, id); },
      bannir: () => { p.expulser(u.id, id, true); ejecter(p, id); },
      debannir: () => p.debannir(u.id, id),
      verrouiller: () => p.verrouiller(u.id, !!valeur),
      regenerer: () => ({ lien: p.regenererLien(u.id) }),
      revoquer: () => p.revoquerLien(u.id),
      muet: () => p.muet(u.id, id, !!valeur),
      transferer: () => p.transfererHote(u.id, id),
      reglages: () => p.majReglages(u.id, reglages || {}),
      lancer: () => p.lancer(u.id),
      rejouer: () => p.rejouer(u.id),
      renouveler: () => p.renouveler(u.id),
    };
    if (!a[action]) throw new ErreurJeu('Action inconnue.');
    return a[action]();
  });

  sur(socket, 'agir', ({ type, cible }) => exigerPartie().agir(u.id, String(type), cible ? String(cible) : undefined));
  sur(socket, 'chat', ({ texte }) => exigerPartie().ecrire(u.id, texte));
  // Réactions des personnages (rire, colère…) : seulement quand on peut parler au village.
  const REACTIONS = ['rire', 'colere', 'choc', 'louche', 'triste', 'coucou'];
  sur(socket, 'pret', () => {
    const p = exigerPartie();
    if (!limite('pr:' + u.id, 4, 5000)) throw new ErreurJeu('Doucement !');
    p.basculerPret(u.id);
  });

  // Déplacement sur la place du village (salon)
  sur(socket, 'bouger', ({ x, z }) => {
    const p = exigerPartie();
    if (!limite('bg:' + u.id, 8, 3000)) throw new ErreurJeu('Doucement !');
    p.bouger(u.id, x, z);
  });

  sur(socket, 'reaction', ({ type }) => {
    const p = exigerPartie();
    if (!REACTIONS.includes(type)) throw new ErreurJeu('Réaction inconnue.');
    if (p.canalEcriture(u.id) !== 'village') throw new ErreurJeu('Pas maintenant.');
    if (!limite('re:' + u.id, 3, 3000)) throw new ErreurJeu('Doucement !');
    io.to('p:' + p.code).to('obs:' + p.code).emit('reaction', { id: u.id, type });
  });

  // ----- Vocal : le serveur décide qui parle à qui, et ne relaie la signalisation qu'entre paires autorisées.
  sur(socket, 'voix:rejoindre', () => {
    const p = exigerPartie();
    if (!voixMembres.has(p.code)) voixMembres.set(p.code, new Map());
    const m = voixMembres.get(p.code)!;
    const ancien = m.get(u.id);
    if (ancien && ancien !== socket.id) io.sockets.sockets.get(ancien)?.emit('voix:remplace');
    m.set(u.id, socket.id);
    // Les autres ferment leur ancienne connexion avec moi et en recréent une propre.
    for (const [autre, sid] of m) {
      dernieresPaires.delete(p.code + ':' + autre);
      if (autre !== u.id) io.to(sid).emit('voix:reinit', { id: u.id });
    }
    majVoix(p);
    return { ice: config.ice };
  });
  sur(socket, 'voix:quitter', () => {
    const p = partieCourante(); if (!p) return;
    const m = voixMembres.get(p.code);
    if (m?.get(u.id) === socket.id) m.delete(u.id);
    majVoix(p);
  });
  sur(socket, 'voix:signal', ({ a, data }) => {
    const p = exigerPartie();
    const m = voixMembres.get(p.code);
    if (m?.get(u.id) !== socket.id) throw new ErreurJeu('Vocal non rejoint.');
    const { envoyer, recevoir } = pairesVocales(p, u.id);
    if (!envoyer.includes(a) && !recevoir.includes(a)) return; // paire non autorisée : on ignore
    const cible = m.get(a); if (!cible) return;
    io.to(cible).emit('voix:signal', { de: u.id, data });
  });
  sur(socket, 'voix:parle', ({ actif }) => {
    const p = partieCourante(); if (!p) return;
    const canal = p.voix(u.id).parler; if (!canal) return;
    // Qui parle n'est pas montré à un auditeur aux voix brouillées (la petite fille ne doit pas reconnaître les loups)
    for (const id of p.membresVocaux()) { const v = p.voix(id); if (id !== u.id && v.ecouter.includes(canal) && !v.brouille) io.to('u:' + id).emit('voix:parle', { id: u.id, actif: !!actif }); }
    if (canal === 'village') io.to('obs:' + p.code).emit('voix:parle', { id: u.id, actif: !!actif });
  });

  socket.on('disconnect', () => {
    const p = partieCourante(); if (!p) return;
    const m = voixMembres.get(p.code);
    if (m?.get(u.id) === socket.id) { m.delete(u.id); majVoix(p); }
    const encore = [...(io.sockets.adapter.rooms.get('p:' + p.code) || [])].some(s => io.sockets.sockets.get(s)?.data.u?.id === u.id);
    if (!encore) p.connexion(u.id, false);
  });
});

function ejecter(p: Partie, id: string) {
  for (const s of io.sockets.adapter.rooms.get('p:' + p.code) || []) {
    const sock = io.sockets.sockets.get(s);
    if (sock?.data.u?.id === id) { sock.leave('p:' + p.code); sock.data.code = undefined; sock.emit('expulse'); }
  }
  voixMembres.get(p.code)?.delete(id);
  if (partieDe.get(id) === p.code) partieDe.delete(id);
}

// Ménage : parties vides supprimées tout de suite, parties abandonnées après 30 minutes.
const vuesLe = new Map<string, number>();
function supprimerPartie(code: string) {
  const p = parties.get(code); if (!p) return;
  p.detruire(); parties.delete(code); voixMembres.delete(code); vuesLe.delete(code);

}
setInterval(() => {
  for (const [uid, code] of partieDe) if (!parties.has(code)) partieDe.delete(uid);
  for (const [code, p] of [...parties]) {
    if (!p.joueurs.length && !p.attente.length) { supprimerPartie(code); continue; }
    const occupe = (io.sockets.adapter.rooms.get('p:' + code)?.size || 0) > 0;
    if (occupe) { vuesLe.set(code, Date.now()); continue; }
    if (Date.now() - (vuesLe.get(code) || p.creeeLe) > 30 * 60_000) { p.detruire(); parties.delete(code); voixMembres.delete(code); vuesLe.delete(code); }
  }
}, 60_000).unref();

await db.ouvrir();
serveur.listen(config.port, () => {
  console.log(`\n  La Meute tourne sur http://localhost:${config.port}`);
  console.log(`  Adresse publique : ${config.urlPublique}`);
  console.log(`  Base de données : ${db.typeBase()}`);
  console.log(`  Connexion Discord : ${config.discord ? 'activée (redirection : ' + urlRetourDiscord() + ')' : 'non configurée'}`);
  console.log(`  Connexion Google : ${config.google ? 'activée (redirection : ' + urlRetourGoogle() + ')' : 'non configurée'}\n`);
});

export { app, serveur, parties };
