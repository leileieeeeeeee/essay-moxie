import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
import {validateOfflineCorpus, validateImageDataUrl, importOfflineCorpus, loadOfflineCorpus, resolveCorpusImage, exportOfflineCorpus, getOfflineStatus} from '../lib/offline.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=';
const pkg = (title = 'A sample chart') => ({
  schema: 'ielts-offline-corpus-v1', version: 1, exportedAt: '2026-12-02T00:00:00.000Z',
  corpus: {version: 1, audit: {totalPromptCount: 1, task1Count: 1, task2PromptCount: 0}, essays: [{id: 'task1-01', task: 1, number: 1, title, titleZh: '练习图表', topic: '练习', questionType: 'line', questionTypeZh: '折线图', prompt: 'Summarise the information in this test chart.', paragraphs: ['This is an original test fixture.'], imagePaths: ['assets/task1-01.png'], modelAvailable: true}]},
  images: {'assets/task1-01.png': png}
});
function memoryIDB() {
  const state = {record: undefined, failNextWrite: false};
  const api = {open() {
    const request = {};
    queueMicrotask(() => {
      request.result = {
        objectStoreNames: {contains: () => true}, close() {},
        transaction(name, mode) {
          const tx = {error: null, objectStore: () => ({
            get() { const read = {}; queueMicrotask(() => { read.result = structuredClone(state.record); read.onsuccess?.(); tx.oncomplete?.(); }); return read; },
            put(value) { const write = {}; queueMicrotask(() => {
              if (state.failNextWrite) { state.failNextWrite = false; tx.error = new DOMException('Mock quota', 'QuotaExceededError'); write.error = tx.error; tx.onabort?.(); }
              else { state.record = structuredClone(value); write.result = 'active'; write.onsuccess?.(); tx.oncomplete?.(); }
            }); return write; }
          })}; return tx;
        }
      };
      request.onsuccess?.();
    });
    return request;
  }};
  return {api, state};
}
function globals(values) {
  const old = Object.fromEntries(Object.keys(values).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(values)) Object.defineProperty(globalThis, key, {value, configurable: true, writable: true});
  return () => { for (const [key, descriptor] of Object.entries(old)) { if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } };
}

test('valid offline package keeps logical image paths and validates every referenced raster', async () => {
  const checked = await validateOfflineCorpus(pkg());
  assert.equal(checked.metadata.essayCount, 1); assert.equal(checked.metadata.imageCount, 1);
  assert.equal(checked.package.corpus.essays[0].imagePaths[0], 'assets/task1-01.png');
  assert.equal(checked.package.images['assets/task1-01.png'], png);
  assert.equal(validateImageDataUrl(png).width, 1);
  for (const bad of ['https://private.invalid/image.png', 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', 'data:image/png;base64,PGh0bWw+bG9naW48L2h0bWw+']) assert.throws(() => validateImageDataUrl(bad));
  assert.throws(() => validateImageDataUrl('data:image/png;base64,' + 'A'.repeat(6 * 1024 * 1024)), /4 MB/);
});

test('incomplete corpora, missing images, external paths and prototype keys are rejected', async () => {
  const absent = pkg(); delete absent.images['assets/task1-01.png'];
  await assert.rejects(validateOfflineCorpus(absent), /题图/);
  const counts = pkg(); counts.corpus.audit.totalPromptCount = 58;
  await assert.rejects(validateOfflineCorpus(counts), /数量/);
  const external = pkg(); external.corpus.essays[0].imagePaths = ['https://example.invalid/x.png']; external.images = {'https://example.invalid/x.png': png};
  await assert.rejects(validateOfflineCorpus(external), /外部网址/);
  const duplicate = pkg(); duplicate.corpus.essays.push(structuredClone(duplicate.corpus.essays[0]));
  await assert.rejects(validateOfflineCorpus(duplicate), /重复/);
  await assert.rejects(validateOfflineCorpus('{"__proto__":{},"schema":"ielts-offline-corpus-v1"}'), /JSON/);
});

test('validated imports commit atomically; invalid data or quota failure retains the old library and images', async () => {
  const db = memoryIDB(); let network = 0;
  const restore = globals({indexedDB: db.api, fetch: async () => { network++; throw new Error('Network forbidden'); }});
  try {
    assert.equal(await loadOfflineCorpus(), null);
    const result = await importOfflineCorpus(pkg('Old library'));
    assert.equal(result.corpus.essays[0].title, 'Old library'); assert.equal(resolveCorpusImage('assets/task1-01.png'), png);
    const invalid = pkg('Invalid library'); invalid.images = {};
    await assert.rejects(importOfflineCorpus(invalid));
    assert.equal(db.state.record.package.corpus.essays[0].title, 'Old library');
    db.state.failNextWrite = true;
    await assert.rejects(importOfflineCorpus(pkg('Uncommitted library')), /空间不足/);
    assert.equal((await loadOfflineCorpus()).corpus.essays[0].title, 'Old library');
    assert.equal((await exportOfflineCorpus()).corpus.essays[0].title, 'Old library');
    assert.equal(network, 0);
    const stored = JSON.stringify(db.state.record); assert.ok(!stored.includes('apiKey')); assert.ok(!stored.includes('attempts'));
  } finally { restore(); }
});

test('offline readiness requires both complete app cache and complete stored corpus, without network', async () => {
  const db = memoryIDB(); let appReady = true, registrations = 0;
  const restore = globals({
    indexedDB: db.api, caches: {}, isSecureContext: true,
    fetch: async () => { throw new Error('Network forbidden'); },
    navigator: {serviceWorker: {getRegistration: async () => ({active: {postMessage(message, ports) { ports[0].postMessage({ok: true, status: {appReady, assetCount: appReady ? 15 : 0, version: 'test'}}); ports[0].close(); }}}), register: async () => { registrations++; throw new Error('Unexpected registration'); }}}
  });
  try {
    assert.equal((await getOfflineStatus()).ready, false);
    await importOfflineCorpus(pkg()); assert.equal((await getOfflineStatus()).ready, true);
    appReady = false; assert.equal((await getOfflineStatus()).ready, false);
    appReady = true; db.state.record.package.images = {};
    const result = await getOfflineStatus(); assert.equal(result.ready, false); assert.equal(result.corpusReady, false); assert.match(result.error, /题图/);
    assert.equal(registrations, 0);
  } finally { restore(); }
});

function cacheStorage() {
  const maps = new Map();
  const key = value => typeof value === 'string' ? value : value.url;
  return {maps, async keys() { return [...maps.keys()]; }, async delete(name) { return maps.delete(name); }, async open(name) {
    if (!maps.has(name)) maps.set(name, new Map()); const values = maps.get(name);
    return {async match(value) { return values.get(key(value))?.clone(); }, async put(value, response) { values.set(key(value), response.clone()); }, async delete(value) { return values.delete(key(value)); }};
  }};
}
const origin = 'https://offline-ui.test';
function assetResponse(request) {
  const url = new URL(typeof request === 'string' ? request : request.url), path = url.pathname.replace(/^\/essay-moxie\//, '');
  const types = {html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml'};
  return new Response(fs.readFileSync(root + path), {headers: {'Content-Type': types[path.split('.').pop()] || 'application/octet-stream'}});
}
function worker(storage = cacheStorage(), source = fs.readFileSync(root + 'sw.js', 'utf8')) {
  const handlers = {}, calls = []; let network = assetResponse;
  const context = {
    URL, Request, Response, Headers, Uint8Array, AbortController, setTimeout, clearTimeout, console,
    caches: storage,
    fetch: async request => { calls.push(typeof request === 'string' ? request : request.url); return network(request); },
    self: {location: {href: origin + '/essay-moxie/sw.js', origin}, skipWaiting: async () => {}, clients: {claim: async () => {}}, addEventListener: (type, handler) => { handlers[type] = handler; }}
  };
  vm.runInNewContext(source, context);
  return {
    storage, calls,
    setNetwork(fn) { network = fn; },
    async message(type) {
      const responses = []; let done;
      handlers.message({data: {type}, source: {url: origin + '/essay-moxie/'}, ports: [{postMessage: data => responses.push(structuredClone(data))}], waitUntil: promise => { done = promise; }});
      await done; return responses.at(-1);
    },
    async request(path, mode = 'cors', method = 'GET') {
      let response; handlers.fetch({request: {url: new URL(path, origin + '/essay-moxie/').href, method, mode}, respondWith: promise => { response = promise; }}); return response;
    }
  };
}

test('service worker prepares only the app allowlist; cached navigation and modules do not access network', async () => {
  const sw = worker();
  assert.equal((await sw.message('IELTS_OFFLINE_STATUS')).status.appReady, false); assert.equal(sw.calls.length, 0);
  const result = await sw.message('IELTS_PREPARE_OFFLINE');
  assert.equal(result.ok, true); assert.equal(result.status.appReady, true); assert.equal(result.status.assetCount, 16);
  assert.ok(sw.calls.every(url => !/corpus|task1-|\.pdf|supabase|signin|auth/.test(url)));
  assert.ok(sw.calls.some(url => url.endsWith('/lib/offline.js')));
  const count = sw.calls.length;
  sw.setNetwork(() => new Response('You have been blocked', {status: 403}));
  assert.match(await (await sw.request('./', 'navigate')).text(), /ielts-offline-app:v1/);
  assert.match(await (await sw.request('./app.js?v=4410')).text(), /import /);
  assert.equal(sw.calls.length, count);
  for (const path of ['./corpus.json', './assets/task1-01.png', './auth/login', 'https://provider.invalid/v1/chat/completions']) assert.equal(await sw.request(path), undefined);
});

test('a missing app file never reports ready; failed updates preserve the previous complete cache', async () => {
  const sw = worker();
  sw.setNetwork(request => request.url.endsWith('/lib/offline.js') ? new Response('missing', {status: 404}) : assetResponse(request));
  assert.equal((await sw.message('IELTS_PREPARE_OFFLINE')).ok, false);
  assert.equal((await sw.message('IELTS_OFFLINE_STATUS')).status.appReady, false);
  sw.setNetwork(assetResponse); assert.equal((await sw.message('IELTS_PREPARE_OFFLINE')).ok, true);
  const completeNames = await sw.storage.keys();
  sw.setNetwork(request => request.url.endsWith('/index.html') ? new Response('<html>Sign in</html>', {headers: {'Content-Type': 'text/html'}}) : assetResponse(request));
  assert.equal((await sw.message('IELTS_PREPARE_OFFLINE')).ok, false);
  assert.deepEqual(await sw.storage.keys(), completeNames);
  assert.equal((await sw.message('IELTS_OFFLINE_STATUS')).status.appReady, true);
  assert.match(await (await sw.request('./', 'navigate')).text(), /ielts-offline-app:v1/);
  const cache = await sw.storage.open(completeNames[0]); await cache.delete(origin + '/essay-moxie/lib/training.js');
  assert.equal((await sw.message('IELTS_OFFLINE_STATUS')).status.appReady, false);
});

test('HTML disguised as JavaScript and redirected resources cannot enter the application cache', async () => {
  for (const kind of ['html', 'redirect']) {
    const sw = worker();
    sw.setNetwork(request => {
      if (!request.url.includes('/app.js?')) return assetResponse(request);
      if (kind === 'html') return new Response('<html>You have been blocked</html>', {headers: {'Content-Type': 'text/html'}});
      const response = assetResponse(request); Object.defineProperty(response, 'redirected', {value: true}); return response;
    });
    assert.equal((await sw.message('IELTS_PREPARE_OFFLINE')).ok, false);
    assert.equal((await sw.message('IELTS_OFFLINE_STATUS')).status.appReady, false);
  }
});

test('a newer worker can serve the previous complete app while a replacement is not prepared', async () => {
  const sw = worker(); await sw.message('IELTS_PREPARE_OFFLINE');
  const source = fs.readFileSync(root + 'sw.js', 'utf8').replace(/const APP_VERSION = '[^']+'/, "const APP_VERSION = 'test-next-version'").replaceAll('?v=4410', '?v=4411').replace("'./ui/state.js?v=448',", "'./lib/future-module.js', './ui/state.js?v=448',").replace("'./ui/charts.js'", "'./ui/renamed-charts.js'");
  const updated = worker(sw.storage, source); updated.setNetwork(() => { throw new Error('Offline'); });
  const status = await updated.message('IELTS_OFFLINE_STATUS');
  assert.equal(status.status.appReady, true); assert.equal(status.status.updateAvailable, true);
  assert.match(await (await updated.request('./', 'navigate')).text(), /app\.js\?v=4410/);
  assert.equal((await updated.request('./app.js?v=4410')).status, 200); assert.equal(updated.calls.length, 0);
  assert.equal((await updated.request('./ui/charts.js')).status, 200); assert.equal(updated.calls.length, 0);
  assert.equal((await updated.message('IELTS_PREPARE_OFFLINE')).ok, false);
  assert.equal((await updated.message('IELTS_OFFLINE_STATUS')).status.appReady, true);
  const calls = updated.calls.length;
  assert.match(await (await updated.request('./', 'navigate')).text(), /app\.js\?v=4410/);
  assert.equal((await updated.request('./app.js?v=4410')).status, 200); assert.equal(updated.calls.length, calls);
  assert.equal((await updated.request('./ui/charts.js')).status, 200); assert.equal(updated.calls.length, calls);
});



