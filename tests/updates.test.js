'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, mkdirSync, cpSync, rmSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const vm = require('node:vm');
const { VERSION, compareVersions, validVersion, createUpdater } = require('../updates.js');

const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
const here = 'https://example.test/quintaculator/';
const newer = '9.2.3';
const versionResponse = version => ({ ok: true, json: async () => ({ version }) });
function runner({ version = VERSION, href = here, offline = false } = {}) {
  const calls = [], states = [], reloads = [];
  let remote = version, reject = offline;
  const location = { href, replace: url => reloads.push(url) };
  const updater = createUpdater({
    current: VERSION, location, now: () => 123456,
    onState: state => states.push(state),
    fetchVersion: async (url, options) => {
      calls.push({ url, options });
      if (reject) throw Error('offline');
      return versionResponse(remote);
    }
  });
  return { ...updater, calls, states, reloads, latest: () => states.at(-1), remote: v => { remote = v; }, offline: v => { reject = v; } };
}

test('Version comparison is numeric and rejects invalid remote formats', () => {
  assert(compareVersions('1.10.0', '1.9.9') > 0);
  assert(compareVersions('1.0.0', '2.0.0') < 0);
  assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
  for (const value of [null, 'v1.2.3', '1.2', '1.2.3-beta', 'x.y.z']) assert(!validVersion(value));
});

test('Real startup checks once, with no-store and timestamp; same version stays', async () => {
  const a = runner();
  await a.checkUpdates(true);
  assert.equal(a.calls.length, 1);
  assert.deepEqual(a.calls[0], { url: here + 'version.json?check=123456', options: { cache: 'no-store' } });
  assert.equal(a.reloads.length, 0);
  assert.equal(a.latest().status, 'Atualizado');
  assert(!a.latest().canUpdate);
});

test('New version on startup reloads once with a version and timestamp', async () => {
  const a = runner({ version: newer });
  await a.checkUpdates(true);
  assert.deepEqual(a.reloads, [here + '?v=' + newer + '&t=123456']);
  await a.checkUpdates(true);
  assert.equal(a.calls.length, 1);
  assert.equal(a.reloads.length, 1);
});

test('Manual check enables update without reloading; explicit update preserves query and origin', async () => {
  const a = runner({ version: newer, href: here + '?nosw=1#test' });
  await a.checkUpdates(false);
  assert.equal(a.reloads.length, 0);
  assert.equal(a.latest().status, 'Nova versão disponível');
  assert(a.latest().canUpdate);
  assert(a.updateApp());
  assert.equal(a.reloads[0], here + '?nosw=1&v=' + newer + '&t=123456#test');
  assert(!a.updateApp());
});

test('An old document already requested at new version does not reload in a loop', async () => {
  const a = runner({ version: newer, href: here + '?v=' + newer + '&t=1' });
  await a.checkUpdates(true);
  assert.equal(a.reloads.length, 0);
  assert(a.latest().canUpdate);
  assert(a.updateApp());
});

test('Offline, invalid remote version and downgrade never force a reload', async () => {
  const a = runner({ offline: true });
  await a.checkUpdates(true);
  assert.equal(a.latest().status, 'Não foi possível verificar');
  assert(!a.latest().canUpdate);
  assert(a.latest().canCheck);
  a.offline(false); a.remote('invalid');
  await a.checkUpdates(false);
  assert.equal(a.latest().status, 'Não foi possível verificar');
  a.remote('0.0.1');
  await a.checkUpdates(true);
  assert.equal(a.latest().status, 'Atualizado');
  assert.equal(a.reloads.length, 0);
});

test('Browser wiring makes one startup call; only a manual click checks later', async () => {
  const calls = [], events = {}, elements = {};
  for (const id of ['versionText','updateState','checkUpdatesBtn','updateBtn']) elements[id] = { addEventListener: (name, f) => { events[id+name] = f; } };
  const context = { URL, Date, document: { getElementById: id => elements[id] }, window: { fetch: async (...args) => { calls.push(args); return versionResponse(VERSION); }, location: { href: here, replace: () => assert.fail('unexpected reload') } } };
  vm.runInNewContext(read('updates.js'), context);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.length, 1);
  assert.equal(elements.versionText.textContent, 'v' + VERSION);
  assert.equal(elements.updateState.textContent, 'Atualizado');
  assert(elements.updateBtn.disabled);
  assert.deepEqual(Object.keys(events).sort(), ['checkUpdatesBtnclick','updateBtnclick']);
  await events.checkUpdatesBtnclick();
  assert.equal(calls.length, 2);
});

function assertRelease(read, expected) {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const html = read('index.html');
  assert.equal(JSON.parse(read('version.json')).version, expected);
  for (const name of ['updates.js','sw.js']) assert(read(name).includes('const VERSION = "' + expected + '";'));
  assert(html.includes('<meta name="quintaculator-version" content="' + expected + '">'));
  assert(html.includes('id="versionText">v' + expected));
  for (const file of ['style.css','quinta.css','quinta.js','app.js','updates.js','manifest.webmanifest','calc-icon.png']) {
    assert(html.includes('./' + file + '?v=' + expected + '"'), file);
  }
  assert.equal(manifest.start_url, './');
  assert.equal(manifest.icons[0].src, './calc-icon.png?v=' + expected);
}
test('Release metadata and all static URLs match, and bump script synchronizes them', () => {
  assertRelease(read, VERSION);
  const temp = mkdtempSync(join(tmpdir(), 'quinta-release-'));
  try {
    mkdirSync(join(temp, 'scripts'));
    for (const p of ['index.html','manifest.webmanifest','version.json','updates.js','sw.js','scripts/release.mjs']) cpSync(join(__dirname,'..',p), join(temp,p));
    execFileSync(process.execPath,[join(temp,'scripts/release.mjs'),newer,'2026-11-27']);
    assertRelease(p => readFileSync(join(temp,p),'utf8'), newer);
    assert.throws(() => execFileSync(process.execPath,[join(temp,'scripts/release.mjs'),VERSION],{stdio:'ignore'}));
  } finally { rmSync(temp,{recursive:true,force:true}); }
});

test('Worker keeps an offline shell coherent, bypasses version.json and new-version assets', async () => {
  const events = {}, allCaches = new Map(), fetched = [];
  let offline = false, published = VERSION, skipped = false, claimed = false;
  const caches = {
    keys: async () => [...allCaches.keys()],
    delete: async name => allCaches.delete(name),
    open: async name => {
      if (!allCaches.has(name)) allCaches.set(name,new Map());
      const data = allCaches.get(name);
      return {
        match: async key => data.get(typeof key === 'string' ? key : key.url)?.clone(),
        put: async (key,res) => data.set(typeof key === 'string' ? key : key.url,res.clone())
      };
    }
  };
  allCaches.set('quintaculator-v3',new Map());
  allCaches.set('unrelated',new Map());
  const fetch = async (request,options) => {
    fetched.push({url:request.url,options});
    if (offline) throw Error('offline');
    const url = new URL(request.url);
    return new Response(url.pathname.endsWith('index.html') || url.pathname.endsWith('/') ?
      '<meta name="quintaculator-version" content="' + published + '">' : 'asset ' + published);
  };
  const self = { registration:{scope:here}, addEventListener:(k,f)=>{events[k]=f}, skipWaiting:async()=>{skipped=true},clients:{claim:async()=>{claimed=true}} };
  vm.runInNewContext(read('sw.js'),{self,caches,fetch,URL,Request,Response});
  const lifecycle = async name => { let task; events[name]({waitUntil:p=>{task=p}}); await task; };
  await lifecycle('install'); assert(skipped); await lifecycle('activate'); assert(claimed);
  assert(allCaches.has('quintaculator-shell-'+VERSION)); assert(allCaches.has('unrelated')); assert(!allCaches.has('quintaculator-v3'));
  const request = (path,mode='cors') => { let task; events.fetch({request:{url:here+path,method:'GET',mode},respondWith:p=>{task=p}}); return task; };
  assert.equal(request('version.json?check=1'),undefined);
  published=newer;
  assert((await (await request('?v='+newer,'navigate')).text()).includes(newer));
  assert.equal(await (await request('app.js?v='+newer)).text(),'asset '+newer);
  offline=true;
  assert((await (await request('?v='+newer+'&t=123','navigate')).text()).includes(VERSION));
  assert.equal(await (await request('app.js?v='+VERSION)).text(),'asset '+VERSION);
  await assert.rejects(request('app.js?v='+newer));
});
