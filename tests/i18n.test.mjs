// Języki: słowniki, liczba mnoga, daty, godziny, przełączanie regionu, kolejność i komplet plików.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { richStorage, scenes } from './scenes.mjs';
import { texts } from './teksty.mjs';
import { boot, plain, ROOT, APP_FILES, dayKey, DEFAULT_NOW } from './harness.mjs';

const src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const S = 'jt.settings.v1';
const dict = () => plain(boot().g('I18N'));
const strings = v => (typeof v === 'string' ? [v] : Object.values(v).flatMap(strings));
const params = v => [...new Set(strings(v).flatMap(s => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1])))].sort();
/** telefon w danym regionie (także zanim język trafi na listę wyboru) */
function phone(lang, storage = {}, opts = {}) {
  const app = boot({ storage: { ...storage, [S]: { onboarded: true, ...(storage[S] || {}), lang } }, ...opts });
  app.run(`LOCALES['${lang}'].ready = true; setLocale('${lang}')`);
  return app;
}

describe('słowniki', () => {
  test('klucz występuje w pliku słownika tylko raz', () => {
    for (const f of ['i18n/pl.js', 'i18n/en.js', 'i18n/en-US.js']) {
      const keys = [...src(f).matchAll(/^\s*'([\w.-]+)':/gm)].map(m => m[1]);
      assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], f);
    }
  });

  test('angielski: te same parametry i ten sam rodzaj wartości co polski, bez obcych kluczy', () => {
    const d = dict();
    for (const [name, base] of [['en', 'pl'], ['en-US', 'en']]) for (const [k, v] of Object.entries(d[name])) {
      assert.ok(k in d[base], `${name}: „${k}” nie istnieje w ${base}`);
      assert.equal(typeof v, typeof d[base][k], `${name}: „${k}” — inny rodzaj wartości`);
      assert.deepEqual(params(v), params(d.pl[k]), `${name}: „${k}” — inne parametry {…}`);
    }
  });

  test('formy liczby mnogiej kompletne dla języka', () => {
    const d = dict();
    for (const [name, forms] of [['pl', ['few', 'many', 'one']], ['en', ['one', 'other']], ['en-US', ['one', 'other']]]) {
      for (const [k, v] of Object.entries(d[name])) if (typeof v === 'object') assert.deepEqual(Object.keys(v).sort(), forms, `${name}: ${k}`);
    }
  });

  test('język na liście wyboru ma komplet tekstów', () => {
    const d = dict(), L = plain(boot().g('LOCALES'));
    for (const l of Object.values(L).filter(x => x.ready)) {
      assert.deepEqual(Object.keys(d.pl).filter(k => !(k in d[l.lang])), [], `${l.label}: brakujące klucze`);
    }
  });

  test('każdy klucz użyty w kodzie istnieje, a każdy klucz słownika jest używany', () => {
    const d = dict();
    const code = [...APP_FILES.filter(f => !/^i18n\/(pl|en)/.test(f)), 'index.html'].map(src).join('\n');
    const used = new Set([
      ...[...code.matchAll(/['"]([a-z]+(?:\.[\w-]+)+)['"]/g)].map(m => m[1]),
    ]);
    // klucze składane: tr(`mood.${n}`) → przedrostek „mood.”
    const prefixes = [...code.matchAll(/\btrn?\(`([\w.-]*)\$\{/g)].map(m => m[1]);
    assert.ok(prefixes.every(p => p.includes('.')), 'klucz składany musi zaczynać się stałym przedrostkiem „obszar.”');
    for (const m of code.matchAll(/\btrn?\('([^']+)'/g)) assert.ok(m[1] in d.pl, `kod używa nieistniejącego klucza „${m[1]}”`);
    for (const m of src('index.html').matchAll(/data-i18n(?:-label)?="([\w.-]+)"/g)) assert.ok(m[1] in d.pl, `index.html używa nieistniejącego klucza „${m[1]}”`);
    assert.deepEqual(Object.keys(d.pl).filter(k => !used.has(k) && !prefixes.some(p => k.startsWith(p))), [], 'nieużywane klucze');
  });

  test('brak klucza w angielskim → polski tekst i ostrzeżenie; nieznany klucz nie wywala aplikacji', () => {
    const app = phone('en-GB');
    const warned = [];
    app.ctx.console = { ...console, warn: m => warned.push(m) };
    app.run("I18N.pl['x.y'] = 'Cześć {name}'");
    assert.equal(app.run("tr('x.y', { name: 'Ada' })"), 'Cześć Ada');
    assert.equal(app.run("tr('nie.ma')"), 'nie.ma');
    assert.equal(warned.length, 2);
  });

  test('en-US bierze własny tekst, a resztę z angielskiego', () => {
    const app = phone('en-US');
    app.run("I18N.pl['x.a'] = 'a'; I18N.en['x.a'] = 'colour'; I18N['en-US']['x.a'] = 'color'; I18N.pl['x.b'] = 'b'; I18N.en['x.b'] = 'same'");
    assert.equal(app.run("tr('x.a') + ' ' + tr('x.b')"), 'color same');
    app.run("LOCALES['en-GB'].ready = true; setLocale('en-GB')");
    assert.equal(app.run("tr('x.a')"), 'colour');
  });
});

describe('kod bez tekstów', () => {
  // Polskie wartości, które muszą zostać w kodzie: stałe id sekcji zapisane w settings.collapsed.
  const KEEP = /data-sec="[^"]*"/g;
  for (const f of ['app.js', 'energy.js', 'meds.js', 'tutorial.js']) {
    test(`${f}: żadnych polskich tekstów poza słownikiem`, () => {
      const s = src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '').replace(KEEP, '');
      const bad = s.split('\n').filter(l => /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ„”]/.test(l)).map(l => l.trim().slice(0, 120));
      assert.deepEqual(bad, []);
      // tekst między znacznikami HTML wpisany wprost w szablon (także bez polskich liter)
      const raw = [...s.matchAll(/<\/?(?:h\d|p|b|small|span|button|label|option|div|th|legend)\b[^<>`]*>([^<>`${}]*\p{L}{3,}[^<>`${}]*)(?=<|\$\{|`)/gu)].map(m => m[1].trim()).filter(t => !/[=;()]/.test(t));
      assert.deepEqual(raw, []);
    });
  }
});

describe('formaty', () => {
  test('liczba mnoga: 0, 1, 2, 5, 12, 22 po polsku i angielsku', () => {
    const app = phone('en-GB');
    app.run("I18N.pl['x.n'] = { one: '{n} lek', few: '{n} leki', many: '{n} leków' }; I18N.en['x.n'] = { one: '{n} med', other: '{n} meds' }");
    const all = () => plain(app.run("[0, 1, 2, 5, 12, 22].map(n => trn('x.n', n))"));
    assert.deepEqual(all(), ['0 meds', '1 med', '2 meds', '5 meds', '12 meds', '22 meds']);
    app.run("setLocale('pl')");
    assert.deepEqual(all(), ['0 leków', '1 lek', '2 leki', '5 leków', '12 leków', '22 leki']);
  });

  test('godziny: 24 h po polsku i w UK, AM/PM w USA (północ, południe)', () => {
    const t = ['00:00', '00:30', '09:00', '12:00', '14:30', '23:59'];
    for (const l of ['pl', 'en-GB']) assert.deepEqual(plain(phone(l).call('Array.from', t.map(x => phone(l).call('fmtHM', x)))), t);
    const us = phone('en-US');
    assert.deepEqual(t.map(x => us.call('fmtHM', x)), ['12:00 AM', '12:30 AM', '9:00 AM', '12:00 PM', '2:30 PM', '11:59 PM']);
    assert.deepEqual(t.map(x => us.call('fmtHMShort', x)), ['12a', '12:30a', '9a', '12p', '2:30p', '11:59p']);
  });

  test('daty i liczby wg regionu', () => {
    const o = '{ day: "numeric", month: "long" }';
    assert.equal(phone('pl').run(`fmt(new Date(), ${o}) + ' ' + round1(2.55)`), '23 października 2,6');
    assert.equal(phone('en-GB').run(`fmt(new Date(), ${o}) + ' ' + round1(2.55)`), '23 October 2.6');
    assert.equal(phone('en-US').run(`fmt(new Date(), ${o}) + ' ' + round1(2.55)`), 'October 23 2.6');
  });
});

describe('przełączanie regionu', () => {
  test('nieznany, niegotowy i brakujący region → polski', () => {
    for (const lang of ['xx', undefined, null, 5, '__proto__']) assert.equal(boot({ storage: { [S]: { lang } } }).g('REGION'), 'pl');
    const app = boot();
    app.run("LOCALES['en-GB'].ready = false");
    assert.equal(app.call('setLang', 'en-GB'), false);
    assert.equal(app.g('REGION'), 'pl');
  });

  test('tydzień: poniedziałek w pl i en-GB, niedziela w en-US; bieżący zostaje bieżący, oglądany zostaje oglądany', () => {
    const app = boot();
    app.run("LOCALES['en-GB'].ready = LOCALES['en-US'].ready = true");
    const wk = () => dayKey(app.g('ui.week'));
    assert.equal(wk(), '2026-10-19');
    app.call('setLang', 'en-US'); assert.equal(wk(), '2026-10-18');
    app.call('setLang', 'en-GB'); assert.equal(wk(), '2026-10-19');
    app.run('ui.week = addDays(ui.week, -7)');
    app.call('setLang', 'en-US'); assert.equal(wk(), '2026-10-11');
    // niedziela: w USA zaczyna nowy tydzień, w Polsce kończy bieżący
    const sun = DEFAULT_NOW + 2 * 864e5;
    assert.equal(dayKey(phone('en-US', {}, { now: sun }).run('startOfWeek(today0())')), '2026-10-25');
    assert.equal(dayKey(phone('pl', {}, { now: sun }).run('startOfWeek(today0())')), '2026-10-19');
  });

  test('sekcje Ustawień: stałe id niezależne od języka, zgodne z zapisanymi dotąd', () => {
    const IDS = ['Samouczek', 'Język', 'Pory dnia', 'Leki', 'Energia i Ankiety', 'Instalacja', 'Dane', 'Przypomnienia', 'O aplikacji'];
    for (const l of ['pl', 'en-GB', 'en-US']) {
      const app = phone(l);
      app.dom({ '#view-settings': {} });
      app.run('installPrompt = {}; renderSettings()');
      const html = app.run("$('#view-settings').innerHTML");
      assert.deepEqual([...html.matchAll(/data-sec="([^"]+)"/g)].map(m => m[1]), IDS, l);
      assert.equal((html.match(/<h3>/g) || []).length, IDS.length, 'karta z nagłówkiem bez data-sec');
    }
  });
});

describe('dane niezależne od regionu', () => {
  // Ten sam ciąg czynności w każdym regionie musi zapisać dokładnie to samo.
  async function record(lang, now) {
    const app = phone(lang, {}, { now });
    app.run('{ let n = 0; Math.random = () => ((n = (n + 7) % 100) / 100); }');
    app.run("LOCALES['en-GB'].ready = LOCALES['en-US'].ready = true");
    app.run("setEntry(todayK(), currentSlot(), 7, 6)");
    app.call('setEntryTime', 'evening', '20:30');
    app.call('setWindowBound', 'evening', '19:00');
    app.call('setDayStart', '03:00');
    app.run("pdCommit('t-morning', 600); pdCommit('win-afternoon', 780)");
    app.run("acts = [{ id: 'a1', name: 'Spacer', kind: 'd', cat: 'fiz', def: 20, archived: false }]; saveActs(); logActivity('a1'); opSetTime(elog[todayKey()][0].id, 14 * 60 + 30)");
    // pole godziny wpisu leku: wartość z formularza → zapis
    app.run("meds = [{ id: 'm1', name: 'Lek', unit: 'mg', doses: [1.5], color: '#e75a8d', onTime: 30, late: 120, note: '', from: '2026-01-01', sched: [{ from: '2026-01-01', times: ['21:30'], days: [0, 1, 2, 3, 4, 5, 6] }] }]; saveMeds()");
    await app.click('med-entry', { m: 'm1', k: app.call('todayKey'), s: '21:30' });
    app.dom({ '#sheet': { hidden: true }, '#me-dose': '2,5' });
    app.run("renderEntrySheet()");
    const time = app.run("$('#sheet').innerHTML").match(/id="me-time" value="([^"]*)"/)[1];
    assert.match(time, /^\d\d:\d\d$/, 'pole time musi mieć HH:MM');
    app.dom({ '#me-time': '00:20' });
    await app.click('me-save');
    const data = app.ls.snapshot();
    const s = JSON.parse(data[S]); delete s.lang; data[S] = JSON.stringify(s);
    return data;
  }

  test('ocena, pory dnia, operacja energii i dawka leku zapisują to samo w pl, en-GB i en-US (także północ i zmiana czasu)', async () => {
    for (const now of [DEFAULT_NOW, new Date(2026, 9, 23, 0, 10).getTime(), new Date(2026, 9, 25, 2, 30).getTime(), new Date(2026, 2, 29, 3, 15).getTime()]) {
      const pl = await record('pl', now);
      for (const l of ['en-GB', 'en-US']) assert.deepEqual(await record(l, now), pl, `${l} ${new Date(now)}`);
    }
  });

  test('pola formularzy mają HH:MM w każdym regionie, a w en-US widoczne godziny są w AM/PM', () => {
    const app = phone('en-US', richStorage());
    for (const v of ['today', 'energy', 'settings', 'meds']) {
      app.dom({ [`#view-${v}`]: {} });
      app.run(`${{ today: 'renderToday', energy: 'renderEnergy', settings: 'renderSettings', meds: 'renderMeds' }[v]}()`);
      const html = app.run(`$('#view-${v}').innerHTML`);
      for (const m of html.matchAll(/type="time"[^>]*value="([^"]*)"/g)) assert.match(m[1], /^\d\d:\d\d$/);
      for (const m of html.matchAll(/data-(?:s|time|t)="(\d[^"]*)"/g)) assert.match(m[1], /^\d\d:\d\d$/);
      const shown = texts(html).filter(t => /\b([01]\d|2[0-3]):[0-5]\d\b(?! ?[AP]M)/.test(t));
      assert.deepEqual(shown, [], `${v}: godzina w formacie 24 h`);
    }
  });
});

describe('nazwy zapisane w danych', () => {
  const view = (app, fn, sel) => { app.dom({ [sel]: {} }); app.run(`${fn}()`); return app.run(`$('${sel}').innerHTML`); };
  const en = app => app.run("Object.assign(I18N.en, { 'tpl.spacer': 'TPL-WALK', 'tpl.spotkanie': 'TPL-SOCIAL', 'tpl.drzemka': 'TPL-NAP' })");

  test('stara polska kopia: nazwy z listy podstawowej w bieżącym języku, własne nazwy bez zmian, dane nietknięte', () => {
    const app = phone('en-GB', richStorage()); en(app);
    const before = app.ls.snapshot();
    const html = view(app, 'renderEnergy', '#view-energy');
    assert.match(html, /TPL-WALK/); assert.match(html, /TPL-SOCIAL/);
    assert.doesNotMatch(html, /Spacer w lesie|Spotkanie towarzyskie/);
    assert.match(html, /Układanie klocków/, 'własna czynność zostaje');
    assert.match(html, /Usunięta czynność/, 'nazwa z dziennika po usuniętej czynności zostaje');
    assert.deepEqual(app.ls.snapshot(), before);
    app.run("setLocale('pl')");
    assert.match(view(app, 'renderEnergy', '#view-energy'), /Spacer w lesie/);
  });

  test('konto założone po angielsku pokazuje polskie nazwy po przełączeniu na polski', async () => {
    const app = phone('en-GB'); en(app);
    app.domAll('[data-tpl]', [{ checked: true, dataset: { tpl: '14' } }]);
    await app.click('e-setup');
    await app.click('elog', { id: app.g('acts')[0].id });
    assert.equal(app.stored('jt.activities.v1')[0].name, 'TPL-WALK');
    app.run("setLocale('pl')");
    assert.equal(app.run('actName(acts[0])'), 'Spacer w lesie / na zewnątrz');
    assert.equal(app.run('opName(elog[todayKey()][0])'), 'Spacer w lesie / na zewnątrz');
  });

  test('zmieniona nazwa czynności z listy nie jest tłumaczona; zapis bez zmiany nazwy nie zmienia danych', async () => {
    const app = phone('en-GB', richStorage()); en(app);
    const save = async name => {
      app.dom({ '#af-name': name, '#af-def': '25', '#af-kind': 'd', '#af-cat': 'fiz', '#af-pin': { checked: true } });
      await app.click('act-save', { id: 'act-spacer' });
      return app.stored('jt.activities.v1').find(a => a.id === 'act-spacer').name;
    };
    assert.equal(await save('TPL-WALK'), 'Spacer w lesie / na zewnątrz');
    assert.equal(await save('Spacer z psem'), 'Spacer z psem');
    assert.equal(app.run("actName(actById('act-spacer'))"), 'Spacer z psem');
  });

  test('czynność bez tpl o nazwie z listy w dowolnym języku dostaje tpl', () => {
    const app = boot(); en(app);
    app.run("acts = [{ id: 'x', kind: 'd', name: 'TPL-NAP' }, { id: 'y', kind: 'd', name: 'Drzemka' }, { id: 'z', kind: 'w', name: 'Drzemka' }]; linkTemplates()");
    assert.deepEqual(plain(app.run('acts.map(a => a.tpl ?? null)')), ['drzemka', 'drzemka', null]);
  });

  test('przełączenie języka zmienia w pamięci tylko settings.lang', () => {
    const app = boot({ storage: richStorage() });
    app.run("LOCALES['en-GB'].ready = LOCALES['en-US'].ready = true");
    const data = () => { const d = app.ls.snapshot(), s = JSON.parse(d[S]); delete s.lang; return { ...d, [S]: s }; };
    const before = data();
    for (const l of ['en-US', 'en-GB', 'pl']) { app.call('setLang', l); assert.equal(app.stored(S).lang, l); assert.deepEqual(data(), before); }
  });
});

describe('pliki', () => {
  test('kolejność skryptów w index.html = kolejność w testach, wszystkie w powłoce offline (sw.js)', () => {
    const inHtml = [...src('index.html').matchAll(/<script src="([^"]+)" defer>/g)].map(m => m[1]);
    assert.deepEqual(inHtml, APP_FILES);
    const shell = [...src('sw.js').match(/const SHELL = \[([\s\S]*?)\]/)[1].matchAll(/'\.\/([^']*)'/g)].map(m => m[1]).filter(Boolean);
    assert.deepEqual(APP_FILES.filter(f => !shell.includes(f)), [], 'brak w SHELL');
    assert.deepEqual(shell.filter(f => !fs.existsSync(path.join(ROOT, f))), [], 'SHELL wskazuje nieistniejący plik');
  });
});

describe('angielski na każdym ekranie', () => {
  // Teksty, które w danych testowych wpisał „użytkownik”, oraz nazwy własne — nie są tłumaczone.
  const USER = ['Układanie klocków', 'Usunięta czynność', 'Dojazd autem', 'Słuchawki w sklepie', 'Przerwa co godzinę pracy', 'Lek poranny', 'Doraźny',
    'Zakończony', 'po śniadaniu', 'Poranne', 'Lek testowy', 'Pusty', 'Herbata', 'Test', 'tabl.', 'kaps.', 'Polski', 'Nastrój', 'Jacek'];
  const clean = t => USER.reduce((s, u) => s.replaceAll(u, ''), t.replace(/\S+@\S+/g, ''));   // bez adresu e-mail
  const same = new Set(['min', 'JakoTako', 'Medikinet', 'CBI', 'AB', 'CSV', 'mg', 'Status', 'shutdown', 'English', 'UK', 'US']);   // to samo słowo w obu językach

  for (const lang of Object.keys(plain(boot().g('LOCALES'))).filter(l => l !== 'pl' && boot().g(`LOCALES['${l}'].ready`))) {
    test(`${lang}: żadnego polskiego tekstu ani brakującego klucza`, async () => {
      const warns = [], w = console.warn;
      console.warn = m => warns.push(m);
      let en, pl;
      try { en = await scenes(lang); pl = await scenes(); } finally { console.warn = w; }
      assert.deepEqual(warns, []);
      assert.deepEqual(Object.keys(en), Object.keys(pl));
      const bad = [];
      for (const [name, html] of Object.entries(en)) {
        const polish = new Set(texts(pl[name]).map(clean));
        for (const raw of texts(html)) {
          if (name === 'pobrane/ics' && !/^(SUMMARY|DESCRIPTION|PRODID)|\.ics$/.test(raw)) continue;   // składnia kalendarza, nie tekst
          const t = clean(raw), words = t.match(/\p{L}{2,}/gu) || [];
          if (/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ„]/.test(t)) bad.push(`${name}: ${raw}`);
          else if (words.some(x => !same.has(x)) && polish.has(t)) bad.push(`${name}: jak po polsku: ${raw}`);
          if (/undefined|NaN|\{\w+\}|\b(?:energy|meds|today|settings|slots|tut)\.\w+\.\w+/.test(raw)) bad.push(`${name}: surowy klucz lub parametr: ${raw}`);
        }
      }
      assert.deepEqual([...new Set(bad)], []);
    });
  }

  test('ankiety: te same odpowiedzi dają ten sam wynik w każdym języku', async () => {
    const run = async lang => {
      const app = phone(lang), out = [];
      for (const type of ['cbi', 'aut']) for (const a of [[100, 75, 50, 25, 0, 100], [0, 0, 0, 0, 0, 25], [75, 75, 75, 75, 75, 75]]) {
        app.run(`eui.survey = { type: '${type}', answers: ${JSON.stringify(a)} }`);
        await app.click('sv-submit');
        const s = app.stored('jt.surveys.v1').at(-1); out.push([s.type, s.answers, s.score]);
      }
      return out;
    };
    const pl = await run('pl');
    for (const l of ['en-GB', 'en-US']) assert.deepEqual(await run(l), pl);
  });

  test('komplementy: te same czynności i kategorie co po polsku, każda lista niepusta i poprawna', () => {
    const app = boot();
    const en = plain(app.g('COMPLIMENTS_EN'));
    assert.deepEqual(Object.keys(en.byActivity).sort(), Object.keys(plain(app.g('COMPLIMENTS_BY_ACTIVITY'))).sort());
    assert.deepEqual(Object.keys(en.byCategory).sort(), Object.keys(plain(app.g('COMPLIMENTS_BY_CATEGORY'))).sort());
    for (const list of [en.general, ...Object.values(en.byActivity), ...Object.values(en.byCategory)]) {
      assert.ok(list.length);
      for (const c of list) assert.ok(c.length === 2 && c.every(x => typeof x === 'string' && x), JSON.stringify(c));
    }
  });

  test('nazwy z podstawowej listy mieszczą się w limicie importu (60 znaków) i są różne', () => {
    const d = dict();
    for (const l of ['pl', 'en']) {
      const names = Object.entries(d[l]).filter(([k]) => k.startsWith('tpl.')).map(([, v]) => v);
      assert.equal(new Set(names).size, 23);
      assert.ok(names.every(n => n.length <= 60));
    }
  });
});

describe('English (US)', () => {
  test('na żadnym ekranie nie ma brytyjskiej pisowni ani słownictwa', async () => {
    const UK = /\b\w*(?:colour|favourit|grey|rubbish|bloody|cuppa|council|sofa|amber|centre|programme|organis|realis|recognis|socialis)\w*|public transport|supermarket shop|\buntick|\btick /i;
    const bad = [];
    for (const [name, html] of Object.entries(await scenes('en-US'))) for (const t of texts(html)) if (UK.test(t)) bad.push(`${name}: ${t}`);
    assert.deepEqual([...new Set(bad)], []);
  });

  test('nakładki amerykańskie zmieniają istniejące teksty', () => {
    const d = dict();
    for (const [k, v] of Object.entries(d['en-US'])) { assert.ok(k in d.en, k); assert.notDeepEqual(v, d.en[k], k); }
    const app = boot(), c = plain(app.g('COMPLIMENTS_EN'));
    const all = [c.general, ...Object.values(c.byActivity), ...Object.values(c.byCategory)].flat().map(x => x[1]);
    for (const k of Object.keys(c.us)) assert.ok(all.includes(k), k);
  });
});

describe('wybór języka na początku samouczka', () => {
  test('nowa osoba: pierwszy ekran ma wszystkie gotowe języki, wybór działa od razu i zostaje po ponownym uruchomieniu', async () => {
    const app = boot();
    app.dom({ '#tut': {} });
    app.run('tutRender()');
    const html = () => app.run("$('#tut').innerHTML");
    for (const l of plain(app.run('localesReady()'))) assert.match(html(), new RegExp(`data-act="tut-lang" data-lang="${l}"`));
    assert.match(html(), /Czym jest JakoTako/);
    await app.click('tut-lang', { lang: 'en-US' });
    assert.match(html(), /What is JakoTako/);
    assert.equal(app.run('tut.step'), 0);
    assert.equal(app.stored(S).lang, 'en-US');
    assert.equal(boot({ storage: app.ls.snapshot() }).g('REGION'), 'en-US');
    await app.click('tut-lang', { lang: 'pl' });
    assert.match(html(), /Czym jest JakoTako/);
  });

  test('nieznany język z przycisku nic nie zmienia', async () => {
    const app = boot(); app.dom({ '#tut': {} }); app.run('tutRender()');
    const before = app.ls.snapshot();
    await app.click('tut-lang', { lang: 'xx' });
    assert.deepEqual(app.ls.snapshot(), before);
    assert.equal(app.g('REGION'), 'pl');
  });
});

describe('język z linku i manifest', () => {
  test('nowa osoba z ?lang= zaczyna w tym języku; kto ma dane albo wybrany język, zostaje przy swoim', () => {
    const a = boot({ search: '?lang=en-GB' });
    assert.equal(a.g('REGION'), 'en-GB'); assert.equal(a.stored(S).lang, 'en-GB');
    assert.equal(boot({ search: '?lang=en-GB', storage: richStorage() }).g('REGION'), 'pl');
    assert.equal(boot({ search: '?lang=en-GB', storage: { [S]: { lang: 'en-US' } } }).g('REGION'), 'en-US');
    assert.equal(boot({ search: '?lang=en-GB', storage: { [S]: { onboarded: true } } }).g('REGION'), 'pl');
    assert.equal(boot({ search: '?lang=xx' }).g('REGION'), 'pl');
  });

  test('manifest angielski różni się tylko nazwą, opisem i językiem — to ta sama aplikacja', () => {
    const pl = JSON.parse(src('manifest.webmanifest')), en = JSON.parse(src('manifest.en.webmanifest'));
    assert.deepEqual(Object.keys(pl).filter(k => JSON.stringify(pl[k]) !== JSON.stringify(en[k])), ['name', 'description', 'lang']);
    assert.deepEqual(Object.keys(en), Object.keys(pl));
  });
});
