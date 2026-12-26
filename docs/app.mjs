import {
  emptyRound, handPlayers, KOKAN_START, playerIds, requiredAttempts,
  result, ROUND_COUNT, saveRound, scoreRound, sideOf, statistics,
} from './rules.mjs';
import {
  cleanName, exportData, loadState, mergeImport, newGame, STORAGE_KEY, storeState, THEMES,
} from './storage.mjs';

const main = document.querySelector('#main');
const nav = document.querySelector('#nav');
const dialog = document.querySelector('#dialog');
const status = document.querySelector('#status');
const update = document.querySelector('#update');
const dateFormat = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'medium' });
const integerFormat = new Intl.NumberFormat('sv-SE');
const percentFormat = new Intl.NumberFormat('sv-SE', { style: 'percent', maximumFractionDigits: 1 });
const tabs = { play: 'Spel', history: 'Historik', stats: 'Statistik', settings: 'Inställningar' };
const modeName = { individual: 'Individuellt spel', team: 'Lagspel' };
const tabIcons = {
  play: '<rect x="5" y="3" width="14" height="18" rx="3"/><path d="m12 8 3 4-3 4-3-4z"/>',
  history: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  stats: '<path d="M4 20h16M7 16v-4m5 4V8m5 8V4"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',
};

let data;
let tab = 'play';
let activeId = null;
let filter = 'all';
let statsPlayer = '';
let statusTimer;
const systemDark = matchMedia('(prefers-color-scheme: dark)');

function esc(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function announce(message, persistent = false) {
  clearTimeout(statusTimer);
  status.hidden = !message;
  status.textContent = message;
  if (message && !persistent) statusTimer = setTimeout(() => { status.hidden = true; }, 5000);
}

function persist(next, errorTarget) {
  try {
    storeState(localStorage, next);
    data = next;
    return true;
  } catch {
    const message = 'Det gick inte att spara. Kontrollera att webbläsaren tillåter lokal lagring.';
    if (errorTarget) errorTarget.textContent = message;
    else announce(message, true);
    return false;
  }
}

function applyTheme() {
  const mode = data.theme;
  document.documentElement.dataset.theme = mode;
  const dark = mode === 'dark' || (mode === 'system' && systemDark.matches);
  document.querySelector('meta[name=theme-color]').content = dark ? '#151916' : '#f6f7f3';
}

function name(id) {
  return data.players.find(player => player.id === id)?.name ?? 'Okänd spelare';
}

function sideName(side) {
  return side.map(name).join(' & ');
}

function names(sides) {
  return sides.map(sideName).join(' mot ');
}

function gameById(id) {
  return data.games.find(game => game.id === id);
}

function updateGame(game, errorTarget) {
  return persist({ ...data, games: data.games.map(old => old.id === game.id ? game : old) }, errorTarget);
}

function openGame(id) {
  activeId = id;
  render();
  window.scrollTo(0, 0);
}

function startGame(mode, sides) {
  const game = newGame(mode, sides);
  if (!persist({ ...data, games: [...data.games, game] })) return;
  if (dialog.open) dialog.close();
  tab = 'play';
  openGame(game.id);
}

function render() {
  announce('');
  nav.innerHTML = Object.entries(tabs).map(([id, label]) => `
    <button type="button" data-tab="${id}" ${id === tab ? 'aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
        stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${tabIcons[id]}</svg>
      ${label}
    </button>`).join('');
  const game = gameById(activeId);
  if (game) renderGame(game);
  else if (tab === 'play' || tab === 'history') renderList();
  else if (tab === 'stats') renderStats();
  else renderSettings();
}

function gameStatus(game, outcome) {
  if (outcome.success) return `${sideName(game.sides[outcome.winners[0]])} vann med Kokan`;
  if (!outcome.complete) return `${game.rounds.length} av 8 omgångar registrerade`;
  if (outcome.winners.length > 1) {
    return `Oavgjort mellan ${outcome.winners.map(index => sideName(game.sides[index])).join(' och ')}`;
  }
  return `${sideName(game.sides[outcome.winners[0]])} vann`;
}

function renderList() {
  const history = tab === 'history';
  const games = data.games.map(game => [game, result(game)])
    .filter(([, outcome]) => outcome.complete === history)
    .sort(([a], [b]) => b.date.localeCompare(a.date));
  main.innerHTML = history ? '<h1>Historik</h1>' : `
    <div class="page-heading"><h1>Spel</h1><button class="primary" data-action="new">+ Nytt spel</button></div>
    <h2>Pågående spel</h2>`;
  main.innerHTML += games.length ? `<ul class="game-list">${games.map(([game, outcome]) => `
    <li><button class="game-card" data-game="${game.id}">
      <span class="game-meta">${modeName[game.mode]} · ${dateFormat.format(new Date(game.date))}</span>
      <strong>${esc(names(game.sides))}</strong>
      <span class="${outcome.complete ? 'good' : 'muted'}">${esc(gameStatus(game, outcome))}</span>
    </button></li>`).join('')}</ul>` : `
    <p class="empty">${history ? 'Inga avslutade spel ännu.' : 'Inga pågående spel.'}</p>`;
}

function cell(game, round, number, side, index) {
  const label = `Omgång ${number}, ${sideName(side)}`;
  let mark = '';
  let tone = '';
  let desc = 'tom';
  if (round) {
    const attempted = side.some(id => round.attempts.includes(id));
    if (round.success) {
      if (side.includes(round.success)) {
        mark = 'K';
        tone = 'good';
        desc = 'lyckad Kokan';
      } else if (attempted) {
        mark = '<sup>K</sup>';
        desc = 'avbrutet Kokanförsök';
      }
    } else {
      const score = scoreRound(game, round)[index];
      mark = score === -25n ? 'x' : integerFormat.format(score);
      tone = score === -25n ? 'good' : 'bad';
      desc = score === -25n ? 'vinst, minus 25' : `${mark} poäng`;
      if (attempted) {
        mark += '<sup aria-hidden="true">K</sup>';
        desc += ', Kokanförsök';
      }
    }
  }
  return `<td><button class="score ${tone}" data-round="${number}" data-side="${index}"
    aria-label="${esc(`${label}, ${desc}`)}">${mark}</button></td>`;
}

function renderGame(game) {
  const outcome = result(game);
  let caption = '';
  if (outcome.complete) caption = gameStatus(game, outcome);
  else if (game.rounds.length && outcome.leaders.length === 1) {
    caption = `${sideName(game.sides[outcome.leaders[0]])} leder med ${integerFormat.format(outcome.gap)} poäng.`;
  } else if (game.rounds.length) {
    caption = `Delad ledning mellan ${outcome.leaders.map(i => sideName(game.sides[i])).join(' och ')}.`;
  }
  const next = game.rounds.length + 1;
  const draftOpen = !outcome.complete && Boolean(game.drafts[next]);
  const pendingEdit = Object.keys(game.drafts).some(number => Number(number) <= game.rounds.length);
  main.innerHTML = `
    <button class="text-button back" data-action="back">‹ ${tabs[tab]}</button>
    <h1>Poängtabell</h1>
    <p class="game-meta game-date">${modeName[game.mode]} · ${dateFormat.format(new Date(game.date))}</p>
    <div class="score-frame"><table class="score-table" aria-label="Poäng per omgång">
      <thead><tr><th scope="col">Omgång</th>${game.sides.map((side, index) => `
        <th scope="col" class="${outcome.winners.includes(index) ? 'good' : ''}">${esc(sideName(side))}</th>`).join('')}</tr></thead>
      <tbody>${Array.from({ length: ROUND_COUNT }, (_, index) => `
        <tr><th scope="row">${index + 1}</th>${game.sides.map((side, i) =>
          cell(game, game.rounds[index], index + 1, side, i)).join('')}</tr>`).join('')}</tbody>
      <tfoot><tr><th scope="row">Totalt</th>${outcome.totals.map((score, index) => `
        <td class="${outcome.winners.includes(index) ? 'good' : ''}">${integerFormat.format(score)}</td>`).join('')}</tr></tfoot>
    </table></div>
    ${caption ? `<p class="standing ${outcome.complete ? 'result' : ''}">${esc(caption)}</p>` : ''}
    ${pendingEdit ? '<p class="muted">En påbörjad korrigering finns sparad i tabellen.</p>' : ''}
    ${!outcome.complete ? `
      <button class="secondary next" data-round="${next}" data-side="0">
        ${draftOpen ? 'Fortsätt omgång' : 'Registrera omgång'} ${next}
      </button>` : `
      <div class="actions game-actions">
        <button class="secondary" data-action="rematch">Spela igen med samma spelare</button>
        <button class="danger text-button" data-action="delete">Radera spel</button>
      </div>`}
  `;
}

function showDialog(title, body) {
  dialog.innerHTML = `<div class="dialog-body">
    <div class="dialog-heading"><h2 id="dialog-title">${title}</h2>
      <button type="button" class="close" data-close aria-label="Stäng">×</button></div>
    ${body}
  </div>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function playerOptions(selected) {
  return '<option value="">Välj spelare</option>' +
    [...data.players].sort((a, b) => a.name.localeCompare(b.name, 'sv')).map(player =>
      `<option value="${player.id}" ${selected === player.id ? 'selected' : ''}>${esc(player.name)}</option>`).join('');
}

function playerNameEditor(existing = '') {
  return `<label>Spelarnamn
    <input name="name" required maxlength="60" autocomplete="off" value="${esc(existing)}"></label>`;
}

function showNewGame(mode = 'individual', count = 2, selected = []) {
  const team = mode === 'team';
  showDialog('Nytt spel', `
    <form id="new-game">
      <fieldset><legend>Spelform</legend><div class="choices">
        <label><input type="radio" name="mode" value="individual" ${team ? '' : 'checked'}> Individuellt</label>
        <label><input type="radio" name="mode" value="team" ${team ? 'checked' : ''}> Lagspel</label>
      </div></fieldset>
      ${team ? '' : `<label>Antal spelare
        <select name="count"><option value="2">2 spelare</option>
          <option value="3" ${count === 3 ? 'selected' : ''}>3 spelare</option></select></label>`}
      ${Array.from({ length: team ? 4 : count }, (_, i) => `
        ${team && i % 2 === 0 ? `<h3>Lag ${i / 2 + 1}</h3>` : ''}
        <div class="slot"><label>Spelare ${team ? i % 2 + 1 : i + 1}
          <select name="player" aria-label="${team ? `Lag ${Math.floor(i / 2) + 1}, spelare ${i % 2 + 1}` : `Spelare ${i + 1}`}">${playerOptions(selected[i])}</select>
        </label><button type="button" class="text-button" data-add="${i}" aria-label="Skapa spelare ${i + 1}">+ Skapa</button></div>`).join('')}
      <p class="form-error" role="alert"></p>
      <button class="primary full">Starta spel</button>
    </form>`);
  const form = dialog.querySelector('#new-game');
  const current = () => new FormData(form).getAll('player');
  form.addEventListener('change', event => {
    if (event.target.name === 'mode' || event.target.name === 'count') {
      showNewGame(form.elements.mode.value, Number(form.elements.count?.value ?? count), current());
      const control = dialog.querySelector(`[name="${event.target.name}"]:checked`) ??
        dialog.querySelector(`[name="${event.target.name}"]`);
      control?.focus();
    }
  });
  form.addEventListener('click', event => {
    const button = event.target.closest('[data-add]');
    if (!button) return;
    const slot = Number(button.dataset.add);
    const previous = current();
    showPlayerForm(null, player => {
      if (player) previous[slot] = player.id;
      showNewGame(mode, count, previous);
      dialog.querySelectorAll('select[name=player]')[slot]?.focus();
    });
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const ids = current();
    if (ids.some(id => !id) || new Set(ids).size !== ids.length) {
      form.querySelector('.form-error').textContent = 'Välj olika spelare på alla platser.';
      return;
    }
    startGame(mode, team ? [ids.slice(0, 2), ids.slice(2)] : ids.map(id => [id]));
  });
}

function showPlayerForm(player, done) {
  showDialog(player ? 'Ändra spelarnamn' : 'Skapa spelare', `
    <form id="player-form">${playerNameEditor(player?.name)}
      <p class="form-error" role="alert"></p>
      <div class="actions"><button type="button" class="secondary" id="cancel-player">Tillbaka</button>
        <button class="primary">Spara spelare</button></div>
    </form>`);
  const form = dialog.querySelector('#player-form');
  dialog.querySelector('#cancel-player').onclick = () => done(null);
  form.onsubmit = event => {
    event.preventDefault();
    const value = cleanName(form.elements.name.value);
    const error = form.querySelector('.form-error');
    if (!value) {
      error.textContent = 'Ange ett spelarnamn.';
      return;
    }
    const next = { id: player?.id ?? crypto.randomUUID(), name: value };
    const players = player ? data.players.map(item => item.id === player.id ? next : item) : [...data.players, next];
    if (persist({ ...data, players }, error)) done(next);
  };
  form.elements.name.focus();
}

function showRound(game, number, initialSide) {
  const outcome = result(game);
  if (number > game.rounds.length + 1 || (outcome.complete && number > game.rounds.length)) {
    announce(outcome.complete ? 'Spelet är avslutat.' : `Registrera omgång ${game.rounds.length + 1} först.`);
    return;
  }
  const original = game.rounds[number - 1];
  const saved = game.drafts[number];
  const draft = structuredClone(saved ?? original ?? emptyRound());
  const ids = playerIds(game);
  const required = requiredAttempts(game, number);
  draft.attempts = ids.filter(id => draft.attempts.includes(id) || required.includes(id));
  const isKokanRound = number >= KOKAN_START;
  showDialog(`Omgång ${number}`, `<form id="round-form">
    <div id="round-fields"></div>
    <p class="form-error" role="alert"></p>
    <p class="muted" id="round-note"></p>
    <div class="actions">
      ${saved ? '<button type="button" class="secondary" id="reset-round">Återställ utkast</button>' : ''}
      <button class="primary">${original ? 'Spara korrigering' : 'Registrera omgång'}</button>
    </div>
  </form>`);
  const form = dialog.querySelector('#round-form');
  const fields = form.querySelector('#round-fields');
  const error = form.querySelector('.form-error');
  const note = form.querySelector('#round-note');
  const updateNote = () => {
    const eighth = game.rounds[7];
    if (number === KOKAN_START && eighth &&
        (draft.success || draft.attempts.some(id => !eighth.attempts.includes(id)))) {
      note.textContent = draft.success
        ? 'Omgång 8 sparas som utkast eftersom Kokan avgör spelet i omgång 7.'
        : 'Omgång 8 sparas som utkast och behöver bekräftas med de obligatoriska försöken.';
    } else note.textContent = 'Påbörjad inmatning sparas som utkast.';
  };
  const saveDraft = () => {
    error.textContent = '';
    updateNote();
    const current = gameById(game.id);
    return updateGame({ ...current, drafts: { ...current.drafts, [number]: structuredClone(draft) } }, error);
  };

  function drawFields() {
    const handIds = handPlayers(game, draft);
    const selectId = draft.success ? `k:${draft.success}` : draft.winner;
    fields.innerHTML = `
      ${isKokanRound ? `<fieldset class="kokan-options"><legend>Kokanförsök</legend>
        ${ids.map(id => `<label class="check-row"><input type="checkbox" name="attempt" value="${id}"
          ${draft.attempts.includes(id) ? 'checked' : ''} ${required.includes(id) ? 'disabled' : ''}>
          <span>${esc(name(id))}${required.includes(id) ? ' <small>obligatoriskt</small>' : ''}
          ${draft.success === id ? ' <small class="good">lyckades</small>' :
            draft.attempts.includes(id) && draft.success ? ' <small>avbrutet</small>' :
            draft.attempts.includes(id) && draft.winner ? ' <small>misslyckat</small>' : ''}</span></label>`).join('')}
      </fieldset>` : ''}
      <label>Omgångsvinnare
        <select name="winner">
          <option value="">Välj vinnare</option>
          ${ids.map(id => `<option value="${id}" ${selectId === id ? 'selected' : ''}>${esc(name(id))}</option>`).join('')}
          ${draft.attempts.length ? `<optgroup label="Lyckad Kokan">${draft.attempts.map(id => `
            <option value="k:${id}" ${selectId === `k:${id}` ? 'selected' : ''}>${esc(name(id))} · Kokan</option>`).join('')}</optgroup>` : ''}
        </select>
      </label>
      ${draft.success ? '<p class="good">Lyckad Kokan avgör spelet direkt.</p>' : ''}
      ${draft.winner ? game.sides.map((side, index) => index === sideOf(game, draft.winner) ? '' : `
        ${game.mode === 'team' ? `<h3>${esc(sideName(side))}</h3>` : ''}
        ${side.map(id => handIds.includes(id) ? `<div class="point-field">
          <label>${esc(name(id))} · handpoäng
            <input name="hand" data-hand="${id}" type="text" inputmode="numeric" autocomplete="off"
              value="${esc(draft.hands[id] ?? '')}"></label>
          <button type="button" class="secondary" aria-label="Sätt 100 för ${esc(name(id))}" data-hundred="${id}">100</button>
        </div>` : `<p class="fixed-points"><span>${esc(name(id))}</span><strong>50<sup>K</sup></strong></p>`).join('')}
      `).join('') : ''}
    `;
    updateNote();
  }
  drawFields();
  if (original || saved) {
    const matching = game.sides[initialSide]
      .map(id => fields.querySelector(`[data-hand="${id}"]`)).find(Boolean);
    if (matching) matching.setAttribute('data-selected-side', '');
  }

  fields.addEventListener('change', event => {
    if (event.target.name === 'winner') {
      const value = event.target.value;
      draft.success = value.startsWith('k:') ? value.slice(2) : '';
      draft.winner = draft.success ? '' : value;
      saveDraft();
      drawFields();
      fields.querySelector('[name=winner]').focus();
    }
    if (event.target.name === 'attempt') {
      const id = event.target.value;
      draft.attempts = event.target.checked
        ? ids.filter(item => item === id || draft.attempts.includes(item))
        : draft.attempts.filter(item => item !== id);
      if (!draft.attempts.includes(draft.success)) draft.success = '';
      saveDraft();
      drawFields();
      fields.querySelector(`[name=attempt][value="${id}"]`).focus();
    }
  });
  fields.addEventListener('input', event => {
    if (event.target.name !== 'hand') return;
    draft.hands[event.target.dataset.hand] = event.target.value;
    saveDraft();
  });
  fields.addEventListener('click', event => {
    const button = event.target.closest('[data-hundred]');
    if (!button) return;
    const id = button.dataset.hundred;
    draft.hands[id] = '100';
    fields.querySelector(`[data-hand="${id}"]`).value = '100';
    saveDraft();
  });
  form.querySelector('#reset-round')?.addEventListener('click', () => {
    const current = gameById(game.id);
    const drafts = { ...current.drafts };
    delete drafts[number];
    if (updateGame({ ...current, drafts }, error)) showRound(gameById(game.id), number, initialSide);
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    try {
      const current = gameById(game.id);
      if (!updateGame(saveRound(current, number, draft), error)) return;
      dialog.close();
      render();
    } catch (failure) {
      error.textContent = failure.message;
    }
  });
}

function formatAverage(total, count) {
  if (!count) return '—';
  const divisor = BigInt(count);
  const tenths = (total * 10n + divisor / 2n) / divisor;
  return `${integerFormat.format(tenths / 10n)},${tenths % 10n}`;
}

function renderStats() {
  const players = [...data.players].sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  const player = players.find(item => item.id === statsPlayer) ?? players[0];
  const row = player && statistics(data.players, data.games, filter)[player.id];
  main.innerHTML = `<h1>Statistik</h1>
    <div class="stats-filters">
      <label>Spelform<select id="stats-mode">
        <option value="all" ${filter === 'all' ? 'selected' : ''}>Samtliga</option>
        ${Object.entries(modeName).map(([id, label]) => `<option value="${id}" ${filter === id ? 'selected' : ''}>${label}</option>`).join('')}
      </select></label>
      ${player ? `<label>Spelare<select id="stats-player">${players.map(item => `
        <option value="${item.id}" ${item === player ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}</select></label>` : ''}
    </div>
    ${row ? `<dl class="stats-list">${[
      ['Spelade spel', row.played],
      ['Vinster', row.wins],
      ['Förluster', row.losses],
      ['Oavgjorda spel', row.ties],
      ['Vinstprocent', row.played ? percentFormat.format(row.wins / row.played) : '—'],
      ['Genomsnittlig handpoäng vid förlust', formatAverage(row.handTotal, row.handCount)],
      ['Vunna omgångar', row.rounds],
      ['Kokanförsök', row.attempts],
      ['Lyckade Kokanförsök', row.successes],
      ['Andel lyckade Kokanförsök', row.attempts ? percentFormat.format(row.successes / row.attempts) : '—'],
    ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`
    : '<p class="empty">Skapa en spelare för att se spelarstatistik.</p>'}
  `;
}

function renderSettings() {
  main.innerHTML = `<h1>Inställningar</h1>
    <section class="panel"><h2>Utseende</h2>
      <label>Färgläge<select id="theme">
        ${THEMES.map((value, i) => `<option value="${value}" ${data.theme === value ? 'selected' : ''}>
          ${['Följ systemet', 'Ljust', 'Mörkt'][i]}</option>`).join('')}
      </select></label>
    </section>
    <section class="panel"><div class="page-heading">
      <h2>Spelare</h2><button class="text-button" data-action="player">+ Skapa spelare</button>
    </div>
    ${data.players.length ? `<ul class="players">${[...data.players].sort((a, b) => a.name.localeCompare(b.name, 'sv'))
      .map(player => `<li><span>${esc(player.name)}</span><button class="text-button"
        aria-label="Ändra namn på ${esc(player.name)}" data-player="${player.id}">Ändra</button></li>`).join('')}</ul>`
    : '<p class="muted">Inga sparade spelare.</p>'}</section>
    <section class="panel">
      <h2>Export och import</h2>
      <p class="muted">Dela spelare och avslutade spel som en fil. Befintliga uppgifter behålls vid import.</p>
      <div class="actions">
        <button class="secondary" data-action="export">Exportera</button>
        <label class="secondary file-label">Importera
          <input type="file" id="import" accept=".json,application/json">
        </label>
      </div>
    </section>`;
}

function exportFile() {
  const content = JSON.stringify(exportData(data), null, 2);
  return new File([content], `kokan-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' });
}

function download(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function showExport() {
  const file = exportFile();
  const share = typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] });
  showDialog('Exportera Kokan', `
    <p>Exporten innehåller spelarregistret och alla avslutade spel.</p>
    <div class="actions">
      ${share ? '<button class="primary" id="share-file">Dela fil</button>' : ''}
      <button class="${share ? 'secondary' : 'primary'}" id="download-file">Spara fil</button>
    </div>
    <p class="form-error" role="alert"></p>`);
  dialog.querySelector('#download-file').onclick = () => {
    download(file);
    dialog.close();
  };
  if (share) dialog.querySelector('#share-file').onclick = async () => {
    try {
      await navigator.share({ files: [file], title: 'Kokan' });
      dialog.close();
    } catch (error) {
      if (error.name !== 'AbortError') {
        dialog.querySelector('.form-error').textContent = 'Delning misslyckades. Du kan spara filen och dela den från Filer.';
      }
    }
  };
}

async function importFile(file) {
  if (!file) return;
  try {
    const imported = JSON.parse(await file.text());
    const summary = mergeImport(data, imported);
    showDialog('Importera Kokan', `<p>${summary.players} nya spelare och ${summary.games} nya avslutade spel.
      ${summary.skipped ? `${summary.skipped} befintliga poster behålls.` : ''}</p>
      <button class="primary" id="confirm-import">${summary.players || summary.games ? 'Importera' : 'Klart'}</button>`);
    dialog.querySelector('#confirm-import').onclick = () => {
      const current = mergeImport(data, imported);
      if (!persist(current.data)) return;
      dialog.close();
      render();
      announce('Importen är klar.');
    };
  } catch {
    announce('Filen kunde inte läsas som en giltig Kokan-export.', true);
  }
}

function showDelete(game) {
  showDialog('Radera spelet?', `<p>${esc(names(game.sides))} · ${dateFormat.format(new Date(game.date))}</p>
    <p>Spelet tas bort från historiken och spelarstatistiken räknas om.</p>
    <div class="actions"><button class="secondary" data-close>Avbryt</button>
      <button id="delete-game" class="danger-button">Radera spel</button></div>`);
  dialog.querySelector('#delete-game').onclick = () => {
    if (!persist({ ...data, games: data.games.filter(item => item.id !== game.id) })) return;
    dialog.close();
    activeId = null;
    render();
  };
}

function editPlayer(player) {
  showPlayerForm(player, () => {
    dialog.close();
    render();
  });
}

dialog.addEventListener('click', event => {
  if (event.target.closest('[data-close]')) dialog.close();
});
dialog.addEventListener('close', () => {
  if (data && (tab === 'play' || tab === 'history')) render();
});

nav.addEventListener('click', event => {
  const button = event.target.closest('[data-tab]');
  if (!button) return;
  tab = button.dataset.tab;
  activeId = null;
  render();
  window.scrollTo(0, 0);
});

main.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const game = gameById(activeId);
  if (button.dataset.round) showRound(game, Number(button.dataset.round), Number(button.dataset.side));
  if (button.dataset.game) openGame(button.dataset.game);
  if (button.dataset.player) editPlayer(data.players.find(player => player.id === button.dataset.player));
  switch (button.dataset.action) {
    case 'new': showNewGame(); break;
    case 'back': activeId = null; render(); break;
    case 'rematch': startGame(game.mode, game.sides); break;
    case 'delete': showDelete(game); break;
    case 'player': editPlayer(null); break;
    case 'export': showExport(); break;
  }
});

main.addEventListener('change', event => {
  const control = event.target;
  if (control.id === 'theme') {
    if (persist({ ...data, theme: control.value })) applyTheme();
    else control.value = data.theme;
  }
  if (control.id === 'stats-mode' || control.id === 'stats-player') {
    if (control.id === 'stats-mode') filter = control.value;
    else statsPlayer = control.value;
    renderStats();
    main.querySelector('#' + control.id).focus();
  }
  if (control.id === 'import') {
    importFile(control.files[0]);
    control.value = '';
  }
});

function load() {
  try {
    data = loadState(localStorage);
    applyTheme();
    render();
  } catch {
    data = undefined;
    if (dialog.open) dialog.close();
    nav.replaceChildren();
    main.innerHTML = '<h1>Sparade uppgifter kunde inte öppnas</h1><p>Kontrollera att lokal lagring är tillgänglig och öppna appen igen. Inga uppgifter har skrivits över.</p>';
  }
}

window.addEventListener('storage', event => {
  if (event.key !== STORAGE_KEY && event.key !== null) return;
  if (dialog.open) dialog.close();
  load();
});
systemDark.addEventListener('change', () => { if (data) applyTheme(); });
load();

if ('serviceWorker' in navigator) {
  let controlled = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (controlled) location.reload();
    controlled = true;
  });
  navigator.serviceWorker.register('./sw.js').then(registration => {
    const showUpdate = () => { update.hidden = !registration.waiting || !controlled; };
    registration.addEventListener('updatefound', () =>
      registration.installing?.addEventListener('statechange', showUpdate));
    update.querySelector('button').onclick = () => registration.waiting?.postMessage('activate-update');
    showUpdate();
  }).catch(() => announce('Offlineläget kunde inte förberedas.', true));
}
