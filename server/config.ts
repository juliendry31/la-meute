// Lecture de la configuration (.env à la racine + variables d'environnement).
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

const fichier = path.join(process.cwd(), '.env');
if (existsSync(fichier)) {
  for (const ligne of readFileSync(fichier, 'utf8').split(/\r?\n/)) {
    const m = ligne.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const e = process.env;
export const config = {
  port: Number(e.PORT || 3000),
  urlPublique: (e.PUBLIC_URL || e.RENDER_EXTERNAL_URL || `http://localhost:${e.PORT || 3000}`).replace(/\/$/, ''),
  // La clé secrète est facultative : sans elle, la connexion passe par le flux implicite (identifiant public seulement)
  discord: e.DISCORD_CLIENT_ID ? { id: e.DISCORD_CLIENT_ID, secret: e.DISCORD_CLIENT_SECRET || '' } : null,
  google: e.GOOGLE_CLIENT_ID ? { id: e.GOOGLE_CLIENT_ID, secret: e.GOOGLE_CLIENT_SECRET || '' } : null,
  // Serveurs ICE pour le vocal. Le STUN public suffit pour la plupart des connexions ;
  // un serveur TURN (gratuit chez Cloudflare ou Metered) aide les réseaux les plus fermés.
  ice: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
    ...(e.TURN_URL ? [{ urls: e.TURN_URL.split(',').map(s => s.trim()), username: e.TURN_USERNAME, credential: e.TURN_CREDENTIAL }] : []),
  ],
};
export const securise = () => config.urlPublique.startsWith('https://');
