// Service worker: powiadomienia w wybranym języku, zgodność ze starym stanem, pliki offline, własne cache.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { boot, ROOT } from './harness.mjs';

const SRC = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const VERSION = SRC.match(/const VERSION = '(.*?)'/)[1];

function worker({ state, now, cacheNames = [] }) {
  const on = {}, shown = [], deleted = [], added = [], opened = [];
  const store = new Map(state ? [['./__state', JSON.stringify(state)]] : []);
  class Res { constructor(b) { this.b = b; } async json() { return JSON.parse(this.b); } }
  const RD = Date, at = new RD(now).getTime();
  const ctx = {
    console, URL, Response: Res, location: { origin: 'https://test.local' }, fetch: async () => { throw new Error('offline'); },
    Date: class extends RD { constructor(...a) { if (a.length) super(...a); else super(at); } static now() { return at; } },
    caches: {
      open: async () => ({ match: async k => (store.has(k) ? new Res(store.get(k)) : undefined), put: async (k, r) => { store.set(k, r.b); }, addAll: async l => { added.push(...l); } }),
      keys: async () => cacheNames, delete: async k => { deleted.push(k); return true; },
    },
    addEventListener: (t, f) => { on[t] = f; }, skipWaiting: async () => {},
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: async u => { opened.push(u); } },
    registration: { showNotification: async (title, o) => { shown.push({ title, ...o }); } },
  };
  ctx.self = ctx;
  vm.runInNewContext(SRC, ctx);
  const fire = async (type, e = {}) => { const p = []; on[type]({ ...e, waitUntil: x => p.push(x) }); await Promise.all(p); };
  return { fire, shown, deleted, added, opened, remind: () => fire('periodicsync', { tag: 'jt-mood-reminder' }), state: () => JSON.parse(store.get('./__state')) };
}

// Prawdziwy stan zapisany przez aplikację (syncState) w danym języku.
async function appState(lang, over = {}) {
  const app = boot({ caches: true, storage: { 'jt.settings.v1': { lang, notify: true, onboarded: true, ...over } } });
  await app.run('syncState()');
  return JSON.parse(app.cacheStore.get('./__state'));
}
const AT = '2026-10-23T14:05:00';   // po porze „popołudnie” (14:00)
const plain = x => JSON.parse(JSON.stringify(x));

describe('powiadomienia w tle', () => {
  for (const [lang, title, body] of [
    ['pl', 'Jak się czujesz? 💗', 'Czas na ocenę: popołudnie'],
    ['en-GB', 'How are you feeling? 💗', 'Time for your afternoon rating'],
    ['en-US', 'How are you feeling? 💗', 'Time for your afternoon rating'],
  ]) test(`${lang}: treść w wybranym języku, tylko raz`, async () => {
    const w = worker({ state: await appState(lang), now: AT });
    await w.remind(); await w.remind();
    assert.deepEqual(w.shown.map(n => [n.title, n.body, n.tag]), [[title, body, 'jt-mood-afternoon']]);
    assert.equal(w.state().notified['2026-10-23|afternoon'], true);
  });

  test('stan zapisany przez starą wersję (bez texts): powiadomienie po polsku jak dotąd', async () => {
    const state = await appState('pl'); delete state.texts;
    const w = worker({ state, now: AT }); await w.remind();
    assert.deepEqual(w.shown.map(n => [n.title, n.body]), [['Jak się czujesz? 💗', 'Czas na ocenę: popołudnie']]);
  });

  test('zmiana języka w aplikacji od razu zmienia treść dla service workera', async () => {
    const app = boot({ caches: true, storage: { 'jt.settings.v1': { notify: true, onboarded: true } } });
    app.call('setLang', 'en-GB');
    await app.run('syncState()');
    assert.equal(JSON.parse(app.cacheStore.get('./__state')).texts.title, 'How are you feeling? 💗');
  });

  test('bez powiadomienia: wyłączone, pora już oceniona, za wcześnie, po 3 godzinach, brak stanu', async () => {
    const on = await appState('en-GB');
    for (const [state, now] of [[{ ...on, notify: false }, AT], [{ ...on, filled: ['afternoon'] }, AT], [on, '2026-10-23T13:59:00'], [on, '2026-10-23T17:00:00'], [null, AT]]) {
      const w = worker({ state, now }); await w.remind(); assert.deepEqual(w.shown, [], now);
    }
  });

  test('po północy, przed początkiem doby (04:00): przypomnienie należy do poprzedniego dnia', async () => {
    const state = await appState('en-US', { dayStart: '04:00', times: { morning: '09:00', afternoon: '14:00', evening: '23:30' } });
    const w = worker({ state, now: '2026-10-24T00:10:00' }); await w.remind();
    assert.deepEqual(w.shown.map(n => n.body), ['Time for your evening rating']);
    assert.ok(w.state().notified['2026-10-23|evening']);
  });

  test('dotknięcie powiadomienia przy zamkniętej aplikacji otwiera „Dziś”', async () => {
    const w = worker({ now: AT }); await w.fire('notificationclick', { notification: { close() {} } });
    assert.deepEqual(w.opened, ['./#/']);
  });
});

describe('pliki offline', () => {
  test('instalacja zapisuje komplet istniejących plików, także oba manifesty i słowniki', async () => {
    const w = worker({ now: AT }); await w.fire('install');
    const files = plain(w.added).map(f => f.replace('./', '')).filter(Boolean);
    assert.deepEqual(files.filter(f => !fs.existsSync(path.join(ROOT, f))), []);
    for (const f of ['manifest.webmanifest', 'manifest.en.webmanifest', 'i18n/en.js', 'i18n/en-US.js', 'compliments.en.js']) assert.ok(files.includes(f), f);
  });

  test('aktualizacja kasuje tylko własne stare cache', async () => {
    const w = worker({ now: AT, cacheNames: ['jt-v1', VERSION, 'jt-state', 'inna-aplikacja-v1'] }); await w.fire('activate');
    assert.deepEqual(w.deleted, ['jt-v1']);
  });
});
