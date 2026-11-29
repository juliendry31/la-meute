// Test des comptes : inscription e-mail, connexion, déconnexion, mauvais mot de passe, pseudo interdit,
// transformation d'un invité en compte (il garde ses stats), profil et communauté.
// Lancer : npm run test:comptes   (démarre son propre serveur sur une base temporaire)
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';

const PORT = 3800 + Math.floor(Math.random() * 90);
const BASE = process.env.BASE || `http://localhost:${PORT}`;
const serveur = process.env.BASE ? null : spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR: mkdtempSync(path.join(tmpdir(), 'lameute-comptes-')), PUBLIC_URL: BASE }, stdio: ['ignore', 'ignore', 'inherit'],
});
const pause = (ms) => new Promise(r => setTimeout(r, ms));
const etape = (t) => console.log('  •', t);

async function appel(url, corps, cookie) {
  const r = await fetch(BASE + url, {
    method: corps === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: corps === undefined ? undefined : JSON.stringify(corps),
  });
  const c = r.headers.get('set-cookie')?.split(';')[0];
  return { status: r.status, json: await r.json().catch(() => ({})), cookie: c && !c.endsWith('=') ? c : cookie };
}

let echec = false;
try {
  for (let i = 0; i < 80; i++) { try { await fetch(BASE + '/api/sante'); break; } catch { await pause(200); } }
  console.log('La Meute — test des comptes');
  const email = `test${Date.now()}@exemple.fr`;

  let r = await appel('/api/inscription', { pseudo: 'H1tl3r', email, mdp: 'motdepasse123' });
  assert.equal(r.status, 400); assert.match(r.json.erreur, /pas autorisé/);
  r = await appel('/api/invite', { pseudo: 'b.i.t.e' });
  assert.equal(r.status, 400);
  etape('pseudo interdit refusé (inscription et invité) : « ' + r.json.erreur + ' »');

  r = await appel('/api/inscription', { pseudo: 'Ambre', email: 'pas-un-email', mdp: 'motdepasse123' });
  assert.equal(r.status, 400); etape('e-mail invalide : « ' + r.json.erreur + ' »');
  r = await appel('/api/inscription', { pseudo: 'Ambre', email, mdp: 'court' });
  assert.equal(r.status, 400); etape('mot de passe trop court : « ' + r.json.erreur + ' »');

  // Un invité crée un compte : même identifiant (il garde ses stats).
  const inv = await appel('/api/invite', { pseudo: 'Ambre' });
  assert.equal(inv.status, 200);
  r = await appel('/api/inscription', { pseudo: 'Ambre', email: email.toUpperCase(), mdp: 'motdepasse123' }, inv.cookie);
  assert.equal(r.status, 200, r.json.erreur);
  assert.equal(r.json.utilisateur.id, inv.json.utilisateur.id, "l'invité doit devenir le compte");
  assert.equal(r.json.utilisateur.fournisseur, 'email');
  etape("inscription : l'invité devient un compte e-mail (même identifiant)");

  r = await appel('/api/inscription', { pseudo: 'Autre', email, mdp: 'motdepasse123' });
  assert.equal(r.status, 409); etape('adresse déjà utilisée : « ' + r.json.erreur + ' »');

  const moi = await appel('/api/moi', undefined, r.cookie || inv.cookie);
  assert.equal(moi.json.utilisateur.nom, 'Ambre');

  const deco = await appel('/api/deconnexion', {}, inv.cookie);
  assert.equal(deco.status, 200);
  const apres = await appel('/api/moi', undefined, inv.cookie);
  assert.equal(apres.json.utilisateur, null);
  etape('déconnexion : la session ne marche plus');

  r = await appel('/api/connexion', { email, mdp: 'mauvais-mot' });
  assert.equal(r.status, 401); assert.equal(r.json.erreur, 'E-mail ou mot de passe incorrect.');
  r = await appel('/api/connexion', { email: 'inconnu@exemple.fr', mdp: 'motdepasse123' });
  assert.equal(r.status, 401); assert.equal(r.json.erreur, 'E-mail ou mot de passe incorrect.');
  etape('mauvais mot de passe et compte inconnu : même message');

  r = await appel('/api/connexion', { email, mdp: 'motdepasse123' });
  assert.equal(r.status, 200, r.json.erreur);
  assert.equal(r.json.utilisateur.id, inv.json.utilisateur.id);
  const cookie = r.cookie;
  etape('connexion e-mail réussie');

  r = await appel('/api/pseudo', { pseudo: 'Sale_N3gr0' }, cookie);
  assert.equal(r.status, 400);
  r = await appel('/api/pseudo', { pseudo: 'Ambre la Rousse' }, cookie);
  assert.equal(r.status, 200); assert.equal(r.json.utilisateur.nom, 'Ambre la Rousse');
  etape('changement de pseudo (filtré)');

  r = await appel('/api/profil/' + inv.json.utilisateur.id);
  assert.equal(r.status, 200);
  assert.equal(r.json.utilisateur.nom, 'Ambre la Rousse');
  assert.equal(r.json.utilisateur.email, undefined, "l'e-mail ne doit pas être public");
  assert.equal(r.json.stats.niveau, 1);
  assert.ok(r.json.succes.length >= 10);
  etape(`profil public : niveau ${r.json.stats.niveau}, ${r.json.succes.length} succès listés, e-mail non exposé`);

  r = await appel('/api/parties', undefined, cookie);
  assert.ok(r.json.enLigne >= 1, 'le compteur en ligne doit compter ce joueur');
  r = await appel('/api/communaute');
  assert.ok(r.json.enLigne.some(u => u.id === inv.json.utilisateur.id));
  etape(`en ligne : ${r.json.nbEnLigne} joueur(s)`);

  // Limitation des tentatives de connexion
  let bloque = false;
  for (let i = 0; i < 12; i++) { const x = await appel('/api/connexion', { email: 'force@exemple.fr', mdp: 'x' + i }); if (x.status === 429) { bloque = true; break; } }
  assert.ok(bloque); etape('trop de tentatives : bloqué (429)');

  console.log('\nTout est bon.');
} catch (e) {
  echec = true; console.error('\nÉCHEC :', e.message);
} finally {
  serveur?.kill();
  process.exit(echec ? 1 : 0);
}
