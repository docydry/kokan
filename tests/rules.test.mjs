import test from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyRound, handPoints, requiredAttempts, result, saveRound, scoreRound, statistics,
} from '../docs/rules.mjs';

const individual = (three = false) => ({
  mode: 'individual', sides: three ? [['a'], ['b'], ['c']] : [['a'], ['b']], rounds: [], drafts: {},
});
const team = () => ({ mode: 'team', sides: [['a', 'b'], ['c', 'd']], rounds: [], drafts: {} });

function round(winner, hands, attempts = []) {
  return { ...emptyRound(), winner, hands, attempts };
}

function success(id, others = []) {
  return { ...emptyRound(), success: id, attempts: [id, ...others] };
}

function advance(game, count, draft) {
  while (game.rounds.length < count) game = saveRound(game, game.rounds.length + 1, draft);
  return game;
}

test('handpoäng är heltal från 2 och kan överstiga 100 och Numbers exakta intervall', () => {
  for (const value of ['2', '100', '130', '90071992547409931234567890']) assert.equal(handPoints(value), value);
  for (const value of ['', '1', '0', '-25', '2.5', '12e2', ' 2', 2]) assert.equal(handPoints(value), null);
  const game = saveRound(individual(), 1, round('a', { b: '90071992547409931234567890' }));
  assert.deepEqual(result(game).totals, [-25n, 90071992547409931234567890n]);
});

test('två spelare får −25 för vinsten och handpoäng för förlusten', () => {
  const game = saveRound(individual(), 1, round('a', { b: '2' }));
  assert.deepEqual(result(game).totals, [-25n, 2n]);
  assert.deepEqual(result(game).leaders, [0]);
  assert.equal(result(game).gap, 27n);
});

test('tre spelare har separata handpoäng och tabellens ledningsmarginal är till tvåan', () => {
  const rounds = [
    round('a', { b: '45', c: '30' }), round('b', { a: '35', c: '40' }),
    round('a', { b: '60', c: '25' }), round('c', { a: '20', b: '30' }),
  ];
  const game = rounds.reduce((current, value, i) => saveRound(current, i + 1, value), individual(true));
  assert.deepEqual(result(game).totals, [5n, 110n, 70n]);
  assert.equal(result(game).gap, 65n);
});

test('lagpoäng summerar de två förlorarnas händer och vinnarlaget får −25 totalt', () => {
  const game = saveRound(team(), 1, round('b', { a: '70', b: '10', c: '2', d: '100' }));
  assert.deepEqual(game.rounds[0].hands, { c: '2', d: '100' });
  assert.deepEqual(result(game).totals, [-25n, 102n]);
});

test('åtta vanliga omgångar utser lägsta poäng och blockerar omgång nio', () => {
  const game = advance(individual(), 8, round('a', { b: '100' }));
  assert.equal(result(game).complete, true);
  assert.deepEqual(result(game).winners, [0]);
  assert.throws(() => saveRound(game, 9, round('a', { b: '2' })));
});

test('lika lägsta ger delad ledning eller oavgjort för berörda spelare', () => {
  let game = individual(true);
  for (let i = 1; i <= 8; i++) {
    game = saveRound(game, i, i % 2 ? round('a', { b: '20', c: '100' }) : round('b', { a: '20', c: '100' }));
    assert.equal(result(game).complete, i === 8);
    if (i % 2 === 0) assert.deepEqual(result(game).leaders, [0, 1]);
  }
  assert.deepEqual(result(game).winners, [0, 1]);
});

for (const number of [7, 8]) {
  test('lyckad Kokan avgör spelet direkt i omgång ' + number, () => {
    const current = advance(team(), number - 1, round('a', { c: '2', d: '2' }));
    const game = saveRound(current, number, success('d', ['a', 'c']));
    assert.deepEqual(result(game).winners, [1]);
    assert.deepEqual(result(game).totals, result(current).totals);
    assert.deepEqual(scoreRound(game, game.rounds.at(-1)), [null, null]);
    assert.deepEqual(game.rounds.at(-1).attempts, ['a', 'c', 'd']);
    assert.throws(() => saveRound(game, number + 1, round('a', { c: '2', d: '2' })));
  });

  test('misslyckad Kokan ger 50 och övriga förlorare registrerar handen i omgång ' + number, () => {
    const current = advance(individual(true), number - 1, round('a', { b: '2', c: '2' }));
    const game = saveRound(current, number, round('a', { c: '100' }, ['b']));
    assert.deepEqual(scoreRound(game, game.rounds.at(-1)), [-25n, 50n, 100n]);
    assert.deepEqual(game.rounds.at(-1).hands, { c: '100' });
  });
}

test('omgång åtta kräver individens eget tidigare försök, oberoende av lagkamrat', () => {
  const current = advance(team(), 6, round('a', { c: '2', d: '2' }));
  const seventh = saveRound(current, 7, round('a', { d: '10' }, ['b', 'c']));
  assert.deepEqual(requiredAttempts(seventh, 8), ['b', 'c']);
  assert.throws(() => saveRound(seventh, 8, success('d', ['a', 'c'])), /måste även/);
  const eighth = saveRound(seventh, 8, round('a', { d: '100' }, ['b', 'c']));
  assert.deepEqual(scoreRound(eighth, eighth.rounds[7]), [-25n, 150n]);
});

test('misslyckat försök i vinnarlaget registreras individuellt och två i förlorarlaget ger 100', () => {
  const current = advance(team(), 6, round('a', { c: '2', d: '2' }));
  const game = saveRound(current, 7, round('a', {}, ['b', 'c', 'd']));
  assert.deepEqual(scoreRound(game, game.rounds[6]), [-25n, 100n]);
  assert.deepEqual(game.rounds[6].attempts, ['b', 'c', 'd']);
  assert.deepEqual(game.rounds[6].hands, {});
});

test('spelmotorn avvisar hoppade omgångar, tidig Kokan och motstridiga vinnare', () => {
  const game = individual();
  assert.throws(() => saveRound(game, 2, round('a', { b: '2' })), /föregående/);
  assert.throws(() => saveRound(game, 1, success('b')), /bara/);
  assert.throws(() => saveRound(game, 1, round('b', {})), /heltal/);
  const seventh = advance(game, 6, round('a', { b: '2' }));
  assert.throws(() => saveRound(seventh, 7, { ...success('a'), winner: 'b' }), /lyckades/);
  assert.throws(() => saveRound(seventh, 7, { ...success('a'), attempts: ['b'] }), /lyckades/);
});

test('korrigering av omgång sju bevarar omgång åtta som utkast vid ny skyldighet eller tidig vinst', () => {
  const game = advance(individual(), 8, round('a', { b: '22' }));
  const corrected = saveRound(game, 7, round('a', {}, ['b']));
  assert.equal(result(corrected).complete, false);
  assert.deepEqual(corrected.drafts[8], game.rounds[7]);
  const earlyWin = saveRound(game, 7, success('b'));
  assert.equal(result(earlyWin).complete, true);
  assert.deepEqual(earlyWin.drafts[8], game.rounds[7]);
  const restored = saveRound(earlyWin, 7, round('a', { b: '2' }));
  assert.equal(result(restored).complete, false);
  assert.deepEqual(saveRound(restored, 8, restored.drafts[8]).rounds[7], game.rounds[7]);
});

test('statistik räknas om efter korrigering, filtrering och radering med stabila ID:n', () => {
  const roster = ['a', 'b', 'c', 'd'].map(id => ({ id, name: id + ' renamned' }));
  const two = advance(individual(), 8, round('a', { b: '20' }));
  const current = advance(team(), 6, round('a', { c: '2', d: '10' }));
  const seven = saveRound(current, 7, round('c', { a: '28' }, ['b', 'd']));
  const eight = saveRound(seven, 8, success('d', ['b']));
  const games = [two, eight, current];
  const rows = statistics(roster, games);
  assert.deepEqual(rows.a, {
    played: 2, wins: 1, losses: 1, ties: 0, rounds: 14, attempts: 0, successes: 0,
    handTotal: 28n, handCount: 1,
  });
  assert.equal(rows.b.handCount, 8);
  assert.equal(rows.b.attempts, 2);
  assert.equal(rows.d.rounds, 2);
  assert.equal(rows.d.successes, 1);
  assert.equal(statistics(roster, games, 'team').a.played, 1);
  assert.equal(statistics(roster, games, 'individual').a.wins, 1);
  const changed = saveRound(two, 1, round('b', { a: '900' }));
  assert.equal(statistics(roster, [changed, eight]).a.wins, 0);
  assert.equal(statistics(roster, [eight]).a.handTotal, 28n);
  assert.equal(statistics(roster, []).a.played, 0);
});

test('vid oavgjort räknas berörda spelare som oavgjorda och övriga som förlorare', () => {
  let game = individual(true);
  for (let i = 1; i <= 8; i++) {
    game = saveRound(game, i, i % 2 ? round('a', { b: '2', c: '20' }) : round('b', { a: '2', c: '20' }));
  }
  const scores = statistics(['a', 'b', 'c'].map(id => ({ id })), [game]);
  assert.deepEqual([scores.a.ties, scores.b.ties, scores.c.losses], [1, 1, 1]);
});
