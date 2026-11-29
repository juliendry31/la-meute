import { test } from 'node:test';
import assert from 'node:assert/strict';
import { niveauDepuisXp, xpPartie, calculerSucces } from '../server/progression.ts';

test('niveaux et XP', () => {
  assert.deepEqual(niveauDepuisXp(0), { niveau: 1, xpNiveau: 0, xpSuivant: 60 });
  assert.equal(niveauDepuisXp(59).niveau, 1);
  assert.deepEqual(niveauDepuisXp(60), { niveau: 2, xpNiveau: 0, xpSuivant: 80 });
  assert.equal(niveauDepuisXp(140).niveau, 3);
  assert.equal(xpPartie(true, true), 35);
  assert.equal(xpPartie(false, false), 10);
});

test('succès calculés à partir des statistiques', () => {
  const base = { parties: 0, victoires: 0, survies: 0, chef: 0, victoiresAmoureux: 0, parRole: [] as { role: string; parties: number; victoires: number }[] };
  assert.deepEqual(calculerSucces(base), []);
  const s = calculerSucces({ ...base, parties: 10, victoires: 1, survies: 5, chef: 1, parRole: [{ role: 'loup', parties: 3, victoires: 1 }, { role: 'voyante', parties: 1, victoires: 0 }] });
  for (const c of ['premiere-partie', 'premiere-victoire', 'habitue', 'croc', 'increvable', 'chef']) assert.ok(s.includes(c), c);
  assert.ok(!s.includes('troisieme-oeil'));
  assert.ok(!s.includes('touche-a-tout'));
});
