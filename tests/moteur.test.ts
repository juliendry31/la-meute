import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Partie, DUREES_FIXES, Bus } from '../server/engine/game.ts';

const busVide = (): Bus & { annonces: string[]; fins: number } => {
  const b = { annonces: [] as string[], fins: 0, changement() {}, animation() {}, annonce(c: string) { b.annonces.push(c); }, fin() { b.fins++; } };
  return b;
};
const membre = (i: number) => ({ id: 'j' + i, nom: 'Joueur ' + i, avatar: null, invite: true });

function nouvellePartie(n: number, reglages = {}) {
  const bus = busVide();
  const p = new Partie(membre(0), { dureeEtapeNuit: 10, dureeDebat: 20, dureeVote: 20, maire: false, ...reglages }, bus);
  for (let i = 1; i < n; i++) p.entrer(membre(i));
  return { p, bus };
}
const avec = (p: Partie, r: string) => p.joueurs.filter(j => j.role === r && j.vivant);
const tick = (s: number) => mock.timers.tick(s * 1000);

test('partie complète : le village gagne et aucun secret ne fuit', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const { p, bus } = nouvellePartie(6);
    for (const j of p.joueurs) if (j.id !== 'j0') p.basculerPret(j.id);
  p.lancer('j0');
    assert.equal(p.phase, 'distribution');
    const roles = p.joueurs.map(j => j.role).sort();
    assert.deepEqual(roles, ['loup', 'sorciere', 'villageois', 'villageois', 'villageois', 'voyante']);

    // Un villageois ne voit que son propre rôle.
    const villageois = avec(p, 'villageois')[0];
    const vue = p.vue(villageois.id);
    for (const j of vue.partie.joueurs) if (j.id !== villageois.id) assert.equal(j.role, undefined, 'rôle d\'un autre visible !');
    assert.equal(JSON.stringify(p.vuePublique()).includes('"role":"loup"'), false);

    tick(DUREES_FIXES.distribution);
    assert.equal(p.phase, 'nuit'); assert.equal(p.etape, 'voyante');
    // Vocal : la nuit, un villageois ne parle ni n'entend personne.
    assert.deepEqual(p.voix(villageois.id), { parler: null, ecouter: [] });

    const voyante = avec(p, 'voyante')[0]; const loup = avec(p, 'loup')[0];
    assert.throws(() => p.agir(loup.id, 'mordre', villageois.id), /pas ton tour/);
    p.agir(voyante.id, 'voir', loup.id);
    assert.match(p.vue(voyante.id).partie.secrets[0].texte, /Loup-Garou/);
    assert.equal(p.vue(villageois.id).partie.secrets.length, 0);
    tick(1.3);
    assert.equal(p.etape, 'loups');
    assert.deepEqual(p.voix(loup.id), { parler: 'loups', ecouter: ['loups'] });
    assert.throws(() => p.agir(loup.id, 'mordre', loup.id), /meute/);
    p.agir(loup.id, 'mordre', villageois.id);
    tick(1.3);
    assert.equal(p.etape, 'sorciere');
    const sorciere = avec(p, 'sorciere')[0];
    assert.equal(p.vue(sorciere.id).partie.action?.victime, villageois.id);
    assert.equal(p.vue(villageois.id).partie.action, null);
    p.agir(sorciere.id, 'passer');
    tick(1.3);
    assert.equal(p.phase, 'aube');
    assert.equal(p.joueur(villageois.id)!.vivant, false);
    // Un mort voit les rôles (réglage par défaut) et parle aux morts.
    assert.equal(p.vue(villageois.id).partie.joueurs.find(j => j.id === loup.id)!.role, 'loup');
    assert.equal(p.voix(villageois.id).parler, 'morts');

    tick(DUREES_FIXES.aube);
    assert.equal(p.phase, 'debat');
    assert.equal(p.voix(loup.id).parler, 'village');
    tick(20);
    assert.equal(p.phase, 'vote');
    assert.throws(() => p.agir(villageois.id, 'voter', loup.id), /morts ne votent/);
    for (const j of p.joueurs.filter(j => j.vivant && j.id !== loup.id)) p.agir(j.id, 'voter', loup.id);
    p.agir(loup.id, 'voter', voyante.id);
    tick(2.1);
    assert.equal(p.phase, 'verdict');
    tick(DUREES_FIXES.verdict);
    assert.equal(p.phase, 'fin'); assert.equal(p.vainqueur, 'village'); assert.equal(bus.fins, 1);
    // En fin de partie tout est révélé.
    assert.ok(p.vue(villageois.id).partie.joueurs.every(j => j.role));
  } finally { mock.timers.reset(); }
});

test('les loups gagnent quand ils égalent le village ; le chasseur tire en mourant', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const { p } = nouvellePartie(8, { compoAuto: false, composition: { loup: 2, chasseur: 1 } });
    for (const j of p.joueurs) if (j.id !== 'j0') p.basculerPret(j.id);
  p.lancer('j0');
    tick(DUREES_FIXES.distribution);
    assert.equal(p.etape, 'loups'); // pas de voyante : on passe directement aux loups
    const [l1, l2] = avec(p, 'loup'); const chasseur = avec(p, 'chasseur')[0];
    p.agir(l1.id, 'mordre', chasseur.id); p.agir(l2.id, 'mordre', chasseur.id);
    tick(1.3);
    assert.equal(p.phase, 'aube');
    tick(DUREES_FIXES.aube);
    assert.equal(p.phase, 'chasseur');
    assert.equal(p.vue(chasseur.id).partie.action?.type, 'tirer');
    const v1 = avec(p, 'villageois')[0];
    p.agir(chasseur.id, 'tirer', v1.id);
    assert.equal(p.joueur(v1.id)!.vivant, false);
    tick(2.6);
    assert.equal(p.phase, 'debat');
    // 2 loups contre 4 villageois : on élimine deux villageois par vote et morsure.
    tick(20);
    const v2 = avec(p, 'villageois')[0];
    for (const j of p.joueurs.filter(j => j.vivant && j.id !== v2.id)) p.agir(j.id, 'voter', v2.id);
    p.agir(v2.id, 'voter', l1.id);
    tick(2.1); tick(DUREES_FIXES.verdict);
    assert.equal(p.phase, 'nuit');
    const v3 = avec(p, 'villageois')[0];
    p.agir(l1.id, 'mordre', v3.id); p.agir(l2.id, 'mordre', v3.id);
    tick(1.3); tick(DUREES_FIXES.aube);
    assert.equal(p.vainqueur, 'loups');
  } finally { mock.timers.reset(); }
});

test('admission manuelle, file d\'attente, tirage au sort, bannissement, mot de passe', () => {
  const { p } = nouvellePartie(1, { maxJoueurs: 5, admission: 'manuelle', motDePasse: 'lune' });
  assert.throws(() => p.entrer(membre(1), 'faux'), /MOT_DE_PASSE/);
  for (let i = 1; i <= 7; i++) assert.equal(p.entrer(membre(i), 'lune'), 'attente');
  assert.throws(() => p.accepter('j1', 'j2'), /hôte/);
  p.accepter('j0', 'j1');
  assert.equal(p.tirerAuSort('j0', 10), 3); // il ne reste que 3 places
  assert.equal(p.joueurs.length, 5);
  assert.throws(() => p.accepter('j0', p.attente[0].id), /complète/);
  p.expulser('j0', 'j1', true);
  assert.throws(() => p.entrer(membre(1), 'lune'), /ne peux pas/);
  p.verrouiller('j0', true);
  assert.throws(() => p.entrer(membre(9), 'lune'), /fermées/);
  const ancien = p.lien; p.regenererLien('j0'); assert.notEqual(p.lien, ancien);
});

test('le vocal respecte le mute de l\'hôte et le réglage textuel', () => {
  const { p } = nouvellePartie(5);
  assert.equal(p.voix('j2').parler, 'village');
  p.muet('j0', 'j2', true);
  assert.equal(p.voix('j2').parler, null);
  p.majReglages('j0', { vocal: false });
  assert.deepEqual(p.voix('j1'), { parler: null, ecouter: [] });
});

test('salon : chacun a une place autour du feu et peut se déplacer (pas dans le feu)', () => {
  const { p } = nouvellePartie(5);
  const pos = () => Object.fromEntries(p.vue('j0').partie.joueurs.map(j => [j.id, j.pos]));
  const depart = pos();
  for (const q of Object.values(depart)) { assert.ok(q); assert.ok(Math.abs(Math.hypot(q!.x, q!.z) - 1) < 0.01); }
  assert.equal(new Set(Object.values(depart).map(q => q!.x + ',' + q!.z)).size, 5, 'places distinctes');
  p.bouger('j1', 0.5, 0.2);
  assert.deepEqual(pos().j1, { x: 0.5, z: 0.2 });
  assert.deepEqual(p.vuePublique().joueurs.find(j => j.id === 'j1')!.pos, { x: 0.5, z: 0.2 });
  p.bouger('j1', 0.01, 0); // dans le feu : repoussé au bord
  assert.ok(Math.abs(Math.hypot(pos().j1!.x, pos().j1!.z) - 0.3) < 0.01);
  p.bouger('j1', 0, 2); // trop loin : ramené sur la place
  assert.ok(Math.hypot(pos().j1!.x, pos().j1!.z) <= 1.081);
  assert.throws(() => p.bouger('j1', NaN, 0));
  assert.throws(() => p.bouger('j1', '0.5' as unknown as number, 0));
  assert.throws(() => p.bouger('inconnu', 0.5, 0.5));
  for (const j of p.joueurs) if (j.id !== 'j0') p.basculerPret(j.id);
  p.lancer('j0');
  assert.equal(p.vue('j0').partie.joueurs[0].pos, undefined, 'plus de positions libres une fois la partie lancée');
  assert.throws(() => p.bouger('j1', 0.5, 0.5));
  p.detruire();
});
