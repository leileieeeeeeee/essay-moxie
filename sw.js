'use strict';
const APP_VERSION = '2026-12-22-labeled-probability';
const CACHE_PREFIX = 'ielts-offline-app-';
const APP_ASSETS = [
  './index.html', './app.js?v=4410', './styles.css?v=448', './manifest.webmanifest',
  './icon.svg', './icon-192.png', './icon-512.png', './apple-touch-icon.png',
  './lib/training.js', './lib/ai.js?v=4410', './lib/ai-contracts.js?v=4410', './lib/sync.js?v=449', './lib/sync.js', './lib/offline.js',
  './ui/state.js?v=448', './ui/charts.js'
];
const BASE = new URL('./', self.location.href);
const METADATA_URL = new URL('./__ielts_offline_manifest__', BASE).href;
const assetURLs = APP_ASSETS.map(path => new URL(path, BASE).href);
const assetPaths = new Set(assetURLs.map(url => new URL(url).pathname));
let activeCache = null, preparing = null;
function allowedAssetURL(value, compatible = false) {
  try {
    const url = new URL(value);
    const relative = url.pathname.startsWith(BASE.pathname) ? url.pathname.slice(BASE.pathname.length) : '';
    const oldModule = compatible && !relative.includes('..') && /^(?:lib|ui)\/[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.js$/.test(relative);
    if (url.origin !== BASE.origin || (!assetPaths.has(url.pathname) && !oldModule) || url.hash) return false;
    if(['lib/ai.js','lib/ai-contracts.js','lib/sync.js','ui/state.js'].includes(relative))return !url.search||/^\?v=\d+$/.test(url.search);
    return /\/(?:app\.js|styles\.css)$/.test(url.pathname) ? /^\?v=\d+$/.test(url.search) : !url.search;
  } catch { return false; }
}

// Only the explicit prepare action fetches and verifies the application cache.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function validResponse(response, url) {
  if (!response || !response.ok || response.status !== 200 || response.redirected || response.type === 'opaque' || response.type === 'opaqueredirect') return false;
  const pathname = new URL(url).pathname, mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (pathname.endsWith('/index.html')) {
    if (mime !== 'text/html') return false;
    const text = await response.clone().text();
    return text.includes('<!-- ielts-offline-app:v1 -->') && /\bid=["']app["']/.test(text) && /app\.js\?v=\d+/.test(text);
  }
  if (pathname.endsWith('.js')) {
    if (!['text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript'].includes(mime)) return false;
    const text = (await response.clone().text()).trimStart();
    return Boolean(text) && !/^(?:<!doctype|<html|<head|<body)/i.test(text);
  }
  if (pathname.endsWith('.css')) { const text = (await response.clone().text()).trim(); return mime === 'text/css' && Boolean(text) && !text.startsWith('<'); }
  if (pathname.endsWith('.webmanifest')) {
    if (!['application/manifest+json', 'application/json'].includes(mime)) return false;
    try { const value = await response.clone().json(); return value.start_url === './' && value.scope === './' && Array.isArray(value.icons); } catch { return false; }
  }
  if (pathname.endsWith('.svg')) return mime === 'image/svg+xml' && /<svg\b/.test(await response.clone().text());
  if (pathname.endsWith('.png')) {
    if (mime !== 'image/png') return false;
    const bytes = new Uint8Array(await response.clone().arrayBuffer());
    return bytes.length > 24 && [137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value);
  }
  return false;
}
async function inspectCache(name, {current = false} = {}) {
  try {
    const cache = await caches.open(name), marker = await cache.match(METADATA_URL);
    if (!marker) return null;
    const data = await marker.json();
    if (data.format !== 1 || typeof data.version !== 'string' || !Array.isArray(data.assets) || !data.assets.length || data.assets.length > 100 || new Set(data.assets).size !== data.assets.length || data.assets.some(url => !allowedAssetURL(url, true))) return null;
    if (current && (data.version !== APP_VERSION || data.assets.length !== assetURLs.length || data.assets.some((url, index) => url !== assetURLs[index]))) return null;
    for (const path of ['./index.html', './app.js', './styles.css', './manifest.webmanifest', './lib/offline.js']) if (!data.assets.some(url => new URL(url).pathname === new URL(path, BASE).pathname)) return null;
    for (const url of data.assets) if (!await validResponse(await cache.match(url), url)) return null;
    const shell = await (await cache.match(new URL('./index.html', BASE).href)).text();
    for (const name of ['app.js', 'styles.css']) { const asset = data.assets.find(url => new URL(url).pathname.endsWith('/' + name)); if (!asset || !shell.includes(name + new URL(asset).search)) return null; }
    return {name, cache, preparedAt: data.preparedAt, version: data.version, assetCount: data.assets.length, assets: new Set(data.assets)};
  } catch { return null; }
}
async function findCompleteCache({verify = false} = {}) {
  if (activeCache && !verify) return activeCache;
  const names = (await caches.keys()).filter(name => name.startsWith(CACHE_PREFIX)).sort().reverse();
  for (const name of names) { const result = await inspectCache(name); if (result) { activeCache = result; return result; } }
  activeCache = null; return null;
}
async function status() {
  const found = await findCompleteCache({verify: true});
  return {appReady: Boolean(found), assetCount: found?.assetCount || 0, version: found?.version || APP_VERSION, updateAvailable: Boolean(found && found.version !== APP_VERSION), preparedAt: found?.preparedAt || null};
}
async function fetchAsset(url) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(new Request(url, {method: 'GET', cache: 'reload', credentials: 'same-origin', redirect: 'error', signal: controller.signal}));
    if (!await validResponse(response, url)) throw new Error('程序文件缺失、重定向或不是预期格式：' + new URL(url).pathname.split('/').pop());
    return response;
  } finally { clearTimeout(timer); }
}
async function prepare(notify = () => {}) {
  // A staging cache never becomes active until every allowlisted response passes.
  const name = CACHE_PREFIX + APP_VERSION + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const cache = await caches.open(name);
  try {
    let completed = 0;
    for (let offset = 0; offset < assetURLs.length; offset += 4) {
      const batch = await Promise.allSettled(assetURLs.slice(offset, offset + 4).map(async url => {
        const response = await fetchAsset(url); await cache.put(url, response);
        completed++; notify({type: 'IELTS_OFFLINE_PROGRESS', message: '正在保存程序文件', completed, total: assetURLs.length});
      }));
      const failed = batch.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
    }
    await cache.put(METADATA_URL, new Response(JSON.stringify({format: 1, version: APP_VERSION, assets: assetURLs, preparedAt: new Date().toISOString()}), {headers: {'Content-Type': 'application/json'}}));
    const verified = await inspectCache(name, {current: true});
    if (!verified) throw new Error('程序缓存未通过完整性检查。');
    activeCache = verified;
    // Keep one previous complete cache for a failed or interrupted future update.
    const names = (await caches.keys()).filter(value => value.startsWith(CACHE_PREFIX) && value !== name).sort().reverse();
    let retained = false;
    for (const old of names) { if (!retained && await inspectCache(old)) retained = true; else await caches.delete(old); }
    return status();
  } catch (error) {
    await caches.delete(name);
    throw new Error(error?.name === 'QuotaExceededError' ? '设备空间不足，离线程序没有更新。旧缓存和本机练习仍保留。' : '程序文件未全部保存，请联网后重试。旧缓存和本机练习仍保留。');
  }
}
self.addEventListener('message', event => {
  const port = event.ports?.[0], type = event.data?.type;
  if (!port || !['IELTS_OFFLINE_STATUS', 'IELTS_PREPARE_OFFLINE'].includes(type)) return;
  if (event.source?.url) { try { if (new URL(event.source.url).origin !== BASE.origin) return; } catch { return; } }
  event.waitUntil((async () => {
    try {
      let result;
      if (type === 'IELTS_OFFLINE_STATUS') result = await status();
      else {
        if (!preparing) preparing = prepare(value => { try { port.postMessage(value); } catch {} }).finally(() => { preparing = null; });
        result = await preparing;
      }
      port.postMessage({ok: true, status: result});
    } catch (error) { port.postMessage({ok: false, error: error.message || '离线准备未完成，请重试。'}); }
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== BASE.origin) return;
  const isShellNavigation = request.mode === 'navigate' && (url.pathname === BASE.pathname || url.pathname === new URL('./index.html', BASE).pathname);
  const canonical = isShellNavigation ? new URL('./index.html', BASE).href : url.href;
  if (!allowedAssetURL(canonical, true)) return; // auth, APIs, corpus, PDFs and external resources are never cached here.
  event.respondWith((async () => {
    const found = await findCompleteCache();
    if (found?.assets.has(canonical)) { const saved = await found.cache.match(canonical); if (saved) return saved; }
    try { return await fetch(request); }
    catch {
      return new Response(isShellNavigation ? '离线程序尚未准备完整。请联网打开训练页，导入题库后点击“准备离线”。本机练习不会被清除。' : 'Offline application file unavailable', {status: 503, headers: {'Content-Type': 'text/plain; charset=utf-8'}});
    }
  })());
});



