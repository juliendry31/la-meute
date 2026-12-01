// Lance tout en une commande : dépendances, serveur de jeu et tunnel Cloudflare.
// À la fin, affiche (et copie) le lien public à partager.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, copyFileSync, mkdirSync, writeFileSync, chmodSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(racine);
const WIN = process.platform === 'win32';
const c = { or: '\x1b[33m', vert: '\x1b[32m', rouge: '\x1b[31m', gras: '\x1b[1m', gris: '\x1b[90m', fin: '\x1b[0m' };
const dire = (t) => console.log(`${c.or}▸${c.fin} ${t}`);
const erreur = (t) => { console.error(`\n${c.rouge}✖ ${t}${c.fin}\n`); process.exit(1); };

// 1. Node.js
const [maj, min] = process.versions.node.split('.').map(Number);
if (maj < 22 || (maj === 22 && min < 5)) erreur(`Node.js ${process.versions.node} est trop ancien. Installe la version LTS (22 ou plus) depuis https://nodejs.org puis relance.`);

// 2. Configuration
if (!existsSync('.env')) { copyFileSync('.env.exemple', '.env'); dire('Fichier .env créé (tu pourras y ajouter Discord plus tard).'); }
const env = {};
for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
const PORT = Number(env.PORT || 3000);

// 3. Dépendances
if (!existsSync('node_modules/socket.io') || !existsSync('node_modules/tsx')) {
  dire('Installation des dépendances (une seule fois, environ 1 minute)…');
  const r = spawnSync(WIN ? 'npm.cmd' : 'npm', ['install', '--omit=dev', '--no-audit', '--no-fund'], { stdio: 'inherit', shell: WIN });
  if (r.status !== 0) erreur("L'installation des dépendances a échoué. Vérifie ta connexion Internet.");
}

// 4. cloudflared
async function cloudflared() {
  const essai = spawnSync('cloudflared', ['--version'], { shell: WIN });
  if (essai.status === 0) return 'cloudflared';
  const dossier = path.join(racine, 'outils'); mkdirSync(dossier, { recursive: true });
  const bin = path.join(dossier, WIN ? 'cloudflared.exe' : 'cloudflared');
  if (existsSync(bin)) return bin;
  const arch = os.arch() === 'arm64' ? 'arm64' : os.arch() === 'arm' ? 'arm' : 'amd64';
  const fichiers = { win32: `cloudflared-windows-${arch === 'arm64' ? 'amd64' : arch}.exe`, linux: `cloudflared-linux-${arch}`, darwin: `cloudflared-darwin-${arch === 'arm64' ? 'arm64' : 'amd64'}.tgz` };
  const nom = fichiers[process.platform]; if (!nom) erreur('Système non pris en charge pour le tunnel.');
  dire('Téléchargement de Cloudflare Tunnel (une seule fois)…');
  const r = await fetch(`https://github.com/cloudflare/cloudflared/releases/latest/download/${nom}`);
  if (!r.ok) erreur(`Téléchargement de cloudflared impossible (${r.status}). Installe-le à la main : https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/`);
  const data = Buffer.from(await r.arrayBuffer());
  if (nom.endsWith('.tgz')) {
    const tgz = path.join(dossier, nom); writeFileSync(tgz, data);
    spawnSync('tar', ['-xzf', tgz, '-C', dossier]);
  } else writeFileSync(bin, data);
  if (!WIN) chmodSync(bin, 0o755);
  return bin;
}

const enfants = [];
const arreter = () => { for (const p of enfants) try { p.kill(); } catch {} process.exit(0); };
process.on('SIGINT', arreter); process.on('SIGTERM', arreter);

// 5. Tunnel : soit un tunnel nommé (adresse fixe, TUNNEL_TOKEN), soit un tunnel rapide gratuit (adresse *.trycloudflare.com).
async function ouvrirTunnel(bin) {
  if (env.TUNNEL_TOKEN) {
    if (!env.PUBLIC_URL) erreur('Avec TUNNEL_TOKEN, renseigne aussi PUBLIC_URL (ton adresse fixe) dans .env.');
    const t = spawn(bin, ['tunnel', '--no-autoupdate', 'run', '--token', env.TUNNEL_TOKEN], { stdio: ['ignore', 'ignore', 'pipe'] });
    enfants.push(t);
    return env.PUBLIC_URL.replace(/\/$/, '');
  }
  dire('Ouverture du tunnel Cloudflare…');
  return new Promise((ok, ko) => {
    const t = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    enfants.push(t);
    let tampon = '';
    const lire = (d) => { tampon += d; const m = tampon.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/); if (m) ok(m[0]); };
    t.stdout.on('data', lire); t.stderr.on('data', lire);
    t.on('exit', (code) => ko(new Error('Le tunnel s\'est arrêté (code ' + code + ').\n' + tampon.slice(-800))));
    setTimeout(() => ko(new Error("Le tunnel n'a pas répondu en 60 secondes. Vérifie ta connexion Internet ou ton pare-feu.")), 60_000);
  });
}

function lancerServeur(url) {
  const s = spawn(process.execPath, ['--no-warnings', '--import', 'tsx', 'server/index.ts'], { stdio: 'inherit', env: { TRUST_CF: '1', ...process.env, PUBLIC_URL: url, PORT: String(PORT) } }); // tunnel Cloudflare : vraie IP dans CF-Connecting-IP
  enfants.push(s);
  s.on('exit', (code) => {
    if (code === 0 || code === null) return;
    console.error(`${c.rouge}Le serveur s'est arrêté (code ${code}). Redémarrage dans 2 secondes…${c.fin}`);
    setTimeout(() => lancerServeur(url), 2000);
  });
}

function copier(t) {
  try {
    if (WIN) spawnSync('clip', { input: t, shell: true });
    else if (process.platform === 'darwin') spawnSync('pbcopy', { input: t });
    else spawnSync('xclip', ['-selection', 'clipboard'], { input: t });
  } catch {}
}
function ouvrir(u) {
  try {
    if (WIN) spawn('cmd', ['/c', 'start', '', u], { detached: true, stdio: 'ignore' });
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [u], { detached: true, stdio: 'ignore' });
  } catch {}
}

try {
  const bin = await cloudflared();
  const url = await ouvrirTunnel(bin);
  lancerServeur(url);
  // Attendre que le jeu réponde à travers le tunnel.
  for (let i = 0; i < 40; i++) { try { const r = await fetch(url + '/api/moi'); if (r.ok) break; } catch {} await new Promise(r => setTimeout(r, 1500)); }
  copier(url);
  const ligne = '═'.repeat(Math.max(48, url.length + 6));
  console.log(`\n${c.vert}${ligne}${c.fin}\n  ${c.gras}La Meute est en ligne !${c.fin}\n\n  ${c.gras}${url}${c.fin}\n\n  ${c.gris}(lien copié — envoie-le à tes amis ou crée une partie et partage son lien d'invitation)${c.fin}\n${c.vert}${ligne}${c.fin}\n`);
  if (env.DISCORD_CLIENT_ID && !env.TUNNEL_TOKEN) {
    console.log(`${c.or}Discord :${c.fin} l'adresse change à chaque lancement avec le tunnel gratuit.\n  Dans le portail développeur Discord > OAuth2 > Redirects, mets :\n  ${c.gras}${url}/auth/discord/retour${c.fin}\n`);
  }
  console.log(`${c.gris}Laisse cette fenêtre ouverte pendant que vous jouez. Ctrl+C pour tout arrêter.${c.fin}\n`);
  ouvrir(url);
} catch (e) {
  for (const p of enfants) try { p.kill(); } catch {}
  erreur(e.message);
}
