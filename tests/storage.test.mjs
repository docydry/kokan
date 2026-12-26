import test from 'node:test';
import assert from 'node:assert/strict';
import { saveRound } from '../docs/rules.mjs';
import { exportData, loadState, mergeImport, newGame, STORAGE_KEY, storeState } from '../docs/storage.mjs';

function example() {
  const a = crypto.randomUUID();
  const b = crypto.randomUUID();
  const unfinished = newGame('individual', [[a], [b]]);
  let finished = newGame('individual', [[a], [b]]);
  for (let i = 1; i <= 8; i++) {
    finished = saveRound(finished, i, { winner: a, success: '', attempts: [], hands: { [b]: '25' } });
  }
  unfinished.drafts[1] = { winner: a, success: '', attempts: [], hands: { [b]: '1' } };
  return {
    version: 1, theme: 'dark', players: [{ id: a, name: 'Alba' }, { id: b, name: 'Bo' }],
    games: [finished, unfinished, newGame('individual', [[a], [b]])],
  };
}

function fakeStorage() {
  const map = new Map();
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

test('flera spel och påbörjade omgångar finns kvar vid omläsning', () => {
  const storage = fakeStorage();
  const snapshot = example();
  storeState(storage, snapshot);
  assert.deepEqual(loadState(storage), snapshot);
  assert.equal(loadState(storage).games.length, 3);
});

test('okänd lagringsversion skrivs inte över av läsning', () => {
  const storage = fakeStorage();
  storage.setItem(STORAGE_KEY, '{"version":2}');
  assert.throws(() => loadState(storage), /format/);
  assert.equal(storage.getItem(STORAGE_KEY), '{"version":2}');
});

test('export och import tar med spelare och historik och bevarar lokala namn och spel', () => {
  const data = example();
  const exported = exportData(data);
  assert.equal(exported.games.length, 1);
  const first = mergeImport(loadState(fakeStorage()), exported);
  assert.deepEqual([first.players, first.games, first.skipped], [2, 1, 0]);
  first.data.players[0] = { ...first.data.players[0], name: 'Nytt lokalt namn' };
  const again = mergeImport(first.data, exported);
  assert.deepEqual([again.players, again.games, again.skipped], [0, 0, 3]);
  assert.equal(again.data.players[0].name, 'Nytt lokalt namn');
});

test('import avvisar manipulerad eller motstridig historik och gör ingen delvis import', () => {
  const data = loadState(fakeStorage());
  const exported = exportData(example());
  exported.games[0].rounds[0].hands[exported.players[1].id] = '1';
  assert.throws(() => mergeImport(data, exported), /ogiltiga/);
  assert.deepEqual(data.players, []);
  assert.deepEqual(data.games, []);
});
