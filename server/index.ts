import express from 'express';
import cookieParser from 'cookie-parser';
import { createServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import { randomBytes, createHash } from 'node:crypto';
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

const racine = process.cwd();
const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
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
const ipDe = (req: express.Request) => String(req.headers['cf-connecting-ip'] || req.ip || '');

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
const publicUtilisateur = (u: db.Utilisateur) => ({ id: u.id, type: u.type, pseudo: u.pseudo, nom: u.nom_affiche, avatar: u.avatar, apparence: lireApparence(u.apparence) });

// ---------- Authentification ----------

app.get('/api/moi', async (req, res) => {
  const u = await db.utilisateurDeSession(req.cookies[COOKIE]);
  res.json({ utilisateur: u ? publicUtilisateur(u) : null, discordDispo: !!config.discord, stats: u ? await db.statistiques(u.id) : null, roles: ROLES });
});
app.get('/api/sante', (_req, res) => res.json({ ok: true }));

const PSEUDO_OK = /^[\p{L}\p{N} _.\-']{2,20}$/u;
app.post('/api/invite', async (req, res) => {
  if (!limite('inv:' + ipDe(req), 30, 60_000)) return res.status(429).json({ erreur: 'Trop de tentatives, réessaie dans une minute.' });
  const pseudo = String(req.body?.pseudo || '').replace(/\s+/g, ' ').trim();
  if (!PSEUDO_OK.test(pseudo)) return res.status(400).json({ erreur: 'Choisis un pseudo de 2 à 20 caractères (lettres, chiffres, espaces, - _ .).' });
  if (pseudoInterdit(pseudo)) return res.status(400).json({ erreur: 'Ce pseudo n\'est pas autorisé. Choisis-en un autre.' });
  // Apparence choisie avant de créer le compte invité (garde-robe ouverte depuis l'accueil)
  let apparence: string | null = null;
  if (req.body?.apparence) { try { apparence = JSON.stringify(validerApparence(req.body.apparence, {})); } catch { apparence = null; } }
  const u = await db.creerInvite(pseudo, apparence);
  res.cookie(COOKIE, await db.creerSession(u.id), optionsCookie()).json({ utilisateur: publicUtilisateur(u) });
});

app.post('/api/deconnexion', async (req, res) => {
  if (req.cookies[COOKIE]) await db.supprimerSession(req.cookies[COOKIE]);
  res.clearCookie(COOKIE, { path: '/' }).json({ ok: true });
});

const etatsOAuth = new Map<string, { suite: string; expire: number }>();
const suiteSure = (s: unknown) => { const v = String(s || '/'); return /^\/[A-Za-z0-9/_\-?=&]*$/.test(v) && !v.startsWith('//') ? v : '/'; };
const urlRetourDiscord = () => `${config.urlPublique}/auth/discord/retour`;

app.get('/auth/discord', (req, res) => {
  if (!config.discord) return res.redirect('/?erreur=discord-non-configure');
  if (!limite('dc:' + ipDe(req), 15, 60_000)) return res.status(429).send('Trop de tentatives.');
  const etat = randomBytes(18).toString('base64url');
  etatsOAuth.set(etat, { suite: suiteSure(req.query.suite), expire: Date.now() + 10 * 60_000 });
  res.cookie('lm_etat', etat, { ...optionsCookie(), maxAge: 10 * 60_000 });
  const p = new URLSearchParams({ client_id: config.discord.id, response_type: 'code', redirect_uri: urlRetourDiscord(), scope: 'identify', state: etat, prompt: 'none' });
  res.redirect('https://discord.com/oauth2/authorize?' + p);
});

app.get('/auth/discord/retour', async (req, res) => {
  const etat = String(req.query.state || '');
  const info = etatsOAuth.get(etat);
  etatsOAuth.delete(etat);
  if (!config.discord || !info || info.expire < Date.now() || req.cookies.lm_etat !== etat || !req.query.code) return res.redirect('/?erreur=discord');
  try {
    const t = await fetch('https://discord.com/api/oauth2/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: String(req.query.code), redirect_uri: urlRetourDiscord(), client_id: config.discord.id, client_secret: config.discord.secret }),
    });
    if (!t.ok) throw new Error('jeton ' + t.status);
    const { access_token } = await t.json() as { access_token: string };
    const r = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${access_token}` } });
    if (!r.ok) throw new Error('profil ' + r.status);
    const d = await r.json() as { id: string; username: string; global_name: string | null; avatar: string | null };
    const avatar = d.avatar ? `https://cdn.discordapp.com/avatars/${d.id}/${d.avatar}.png?size=128` : `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(d.id) >> 22n) % 6n)}.png`;
    let nomDiscord = (d.global_name || d.username).slice(0, 32);
    if (pseudoInterdit(nomDiscord)) nomDiscord = 'Villageois ' + String(d.id).slice(-4);
    const u = await db.upsertDiscord({ discord_id: d.id, pseudo: d.username, nom_affiche: nomDiscord, avatar });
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
  res.json({ utilisateur: publicUtilisateur((await db.utilisateur(u.id))!) });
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

app.get('/api/parties', (_req, res) => {
  const liste = [...parties.values()].filter(p => p.reglages.publique && p.joueurs.some(j => j.connecte)).map(p => p.resumeLobby());
  const enLigne = new Set([...io.sockets.sockets.values()].map(s => s.data.u?.id).filter(Boolean)).size;
  res.json({ parties: liste, enLigne, enCours: [...parties.values()].filter(p => !['lobby', 'fin'].includes(p.phase)).length });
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
app.get('/api/classement', async (_req, res) => res.json({ classement: (await db.classement(30)).map(l => ({ ...l, apparence: lireApparence(l.apparence) })) }));

// ---------- Fichiers ----------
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
for (const r of ['/', '/join/:lien', '/partie/:code', '/obs/:code', '/prive/:code', '/classement', '/profil']) app.get(r, page);

// ---------- Temps réel ----------

const serveur = createServer(app);
const io = new Server(serveur, { cors: { origin: false }, maxHttpBufferSize: 64_000, pingInterval: 10_000, pingTimeout: 15_000 });

const lireCookie = (h = '', nom: string) => h.split(';').map(s => s.trim()).find(s => s.startsWith(nom + '='))?.slice(nom.length + 1);
io.use(async (socket, next) => {
  try {
    const u = await db.utilisateurDeSession(decodeURIComponent(lireCookie(socket.handshake.headers.cookie, COOKIE) || ''));
    socket.data.u = u ? publicUtilisateur(u) : null;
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
    db.enregistrerPartie(p.code, p.vainqueur!, p.joueurs.map(j => ({
        utilisateur_id: j.id, role: j.role!, camp: ROLES[j.role!].camp, gagne: p.gagne(j), survivant: j.vivant,
      }))).catch(e => console.error('[stats]', e));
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

const membreDe = (u: ReturnType<typeof publicUtilisateur>): Membre => ({ id: u.id, nom: u.nom, avatar: u.avatar, invite: u.type === 'invite', apparence: u.apparence });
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
  const u = socket.data.u as ReturnType<typeof publicUtilisateur> | null;

  // Overlay OBS : accès avec la clé secrète de la partie, vue publique uniquement.
  sur(socket, 'obs', ({ code, cle }) => {
    const p = parties.get(String(code).toUpperCase());
    if (!p || p.cleObs !== cle) throw new ErreurJeu('Lien OBS invalide.');
    socket.join('obs:' + p.code);
    socket.emit('etat-public', p.vuePublique());
  });

  if (!u) return; // le reste exige d'être connecté (invité ou Discord)
  socket.join('u:' + u.id);

  const partieCourante = () => { const c = socket.data.code as string | undefined; return c ? parties.get(c) : undefined; };
  const exigerPartie = () => { const p = partieCourante(); if (!p) throw new ErreurJeu("Tu n'es dans aucune partie."); return p; };

  sur(socket, 'creer', ({ reglages }) => {
    if (!limite('creer:' + u.id, 6, 60_000)) throw new ErreurJeu('Tu crées beaucoup de parties, patiente un peu.');
    const p = creerPartie(membreDe(u), { ...(reglages || {}), nom: reglages?.nom || `Partie de ${u.nom}` });
    return { code: p.code };
  });

  sur(socket, 'rejoindre', ({ code, motDePasse, prive }) => {
    const p = parties.get(String(code || '').toUpperCase());
    if (!p) throw new ErreurJeu("Cette partie n'existe plus.");
    const ancienne = partieCourante();
    if (ancienne && ancienne !== p) socket.leave('p:' + ancienne.code);
    const statut = p.entrer(membreDe(u), String(motDePasse || ''));
    socket.data.code = p.code;
    socket.data.prive = !!prive;
    socket.join('p:' + p.code);
    diffuser(p);
    return { statut, code: p.code };
  });

  sur(socket, 'quitter', () => {
    const p = partieCourante(); if (!p) return;
    socket.leave('p:' + p.code); socket.data.code = undefined;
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
    for (const id of p.membresVocaux()) if (id !== u.id && p.voix(id).ecouter.includes(canal)) io.to('u:' + id).emit('voix:parle', { id: u.id, actif: !!actif });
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
}

// Ménage : parties vides supprimées tout de suite, parties abandonnées après 30 minutes.
const vuesLe = new Map<string, number>();
function supprimerPartie(code: string) {
  const p = parties.get(code); if (!p) return;
  p.detruire(); parties.delete(code); voixMembres.delete(code); vuesLe.delete(code);

}
setInterval(() => {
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
  console.log(`  Connexion Discord : ${config.discord ? 'activée (redirection : ' + urlRetourDiscord() + ')' : 'non configurée (mode invité uniquement)'}\n`);
});

export { app, serveur, parties };
