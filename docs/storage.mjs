import { emptyRound, playerIds, result, ROUND_COUNT, saveRound } from './rules.mjs';

export const STORAGE_KEY = 'kokan.data';
export const VERSION = 1;
export const THEMES = ['system', 'light', 'dark'];
const idPattern = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

export function cleanName(value) {
  return String(value ?? '').trim().replace(/\s+/gu, ' ');
}

export function newGame(mode, sides) {
  return { id: crypto.randomUUID(), date: new Date().toISOString(), mode, sides, rounds: [], drafts: {} };
}

function blankState() {
  return { version: VERSION, players: [], games: [], theme: 'system' };
}

export function loadState(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return blankState();
  const data = JSON.parse(raw);
  if (data?.version !== VERSION || !Array.isArray(data.players) ||
      !Array.isArray(data.games) || !THEMES.includes(data.theme)) {
    throw new Error('Sparade uppgifter har ett format som den här versionen inte kan läsa.');
  }
  return data;
}

export function storeState(storage, data) {
  storage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function exportData(data) {
  return {
    format: 'kokan', version: VERSION, players: data.players,
    games: data.games.filter(game => result(game).complete)
      .map(game => ({ ...game, drafts: {} })),
  };
}

function invalid() {
  throw new Error('Filen innehåller ogiltiga Kokan-uppgifter.');
}

function validatePlayer(player) {
  if (typeof player?.id !== 'string' || !idPattern.test(player.id) ||
      typeof player.name !== 'string' || !cleanName(player.name) || player.name.length > 60) invalid();
  return { id: player.id, name: cleanName(player.name) };
}

function validateGame(game, knownIds) {
  if (typeof game?.id !== 'string' || !idPattern.test(game.id) ||
      typeof game.date !== 'string' || !Number.isFinite(Date.parse(game.date)) ||
      !Array.isArray(game.sides) || !Array.isArray(game.rounds) || game.rounds.length > ROUND_COUNT) invalid();
  if (game.mode === 'team') {
    if (game.sides.length !== 2 || !game.sides.every(side => Array.isArray(side) && side.length === 2)) invalid();
  } else if (game.mode === 'individual') {
    if (![2, 3].includes(game.sides.length) ||
        !game.sides.every(side => Array.isArray(side) && side.length === 1)) invalid();
  } else invalid();
  const ids = playerIds(game);
  if (new Set(ids).size !== ids.length || !ids.every(id => knownIds.has(id))) invalid();

  let checked = { id: game.id, date: new Date(game.date).toISOString(),
    mode: game.mode, sides: game.sides, rounds: [], drafts: {} };
  for (const [index, round] of game.rounds.entries()) {
    if (!round || typeof round.winner !== 'string' || typeof round.success !== 'string' ||
        !Array.isArray(round.attempts) || new Set(round.attempts).size !== round.attempts.length ||
        !round.attempts.every(id => ids.includes(id)) ||
        !round.hands || typeof round.hands !== 'object' || Array.isArray(round.hands)) invalid();
    try {
      checked = saveRound(checked, index + 1, { ...emptyRound(), ...round });
    } catch {
      invalid();
    }
    const accepted = checked.rounds[index];
    const handEntries = Object.entries(round.hands);
    if (handEntries.length !== Object.keys(accepted.hands).length ||
        handEntries.some(([id, value]) => accepted.hands[id] !== value)) invalid();
  }
  if (!result(checked).complete) invalid();
  return checked;
}

export function mergeImport(data, imported) {
  if (imported?.format !== 'kokan' || imported.version !== VERSION ||
      !Array.isArray(imported.players) || !Array.isArray(imported.games)) invalid();
  const players = imported.players.map(validatePlayer);
  const knownIds = new Set(players.map(player => player.id));
  const games = imported.games.map(game => validateGame(game, knownIds));
  if (knownIds.size !== players.length ||
      new Set(games.map(game => game.id)).size !== games.length) invalid();

  const existingPlayers = new Set(data.players.map(player => player.id));
  const existingGames = new Set(data.games.map(game => game.id));
  const addedPlayers = players.filter(player => !existingPlayers.has(player.id));
  const addedGames = games.filter(game => !existingGames.has(game.id));
  return {
    data: { ...data, players: [...data.players, ...addedPlayers], games: [...data.games, ...addedGames] },
    players: addedPlayers.length, games: addedGames.length,
    skipped: players.length + games.length - addedPlayers.length - addedGames.length,
  };
}
