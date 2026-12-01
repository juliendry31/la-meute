import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Partie, DUREES_FIXES, Bus } from '../server/engine/game.ts';

const busVide = (): Bus => ({ changement() {}, animation() {}, annonce() {}, fin() {} });
const membre = (i: number) => ({ id: 'j' + i, nom: 'Joueur ' + i, avatar: null, invite: true });
const avec = (p: Partie, r: string) => p.joueurs.filter(j => j.role === r && j.vivant);
const tick = (s: number) => mock.timers.tick(s * 1000);

test('récap de fin : le journal se remplit au fil de la partie et reste secret jusqu\'à la fin', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = new Partie(membre(0), { dureeEtapeNuit: 10, dureeDebat: 20, dureeVote: 20, maire: true, compoAuto: false,
      composition: { loup: 2, voyante: 1, sorciere: 1, salvateur: 1, chasseur: 1 } }, busVide());
    for (let i = 1; i < 8; i++) p.entrer(membre(i));
    for (const j of p.joueurs) if (j.id !== 'j0') p.basculerPret(j.id);
    p.lancer('j0');
    // Avant la fin, ni les joueurs ni la vue publique ne reçoivent le récap
    const aucunRecap = () => {
      for (const j of p.joueurs) {
        const v = p.vue(j.id);
        assert.equal(v.partie.recap, undefined, 'récap visible avant la fin !');
        assert.equal(JSON.stringify(v).includes('"recap"'), false);
        assert.equal(JSON.stringify(v).includes('"tours"'), false);
      }
      assert.equal(JSON.stringify(p.vuePublique()).includes('"tours"'), false);
      assert.equal(p.vue('inconnu').partie.recap, undefined);
    };
    aucunRecap();
    tick(DUREES_FIXES.distribution);

    const [l1, l2] = avec(p, 'loup');
    const voyante = avec(p, 'voyante')[0], sorciere = avec(p, 'sorciere')[0], salvateur = avec(p, 'salvateur')[0], chasseur = avec(p, 'chasseur')[0];
    const [v1, v2] = avec(p, 'villageois');

    // ---- Nuit 1 ----
    assert.equal(p.etape, 'salvateur');
    p.agir(salvateur.id, 'proteger', v1.id); tick(1.3);
    p.agir(voyante.id, 'voir', l1.id); tick(1.3);
    p.agir(l1.id, 'mordre', chasseur.id); p.agir(l2.id, 'mordre', chasseur.id); tick(1.3);
    p.agir(sorciere.id, 'passer'); tick(1.3);
    assert.equal(p.phase, 'aube');
    aucunRecap();
    const nuit1 = p.chronique[0];
    assert.equal(nuit1.moment, 'nuit'); assert.equal(nuit1.n, 1);
    assert.deepEqual(nuit1.faits.find(f => f.k === 'protege'), { k: 'protege', qui: salvateur.id, cible: v1.id });
    assert.deepEqual(nuit1.faits.find(f => f.k === 'voyante'), { k: 'voyante', qui: voyante.id, cible: l1.id, role: 'loup' });
    const meute = nuit1.faits.find(f => f.k === 'loups')!;
    assert.equal(meute.cible, chasseur.id); assert.equal(meute.votes!.length, 2);
    assert.deepEqual(nuit1.faits.at(-1), { k: 'mort', cible: chasseur.id, role: 'chasseur', cause: 'loups', qui: undefined });

    // ---- Jour 1 : le chasseur tire, élection du maire, vote ----
    tick(DUREES_FIXES.aube);
    assert.equal(p.phase, 'chasseur');
    p.agir(chasseur.id, 'tirer', v2.id); tick(2.6);
    assert.equal(p.phase, 'election');
    for (const j of p.joueurs.filter(j => j.vivant)) p.agir(j.id, 'elire', voyante.id);
    tick(1.6);
    assert.equal(p.phase, 'debat'); tick(20);
    assert.equal(p.phase, 'vote');
    for (const j of p.joueurs.filter(j => j.vivant && j.id !== l2.id && j.id !== l1.id)) p.agir(j.id, 'voter', l2.id);
    p.agir(l2.id, 'voter', v1.id);
    tick(20);
    assert.equal(p.phase, 'verdict');
    aucunRecap();
    const jour1 = p.chronique[1];
    assert.equal(jour1.moment, 'jour'); assert.equal(jour1.n, 1);
    assert.deepEqual(jour1.faits.map(f => f.k), ['mort', 'election', 'vote', 'mort']);
    assert.equal(jour1.faits[0].cause, 'chasseur'); assert.equal(jour1.faits[0].qui, chasseur.id);
    assert.equal(jour1.faits[1].cible, voyante.id);
    const vote = jour1.faits[2];
    assert.equal(vote.cible, l2.id); assert.equal(vote.egalite, false);
    assert.deepEqual(vote.absents, [l1.id]);
    assert.equal(vote.votes!.find(v => v.de === l2.id)!.pour, v1.id);
    assert.equal(vote.votes!.find(v => v.de === voyante.id)!.poids, 2, 'la voix du maire compte double');
    assert.equal(jour1.faits[3].cause, 'vote');

    // ---- Nuit 2 : la sorcière empoisonne le dernier loup ----
    tick(DUREES_FIXES.verdict);
    assert.equal(p.phase, 'nuit');
    p.agir(salvateur.id, 'proteger', sorciere.id); tick(1.3);
    p.agir(voyante.id, 'voir', v1.id); tick(1.3);
    p.agir(l1.id, 'mordre', voyante.id); tick(1.3);
    p.agir(sorciere.id, 'empoisonner', l1.id); tick(1.3);
    // aube() règle la fin immédiatement si personne ne doit tirer
    tick(DUREES_FIXES.aube);
    assert.equal(p.phase, 'fin'); assert.equal(p.vainqueur, 'village');

    const nuit2 = p.chronique[2];
    assert.equal(nuit2.moment, 'nuit'); assert.equal(nuit2.n, 2);
    assert.ok(nuit2.faits.some(f => f.k === 'poison' && f.cible === l1.id && f.qui === sorciere.id));
    assert.ok(nuit2.faits.some(f => f.k === 'mort' && f.cible === l1.id && f.cause === 'poison'));
    assert.ok(nuit2.faits.some(f => f.k === 'mort' && f.cible === voyante.id && f.cause === 'loups'));

    // En fin de partie, chacun reçoit le même récap complet
    const r = p.vue(v1.id).partie.recap!;
    assert.ok(r);
    assert.equal(r.vainqueur, 'village'); assert.equal(r.nuits, 2); assert.equal(r.maire, voyante.id);
    assert.equal(r.tours.length, 3);
    assert.equal(r.joueurs.length, 8);
    assert.equal(r.joueurs.find(j => j.id === l1.id)!.gagnant, false);
    assert.equal(r.joueurs.find(j => j.id === v1.id)!.gagnant, true);
    assert.equal(r.joueurs.find(j => j.id === chasseur.id)!.roleDepart, 'chasseur');
    assert.deepEqual(p.vue(l1.id).partie.recap, r);
    assert.equal(JSON.stringify(p.vuePublique()).includes('"tours"'), false);

    // Un joueur qui quitte l'écran de fin reste dans le récap
    p.quitter(v2.id);
    assert.equal(p.vue(v1.id).partie.recap!.joueurs.length, 8);

    // Retour au salon : le récap est effacé
    p.rejouer(p.hoteId);
    assert.equal(p.phase, 'lobby');
    assert.equal(p.vue(v1.id).partie.recap, undefined);
    assert.equal(p.chronique.length, 0);
  } finally { mock.timers.reset(); }
});
