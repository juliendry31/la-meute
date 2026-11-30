// Test de bout en bout : vrai serveur, 6 clients connectés en invité par lien d'invitation,
// une partie complète, et vérification qu'aucun secret ne fuit dans le trafic WebSocket.
// Lancer : npm run test:e2e
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';

const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://localhost:${PORT}`;
const dossier = mkdtempSync(path.join(tmpdir(), 'lameute-'));
const serveur = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], { env: { ...process.env, PORT: String(PORT), DATA_DIR: dossier, PUBLIC_URL: BASE }, stdio: ['ignore', 'pipe', 'pipe'] });
serveur.stderr.on('data', d => { const s = String(d); if (!s.includes('ExperimentalWarning') && !s.includes('trace-warnings')) process.stderr.write(s); });

const pause = (ms) => new Promise(r => setTimeout(r, ms));
async function attendreQue(f, ms = 60_000, quoi = '') {
  const t = Date.now();
  while (Date.now() - t < ms) { if (f()) return; await pause(100); }
  throw new Error('Délai dépassé : ' + quoi);
}
const etape = (t) => console.log('  •', t);

async function client(pseudo) {
  const r = await fetch(BASE + '/api/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pseudo }) });
  assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const { utilisateur } = await r.json();
  const s = io(BASE, { extraHeaders: { cookie }, transports: ['websocket'] });
  const c = { pseudo, id: utilisateur.id, s, vues: [], vue: null, signaux: [], cookie };
  s.on('etat', v => { c.vue = v; c.vues.push(v); });
  s.on('voix:signal', m => c.signaux.push(m));
  await new Promise(r => s.on('connect', r));
  c.emit = (e, d = {}) => new Promise(r => s.emit(e, d, r));
  return c;
}

let echec = false;
try {
  await attendreQue(() => false, 0).catch(() => {});
  for (let i = 0; i < 60; i++) { try { await fetch(BASE + '/api/moi'); break; } catch { await pause(200); } }
  console.log('La Meute — test de bout en bout');

  const clients = [];
  for (const n of ['Hôte', 'Ambre', 'Basile', 'Céleste', 'Dorian', 'Elise']) clients.push(await client(n));
  const [hote, ...autres] = clients;
  etape('6 invités connectés');

  const cr = await hote.emit('creer', { reglages: { nom: 'Test', dureeEtapeNuit: 6, dureeDebat: 10, dureeVote: 10, vocal: true, maire: false } });
  assert.ok(cr.ok, cr.erreur);
  await hote.emit('rejoindre', { code: cr.code });
  await attendreQue(() => hote.vue?.partie.lien, 5000, 'vue hôte');
  const lien = hote.vue.partie.lien;
  const inv = await (await fetch(`${BASE}/api/invitation/${lien}`)).json();
  assert.equal(inv.code, cr.code);
  for (const c of autres) { const r = await c.emit('rejoindre', { code: inv.code }); assert.equal(r.statut, 'joueur'); }
  await attendreQue(() => hote.vue.partie.joueurs.length === 6, 5000, '6 joueurs');
  etape("tout le monde a rejoint par le lien d'invitation");
  assert.equal(autres[0].vue.partie.lien, undefined, 'le lien privé ne doit être envoyé qu\'à l\'hôte');
  assert.equal(autres[0].vue.partie.cleObs, undefined, 'la clé OBS ne doit être envoyée qu\'à l\'hôte');

  // Overlay OBS anonyme
  const obs = io(BASE, { transports: ['websocket'] }); const publiques = [];
  obs.on('etat-public', v => publiques.push(v));
  await new Promise(r => obs.on('connect', r));
  const ro = await new Promise(r => obs.emit('obs', { code: cr.code, cle: hote.vue.partie.cleObs }, r));
  assert.ok(ro.ok);
  const mauvais = await new Promise(r => obs.emit('obs', { code: cr.code, cle: 'faux' }, r));
  assert.equal(mauvais.ok, false);
  etape('overlay OBS connecté (et refusé avec une mauvaise clé)');

  for (const c of clients) assert.ok((await c.emit('voix:rejoindre')).ok);

  const tropTot = await hote.emit('hote', { action: 'lancer' });
  assert.equal(tropTot.ok, false, 'on ne lance pas tant que tout le monde n\'est pas prêt');
  for (const c of autres) assert.ok((await c.emit('pret')).ok);
  etape('tous les joueurs sont prêts (le chef n\'a pas besoin de l\'être)');
  assert.ok((await hote.emit('hote', { action: 'lancer' })).ok);
  await attendreQue(() => hote.vue.partie.phase === 'nuit', 15_000, 'nuit');
  const role = (c) => c.vue.moi.role;
  const par = (r) => clients.filter(c => role(c) === r);
  etape('rôles distribués : ' + clients.map(c => `${c.pseudo}=${role(c)}`).join(', '));
  const loup = par('loup')[0], voyante = par('voyante')[0], sorciere = par('sorciere')[0];
  const villageois = par('villageois');

  if (voyante) {
    await attendreQue(() => voyante.vue.partie.etape === 'voyante', 5000, 'étape voyante');
    assert.ok((await voyante.emit('agir', { type: 'voir', cible: loup.id })).ok);
    await attendreQue(() => voyante.vue.partie.secrets.length === 1, 3000, 'vision');
    assert.match(voyante.vue.partie.secrets[0].texte, /Loup-Garou/);
  }
  await attendreQue(() => loup.vue.partie.etape === 'loups', 10_000, 'étape loups');
  // Vocal : un villageois ne doit pas pouvoir joindre le loup pendant la nuit.
  const v1 = villageois[0];
  await v1.emit('voix:signal', { a: loup.id, data: { test: 'nuit' } });
  await pause(300);
  assert.equal(loup.signaux.filter(m => m.data.test === 'nuit').length, 0, 'signal vocal relayé la nuit !');
  etape('vocal : le serveur bloque la signalisation village → loup pendant la nuit');
  const victime = villageois[1];
  assert.ok((await loup.emit('agir', { type: 'mordre', cible: victime.id })).ok);
  const triche = await v1.emit('agir', { type: 'mordre', cible: hote.id });
  assert.equal(triche.ok, false, 'un villageois a pu agir comme un loup');
  if (sorciere) {
    await attendreQue(() => sorciere.vue.partie.etape === 'sorciere', 10_000, 'étape sorcière');
    assert.equal(sorciere.vue.partie.action.victime, victime.id);
    assert.ok((await sorciere.emit('agir', { type: 'passer' })).ok);
  }
  await attendreQue(() => hote.vue.partie.phase === 'debat', 20_000, 'débat');
  assert.equal(victime.vue.moi.vivant, false);
  etape(`${victime.pseudo} a été dévoré·e cette nuit`);
  await v1.emit('voix:signal', { a: loup.id, data: { test: 'jour' } });
  await attendreQue(() => loup.signaux.some(m => m.data.test === 'jour'), 3000, 'signal de jour');
  etape('vocal : le jour, la signalisation passe');

  await attendreQue(() => hote.vue.partie.phase === 'vote', 15_000, 'vote');
  for (const c of clients) if (c.vue.moi.vivant && c !== loup) assert.ok((await c.emit('agir', { type: 'voter', cible: loup.id })).ok);
  assert.equal((await victime.emit('agir', { type: 'voter', cible: loup.id })).ok, false, 'un mort a pu voter');
  await attendreQue(() => hote.vue.partie.phase === 'fin', 20_000, 'fin');
  assert.equal(hote.vue.partie.vainqueur, 'village');
  etape('le village a gagné');

  // Aucune fuite : avant la fin, aucun client ne reçoit le rôle d'un vivant qu'il n'a pas le droit de connaître.
  let verifs = 0;
  for (const c of clients) for (const v of c.vues) {
    if (v.partie.phase === 'fin') continue;
    const moi = v.partie.joueurs.find(j => j.id === c.id);
    for (const j of v.partie.joueurs) {
      if (!j.role || j.id === c.id || !j.vivant) continue;
      const permis = (v.moi.role === 'loup' && j.role === 'loup') || (moi && !moi.vivant);
      assert.ok(permis, `${c.pseudo} a reçu le rôle de ${j.nom} (${j.role})`);
      verifs++;
    }
    if (v.moi.role !== 'voyante') assert.equal(v.partie.secrets.length, 0);
    if (v.moi.role !== 'sorciere') assert.ok(!v.partie.action || v.partie.action.victime === undefined);
  }
  for (const v of publiques) if (v.phase !== 'fin') for (const j of v.joueurs) assert.ok(!j.role || !j.vivant, 'rôle d\'un vivant dans la vue OBS');
  etape(`aucun secret n'a fuité (${clients.reduce((s, c) => s + c.vues.length, 0)} états et ${publiques.length} vues OBS vérifiés)`);

  const st = await (await fetch(BASE + '/api/moi', { headers: { cookie: loup.cookie } })).json();
  assert.equal(st.stats.parties, 1); assert.equal(st.stats.victoires, 0);
  etape('statistiques enregistrées en base');

  assert.ok((await hote.emit('hote', { action: 'rejouer' })).ok);
  await attendreQue(() => hote.vue.partie.phase === 'lobby' && hote.vue.partie.joueurs.length === 6, 5000, 'rejouer');
  etape('« Rejouer avec les mêmes » ramène tout le monde au salon');

  for (const c of clients) c.s.close(); obs.close();
  console.log('\nTout est bon.');
} catch (e) {
  echec = true; console.error('\nÉCHEC :', e.message);
} finally {
  serveur.kill();
  process.exit(echec ? 1 : 0);
}
