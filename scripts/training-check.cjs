'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const IDS = Object.freeze(['manuel-complet', 'volume-1', 'volume-2', 'volume-3', 'volume-4', 'volume-5']);
const PREFIX = 'assets/docs/training/';

function validateTrainingCatalog(value) {
  if (!value || value.schemaVersion !== 1 || !Array.isArray(value.documents) || value.documents.length !== IDS.length) throw Error('Le catalogue Formation doit contenir les six manuels approuvés.');
  const found = new Set(), hrefs = new Set();
  for (const entry of value.documents) {
    if (!entry || !IDS.includes(entry.id) || found.has(entry.id)) throw Error('Identifiant de manuel absent ou dupliqué.');
    found.add(entry.id);
    const volume = entry.id === 'manuel-complet' ? null : Number(entry.id.slice(-1));
    const filename = volume === null ? 'SIGA-manuel-utilisation-detaille.pdf' : 'SIGA-manuel-utilisation-volume-' + volume + '.pdf';
    if (entry.kind !== (volume === null ? 'complete' : 'volume') || entry.volume !== volume || entry.href !== PREFIX + filename || hrefs.has(entry.href)) throw Error('Chemin ou type de manuel invalide.');
    hrefs.add(entry.href);
    if (entry.cover !== PREFIX + 'covers/' + entry.id + '.webp') throw Error('Couverture du manuel invalide.');
    if (!Number.isSafeInteger(entry.pages) || entry.pages < 1 || entry.pages > 5000 || !Number.isSafeInteger(entry.bytes) || entry.bytes < 1024 || entry.bytes >= 100 * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(entry.sha256 || '')) throw Error('Pagination, taille ou empreinte du manuel invalide.');
    for (const [field, max] of [['title', 200], ['description', 2000]]) if (typeof entry[field] !== 'string' || !entry[field].trim() || entry[field].length > max) throw Error('Description du manuel invalide.');
    if (!Array.isArray(entry.sectionLabels) || entry.sectionLabels.length < 1 || entry.sectionLabels.length > 30 || entry.sectionLabels.some(label => typeof label !== 'string' || !label.trim() || label.length > 250)) throw Error('Chapitres du manuel invalides.');
  }
  return value;
}

async function inspectPDF(file) {
  const hash = createHash('sha256');
  let bytes = 0, header = Buffer.alloc(0);
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 64 * 1024 })) {
    if (header.length < 5) header = Buffer.concat([header, chunk.subarray(0, 5 - header.length)]);
    bytes += chunk.length;
    hash.update(chunk);
  }
  return { bytes, sha256: hash.digest('hex'), pdf: header.toString('ascii') === '%PDF-' };
}

function checkServiceWorker(source, documents) {
  const match = source.match(/const SHELL_FILES\s*=\s*(\[[\s\S]*?\]);/);
  if (!match) throw Error('La liste de ressources PWA est introuvable.');
  const files = JSON.parse(match[1]);
  if (files.some(file => /\.pdf(?:$|[?#])/i.test(file))) throw Error('Les PDF ne doivent pas être précachés par la PWA.');
  const listeners = {};
  const base = 'https://propheticpowerfulman.github.io/courierRony/';
  vm.runInNewContext(source, { URL, Request, Response, self: { location: { href: base + 'sw.js' }, addEventListener: (type, handler) => { listeners[type] = handler; } } }, { filename: 'sw-training-check.js' });
  if (typeof listeners.fetch !== 'function') throw Error('Le gestionnaire PWA est introuvable.');
  for (const entry of documents) for (const mode of ['cors', 'navigate']) {
    let intercepted = false;
    listeners.fetch({ request: { method: 'GET', url: new URL(entry.href, base).href, mode, headers: new Headers({ Range: 'bytes=0-1023' }) }, respondWith() { intercepted = true; } });
    if (intercepted) throw Error('La PWA ne doit pas intercepter les PDF Formation : les requêtes partielles restent natives.');
  }
  return files;
}

async function verifyTraining({ root = path.resolve(__dirname, '..') } = {}) {
  const catalog = validateTrainingCatalog(JSON.parse(fs.readFileSync(path.join(root, PREFIX, 'catalog.json'), 'utf8')));
  checkServiceWorker(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), catalog.documents);
  let totalBytes = 0;
  for (const entry of catalog.documents) {
    const file = path.resolve(root, entry.href);
    if (!fs.statSync(file).isFile() || !fs.statSync(path.resolve(root, entry.cover)).isFile()) throw Error('Manuel ou couverture manquant : ' + entry.id);
    const realFile = fs.realpathSync(file), realRoot = fs.realpathSync(path.resolve(root, PREFIX));
    if (!realFile.startsWith(realRoot + path.sep)) throw Error('Le manuel sort du dossier Formation.');
    const observed = await inspectPDF(file);
    if (!observed.pdf || observed.bytes !== entry.bytes || observed.sha256 !== entry.sha256) throw Error('Manuel différent de son édition vérifiée : ' + entry.id);
    totalBytes += observed.bytes;
  }
  return { documents: catalog.documents.length, totalBytes };
}

if (require.main === module) verifyTraining().then(result => console.log('Formation : ' + result.documents + ' PDF vérifiés en flux, sans précache (' + result.totalBytes + ' octets).')).catch(error => { console.error(error.message); process.exitCode = 1; });
module.exports = { IDS, validateTrainingCatalog, inspectPDF, checkServiceWorker, verifyTraining };
