// Private learning material stays in this browser. This module never contacts AI.
export const CORPUS_PACKAGE_SCHEMA = 'ielts-offline-corpus-v1';
export const OFFLINE_DB_NAME = 'jamin-ielts-offline-v1';
export const OFFLINE_LIMITS = Object.freeze({packageBytes: 32 * 1024 * 1024, imageBytes: 4 * 1024 * 1024, imageTotalBytes: 20 * 1024 * 1024, imageCount: 200, essayCount: 500, imagePixels: 40_000_000});
const STORE = 'corpus', ACTIVE = 'active';
let activePackage = null, activeStoredAt = null, packageRevision = 0;
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const clone = value => JSON.parse(JSON.stringify(value));
const progress = (fn, message, completed = 0, total = 0) => { if (typeof fn === 'function') { try { fn({message, completed, total}); } catch {} } };
const byteLength = text => new TextEncoder().encode(text).byteLength;

function imagePath(value) {
  if (typeof value !== 'string' || value.includes('..') || !/^(?:\.\/)?assets\/[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(?:png|jpe?g|webp)$/i.test(value)) throw new Error('题图路径无效：只接受题库内 assets 目录中的 PNG、JPEG 或 WebP 图片，不接受外部网址。');
  return value.replace(/^\.\//, '');
}
function dimensions(bytes, mime) {
  const u32 = offset => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset);
  const text = (offset, count) => String.fromCharCode(...bytes.slice(offset, offset + count));
  if (mime === 'image/png') {
    if (bytes.length < 45 || ![137,80,78,71,13,10,26,10].every((n, i) => bytes[i] === n) || u32(8) !== 13 || text(12, 4) !== 'IHDR') throw new Error('PNG 图片内容与格式声明不符。');
    let offset = 8, ended = false, imageData = false;
    while (offset + 12 <= bytes.length) {
      const length = u32(offset), type = text(offset + 4, 4);
      if (length > bytes.length - offset - 12 || !/^[A-Za-z]{4}$/.test(type)) throw new Error('PNG 图片数据不完整。');
      if (type === 'IDAT') imageData = true;
      offset += length + 12;
      if (type === 'IEND') { ended = length === 0 && offset === bytes.length; break; }
    }
    if (!ended || !imageData) throw new Error('PNG 图片数据不完整。');
    return [u32(16), u32(20)];
  }
  if (mime === 'image/jpeg') {
    if (bytes.length < 12 || bytes[0] !== 255 || bytes[1] !== 216 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new Error('JPEG 图片内容与格式声明不符。');
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 255) break;
      while (bytes[offset] === 255) offset++;
      const marker = bytes[offset++];
      if (marker === 218 || marker === 217) break;
      if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
      const length = (bytes[offset] << 8) | bytes[offset + 1];
      if (length < 2 || offset + length > bytes.length) break;
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker) && length >= 7) return [(bytes[offset + 5] << 8) | bytes[offset + 6], (bytes[offset + 3] << 8) | bytes[offset + 4]];
      offset += length;
    }
    throw new Error('JPEG 图片尺寸无法验证。');
  }
  if (bytes.length < 30 || text(0, 4) !== 'RIFF' || text(8, 4) !== 'WEBP' || new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4, true) + 8 !== bytes.length) throw new Error('WebP 图片内容与格式声明不符。');
  const type = text(12, 4);
  if (type === 'VP8X') return [1 + bytes[24] + (bytes[25] << 8) + (bytes[26] << 16), 1 + bytes[27] + (bytes[28] << 8) + (bytes[29] << 16)];
  if (type === 'VP8L' && bytes[20] === 47) return [1 + bytes[21] + ((bytes[22] & 63) << 8), 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 15) << 10)];
  if (type === 'VP8 ' && bytes[23] === 157 && bytes[24] === 1 && bytes[25] === 42) return [(bytes[26] | (bytes[27] << 8)) & 16383, (bytes[28] | (bytes[29] << 8)) & 16383];
  throw new Error('WebP 图片尺寸无法验证。');
}
export function validateImageDataUrl(value) {
  if (typeof value !== 'string' || value.length > Math.ceil(OFFLINE_LIMITS.imageBytes / 3) * 4 + 64) throw new Error('单张题图超过 4 MB 或格式无效。');
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4) throw new Error('题图必须是内嵌的 PNG、JPEG 或 WebP，不能包含 SVG、网页或外链。');
  let decoded;
  try { decoded = atob(match[2]); } catch { throw new Error('题图 Base64 数据无效。'); }
  if (!decoded.length || decoded.length > OFFLINE_LIMITS.imageBytes) throw new Error('单张题图超过 4 MB 或为空。');
  const bytes = Uint8Array.from(decoded, char => char.charCodeAt(0));
  const [width, height] = dimensions(bytes, match[1]);
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width > 12000 || height > 12000 || width * height > OFFLINE_LIMITS.imagePixels) throw new Error('题图像素尺寸过大或无效。');
  return {mime: match[1], bytes: bytes.length, width, height};
}
async function decodeImage(dataUrl) {
  // Real browsers verify that the raster can actually be decoded. Node-only
  // contract tests still exercise the bounded format/dimension checks above.
  if (typeof Image !== 'function') return;
  await new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => { image.src = ''; reject(new Error('题图解码超时，请检查题库文件。')); }, 12000);
    image.onload = () => { clearTimeout(timer); if (!image.naturalWidth || !image.naturalHeight) reject(new Error('题图无法读取。')); else resolve(); };
    image.onerror = () => { clearTimeout(timer); reject(new Error('题图损坏或无法读取。')); };
    image.src = dataUrl;
  });
}
function validateCorpus(corpus) {
  if (!plain(corpus) || !Array.isArray(corpus.essays) || !corpus.essays.length || corpus.essays.length > OFFLINE_LIMITS.essayCount) throw new Error('题库缺少有效题目，或题目数量超过 500 道。');
  const ids = new Set(), paths = new Set();
  let task1Count = 0, task2Count = 0;
  for (const essay of corpus.essays) {
    if (!plain(essay) || typeof essay.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(essay.id) || ids.has(essay.id) || ![1,2].includes(essay.task)) throw new Error('题库存在无效或重复的题号。');
    ids.add(essay.id); essay.task === 1 ? task1Count++ : task2Count++;
    for (const key of ['title', 'titleZh', 'prompt', 'questionType', 'questionTypeZh', 'topic']) if (typeof essay[key] !== 'string' || !essay[key].trim() || essay[key].length > 30000) throw new Error('题库的题目文字不完整。');
    if (!Number.isInteger(essay.number) || essay.number < 1 || !Array.isArray(essay.paragraphs) || essay.paragraphs.length > 100 || essay.paragraphs.some(p => typeof p !== 'string' || p.length > 40000)) throw new Error('题库的范文段落格式无效。');
    if (essay.modelAvailable && !essay.paragraphs.some(p => p.trim())) throw new Error('标为可练习的范文缺少正文。');
    if (!Array.isArray(essay.imagePaths) || essay.imagePaths.length > 8 || (essay.task === 1 && !essay.imagePaths.length) || essay.chart != null) throw new Error('小作文题图缺失或题图格式不受支持。');
    essay.imagePaths.forEach(value => paths.add(imagePath(value)));
  }
  const counts = {totalPromptCount: corpus.essays.length, task1Count, task2PromptCount: task2Count};
  for (const [key, count] of Object.entries(counts)) if (corpus.audit?.[key] !== undefined && corpus.audit[key] !== count) throw new Error('题库数量与校验清单不一致，文件可能不完整。');
  if (paths.size > OFFLINE_LIMITS.imageCount) throw new Error('题图数量超过 200 张。');
  return {paths: [...paths], essayCount: corpus.essays.length, task1Count, task2Count};
}
function parsePackageInput(value) {
  let text;
  try { text = typeof value === 'string' ? value : JSON.stringify(value); } catch { throw new Error('题库文件无法读取。'); }
  if (typeof text !== 'string' || byteLength(text) > OFFLINE_LIMITS.packageBytes) throw new Error('离线题库包超过 32 MB。');
  try {
    return JSON.parse(text, (key, item) => {
      if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('invalid key');
      return item;
    });
  } catch { throw new Error('题库不是有效的离线 JSON 文件。'); }
}
export async function validateOfflineCorpus(value, {onProgress} = {}) {
  const input = parsePackageInput(value);
  if (input?.schema !== CORPUS_PACKAGE_SCHEMA || input.version !== 1 || typeof input.exportedAt !== 'string' || !Number.isFinite(Date.parse(input.exportedAt)) || !plain(input.images)) throw new Error('请选择本程序生成的 IELTS 离线题库包。训练记录备份与题库包是两种不同文件。');
  const metadata = validateCorpus(input.corpus), images = {}, entries = Object.entries(input.images);
  if (entries.length !== metadata.paths.length) throw new Error('题图数量与题库引用不一致，不能确认完整离线使用。');
  let totalBytes = 0;
  for (let index = 0; index < metadata.paths.length; index++) {
    const path = metadata.paths[index], dataUrl = input.images[path] ?? input.images['./' + path];
    if (!dataUrl) throw new Error('题库缺少题图：' + path);
    const info = validateImageDataUrl(dataUrl); totalBytes += info.bytes;
    if (totalBytes > OFFLINE_LIMITS.imageTotalBytes) throw new Error('全部题图超过 20 MB，请拆分题库。');
    await decodeImage(dataUrl); images[path] = dataUrl;
    progress(onProgress, '正在校验题图', index + 1, metadata.paths.length);
  }
  // Check every image key as well; an unused external path must not be retained.
  for (const [key] of entries) if (!metadata.paths.includes(imagePath(key))) throw new Error('题库含有未引用的题图。');
  const corpus = input.corpus;
  for (const essay of corpus.essays) essay.imagePaths = essay.imagePaths.map(imagePath);
  return {package: {schema: CORPUS_PACKAGE_SCHEMA, version: 1, exportedAt: input.exportedAt, corpus, images}, metadata: {...metadata, paths: undefined, imageCount: metadata.paths.length, imageBytes: totalBytes}};
}
function storageError(error) {
  return new Error(error?.name === 'QuotaExceededError' ? '设备空间不足，题库没有替换。请释放空间后重试；原题库和练习仍保留。' : '本机题库无法保存或读取。请在正常浏览模式下重试；原题库和练习没有被清除。');
}
function openDatabase() {
  if (!globalThis.indexedDB) return Promise.reject(new Error('当前浏览器不支持本机题库存储，请使用 Safari 的正常浏览模式。'));
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB_NAME, 1);
    request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(storageError(request.error));
    request.onblocked = () => reject(new Error('题库存储正在被另一页使用，请关闭其他训练页后重试。'));
  });
}
async function databaseOperation(mode, operation) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode), request = operation(tx.objectStore(STORE));
      let result;
      request.onsuccess = () => { result = request.result; };
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(storageError(tx.error || request.error));
      tx.onabort = () => reject(storageError(tx.error || request.error));
    });
  } finally { db.close(); }
}
function snapshot(pkg, metadata, storedAt) {
  return {corpus: clone(pkg.corpus), assetMap: {...pkg.images}, metadata: {...metadata, storedAt, exportedAt: pkg.exportedAt}};
}
export async function loadOfflineCorpus() {
  const revision = packageRevision;
  const stored = await databaseOperation('readonly', store => store.get(ACTIVE));
  if (!stored) { if (revision === packageRevision) { activePackage = null; activeStoredAt = null; } return null; }
  const checked = await validateOfflineCorpus(stored.package);
  if (revision !== packageRevision && activePackage) {
    const current = await validateOfflineCorpus(activePackage); return snapshot(current.package, current.metadata, activeStoredAt);
  }
  activePackage = checked.package; activeStoredAt = stored.storedAt;
  return snapshot(checked.package, checked.metadata, stored.storedAt);
}
export async function importOfflineCorpus(input, {onProgress} = {}) {
  let value = input;
  if (input && typeof input.text === 'function' && typeof input.size === 'number') {
    if (input.size > OFFLINE_LIMITS.packageBytes) throw new Error('离线题库包超过 32 MB。');
    value = await input.text();
  }
  progress(onProgress, '正在检查离线题库');
  const checked = await validateOfflineCorpus(value, {onProgress}), storedAt = new Date().toISOString();
  progress(onProgress, '正在保存完整题库到本机', 0, 1);
  await databaseOperation('readwrite', store => store.put({package: checked.package, storedAt}, ACTIVE));
  // Only replace the in-memory images after the transaction has committed.
  activePackage = checked.package; activeStoredAt = storedAt; packageRevision++;
  progress(onProgress, '题库和题图已保存到本机', 1, 1);
  return snapshot(checked.package, checked.metadata, storedAt);
}
export function resolveCorpusImage(path) {
  try { return activePackage?.images[imagePath(path)] || null; } catch { return null; }
}
async function fetchBundledImage(path) {
  const relative = imagePath(path), base = globalThis.location?.href;
  if (!base) throw new Error('题图尚未导入本机。');
  const url = new URL(relative, base);
  if (url.origin !== location.origin || !['https:', 'http:'].includes(url.protocol)) throw new Error('不允许读取外部题图。');
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 25000);
  try {
    const response = await fetch(url.href, {redirect: 'error', signal: controller.signal, credentials: 'same-origin'});
    const mime = (response.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!response.ok || response.redirected || !['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw new Error('原题图读取失败，请先导入完整离线题库。');
    if (Number(response.headers.get('Content-Length')) > OFFLINE_LIMITS.imageBytes) throw new Error('单张题图超过 4 MB。');
    let bytes;
    if (response.body?.getReader) {
      const reader = response.body.getReader(), chunks = []; let total = 0;
      try {
        while (true) { const part = await reader.read(); if (part.done) break; total += part.value.byteLength; if (total > OFFLINE_LIMITS.imageBytes) { await reader.cancel(); throw new Error('单张题图超过 4 MB。'); } chunks.push(part.value); }
      } finally { reader.releaseLock(); }
      bytes = new Uint8Array(total); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    } else { bytes = new Uint8Array(await response.arrayBuffer()); if (bytes.length > OFFLINE_LIMITS.imageBytes) throw new Error('单张题图超过 4 MB。'); }
    let binary = ''; for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
    const dataUrl = 'data:' + mime + ';base64,' + btoa(binary);
    validateImageDataUrl(dataUrl); await decodeImage(dataUrl); return dataUrl;
  } finally { clearTimeout(timer); }
}
export async function getImageDataUrl(path) {
  const saved = resolveCorpusImage(path); return saved || fetchBundledImage(path);
}
export async function exportOfflineCorpus({corpus, onProgress} = {}) {
  if (!corpus) {
    if (!activePackage) await loadOfflineCorpus();
    if (!activePackage) throw new Error('还没有可导出的题库，请先导入题库包。');
    return {...clone(activePackage), exportedAt: new Date().toISOString()};
  }
  const cleanCorpus = clone(corpus), {paths} = validateCorpus(cleanCorpus), images = {};
  const sameCorpus = activePackage && JSON.stringify(activePackage.corpus) === JSON.stringify(cleanCorpus);
  for (let index = 0; index < paths.length; index++) {
    images[paths[index]] = sameCorpus ? activePackage.images[paths[index]] : await fetchBundledImage(paths[index]);
    progress(onProgress, '正在整理离线题图', index + 1, paths.length);
  }
  const checked = await validateOfflineCorpus({schema: CORPUS_PACKAGE_SCHEMA, version: 1, exportedAt: new Date().toISOString(), corpus: cleanCorpus, images});
  return checked.package;
}
function workerMessage(worker, type, {onProgress, timeout = 5000} = {}) {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => { channel.port1.close(); reject(new Error('离线缓存没有回应，请重新点击准备离线。')); }, timeout);
    channel.port1.onmessage = event => {
      const data = event.data;
      if (data?.type === 'IELTS_OFFLINE_PROGRESS') { progress(onProgress, data.message, data.completed, data.total); return; }
      clearTimeout(timer); channel.port1.close();
      if (!data?.ok) reject(new Error(data?.error || '离线缓存没有准备完成。'));
      else resolve(data.status || {});
    };
    try { worker.postMessage({type}, [channel.port2]); } catch { clearTimeout(timer); channel.port1.close(); reject(new Error('离线缓存无法连接，请刷新页面后重试。')); }
  });
}
async function readAppStatus() {
  if (!globalThis.navigator?.serviceWorker) return {appReady: false, assetCount: 0};
  const registration = await navigator.serviceWorker.getRegistration('./');
  if (!registration?.active) return {appReady: false, assetCount: 0};
  return workerMessage(registration.active, 'IELTS_OFFLINE_STATUS');
}
export async function getOfflineStatus() {
  const supported = Boolean(globalThis.indexedDB && globalThis.navigator?.serviceWorker && globalThis.caches && globalThis.isSecureContext !== false);
  let corpus = null, app = {appReady: false, assetCount: 0}, error = '';
  try { corpus = await loadOfflineCorpus(); } catch (e) { error = e.message; }
  try { app = await readAppStatus(); } catch (e) { error ||= e.message; }
  const corpusReady = Boolean(corpus), appReady = app.appReady === true;
  return {supported, ready: supported && corpusReady && appReady, appReady, corpusReady, essayCount: corpus?.metadata.essayCount || 0, imageCount: corpus?.metadata.imageCount || 0, assetCount: app.assetCount || 0, version: app.version || '', ...(error ? {error} : {})};
}
async function waitForActive(registration) {
  if (registration.active?.state === 'activated' && !registration.installing) return registration.active;
  return new Promise((resolve, reject) => {
    const worker = registration.installing || registration.waiting || registration.active;
    if (!worker) { reject(new Error('离线服务未启动，请重新点击准备离线。')); return; }
    const timer = setTimeout(() => { worker.removeEventListener('statechange', check); reject(new Error('离线服务启动超时，请检查网络后重试。')); }, 30000);
    function check() {
      if (worker.state === 'activated') { clearTimeout(timer); worker.removeEventListener('statechange', check); resolve(worker); }
      else if (worker.state === 'redundant') { clearTimeout(timer); worker.removeEventListener('statechange', check); reject(new Error('离线服务安装未完成，原有本机资料仍保留。')); }
    }
    worker.addEventListener('statechange', check); check();
  });
}
export async function prepareOffline({corpus, onProgress} = {}) {
  if (!globalThis.navigator?.serviceWorker || !globalThis.indexedDB || globalThis.isSecureContext === false) throw new Error('当前页面不能准备离线。请用 Safari 打开 HTTPS 程序入口后重试。');
  if (corpus) { const pkg = await exportOfflineCorpus({corpus, onProgress}); await importOfflineCorpus(pkg, {onProgress}); }
  progress(onProgress, '正在准备程序文件');
  const registration = await navigator.serviceWorker.register('./sw.js', {scope: './', updateViaCache: 'none'});
  const worker = await waitForActive(registration);
  await workerMessage(worker, 'IELTS_PREPARE_OFFLINE', {onProgress, timeout: 120000});
  if (navigator.storage?.persist) { try { await navigator.storage.persist(); } catch {} }
  const result = await getOfflineStatus();
  if (!result.corpusReady) result.error ||= '程序已保存，但本机还没有完整题库。请导入离线题库包。';
  progress(onProgress, result.ready ? '程序、范文和题图均已准备好' : result.error || '离线准备尚未完成', result.ready ? 1 : 0, 1);
  return result;
}
