// Limites par adresse IP : un faux en-tête X-Forwarded-For ou CF-Connecting-IP ne doit pas permettre de les contourner.
// On lance le vrai serveur deux fois : en accès direct (sans proxy), puis derrière un petit proxy qui se comporte
// comme celui de Render (il ajoute l'adresse de son client à la fin de X-Forwarded-For sans rien effacer).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, ChildProcess } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { AddressInfo } from 'node:net';
import { io } from 'socket.io-client';

const enfants: ChildProcess[] = [];
const serveursHttp: http.Server[] = [];
after(() => { for (const e of enfants) e.kill(); for (const s of serveursHttp) s.close(); });
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

async function lancerServeur(env: Record<string, string>) {
  const port = 4100 + Math.floor(Math.random() * 800);
  const base = `http://localhost:${port}`;
  const propre = { ...process.env }; delete propre.TRUST_PROXY; delete propre.TRUST_CF; delete propre.RENDER;
  const e = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    env: { ...propre, PORT: String(port), DATA_DIR: mkdtempSync(path.join(tmpdir(), 'lameute-ip-')), PUBLIC_URL: base, ...env }, stdio: 'ignore',
  });
  enfants.push(e);
  for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/api/sante')).ok) return { base, port }; } catch {} await pause(150); }
  throw new Error('serveur non démarré');
}

/** Proxy façon Render : garde le X-Forwarded-For du client et y ajoute l'adresse « réelle » du client. Pour simuler
 *  plusieurs vrais clients depuis la même machine, l'adresse réelle est lue dans x-test-vraie-ip (retiré avant l'envoi). */
async function lancerProxy(portCible: number) {
  const s = http.createServer((req, res) => {
    const vraie = String(req.headers['x-test-vraie-ip'] || '203.0.113.7');
    const entetes = { ...req.headers }; delete entetes['x-test-vraie-ip'];
    entetes['x-forwarded-for'] = entetes['x-forwarded-for'] ? `${entetes['x-forwarded-for']}, ${vraie}` : vraie;
    const r = http.request({ host: '127.0.0.1', port: portCible, method: req.method, path: req.url, headers: entetes }, (rr) => { res.writeHead(rr.statusCode!, rr.headers); rr.pipe(res); });
    r.on('error', () => res.destroy());
    req.pipe(r);
  });
  serveursHttp.push(s);
  await new Promise<void>(ok => s.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
}

let n = 0;
const fausses = () => { n++; return { 'x-forwarded-for': `10.${n % 250}.${n >> 8}.1, 198.51.100.${n % 250}`, 'cf-connecting-ip': `192.0.2.${n % 250}`, 'x-real-ip': `198.18.0.${n % 250}` }; };
async function invite(base: string, entetes: Record<string, string> = {}) {
  const r = await fetch(base + '/api/invite', { method: 'POST', headers: { 'Content-Type': 'application/json', ...entetes }, body: JSON.stringify({ pseudo: 'Testeur' }) });
  return { status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
}

async function creerParties(base: string, cookies: string[], parCompte: number, entetes: () => Record<string, string>, transports: ('websocket' | 'polling')[]) {
  let ok = 0, refus = 0;
  for (const cookie of cookies) {
    // Chaque connexion arrive avec ses propres faux en-têtes
    const s = io(base, { extraHeaders: { cookie, ...entetes() }, transports, reconnection: false });
    await new Promise((r, ko) => { s.on('connect', r); s.on('connect_error', ko); });
    for (let i = 0; i < parCompte; i++) {
      const r = await s.timeout(5000).emitWithAck('creer', { reglages: {} }) as { ok: boolean };
      r.ok ? ok++ : refus++;
    }
    s.close();
  }
  return { ok, refus };
}

test('sans proxy : X-Forwarded-For et CF-Connecting-IP falsifiés sont ignorés (HTTP et Socket.IO)', async () => {
  const { base } = await lancerServeur({});
  // Socket.IO : 20 parties par minute et par adresse, même avec des en-têtes différents à chaque connexion
  const cookies: string[] = [];
  for (let i = 0; i < 4; i++) { const r = await invite(base, fausses()); assert.equal(r.status, 200); cookies.push(r.cookie); }
  const sock = await creerParties(base, cookies, 6, fausses, ['websocket']);
  assert.deepEqual(sock, { ok: 20, refus: 4 }, 'la limite de création de parties par IP doit tenir malgré les faux en-têtes');
  // HTTP : 30 invités par minute et par adresse (4 déjà créés)
  for (let i = 4; i < 30; i++) assert.equal((await invite(base, fausses())).status, 200, `invité n°${i + 1}`);
  for (let i = 0; i < 3; i++) assert.equal((await invite(base, fausses())).status, 429, 'un faux en-tête ne doit pas contourner la limite');
});

test('derrière un proxy (Render, TRUST_PROXY par défaut = 1) : seule l\'adresse ajoutée par le proxy compte', async () => {
  const { port } = await lancerServeur({ RENDER: 'true', TRUST_CF: '0' });
  const base = await lancerProxy(port);
  const attaquant = { 'x-test-vraie-ip': '203.0.113.7' };
  const cookies: string[] = [];
  for (let i = 0; i < 4; i++) { const r = await invite(base, { ...attaquant, ...fausses() }); assert.equal(r.status, 200); cookies.push(r.cookie); }
  const sock = await creerParties(base, cookies, 6, () => ({ ...attaquant, ...fausses() }), ['polling']);
  assert.deepEqual(sock, { ok: 20, refus: 4 });
  for (let i = 4; i < 30; i++) assert.equal((await invite(base, { ...attaquant, ...fausses() })).status, 200);
  assert.equal((await invite(base, { ...attaquant, ...fausses() })).status, 429, 'faux X-Forwarded-For devant le proxy : limite toujours appliquée');
  assert.equal((await invite(base, attaquant)).status, 429);
  // Un autre vrai client, derrière le même proxy, n'est pas bloqué par l'attaquant
  assert.equal((await invite(base, { 'x-test-vraie-ip': '203.0.113.8' })).status, 200, 'un autre joueur doit pouvoir entrer');
  assert.equal((await invite(base, { 'x-test-vraie-ip': '2001:db8:1:2::5' })).status, 200);
});

test('TRUST_CF=1 (tunnel Cloudflare) : CF-Connecting-IP est cru seulement s\'il vient du tunnel local', async () => {
  const { base } = await lancerServeur({ TRUST_CF: '1' });
  // Le tunnel (cloudflared) se connecte depuis la machine elle-même : chaque vraie adresse a sa propre limite
  for (let i = 0; i < 30; i++) assert.equal((await invite(base, { 'cf-connecting-ip': '198.51.100.20' })).status, 200);
  assert.equal((await invite(base, { 'cf-connecting-ip': '198.51.100.20' })).status, 429);
  assert.equal((await invite(base, { 'cf-connecting-ip': '198.51.100.21' })).status, 200);
});
