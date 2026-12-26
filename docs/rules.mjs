export const ROUND_COUNT = 8;
export const KOKAN_START = 7;

export function playerIds(game) {
  return game.sides.flat();
}

export function sideOf(game, id) {
  return game.sides.findIndex(side => side.includes(id));
}

export function emptyRound() {
  return { winner: '', success: '', attempts: [], hands: {} };
}

export function handPoints(value) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return null;
  const points = BigInt(value);
  return points >= 2n ? points.toString() : null;
}

export function requiredAttempts(game, number) {
  return number === 8 ? game.rounds[6]?.attempts ?? [] : [];
}

export function handPlayers(game, round) {
  if (round.success || !round.winner) return [];
  const winningSide = sideOf(game, round.winner);
  return playerIds(game).filter(id =>
    sideOf(game, id) !== winningSide && !round.attempts.includes(id)
  );
}

export function prepareRound(game, number, draft) {
  const ids = playerIds(game);
  const attempts = ids.filter(id => draft.attempts.includes(id));
  if (number < KOKAN_START && attempts.length) {
    throw new Error('Kokan kan bara registreras i omgång 7 och 8.');
  }
  if (requiredAttempts(game, number).some(id => !attempts.includes(id))) {
    throw new Error('Spelare som försökte i omgång 7 måste även försöka i omgång 8.');
  }
  if (draft.success) {
    if (draft.winner || !attempts.includes(draft.success) || number < KOKAN_START) {
      throw new Error('Välj en spelare som lyckades med sitt Kokanförsök.');
    }
    return { ...emptyRound(), success: draft.success, attempts };
  }
  if (!ids.includes(draft.winner)) throw new Error('Välj vem som vann omgången.');
  const hands = {};
  for (const id of handPlayers(game, draft)) {
    const points = handPoints(draft.hands[id]);
    if (points === null) throw new Error('Ange ett heltal från 2 för varje hand som ska räknas.');
    hands[id] = points;
  }
  return { ...emptyRound(), winner: draft.winner, attempts, hands };
}

export function saveRound(game, number, draft) {
  if (!Number.isInteger(number) || number < 1 || number > ROUND_COUNT ||
      number > game.rounds.length + 1 || game.rounds.slice(0, number - 1).some(round => round.success)) {
    throw new Error('Registrera föregående omgång först.');
  }
  const round = prepareRound(game, number, draft);
  const rounds = game.rounds.slice();
  const drafts = { ...game.drafts };
  rounds[number - 1] = round;
  delete drafts[number];
  if (number === KOKAN_START && rounds[7]) {
    const eighth = rounds[7];
    if (round.success || round.attempts.some(id => !eighth.attempts.includes(id))) {
      drafts[8] ??= eighth;
      rounds.length = 7;
    }
  }
  return { ...game, rounds, drafts };
}

export function scoreRound(game, round) {
  if (round.success) return game.sides.map(() => null);
  const winningSide = sideOf(game, round.winner);
  return game.sides.map((side, index) => {
    if (index === winningSide) return -25n;
    return side.reduce((total, id) =>
      total + (round.attempts.includes(id) ? 50n : BigInt(round.hands[id])), 0n);
  });
}

export function result(game) {
  const totals = game.sides.map(() => 0n);
  for (const round of game.rounds) {
    scoreRound(game, round).forEach((score, index) => { totals[index] += score ?? 0n; });
  }
  const success = game.rounds.at(-1)?.success || '';
  const complete = Boolean(success) || game.rounds.length === ROUND_COUNT;
  const lowest = totals.reduce((a, b) => a < b ? a : b);
  const leaders = totals.flatMap((score, index) => score === lowest ? [index] : []);
  const winners = complete ? (success ? [sideOf(game, success)] : leaders) : [];
  const gap = leaders.length === 1
    ? totals.filter(score => score !== lowest).reduce((a, b) => a < b ? a : b) - lowest
    : 0n;
  return { totals, leaders, winners, complete, success, gap };
}

export function statistics(players, games, mode = 'all') {
  const stats = Object.fromEntries(players.map(({ id }) => [id, {
    played: 0, wins: 0, losses: 0, ties: 0, rounds: 0, attempts: 0, successes: 0,
    handTotal: 0n, handCount: 0,
  }]));
  for (const game of games) {
    if (mode !== 'all' && game.mode !== mode) continue;
    const outcome = result(game);
    if (!outcome.complete) continue;
    for (const id of playerIds(game)) {
      const row = stats[id];
      row.played++;
      if (!outcome.winners.includes(sideOf(game, id))) row.losses++;
      else if (outcome.winners.length > 1) row.ties++;
      else row.wins++;
    }
    for (const round of game.rounds) {
      for (const id of game.sides[sideOf(game, round.success || round.winner)]) {
        stats[id].rounds++;
      }
      for (const id of round.attempts) stats[id].attempts++;
      if (round.success) stats[round.success].successes++;
      for (const [id, points] of Object.entries(round.hands)) {
        stats[id].handTotal += BigInt(points);
        stats[id].handCount++;
      }
    }
  }
  return stats;
}
