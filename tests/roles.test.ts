import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { Partie, DUREES_FIXES, Bus } from '../server/engine/game.ts';

const busVide = (): Bus => ({ changement() {}, animation() {}, annonce() {}, fin() {} });
const membre = (i: number) => ({ id: 'j' + i, nom: 'Joueur ' + i, avatar: null, invite: true });
const tick = (s: number) => mock.timers.tick(s * 1000);

// Partie à composition imposée, rôles attribués dans l'ordre demandé (j0, j1…)
function partie(roles: string[], reglages = {}) {
  const p = new Partie(membre(0), { dureeEtapeNuit: 10, dureeDebat: 20, dureeVote: 20, maire: false, ...reglages }, busVide());
  for (let i = 1; i < roles.length; i++) p.entrer(membre(i));
  const compo: Record<string, number> = {};
  for (const r of roles) if (r !== 'villageois') compo[r] = (compo[r] || 0) + 1;
  p.reglages.compoAuto = false; p.reglages.composition = compo as never;
  for (const j of p.joueurs) if (j.id !== 'j0') p.basculerPret(j.id);
  p.lancer('j0');
  const tri = (a: { id: string }) => +a.id.slice(1);
  p.joueurs.sort((a, b) => tri(a) - tri(b));
  p.joueurs.forEach((j, i) => { j.role = roles[i] as never; });
  tick(DUREES_FIXES.distribution);
  return p;
}
const finirEtape = () => tick(1.3);

test('salvateur : protège la victime des loups, pas deux fois de suite la même personne', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['salvateur', 'loup', 'villageois', 'villageois', 'villageois', 'villageois']);
    assert.equal(p.etape, 'salvateur');
    assert.equal(p.vue('j0').partie.action?.type, 'proteger');
    p.agir('j0', 'proteger', 'j2'); finirEtape();
    assert.equal(p.etape, 'loups');
    p.agir('j1', 'mordre', 'j2'); finirEtape();
    assert.equal(p.phase, 'aube');
    assert.equal(p.joueur('j2')!.vivant, true, 'le protégé doit survivre');
    // nuit suivante : impossible de reprotéger j2
    tick(DUREES_FIXES.aube); tick(20); tick(20); tick(DUREES_FIXES.verdict);
    assert.equal(p.etape, 'salvateur');
    assert.equal(p.vue('j0').partie.action!.cibles.includes('j2'), false);
    assert.throws(() => p.agir('j0', 'proteger', 'j2'), /deux nuits/);
  } finally { mock.timers.reset(); }
});

test('cupidon : les amoureux se connaissent et meurent ensemble', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['cupidon', 'loup', 'voyante', 'villageois', 'villageois', 'villageois']);
    assert.equal(p.etape, 'cupidon');
    p.agir('j0', 'unir', 'j2'); p.agir('j0', 'unir', 'j3');
    assert.deepEqual(p.amoureux, ['j2', 'j3']);
    assert.equal(p.vue('j2').partie.joueurs.find(j => j.id === 'j3')!.role, 'villageois');
    assert.equal(p.vue('j4').partie.amoureux, undefined, 'un autre joueur ne doit pas connaître le couple');
    assert.match(p.vue('j3').partie.secrets[0].texte, /Voyante/);
    finirEtape(); assert.equal(p.etape, 'voyante');
    p.agir('j2', 'voir', 'j1'); finirEtape();
    p.agir('j1', 'mordre', 'j2'); finirEtape();
    assert.equal(p.joueur('j2')!.vivant, false);
    assert.equal(p.joueur('j3')!.vivant, false, "l'amoureux meurt de chagrin");
    // la deuxième nuit, Cupidon ne se réveille plus
    tick(DUREES_FIXES.aube); tick(20); tick(20); tick(DUREES_FIXES.verdict);
    assert.notEqual(p.etape, 'cupidon');
  } finally { mock.timers.reset(); }
});

test('cupidon : un couple loup + villageois gagne s\'il reste seul', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['cupidon', 'loup', 'villageois', 'villageois', 'villageois']);
    p.agir('j0', 'unir', 'j1'); p.agir('j0', 'unir', 'j2');
    for (const id of ['j0', 'j3', 'j4']) p.joueur(id)!.vivant = false;
    assert.equal(p.victoire(), 'amoureux');
  } finally { mock.timers.reset(); }
});

test('petite fille : lit le chat des loups sans savoir qui écrit', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['petitefille', 'loup', 'villageois', 'villageois', 'villageois']);
    assert.equal(p.etape, 'loups');
    p.ecrire('j1', 'On mange le joueur 3 ?');
    const msgs = p.vue('j0').partie.messages.filter(m => m.canal === 'loups');
    assert.equal(msgs.length, 1);
    assert.equal(msgs[0].nom, 'Un loup'); assert.equal(msgs[0].auteur, '');
    assert.equal(JSON.stringify(p.vue('j0')).includes('Joueur 1"'), true); // son nom reste dans la liste des joueurs
    assert.equal(p.vue('j0').partie.joueurs.find(j => j.id === 'j1')!.role, undefined);
    assert.throws(() => p.ecrire('j0', 'coucou'), /Silence/);
    assert.equal(p.vue('j2').partie.messages.some(m => m.canal === 'loups'), false);
    assert.deepEqual(p.voix('j0'), { parler: null, ecouter: ['loups'], brouille: true }, 'elle entend les loups, mais brouillés');
  } finally { mock.timers.reset(); }
});

test('corbeau : +2 voix contre le joueur désigné', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['corbeau', 'loup', 'villageois', 'villageois', 'villageois', 'villageois']);
    p.agir('j1', 'mordre', 'j5'); finirEtape();
    assert.equal(p.etape, 'corbeau');
    p.agir('j0', 'marquer', 'j2'); finirEtape();
    tick(DUREES_FIXES.aube); tick(20);
    assert.equal(p.phase, 'vote');
    p.agir('j3', 'voter', 'j4'); // 1 voix contre j4, 2 contre j2 grâce au corbeau
    tick(20);
    assert.equal(p.joueur('j2')!.vivant, false);
    assert.equal(p.joueur('j4')!.vivant, true);
  } finally { mock.timers.reset(); }
});

test('ancien : survit à la première attaque, pas à la deuxième', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['ancien', 'loup', 'villageois', 'villageois', 'villageois', 'villageois']);
    p.agir('j1', 'mordre', 'j0'); finirEtape();
    assert.equal(p.joueur('j0')!.vivant, true);
    assert.match(p.vue('j0').partie.secrets.at(-1)!.texte, /survécu/);
    tick(DUREES_FIXES.aube); tick(20); tick(20); tick(DUREES_FIXES.verdict);
    p.agir('j1', 'mordre', 'j0'); finirEtape();
    assert.equal(p.joueur('j0')!.vivant, false);
  } finally { mock.timers.reset(); }
});

test('idiot du village : épargné au vote, révélé, ne vote plus', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['idiot', 'loup', 'villageois', 'villageois', 'villageois', 'villageois']);
    p.agir('j1', 'mordre', 'j5'); finirEtape();
    tick(DUREES_FIXES.aube); tick(20);
    for (const id of ['j1', 'j2', 'j3', 'j4']) p.agir(id, 'voter', 'j0');
    p.agir('j0', 'voter', 'j1');
    tick(2.1);
    assert.equal(p.joueur('j0')!.vivant, true);
    assert.equal(p.vuePublique().joueurs.find(j => j.id === 'j0')!.role, 'idiot');
    tick(DUREES_FIXES.verdict);
    p.agir('j1', 'mordre', 'j4'); finirEtape();
    tick(DUREES_FIXES.aube); tick(20);
    assert.equal(p.vue('j0').partie.action, null);
    assert.throws(() => p.agir('j0', 'voter', 'j1'), /droit de vote/);
  } finally { mock.timers.reset(); }
});

test('voleur : vole un rôle la première nuit, la victime devient villageoise', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['voleur', 'loup', 'voyante', 'villageois', 'villageois', 'villageois']);
    assert.equal(p.etape, 'voleur');
    assert.equal(p.vue('j0').partie.action?.type, 'voler');
    assert.throws(() => p.agir('j0', 'voler', 'j0'), /autre joueur/);
    p.agir('j0', 'voler', 'j2');
    assert.equal(p.joueur('j0')!.role, 'voyante');
    assert.equal(p.joueur('j2')!.role, 'villageois');
    assert.match(p.vue('j2').partie.secrets.at(-1)!.texte, /Villageois/);
    finirEtape();
    assert.equal(p.etape, 'voyante');
    assert.equal(p.vue('j0').partie.action?.type, 'voir', "le voleur agit avec son nouveau rôle la même nuit");
  } finally { mock.timers.reset(); }
});

test('voleur : peut ne rien voler, et ne se réveille plus ensuite', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['voleur', 'loup', 'villageois', 'villageois', 'villageois', 'villageois']);
    p.agir('j0', 'passer'); finirEtape();
    assert.equal(p.joueur('j0')!.role, 'voleur');
    assert.equal(p.etape, 'loups');
    p.agir('j1', 'mordre', 'j2'); finirEtape();
    tick(DUREES_FIXES.aube); tick(20); tick(20); tick(DUREES_FIXES.verdict);
    assert.equal(p.etape, 'loups', 'la deuxième nuit, le voleur ne se réveille plus');
  } finally { mock.timers.reset(); }
});

test('loup noir : chasse avec la meute et peut infecter la victime une fois', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['loupnoir', 'loup', 'voyante', 'villageois', 'villageois', 'villageois', 'villageois']);
    assert.equal(p.etape, 'voyante'); p.agir('j2', 'voir', 'j1'); finirEtape();
    assert.equal(p.etape, 'loups');
    assert.equal(p.vue('j0').partie.action?.type, 'mordre');
    assert.equal(p.vue('j0').partie.joueurs.find(j => j.id === 'j1')!.role, 'loup', 'le loup noir connaît la meute');
    p.agir('j0', 'mordre', 'j3'); p.agir('j1', 'mordre', 'j3'); finirEtape();
    assert.equal(p.etape, 'loupnoir');
    assert.throws(() => p.agir('j0', 'infecter', 'j4'), /victime/);
    p.agir('j0', 'infecter', 'j3'); finirEtape();
    assert.equal(p.joueur('j3')!.role, 'loup');
    assert.equal(p.joueur('j3')!.vivant, true, "l'infecté ne meurt pas");
    tick(DUREES_FIXES.aube); tick(20); tick(20); tick(DUREES_FIXES.verdict);
    p.agir('j2', 'voir', 'j0'); finirEtape();
    p.agir('j0', 'mordre', 'j4'); p.agir('j1', 'mordre', 'j4'); p.agir('j3', 'mordre', 'j4'); finirEtape();
    assert.notEqual(p.etape, 'loupnoir', "l'infection ne sert qu'une fois");
  } finally { mock.timers.reset(); }
});

test('joueur de flûte : envoûte deux joueurs par nuit et gagne seul', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['flute', 'loup', 'villageois', 'villageois', 'villageois']);
    p.agir('j1', 'mordre', 'j2'); finirEtape();
    assert.equal(p.etape, 'flute');
    assert.equal(p.vue('j0').partie.action?.type, 'charmer');
    p.agir('j0', 'charmer', 'j3'); p.agir('j0', 'charmer', 'j4'); finirEtape();
    assert.deepEqual([...p.envoutes].sort(), ['j3', 'j4']);
    assert.equal(p.vue('j3').partie.joueurs.find(j => j.id === 'j4')!.envoute, true, 'les envoûtés se reconnaissent');
    assert.equal(p.vue('j1').partie.joueurs.find(j => j.id === 'j4')!.envoute, undefined);
    // jour : le village élimine le loup ; reste le flûtiste et deux envoûtés
    tick(DUREES_FIXES.aube); tick(20);
    for (const v of ['j0', 'j3', 'j4']) p.agir(v, 'voter', 'j1');
    tick(20); tick(DUREES_FIXES.verdict);
    assert.equal(p.phase, 'fin');
    assert.equal(p.vainqueur, 'flute');
    assert.equal(p.gagne(p.joueur('j0')!), true);
    assert.equal(p.gagne(p.joueur('j3')!), false);
  } finally { mock.timers.reset(); }
});

test("ancien : survit à la première attaque ; tué par le vote, les villageois perdent leurs pouvoirs", () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['ancien', 'loup', 'voyante', 'chasseur', 'villageois', 'villageois', 'villageois']);
    p.agir('j2', 'voir', 'j1'); finirEtape();
    p.agir('j1', 'mordre', 'j0'); finirEtape();
    assert.equal(p.joueur('j0')!.vivant, true, "l'Ancien survit à la première attaque");
    tick(DUREES_FIXES.aube); tick(20);
    for (const v of ['j0', 'j1', 'j2', 'j3', 'j4', 'j5', 'j6']) p.agir(v, 'voter', v === 'j0' ? 'j4' : 'j0');
    tick(3); tick(DUREES_FIXES.verdict);
    assert.equal(p.joueur('j0')!.vivant, false);
    assert.equal(p.pouvoirsPerdus, true);
    assert.equal(p.etape, 'loups', 'la voyante ne se réveille plus');
    p.agir('j1', 'mordre', 'j3'); finirEtape();
    tick(DUREES_FIXES.aube);
    assert.notEqual(p.phase, 'chasseur', 'le chasseur ne tire plus');
  } finally { mock.timers.reset(); }
});

test("nuit : seuls les loups se parlent et se lisent ; la petite fille lit sans noms et entend brouillé", () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['loup', 'loupnoir', 'petitefille', 'voyante', 'villageois', 'villageois', 'villageois']);
    p.agir('j3', 'voir', 'j4'); finirEtape();
    assert.equal(p.etape, 'loups');
    // vocal
    assert.deepEqual(p.voix('j0'), { parler: 'loups', ecouter: ['loups'] });
    assert.deepEqual(p.voix('j1'), { parler: 'loups', ecouter: ['loups'] }, 'le loup noir est avec la meute');
    assert.deepEqual(p.voix('j2'), { parler: null, ecouter: ['loups'], brouille: true });
    for (const v of ['j3', 'j4', 'j5', 'j6']) assert.deepEqual(p.voix(v), { parler: null, ecouter: [] }, v + ' ne doit rien entendre');
    // chat
    p.ecrire('j1', 'On prend le joueur 5');
    assert.throws(() => p.ecrire('j4', 'je suis réveillé'), /Silence/);
    const pf = p.vue('j2').partie.messages.filter(m => m.canal === 'loups');
    assert.equal(pf[0].nom, 'Un loup'); assert.equal(pf[0].auteur, '');
    assert.equal(p.vue('j0').partie.messages.find(m => m.canal === 'loups')!.nom, 'Joueur 1', 'les loups voient qui écrit');
    for (const v of ['j3', 'j4']) {
      const vue = p.vue(v).partie;
      assert.equal(vue.messages.some(m => m.canal === 'loups'), false, v + ' ne lit pas la meute');
      assert.equal(vue.joueurs.some(j => j.choixLoup), false, v + ' ne voit pas les votes des loups');
      assert.equal(vue.joueurs.find(j => j.id === 'j0')!.role, undefined);
    }
    assert.equal(p.vue('j2').partie.joueurs.find(j => j.id === 'j0')!.role, undefined, 'la petite fille ne connaît pas les loups');
    p.agir('j0', 'mordre', 'j5');
    assert.equal(p.vue('j1').partie.joueurs.find(j => j.id === 'j0')!.choixLoup, 'j5', 'la meute voit les votes des loups');
    assert.equal(p.vue('j2').partie.joueurs.some(j => j.choixLoup), false);
  } finally { mock.timers.reset(); }
});

// Passe le jour (aube, débat, vote sans voix, verdict) jusqu'à la nuit suivante
const passerJour = () => { tick(DUREES_FIXES.aube); tick(20); tick(20); tick(DUREES_FIXES.verdict); };

test('loup blanc : chasse avec la meute, dévore un loup la deuxième nuit, gagne seul', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['loupblanc', 'loup', 'villageois', 'villageois', 'villageois']);
    assert.equal(p.etape, 'loups');
    assert.equal(p.vue('j0').partie.action?.type, 'mordre', 'le loup blanc se réveille avec la meute');
    assert.equal(p.vue('j1').partie.action!.cibles.includes('j0'), false, 'la meute ne peut pas le mordre');
    p.agir('j0', 'mordre', 'j2'); p.agir('j1', 'mordre', 'j2'); finirEtape();
    assert.equal(p.phase, 'aube', 'nuit 1 : pas d\'étape du loup blanc');
    passerJour();
    p.agir('j0', 'mordre', 'j3'); p.agir('j1', 'mordre', 'j3'); finirEtape();
    assert.equal(p.etape, 'loupblanc');
    assert.deepEqual(p.vue('j0').partie.action!.cibles, ['j1']);
    p.agir('j0', 'devorer', 'j1'); finirEtape();
    assert.equal(p.joueur('j1')!.vivant, false);
    assert.equal(p.victoire(), null, 'il reste un villageois');
  } finally { mock.timers.reset(); }
});

test('grand méchant loup : seconde victime tant qu\'aucun loup n\'est mort', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['gml', 'loup', 'villageois', 'villageois', 'villageois', 'villageois', 'villageois']);
    p.agir('j0', 'mordre', 'j2'); p.agir('j1', 'mordre', 'j2'); finirEtape();
    assert.equal(p.etape, 'gml');
    assert.equal(p.vue('j0').partie.action!.cibles.includes('j2'), false);
    p.agir('j0', 'devorer2', 'j3'); finirEtape();
    assert.equal(p.joueur('j2')!.vivant, false); assert.equal(p.joueur('j3')!.vivant, false);
  } finally { mock.timers.reset(); }
});

test('renard : flaire un loup parmi trois voisins, perd son flair sinon', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['renard', 'villageois', 'villageois', 'loup', 'villageois', 'villageois']);
    assert.equal(p.etape, 'renard');
    p.agir('j0', 'flairer', 'j2'); // j1, j2, j3 : un loup
    assert.match(p.vue('j0').partie.secrets.at(-1).texte, /un loup se cache/);
    finirEtape(); p.agir('j3', 'mordre', 'j5'); finirEtape(); passerJour();
    assert.equal(p.etape, 'renard');
    p.agir('j0', 'flairer', 'j0'); // j4, j0, j1 (j5 est mort) : aucun loup
    assert.match(p.vue('j0').partie.secrets.at(-1).texte, /perds ton flair/);
  } finally { mock.timers.reset(); }
});

test("montreur d'ours, bouc émissaire, chevalier, enfant sauvage", () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    // ours : son voisin j1 est un loup → l'ours grogne au matin
    const p = partie(['ours', 'loup', 'villageois', 'villageois', 'villageois', 'villageois']);
    p.agir('j1', 'mordre', 'j3'); finirEtape();
    assert.ok(p.vue('j2').partie.messages.some(m => /grogne/.test(m.texte)));
    // chevalier dévoré : le premier loup à sa gauche meurt à l'aube suivante
    const q = partie(['chevalier', 'villageois', 'loup', 'villageois', 'loup', 'villageois', 'villageois']);
    q.agir('j2', 'mordre', 'j0'); q.agir('j4', 'mordre', 'j0'); finirEtape();
    assert.equal(q.joueur('j0')!.vivant, false);
    passerJour();
    q.agir('j2', 'mordre', 'j1'); q.agir('j4', 'mordre', 'j1'); finirEtape();
    assert.equal(q.joueur('j2')!.vivant, false, 'tétanos');
    // enfant sauvage : son modèle meurt, il devient loup
    const r = partie(['enfant', 'villageois', 'loup', 'villageois', 'villageois', 'villageois']);
    assert.equal(r.etape, 'enfant');
    r.agir('j0', 'modele', 'j1'); finirEtape();
    r.agir('j2', 'mordre', 'j1'); finirEtape();
    assert.equal(r.joueur('j0')!.role, 'loup');
    // bouc émissaire : égalité au vote → il est éliminé
    const b = partie(['bouc', 'loup', 'villageois', 'villageois', 'villageois', 'villageois']);
    b.agir('j1', 'mordre', 'j5'); finirEtape(); tick(DUREES_FIXES.aube); tick(20);
    assert.equal(b.phase, 'vote');
    b.agir('j2', 'voter', 'j3'); b.agir('j3', 'voter', 'j2'); tick(20);
    assert.equal(b.joueur('j0')!.vivant, false);
  } finally { mock.timers.reset(); }
});

test('maire : élu le premier jour, voix double, désigne son successeur en mourant', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  try {
    const p = partie(['loup', 'villageois', 'villageois', 'villageois', 'villageois', 'villageois'], { maire: true });
    p.agir('j0', 'mordre', 'j5'); finirEtape(); tick(DUREES_FIXES.aube);
    assert.equal(p.phase, 'election');
    for (const j of ['j0', 'j1', 'j2', 'j3', 'j4']) p.agir(j, 'elire', 'j1');
    tick(2);
    assert.equal(p.maire, 'j1'); assert.equal(p.phase, 'debat');
    tick(20); // vote : le maire (j1) et j2 contre j0 ; j0, j3, j4 contre j2 → 3 voix contre 3, le maire compte double
    p.agir('j1', 'voter', 'j0'); p.agir('j2', 'voter', 'j0'); p.agir('j0', 'voter', 'j2'); p.agir('j3', 'voter', 'j2');
    tick(20);
    assert.equal(p.joueur('j0')!.vivant, false, 'la voix du maire départage');
    // nouvelle partie : le maire meurt, il choisit son successeur
    const q = partie(['loup', 'villageois', 'villageois', 'villageois', 'villageois', 'villageois', 'villageois'], { maire: true });
    q.agir('j0', 'mordre', 'j6'); finirEtape(); tick(DUREES_FIXES.aube);
    for (const j of ['j0', 'j1', 'j2', 'j3', 'j4', 'j5']) q.agir(j, 'elire', 'j1');
    tick(2); tick(20);
    for (const j of ['j0', 'j2', 'j3', 'j4', 'j5']) q.agir(j, 'voter', 'j1');
    tick(20);
    assert.equal(q.joueur('j1')!.vivant, false);
    tick(DUREES_FIXES.verdict);
    assert.equal(q.phase, 'succession');
    assert.equal(q.vue('j1').partie.action?.type, 'succeder');
    q.agir('j1', 'succeder', 'j3');
    assert.equal(q.maire, 'j3');
  } finally { mock.timers.reset(); }
});
