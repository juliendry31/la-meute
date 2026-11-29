import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validerApparence, apparenceAleatoire, debloque, element, CATEGORIES, texteCondition } from '../public/js/garderobe.js';
import { apparenceParDefaut, apparenceComplete, perso, tete } from '../public/js/perso.js';

const sansStats = { parties: 0, victoires: 0, parRole: [], parCamp: [] };

test('garde-robe : validation des apparences', () => {
  const a = validerApparence({ genre: 'femme', couvreChef: 'bonnet' }, sansStats);
  assert.equal(a.genre, 'femme');
  assert.equal(Object.keys(a).length, CATEGORIES.length);
  assert.throws(() => validerApparence({ genre: 'licorne' }, sansStats));
  assert.throws(() => validerApparence('<script>', sansStats));
  assert.throws(() => validerApparence({ couvreChef: 'sorciere' }, sansStats), /pas encore débloqué/);
  const sorciere = { ...sansStats, parRole: [{ role: 'sorciere', parties: 3, victoires: 0 }] };
  assert.equal(validerApparence({ couvreChef: 'sorciere' }, sorciere).couvreChef, 'sorciere');
  // Sans statistiques : contrôle de forme seulement (lecture en base)
  assert.equal(validerApparence({ couvreChef: 'casque' }).couvreChef, 'casque');
});

test('garde-robe : déblocages et tirage aléatoire', () => {
  const verrous = CATEGORIES.flatMap(c => c.elements).filter(e => e.condition);
  assert.ok(verrous.length >= 8 && verrous.length <= 12);
  for (const e of verrous) assert.ok(texteCondition(e.condition).length > 5);
  assert.ok(!debloque(element('couvreChef', 'loup'), sansStats));
  assert.ok(debloque(element('couvreChef', 'loup'), { ...sansStats, parRole: [{ role: 'loup', parties: 4, victoires: 3 }] }));
  for (let i = 0; i < 50; i++) validerApparence(apparenceAleatoire(sansStats), sansStats); // jamais d'élément verrouillé
});

test('personnages : apparence par défaut stable et apparence explicite', () => {
  assert.deepEqual(apparenceParDefaut('abc'), apparenceParDefaut('abc'));
  validerApparence(apparenceParDefaut('xyz'));
  assert.equal(apparenceComplete('abc', { couvreChef: 'casque', inconnu: 'x' }).couvreChef, 'casque');
  const svg = perso('abc', { genre: 'femme', haut: 'cotte', couvreChef: 'sorciere' });
  for (const c of ['yeux-ouverts', 'yeux-fermes', 'yeux-loup', 'yeux-x', 'b-parle', 'couronne', 'halo', 'tombe', 'zzz', 'bras-d', 'corps', 'tete']) assert.ok(svg.includes(`class="${c}`), c);
  assert.ok(tete('abc').includes('perso-tete'));
});
