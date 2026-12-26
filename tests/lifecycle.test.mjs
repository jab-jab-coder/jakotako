// Cały cykl życia aplikacji w każdym języku: pierwszy start → codzienne użycie → zmiana języka → kopia →
// usunięcie danych → nowy telefon w innym języku; oraz aktualizacja ze starszej, tylko polskiej wersji.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { boot, fixture, storageFromExport, TODAY, EXPORT_FIELDS, DEFAULT_NOW } from './harness.mjs';
import { texts } from './teksty.mjs';

const S = 'jt.settings.v1';
const LANGS = ['pl', 'en-GB', 'en-US'];
const plain = x => JSON.parse(JSON.stringify(x));
// Klucz nigdy niezapisany i zapisany jako pusty znaczą to samo.
const orNull = v => (v && Object.keys(v).length ? v : null);
const data = app => Object.fromEntries(Object.keys(EXPORT_FIELDS).filter(f => f !== 'settings').map(f => [f, orNull(app.stored(EXPORT_FIELDS[f]))]));
const VIEWS = { today: 'Today', energy: 'Energy', week: 'Week', month: 'Month', settings: 'Settings', meds: 'Meds' };
const renderAll = app => Object.keys(VIEWS).map(v => { app.dom({ [`#view-${v}`]: {} }); app.run(`ui.view = '${v}'; rerender()`); return app.run(`$('#view-${v}').innerHTML`); });

// Pierwszy dzień nowej osoby.
async function firstDay(lang) {
  const app = boot({ caches: true, notification: 'granted' });
  app.dom({ '#tut': {} });
  app.run("tutOpen('start')");
  await app.click('tut-lang', { lang });
  await app.click('tut-next'); await app.click('tut-next');
  await app.click('tut-save'); await app.click('tut-save');
  app.domAll('[data-tpl]', app.run('TEMPLATES.map((t, i) => i)').map(i => ({ checked: true, dataset: { tpl: String(i) } })));
  await app.click('e-setup');
  await app.click('elog', { id: app.run("acts.find(a => a.tpl === 'spacer').id") });
  await app.click('mf-new');
  app.dom({ '#mf-name': 'Medikinet', '#mf-unit': 'mg', '#mf-d0': '10', '#mf-d1': '', '#mf-d2': '', '#mf-on': '30', '#mf-late': '120', '#mf-from': TODAY, '#mf-note': '' });
  app.domAll('.mf-time', [{ value: '08:00' }]);
  await app.click('mf-save');
  const m = app.g('meds')[0];
  assert.ok(m, 'lek dodany');
  await app.click('med-take', { m: m.id, k: TODAY, s: '08:00' });
  app.run("eui.survey = { type: 'cbi', answers: [50, 50, 50, 50, 50, 50] }");
  await app.click('sv-submit');
  return app;
}

describe('cykl życia', () => {
  for (const [i, lang] of LANGS.entries()) {
    const other = LANGS[(i + 1) % LANGS.length];
    test(`${lang}: od pierwszego startu do nowego telefonu (${other})`, async () => {
      const app = await firstDay(lang);
      assert.equal(app.g('REGION'), lang);
      assert.equal(app.stored(S).onboarded, true);
      const d = data(app);
      assert.deepEqual(d.entries[TODAY].afternoon, { t: DEFAULT_NOW, v: 5, e: 5 });
      assert.equal(d.activities.length, 23); assert.equal(d.energy[TODAY].length, 1);
      assert.equal(d.meds.length, 1); assert.equal(d.surveys[0].score, 50);
      assert.ok(Object.keys(d.medlog).length);

      // ponowny start następnego dnia: język, dane i brak samouczka
      const next = app.reload({ now: DEFAULT_NOW + 864e5 });
      assert.equal(next.g('REGION'), lang); assert.deepEqual(data(next), d);
      for (const html of renderAll(next)) assert.ok(texts(html).length);

      // zmiana języka i z powrotem: dane bez zmian, każdy widok się rysuje
      for (const l of [...LANGS, lang]) { next.call('setLang', l); for (const html of renderAll(next)) assert.doesNotMatch(html, /undefined|NaN/); assert.deepEqual(data(next), d); }

      // kopia → usunięcie danych → przywrócenie na tym samym telefonie
      await next.click('export');
      const file = JSON.parse(next.downloads.at(-1).content);
      assert.equal(file.app, 'jakotako'); assert.equal(file.version, 2);
      await next.click('wipe');
      assert.deepEqual(next.stored('jt.entries.v1'), {}); assert.equal(next.g('REGION'), lang, 'język zostaje po usunięciu danych');
      await next.importJson(file);
      assert.deepEqual(data(next), d);

      // nowy telefon, wybrany inny język: te same dane, język telefonu zostaje
      const phone2 = boot({ search: `?lang=${other}` });
      await phone2.importJson(file);
      assert.deepEqual(data(phone2), d);
      assert.equal(phone2.g('REGION'), other);
      const name = phone2.run("actName(acts.find(a => a.tpl === 'spacer'))");
      assert.equal(name, phone2.run("tr('tpl.spacer')"), 'nazwa z listy w języku nowego telefonu');
      for (const html of renderAll(phone2)) assert.doesNotMatch(html, /undefined|NaN/);
    });
  }

  test('kopia ma ten sam format w każdym języku (poza nazwami z listy i settings.lang)', async () => {
    const shape = x => (Array.isArray(x) ? x.map(shape) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, shape(v)])) : typeof x);
    const files = [];
    for (const l of LANGS) { const a = await firstDay(l); await a.click('export'); files.push(JSON.parse(a.downloads.at(-1).content)); }
    // identyfikatory są losowe: porównujemy budowę bez nich
    const norm = f => JSON.stringify(shape(f)).replace(/"[a-z0-9]{8,}(\|[^"]*)?":/g, '"id":');
    assert.equal(norm(files[1]), norm(files[0])); assert.equal(norm(files[2]), norm(files[0]));
  });

  test('aktualizacja ze starszej, polskiej wersji: nic się nie zmienia, dopóki osoba nie wybierze języka', async () => {
    const storage = storageFromExport(fixture('export-v2.json'));
    delete storage[S]?.lang;
    const app = boot({ storage });
    const before = data(app);
    assert.equal(app.g('REGION'), 'pl');
    assert.match(renderAll(app).join(''), /Ustawienia/);
    assert.deepEqual(data(app), before);
    app.call('setLang', 'en-GB');
    assert.match(renderAll(app).join(''), /Settings/);
    assert.deepEqual(data(app), before);
    assert.deepEqual(data(app.reload()), before);
    assert.equal(plain(app.stored(S)).lang, 'en-GB');
  });
});
