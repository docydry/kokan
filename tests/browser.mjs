import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';

const debug = process.env.KOKAN_CHROME_DEBUG ?? 'http://127.0.0.1:9225';
const mime = { html: 'text/html', css: 'text/css', mjs: 'text/javascript', js: 'text/javascript',
  png: 'image/png', webmanifest: 'application/manifest+json' };
let updated = false;
const server = createServer(async (req, res) => {
  const match = /^\/kokan\/((?:icons\/)?[\w.-]+)?$/.exec(req.url);
  if (!match) { res.writeHead(404).end(); return; }
  const path = match[1] ?? 'index.html';
  try {
    let content = await readFile(new URL('../docs/' + path, import.meta.url));
    if (updated && path === 'sw.js') content = content.toString().replace("1.0.0", "1.0.1-test");
    if (updated && path === 'index.html') content = content.toString().replace('<title>Kokan</title>', '<title>Kokan testuppdatering</title>');
    res.writeHead(200, {
      'Content-Type': mime[path.split('.').at(-1)], 'Cache-Control': 'no-store',
    }).end(content);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/kokan/`;

async function cdp(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let counter = 0;
  const pending = new Map();
  const events = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) { events.push(message); return; }
    const callback = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) callback.reject(new Error(message.error.message));
    else callback.resolve(message.result);
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++counter;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return { call, events, close: () => socket.close() };
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(check, label) {
  for (let i = 0; i < 80; i++) {
    if (await check()) return;
    await sleep(100);
  }
  throw new Error('Timed out: ' + label);
}
let browser;
let context;
try {
  const version = await fetch(debug + '/json/version').then(response => response.json());
  browser = await cdp(version.webSocketDebuggerUrl);
  const call = browser.call;
  context = (await call('Target.createBrowserContext')).browserContextId;
  let targetId;
  let session;
  const page = (method, params) => call(method, params, session);
  async function evaluate(expression) {
    const response = await page('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? expression);
    return response.result.value;
  }
  async function open(destination = url) {
    ({ targetId } = await call('Target.createTarget', { url: 'about:blank', browserContextId: context }));
    session = (await call('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await page('Network.enable');
    await page('Runtime.enable');
    await page('Page.enable');
    await page('DOM.enable');
    await page('Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    });
    await page('Emulation.setTouchEmulationEnabled', { enabled: true });
    await page('Page.navigate', { url: destination });
    if (destination === url) {
      await wait(() => evaluate('document.querySelector("#nav")?.children.length === 4'), 'App start');
    }
  }
  const q = selector => 'document.querySelector(' + JSON.stringify(selector) + ')';
  const click = selector => evaluate(q(selector) + '.click()');
  const get = selector => evaluate(q(selector) + '?.textContent.trim()');
  const fill = (selector, value, type = 'input') => evaluate(
    `(() => { const field = ${q(selector)}; field.value = ${JSON.stringify(value)};
      field.dispatchEvent(new Event('${type}', { bubbles: true })); })()`);
  const read = () => evaluate('JSON.parse(localStorage.getItem("kokan.data"))');
  const options = async (ids) => {
    for (const [index, id] of ids.entries()) {
      await evaluate(`document.querySelectorAll('#new-game select[name=player]')[${index}].value = '${id}'`);
    }
  };
  const submitRound = () => click('#round-form button.primary');
  const scoreCell = (i, side) => `.score[data-round="${i}"][data-side="${side}"]`;
  const points = id => `[data-hand="${id}"]`;
  const attempt = id => `[name=attempt][value="${id}"]`;
  const winner = id => fill('#round-form [name=winner]', id, 'change');
  const createPlayer = async (index, label) => {
    await click(`[data-add="${index}"]`);
    await fill('#player-form [name=name]', label);
    await click('#player-form .primary');
  };

  await open();
  assert.equal(await get('h1'), 'Spel');
  await click('[data-action=new]');
  await createPlayer(0, 'Alba');
  await createPlayer(1, 'Bo');
  await click('#new-game .primary');
  const [a, b] = (await read()).players.map(player => player.id);
  assert.equal(await get('h1'), 'Poängtabell');
  assert.equal(await evaluate('document.querySelectorAll(".score:empty").length'), 16);
  await click(scoreCell(1, 1));
  await winner(a);
  await fill(points(b), '1');
  await submitRound();
  assert.match(await get('.form-error'), /heltal/);
  await click(`[data-hundred="${b}"]`);
  assert.equal(await evaluate(q(points(b)) + '.value'), '100');
  await submitRound();
  assert.equal(await get(scoreCell(1, 0)), 'x');
  assert.equal(await get(scoreCell(1, 1)), '100');
  assert.equal(await get('tfoot td'), '−25');
  await click(scoreCell(2, 1));
  await winner(b);
  await fill(points(a), '102');
  await click('[data-close]');
  await click('[data-tab=play]');
  await click('[data-action=new]');
  await fill('#new-game [name=count]', '3', 'change');
  await options([a, b]);
  await createPlayer(2, 'Cilla');
  const c = (await read()).players[2].id;
  await click('#new-game .primary');
  await click(scoreCell(1, 2));
  await winner(a);
  await fill(points(b), '2');
  await fill(points(c), '130');
  await submitRound();
  assert.equal(await get(scoreCell(1, 2)), '130');
  await click('[data-tab=play]');
  assert.equal(await evaluate('document.querySelectorAll(".game-card").length'), 2);
  const firstGame = (await read()).games[0].id;

  await call('Target.closeTarget', { targetId });
  await open();
  await click(`[data-game="${firstGame}"]`);
  await click(scoreCell(2, 0));
  assert.equal(await evaluate(q(points(a)) + '.value'), '102');
  await submitRound();
  assert.equal(await get(scoreCell(2, 0)), '102');
  await click('[data-tab=play]');
  await click('[data-action=new]');
  await click('[name=mode][value=team]');
  await options([a, b, c]);
  await createPlayer(3, 'Dani');
  const d = (await read()).players[3].id;
  await click('#new-game .primary');
  const teamId = (await read()).games.at(-1).id;
  for (let i = 1; i <= 6; i++) {
    await click(scoreCell(i, 1));
    await winner(a);
    await fill(points(c), '2');
    await fill(points(d), '120');
    await submitRound();
  }
  assert.equal(await get(scoreCell(6, 1)), '122');
  assert(await evaluate('document.documentElement.scrollWidth <= 390 && document.querySelectorAll(".score-table tbody tr").length === 8'));
  await click(scoreCell(7, 1));
  for (const id of [b, c, d]) await click(attempt(id));
  await winner(a);
  await submitRound();
  assert.equal(await get(scoreCell(7, 0)), 'xK');
  assert.equal(await get(scoreCell(7, 1)), '100K');
  await click(scoreCell(8, 1));
  assert(await evaluate([b, c, d].map(id => q(attempt(id)) + '.checked && ' + q(attempt(id)) + '.disabled').join(' && ')));
  await winner('k:' + d);
  await submitRound();
  assert.equal(await get(scoreCell(8, 1)), 'K');
  assert.match(await get('.standing'), /Cilla & Dani vann med Kokan/);

  await click('[data-tab=history]');
  assert.match(await get('.game-card'), /vann med Kokan/);
  await click('[data-tab=stats]');
  await fill('#stats-mode', 'individual', 'change');
  assert.equal(await get('.stats-list dd'), '0');
  await fill('#stats-mode', 'team', 'change');
  await fill('#stats-player', d, 'change');
  assert.equal(await get('.stats-list dd'), '1');
  await click('[data-tab=history]');
  await click(`[data-game="${teamId}"]`);
  await click(scoreCell(8, 0));
  await winner(a);
  await submitRound();
  assert.match(await get('.standing'), /Alba & Bo vann$/);
  await click('[data-tab=settings]');
  await click(`[data-player="${d}"]`);
  await fill('#player-form [name=name]', 'Dani ny');
  await click('#player-form .primary');
  assert.equal((await read()).players[3].id, d);
  await fill('#theme', 'dark', 'change');
  assert.equal(await evaluate('getComputedStyle(document.documentElement).colorScheme'), 'dark');
  await fill('#theme', 'light', 'change');
  assert.equal(await evaluate('getComputedStyle(document.documentElement).colorScheme'), 'light');
  await fill('#theme', 'system', 'change');
  await page('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  assert.equal(await evaluate('getComputedStyle(document.documentElement).colorScheme'), 'dark');

  const temp = await mkdtemp(join(tmpdir(), 'kokan-browser-'));
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: temp, browserContextId: context, eventsEnabled: true });
  await click('[data-action=export]');
  await click('#download-file');
  let file;
  await wait(() => {
    file = browser.events.find(event => event.method === 'Browser.downloadWillBegin')?.params?.suggestedFilename;
    return browser.events.some(event => event.method === 'Browser.downloadProgress' && event.params.state === 'completed');
  }, 'JSON export');
  const exported = JSON.parse(await readFile(join(temp, file), 'utf8'));
  assert.equal(exported.games.length, 1);
  assert.equal(exported.games[0].id, teamId);
  async function upload(path) {
    const { root } = await page('DOM.getDocument');
    const { nodeId } = await page('DOM.querySelector', { nodeId: root.nodeId, selector: '#import' });
    await page('DOM.setFileInputFiles', { nodeId, files: [path] });
    await wait(() => evaluate('document.querySelector("#dialog").open'), 'Import preview');
  }
  await upload(join(temp, file));
  assert.match(await get('#dialog p'), /0 nya spelare och 0 nya avslutade spel/);
  await click('#confirm-import');

  await click('[data-tab=history]');
  await click(`[data-game="${teamId}"]`);
  await click('[data-action=delete]');
  await click('#delete-game');
  await click('[data-tab=stats]');
  assert.equal(await get('.stats-list dd'), '0');
  await click('[data-tab=settings]');
  const renamedExport = join(dirname(join(temp, file)), 'återimport.json');
  await writeFile(renamedExport, JSON.stringify(exported));
  await upload(renamedExport);
  assert.match(await get('#dialog p'), /0 nya spelare och 1 nya avslutade spel/);
  await click('#confirm-import');
  assert.equal((await read()).games.length, 3);

  const manifest = await page('Page.getAppManifest');
  assert.equal(manifest.errors.length, 0);
  assert.equal(JSON.parse(manifest.data).display, 'standalone');
  await wait(() => evaluate('navigator.serviceWorker.getRegistration().then(r => Boolean(r?.active))'), 'Service worker install');
  await page('Page.reload');
  await wait(() => evaluate('Boolean(navigator.serviceWorker?.controller)'), 'Service worker control');
  const snapshot = await read();
  await page('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  });
  await page('Page.reload');
  await wait(() => evaluate('document.querySelector("#nav")?.children.length === 4'), 'Offline start');
  assert.deepEqual(await read(), snapshot);
  await page('Network.emulateNetworkConditions', {
    offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1,
  });
  updated = true;
  await evaluate('navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)');
  await wait(() => evaluate('navigator.serviceWorker.getRegistration().then(r => r.waiting?.state === "installed")'), 'Update staged');
  await wait(() => evaluate('document.querySelector("#update")?.hidden === false'), 'Update visible');
  await click('#update button');
  await wait(() => evaluate('document.title === "Kokan testuppdatering"'), 'New shell');
  assert.deepEqual(await read(), snapshot);
  const requests = browser.events.filter(event => event.method === 'Network.requestWillBeSent');
  assert(requests.every(event => event.params.request.url.startsWith(new URL(url).origin + '/') ||
    event.params.request.url.startsWith('blob:') || event.params.request.url === 'about:blank'));
  const errors = browser.events.filter(event => event.method === 'Runtime.exceptionThrown');
  assert.deepEqual(errors.map(event => event.params.exceptionDetails.text), []);
  console.log('Chrome: UI, lagring, offline, manifest, appuppdatering, export/import och nätverk godkända.');
} finally {
  if (context) await browser.call('Target.disposeBrowserContext', { browserContextId: context });
  browser?.close();
  server.close();
}
