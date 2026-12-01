// Joueurs robots pour tests/reprise.py : un hôte et 4 invités créent une partie, attendent le joueur du navigateur,
// lancent, puis votent contre un villageois robot. Chaque changement d'état utile est écrit en JSON sur la sortie.
// Usage : node tests/reprise-bots.mjs <adresse> <cookie du joueur du navigateur>
import { io } from 'socket.io-client';

const [BASE, COOKIE_JOUEUR] = process.argv.slice(2);
const dire = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const pause = (ms) => new Promise(r => setTimeout(r, ms));

async function robot(pseudo) {
  const r = await fetch(BASE + '/api/invite', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pseudo }) });
  const cookie = r.headers.get('set-cookie').split(';')[0];
  const { utilisateur } = await r.json();
  const s = io(BASE, { extraHeaders: { cookie }, transports: ['websocket'] });
  const c = { id: utilisateur.id, s, vue: null };
  s.on('etat', v => { c.vue = v; });
  await new Promise(ok => s.on('connect', ok));
  c.emit = (e, d = {}) => s.timeout(8000).emitWithAck(e, d).catch(err => ({ ok: false, erreur: String(err) }));
  return c;
}
/** Le joueur du navigateur agit aussi par une 2e connexion de son compte (prêt, vote), fermée juste après. */
async function commeJoueur(code, evt, data) {
  const s = io(BASE, { extraHeaders: { cookie: COOKIE_JOUEUR }, transports: ['websocket'] });
  await new Promise(ok => s.on('connect', ok));
  await s.timeout(8000).emitWithAck('rejoindre', { code });
  const r = await s.timeout(8000).emitWithAck(evt, data);
  s.close();
  return r;
}

const robots = [];
for (const n of ['Hôte', 'Ambre', 'Basile', 'Céleste', 'Dorian']) robots.push(await robot(n));
const [hote] = robots;
const cr = await hote.emit('creer', { reglages: { nom: 'Reprise', dureeEtapeNuit: 8, dureeDebat: 10, dureeVote: 60, maire: false, vocal: false, publique: false } });
for (const b of robots) await b.emit('rejoindre', { code: cr.code });
dire({ evt: 'code', code: cr.code });

// Attendre le joueur du navigateur
while (!hote.vue || hote.vue.partie.joueurs.length < 6) await pause(100);
const idJoueur = hote.vue.partie.joueurs.find(j => !robots.some(b => b.id === j.id)).id;
for (const b of robots.slice(1)) await b.emit('pret');
console.error('pret joueur', JSON.stringify(await commeJoueur(cr.code, 'pret', {})));
const l = await hote.emit('hote', { action: 'lancer' });
dire({ evt: 'lance', ok: l.ok, erreur: l.erreur, joueur: idJoueur });

let dernier = '', voteFait = 0;
for (;;) {
  await pause(150);
  const p = hote.vue?.partie; if (!p) continue;
  const j = p.joueurs.find(x => x.id === idJoueur);
  const resume = { evt: 'etat', phase: p.phase, etape: p.etape, tour: p.tour, connecte: j?.connecte, vivant: j?.vivant,
    quitte: p.messages.some(m => m.systeme && /a quitté/.test(m.texte)) };
  const cle = JSON.stringify(resume);
  if (cle !== dernier) { dernier = cle; dire({ ...resume, t: Date.now() }); }
  if (p.phase === 'vote' && voteFait !== p.tour) {
    voteFait = p.tour;
    // Cible : un robot vivant qui n'est pas loup (la partie continue)
    const cible = robots.find(b => b !== hote && b.vue.partie.joueurs.find(x => x.id === b.id)?.vivant && !/loup/.test(b.vue.moi.role || ''));
    for (const b of robots) if (b !== cible && b.vue.moi.vivant) await b.emit('agir', { type: 'voter', cible: cible.id });
    const r = await commeJoueur(cr.code, 'agir', { type: 'voter', cible: cible.id });
    dire({ evt: 'vote', cible: cible.id, nom: p.joueurs.find(x => x.id === cible.id)?.nom, ok: r.ok, erreur: r.erreur });
  }
}
