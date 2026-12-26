// Rdzeń (app.js, tutorial.js): load/store, oceny, ustawienia, komplementy, przypomnienia,
// samouczek, usuwanie danych.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { boot, plain, TODAY, YESTERDAY } from './harness.mjs';

const K = {
  entries: 'jt.entries.v1', settings: 'jt.settings.v1', notified: 'jt.notified.v1',
  compl: 'jt.compliment.v2',
};

describe('load / store', () => {
  test('pusty telefon: start niczego nie zapisuje', () => {
    const app = boot();
    assert.deepEqual(app.keys(), []);
    assert.deepEqual(plain(app.g('entries')), {});
  });

  test('uszkodzony JSON w kluczu → wartość domyślna, aplikacja startuje', () => {
    const app = boot({ storage: { [K.entries]: '{to nie jest json', [K.settings]: '[[[' } });
    assert.deepEqual(plain(app.g('entries')), {});
    assert.equal(app.g('settings').times.morning, '09:00');
  });

  test('wartość null w kluczu → wartość domyślna', () => {
    const app = boot({ storage: { [K.entries]: 'null' } });
    assert.deepEqual(plain(app.g('entries')), {});
  });

  test('pełna pamięć: store() zwraca false, pokazuje komunikat, poprzednie dane zostają', () => {
    const app = boot({ quota: 400 });
    app.call('setEntry', TODAY, 'morning', 6, 5);
    const before = app.raw(K.entries);
    const ok = app.call('store', K.entries, { big: 'x'.repeat(1000) });
    assert.equal(ok, false);
    assert.equal(app.toasts.at(-1), 'Nie udało się zapisać danych');
    assert.equal(app.raw(K.entries), before);
  });

  test('zablokowany localStorage (wyjątek przy każdym dostępie) → start z wartościami domyślnymi', () => {
    const app = boot({ broken: true });
    assert.deepEqual(plain(app.g('entries')), {});
    assert.deepEqual(plain(app.g('acts')), []);
    assert.deepEqual(plain(app.g('meds')), []);
  });

  test('store() zapisuje JSON, load() go odczytuje', () => {
    const app = boot();
    assert.equal(app.call('store', 'jt.test', { a: [1, 2] }), true);
    assert.equal(app.raw('jt.test'), '{"a":[1,2]}');
    assert.deepEqual(plain(app.call('load', 'jt.test', null)), { a: [1, 2] });
    assert.equal(app.call('load', 'jt.brak', 'dom'), 'dom');
  });
});

describe('ustawienia przy starcie', () => {
  test('brakujące pola uzupełniane wartościami domyślnymi, godziny scalane per pora', () => {
    const app = boot({ storage: { [K.settings]: { times: { morning: '07:30' }, carry: 0.25, onboarded: true } } });
    const s = plain(app.g('settings'));
    assert.deepEqual(s.times, { morning: '07:30', afternoon: '14:00', evening: '21:00' });
    assert.equal(s.carry, 0.25);
    assert.equal(s.lowSensory, false);
    assert.deepEqual(s.defaults, { mode: 'last', v: 5, e: 5 });
  });

  test('start nie przepisuje zapisanych ustawień ani ocen', () => {
    const settings = { times: { morning: '07:30' }, onboarded: true };
    const entries = { [YESTERDAY]: { morning: { v: 4, t: 1 } } };
    const app = boot({ storage: { [K.settings]: settings, [K.entries]: entries } });
    assert.equal(app.raw(K.settings), JSON.stringify(settings));
    assert.equal(app.raw(K.entries), JSON.stringify(entries));
  });
});

describe('oceny nastroju i energii (jt.entries.v1)', () => {
  test('setEntry: nastrój i energia → { v, e, t }', () => {
    const app = boot();
    app.call('setEntry', TODAY, 'morning', 7, 4);
    assert.deepEqual(app.stored(K.entries), { [TODAY]: { morning: { t: app.now(), v: 7, e: 4 } } });
  });

  test('setEntry: sam nastrój nie zapisuje pola e, sama energia nie zapisuje pola v', () => {
    const app = boot();
    app.call('setEntry', TODAY, 'morning', 8, null);
    app.call('setEntry', TODAY, 'evening', null, 3);
    const d = app.stored(K.entries)[TODAY];
    assert.deepEqual(d.morning, { t: app.now(), v: 8 });
    assert.deepEqual(d.evening, { t: app.now(), e: 3 });
  });

  test('setEntry na tej samej porze nadpisuje wartość i czas', () => {
    const app = boot();
    app.call('setEntry', TODAY, 'afternoon', 3, 3);
    app.tick(60000);
    app.call('setEntry', TODAY, 'afternoon', 9, null);
    assert.deepEqual(app.stored(K.entries)[TODAY].afternoon, { t: app.now(), v: 9 });
  });

  test('delEntry: usuwa porę; usunięcie ostatniej pory usuwa cały dzień', () => {
    const app = boot();
    app.call('setEntry', TODAY, 'morning', 5, 5);
    app.call('setEntry', TODAY, 'evening', 6, 6);
    app.call('delEntry', TODAY, 'morning');
    assert.deepEqual(Object.keys(app.stored(K.entries)[TODAY]), ['evening']);
    app.call('delEntry', TODAY, 'evening');
    assert.deepEqual(app.stored(K.entries), {});
  });

  test('delEntry na dniu bez wpisów niczego nie zapisuje', () => {
    const app = boot();
    const w = app.ls.writes;
    app.call('delEntry', YESTERDAY, 'morning');
    assert.equal(app.ls.writes, w);
  });

  test('„Zapisz” bez ruszania suwaków: pierwsze dotknięcie tylko aktywuje, drugie zapisuje obie wartości', async () => {
    const app = boot();
    app.dom({ 'input[data-kind="mood"]': '5', 'input[data-kind="energy"]': '5' });
    const card = { key: TODAY, slot: 'morning' };
    await app.click('save', {}, { card });
    assert.equal(app.stored(K.entries), null);
    await app.click('save', {}, { card });
    assert.deepEqual(app.stored(K.entries)[TODAY].morning, { t: app.now(), v: 5, e: 5 });
  });

  test('„Zapisz” po ruszeniu tylko suwaka nastroju zapisuje sam nastrój', async () => {
    const app = boot();
    const card = { key: TODAY, slot: 'afternoon' };
    await app.input({ value: '8', dataset: { kind: 'mood' } }, card);
    await app.click('save', {}, { card });
    assert.deepEqual(app.stored(K.entries)[TODAY].afternoon, { t: app.now(), v: 8 });
    assert.match(app.toasts.at(-1), /Zapisano: popołudnie — 8\/10/);
  });

  test('„Zapisz” po zmianie samej energii zachowuje zapisany wcześniej nastrój', async () => {
    const app = boot({ storage: { [K.entries]: { [TODAY]: { evening: { v: 6, t: 1 } } } } });
    const card = { key: TODAY, slot: 'evening' };
    await app.input({ value: '2', dataset: { kind: 'energy' } }, card);
    await app.click('save', {}, { card });
    assert.deepEqual(app.stored(K.entries)[TODAY].evening, { t: app.now(), v: 6, e: 2 });
    assert.match(app.toasts.at(-1), /Zapisano: wieczór — 6\/10 · energia 2\/10/);
  });

  test('Potwierdzenie zapisu samej energii pokazuje energię', async () => {
    const app = boot();
    const card = { key: TODAY, slot: 'morning' };
    await app.input({ value: '7', dataset: { kind: 'energy' } }, card);
    await app.click('save', {}, { card });
    assert.match(app.toasts.at(-1), /^🔋 Zapisano: rano — energia 7\/10$/);
  });

  test('„Usuń” usuwa ocenę po potwierdzeniu, bez potwierdzenia nic nie zmienia', async () => {
    const app = boot({ storage: { [K.entries]: { [TODAY]: { morning: { v: 6, t: 1 } } } } });
    const card = { key: TODAY, slot: 'morning' };
    app.setConfirm(false);
    await app.click('del', {}, { card });
    assert.equal(app.stored(K.entries)[TODAY].morning.v, 6);
    app.setConfirm(true);
    await app.click('del', {}, { card });
    assert.deepEqual(app.stored(K.entries), {});
  });

  test('po restarcie aplikacja odczytuje zapisane oceny', () => {
    const app = boot();
    app.call('setEntry', TODAY, 'morning', 7, 2);
    const again = app.reload();
    assert.deepEqual(plain(again.call('getEntry', TODAY, 'morning')), { t: app.now(), v: 7, e: 2 });
    assert.equal(again.call('dayAvg', TODAY), 7);
  });
});

describe('ustawienia (jt.settings.v1)', () => {
  test('zmiana godziny przypomnienia zapisuje settings.times; puste pole nic nie zmienia', async () => {
    const app = boot();
    await app.change({ dataset: { time: 'morning' }, value: '08:15' });
    assert.equal(app.stored(K.settings).times.morning, '08:15');
    const w = app.ls.writes;
    await app.change({ dataset: { time: 'evening' }, value: '' });
    assert.equal(app.ls.writes, w);
  });

  test('okno pory: poprawne zapisuje settings.windows, krótsze niż godzina jest odrzucane', async () => {
    const app = boot();
    // druga granica (wieczór) przepisana z okna automatycznego: godzina popołudniowa 14:00 + 2 h
    await app.change({ dataset: { win: 'afternoon' }, value: '12:00' });
    assert.deepEqual(app.stored(K.settings).windows, { afternoon: '12:00', evening: '16:00' });
    await app.change({ dataset: { win: 'evening' }, value: '12:30' });
    assert.equal(app.toasts.at(-1), 'Każda pora musi trwać co najmniej godzinę');
    assert.deepEqual(app.stored(K.settings).windows, { afternoon: '12:00', evening: '16:00' });
  });

  test('„Cofnij zmianę” przywraca poprzednie wersje pór krok po kroku (godziny, okna, „Rano od”)', async () => {
    const app = boot({ storage: { [K.settings]: { windows: { afternoon: '12:00', evening: '18:00' }, onboarded: true } } });
    await app.change({ dataset: { win: 'evening' }, value: '19:00' });
    await app.change({ dataset: { time: 'morning' }, value: '08:00' });
    await app.change({ dataset: { dayStart: '' }, value: '04:00' });
    await app.click('slots-undo');
    assert.equal('dayStart' in app.stored(K.settings), false);
    assert.equal(app.toasts.at(-1), 'Cofnięto zmianę');
    await app.click('slots-undo');
    assert.equal(app.stored(K.settings).times.morning, '09:00');
    await app.click('slots-undo');
    assert.deepEqual(app.stored(K.settings).windows, { afternoon: '12:00', evening: '18:00' });
    const w = app.ls.writes;
    await app.click('slots-undo');                    // stos pusty — nic się nie dzieje
    assert.equal(app.ls.writes, w);
  });

  test('„Cofnij zmianę” po pierwszej własnej granicy wraca do okien automatycznych; odrzucona zmiana nie trafia na stos', async () => {
    const app = boot();
    await app.change({ dataset: { win: 'afternoon' }, value: '12:30' });
    await app.change({ dataset: { win: 'afternoon' }, value: '15:30' });   // wieczór 16:00 − za krótko → odrzucone
    assert.equal(app.g('slotsUndo.length'), 1);
    await app.click('slots-undo');
    assert.equal('windows' in app.stored(K.settings), false);
  });

  test('język: wybór zapisuje settings.lang, nieznana wartość nic nie zmienia, brak pola → polski', async () => {
    const app = boot();
    assert.equal(app.g('REGION'), 'pl');
    assert.match(app.call('langCardHtml'), /<option value="pl" selected>Polski<\/option>/);
    await app.change({ id: 'lang', value: 'pl' });
    assert.equal(app.stored(K.settings).lang, 'pl');
    await app.change({ id: 'lang', value: 'xx' });
    assert.equal(app.stored(K.settings).lang, 'pl');
    const odd = boot({ storage: { [K.settings]: { lang: 'xx', onboarded: true } } });
    assert.equal(odd.g('REGION'), 'pl');
  });

  test('tryb niskiej stymulacji przełącza settings.lowSensory', async () => {
    const app = boot();
    await app.click('calm-toggle');
    assert.equal(app.stored(K.settings).lowSensory, true);
    await app.click('calm-toggle');
    assert.equal(app.stored(K.settings).lowSensory, false);
  });

  test('zwijanie sekcji zapisuje settings.collapsed (dodaje i usuwa)', async () => {
    const app = boot();
    const box = { dataset: { sec: 'Przypomnienia' }, querySelector: () => ({ textContent: 'Tytuł', setAttribute() {} }) };
    const { makeEl } = await import('./harness.mjs');
    const el = makeEl(box);
    await app.click('sec-toggle', {}, { box: el });
    assert.deepEqual(app.stored(K.settings).collapsed, ['Przypomnienia']);
    await app.click('sec-toggle', {}, { box: el });
    assert.deepEqual(app.stored(K.settings).collapsed, []);
  });

  test('„Zwiń wszystkie” zapisuje wszystkie sekcje poza Samouczkiem', async () => {
    const app = boot();
    const sec = id => ({ dataset: { sec: id }, querySelector: () => ({ textContent: 'Tytuł', setAttribute() {} }) });
    app.domAll('#view-settings > .card.sec', [sec('Pory'), sec('Energia'), sec('Samouczek')]);
    await app.click('sec-all', { mode: 'close' });
    assert.deepEqual(app.stored(K.settings).collapsed, ['Pory', 'Energia']);
  });

  test('przycisk Samouczka nie dopisuje Samouczka do settings.collapsed', async () => {
    const app = boot();
    app.dom({ '#tut-card': { dataset: { sec: 'Samouczek' }, querySelector: () => ({ textContent: 'Tytuł', setAttribute() {} }) } });
    await app.click('tut-toggle');
    assert.deepEqual(app.stored(K.settings).collapsed ?? [], []);
  });

  test('powiadomienia: zgoda → settings.notify = true; wyłączenie → false', async () => {
    const app = boot({ notification: 'granted' });
    await app.change({ id: 'notify', checked: true });
    assert.equal(app.stored(K.settings).notify, true);
    assert.equal(app.toasts.at(-1), 'Powiadomienia włączone');
    await app.change({ id: 'notify', checked: false });
    assert.equal(app.stored(K.settings).notify, false);
  });

  test('powiadomienia: brak zgody albo brak API → nic nie zapisuje', async () => {
    const denied = boot({ notification: 'denied' });
    await denied.change({ id: 'notify', checked: true });
    assert.equal(denied.stored(K.settings), null);
    assert.equal(denied.toasts.at(-1), 'Brak zgody na powiadomienia');
    const none = boot();
    await none.change({ id: 'notify', checked: true });
    assert.equal(none.stored(K.settings), null);
    assert.equal(none.toasts.at(-1), 'Brak obsługi powiadomień');
  });
});

describe('komplementy (jt.compliment.v2)', () => {
  test('pickCompliment zapisuje ostatnie komplementy: najnowszy pierwszy, bez powtórzeń, maks. 5', () => {
    const app = boot();
    const shown = [];
    for (let i = 0; i < 7; i++) shown.push(app.call('pickCompliment', app.now(), () => 0.5)[1]);
    const recent = app.stored(K.compl).recent;
    assert.equal(recent.length, 5);
    assert.equal(new Set(recent).size, 5);
    assert.equal(recent[0], shown.at(-1));
    assert.deepEqual(recent, shown.slice(-5).reverse());
  });

  test('uszkodzona lista ostatnich komplementów jest traktowana jak pusta', () => {
    const app = boot({ storage: { [K.compl]: { recent: 'zepsute' } } });
    assert.deepEqual(plain(app.call('recentCompliments')), []);
    app.call('pickCompliment', app.now(), () => 0);
    assert.equal(app.stored(K.compl).recent.length, 1);
  });

  test('dotknięcie ośmiornicy Tako pokazuje komplement i zapisuje go jako ostatni', async () => {
    const app = boot();
    await app.click('compliment');
    assert.equal(app.stored(K.compl).recent.length, 1);
  });
});

describe('przypomnienia (jt.notified.v1) i stan dla service workera', () => {
  const NOTIFY = { [K.settings]: { notify: true, onboarded: true } };

  test('po godzinie pory bez oceny: znacznik przypomnienia zapisany, stare znaczniki usunięte', async () => {
    const app = boot({
      notification: 'granted', now: new Date(2026, 9, 23, 10, 0),
      storage: { ...NOTIFY, [K.notified]: { [`${YESTERDAY}|morning`]: true } },
    });
    await app.run('checkReminders()');
    assert.deepEqual(app.stored(K.notified), { [`${TODAY}|morning`]: true });
    assert.equal(app.toasts.at(-1), '🌤️ Czas na ocenę: rano');
  });

  test('pora z oceną nie dostaje przypomnienia', async () => {
    const app = boot({
      notification: 'granted', now: new Date(2026, 9, 23, 10, 0),
      storage: { ...NOTIFY, [K.entries]: { [TODAY]: { morning: { v: 5, t: 1 } } } },
    });
    await app.run('checkReminders()');
    assert.deepEqual(app.stored(K.notified), {});
  });

  test('syncState dołącza dzisiejsze znaczniki z service workera i zapisuje stan do Cache Storage', async () => {
    const app = boot({ caches: true, storage: { [K.entries]: { [TODAY]: { evening: { v: 5, t: 1 } } } } });
    app.cacheStore.set('./__state', JSON.stringify({ notified: { [`${TODAY}|afternoon`]: true, [`${YESTERDAY}|morning`]: true } }));
    await app.run('syncState()');
    assert.deepEqual(app.stored(K.notified), { [`${TODAY}|afternoon`]: true });
    const state = JSON.parse(app.cacheStore.get('./__state'));
    assert.equal(state.today, TODAY);
    assert.deepEqual(state.filled, ['evening']);
    assert.deepEqual(state.notified, { [`${TODAY}|afternoon`]: true });
  });
});

describe('samouczek (settings.onboarded)', () => {
  test('nowa osoba: samouczek się otwiera, ustawienia nie są zapisywane', () => {
    const app = boot();
    assert.equal(app.stored(K.settings), null);
    assert.equal(app.g('settings').onboarded, undefined);
  });

  test('osoba z danymi (np. po imporcie): onboarded zapisane bez pokazywania samouczka', () => {
    const app = boot({ storage: { [K.entries]: { [YESTERDAY]: { morning: { v: 5, t: 1 } } } } });
    assert.equal(app.stored(K.settings).onboarded, true);
  });

  test('„Pomiń” zapisuje onboarded', async () => {
    const app = boot();
    await app.click('tut-skip');
    assert.equal(app.stored(K.settings).onboarded, true);
  });

  test('„Zapisz” w samouczku: pierwsze dotknięcie aktywuje, drugie zapisuje ocenę bieżącej pory', async () => {
    const app = boot();
    const slot = app.run('currentSlot()');
    await app.click('tut-save');
    assert.equal(app.stored(K.entries), null);
    await app.click('tut-save');
    assert.deepEqual(app.stored(K.entries)[TODAY][slot], { t: app.now(), v: 5, e: 5 });
    assert.equal(app.stored(K.settings).onboarded, true);
  });
});

describe('usunięcie wszystkich danych', () => {
  const full = () => ({
    [K.settings]: { onboarded: true, carry: 0.75 },
    [K.entries]: { [TODAY]: { morning: { v: 5, t: 1 } } },
    'jt.activities.v1': [{ id: 'a1', name: 'X', kind: 'w', cat: 'spol', def: 10, archived: false }],
    'jt.energy.v1': { [TODAY]: [{ id: 'l1', a: 'a1', n: 'X', k: 'w', v: 10, t: 1 }] },
    'jt.plan.v1': { [TODAY]: [{ id: 'p1', a: 'a1' }] },
    'jt.surveys.v1': [{ id: 's1', type: 'cbi', t: 1, answers: [50], score: 50 }],
    'jt.strategies.v1': ['Cisza'],
    'jt.meds.v1': [{ id: 'm1', name: 'Lek', unit: '', doses: [1], color: '#e75a8d', onTime: 30, late: 120, note: '', from: TODAY, sched: [{ from: TODAY, times: [] }] }],
    'jt.medpacks.v1': [], 'jt.medlog.v1': {},
    'inna.aplikacja.v1': 'nie ruszać',   // klucz innej aplikacji na tej samej domenie
  });

  test('po potwierdzeniu: oceny puste, energia i leki usunięte; ustawienia zostają', async () => {
    const app = boot({ storage: full() });
    await app.click('wipe');
    assert.deepEqual(app.stored(K.entries), {});
    for (const k of ['activities', 'energy', 'plan', 'surveys', 'strategies', 'meds', 'medpacks', 'medlog']) {
      assert.equal(app.raw(`jt.${k}.v1`), null, k);
    }
    assert.equal(app.raw('inna.aplikacja.v1'), 'nie ruszać', 'cudzy klucz na domenie zostaje');
    assert.equal(app.stored(K.settings).carry, 0.75);
    assert.equal(app.toasts.at(-1), 'Dane usunięte');
    const again = app.reload();
    assert.deepEqual(plain(again.g('acts')), []);
    assert.deepEqual(plain(again.g('meds')), []);
  });

  test('bez potwierdzenia nic się nie zmienia', async () => {
    const app = boot({ storage: full(), confirm: false });
    const before = app.ls.snapshot();
    await app.click('wipe');
    assert.deepEqual(app.ls.snapshot(), before);
  });
});

describe('wykres tygodnia: kreska przez wszystkie pomiary', () => {
  const D1 = '2026-10-19', D2 = '2026-10-20', D4 = '2026-10-22';
  const keys = ['2026-10-19', '2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23', '2026-10-24', '2026-10-25'];
  const lines = svg => (svg.match(/<line [^>]*stroke-width="3"[^>]*>/g) || []);

  test('weekPoints: kolejność chronologiczna, dzień bez wpisów pominięty, osobno nastrój i energia', () => {
    const app = boot();
    app.call('setEntry', D1, 'morning', 5, 2);
    app.call('setEntry', D1, 'evening', 7, null);
    app.call('setEntry', D4, 'afternoon', 3, 6);
    assert.deepEqual(plain(app.call('weekPoints', keys, 'mood')),
      [{ i: 0, j: 0, v: 5 }, { i: 0, j: 2, v: 7 }, { i: 3, j: 1, v: 3 }]);
    assert.deepEqual(plain(app.call('weekPoints', keys, 'energy')),
      [{ i: 0, j: 0, v: 2 }, { i: 3, j: 1, v: 6 }]);
  });

  test('weekChart: n pomiarów → n−1 odcinków, kolor odcinka = kolor punktu końcowego', () => {
    const app = boot();
    app.call('setEntry', D1, 'morning', 5, null);
    app.call('setEntry', D2, 'evening', 6, null);   // dzień z jednym pomiarem
    app.call('setEntry', D4, 'afternoon', 3, null); // przeskok nad dniem bez wpisów
    const days = keys.map(k => app.call('parseKey', k));
    const svg = app.call('weekChart', days, 'mood');
    const l = lines(svg);
    assert.equal(l.length, 2);
    const slots = app.g('SERIES.mood.slots');
    assert.match(l[0], new RegExp(`stroke="${slots[2]}"`));
    assert.match(l[1], new RegExp(`stroke="${slots[1]}"`));
  });

  test('weekChart: jeden pomiar w tygodniu → bez kreski', () => {
    const app = boot();
    app.call('setEntry', D1, 'morning', null, 4);
    const days = keys.map(k => app.call('parseKey', k));
    assert.equal(lines(app.call('weekChart', days, 'energy')).length, 0);
  });
});

describe('początek doby — „Rano od” (settings.dayStart)', () => {
  const SAT = '2026-10-24';
  const DS4 = { [K.settings]: { dayStart: '04:00', onboarded: true } };

  test('zmiana „Rano od” zapisuje settings.dayStart; 00:00 usuwa pole (domyślnie północ)', async () => {
    const app = boot();
    await app.change({ dataset: { dayStart: '' }, value: '04:00' });
    assert.equal(app.stored(K.settings).dayStart, '04:00');
    assert.equal(app.toasts.at(-1), 'Zapisano początek doby');
    await app.change({ dataset: { dayStart: '' }, value: '00:00' });
    assert.equal('dayStart' in app.stored(K.settings), false);
    const w = app.ls.writes;
    await app.change({ dataset: { dayStart: '' }, value: '' });
    assert.equal(app.ls.writes, w);
  });

  test('„Rano od”, przy którym własne okna byłyby krótsze niż godzina, jest odrzucane', async () => {
    const app = boot({ storage: { [K.settings]: { windows: { afternoon: '11:00', evening: '16:00' }, onboarded: true } } });
    await app.change({ dataset: { dayStart: '' }, value: '10:30' });
    assert.equal(app.toasts.at(-1), 'Każda pora musi trwać co najmniej godzinę');
    assert.equal('dayStart' in app.stored(K.settings), false);
  });

  test('bez ustawienia: północ jak dotąd — sobota 03:00 to sobota, rano', () => {
    const app = boot({ now: new Date(2026, 9, 24, 3, 0) });
    assert.equal(app.run('todayK()'), SAT);
    assert.equal(app.run('todayKey()'), SAT);
    assert.equal(app.run('currentSlot()'), 'morning');
  });

  test('„Rano od” 04:00: sobota 03:00 to jeszcze piątek (wieczór), od 04:00 sobota (rano)', () => {
    const app = boot({ storage: DS4, now: new Date(2026, 9, 24, 3, 0) });
    assert.equal(app.run('todayK()'), TODAY);
    assert.equal(app.run('dkey(ui.day)'), TODAY);
    assert.equal(app.run('todayKey()'), TODAY);          // energia i leki liczą ten sam dzień
    assert.equal(app.run('currentSlot()'), 'evening');
    app.setNow(new Date(2026, 9, 24, 4, 0));
    assert.equal(app.run('todayK()'), SAT);
    assert.equal(app.run('currentSlot()'), 'morning');
  });

  test('ocena zapisana o 03:00 trafia do wieczoru poprzedniego dnia', async () => {
    const app = boot({ storage: DS4, now: new Date(2026, 9, 24, 3, 0) });
    const card = { dataset: { key: app.run('dkey(ui.day)'), slot: app.run('currentSlot()') } };
    app.call('setEntry', card.dataset.key, card.dataset.slot, 6, 4);
    assert.deepEqual(Object.keys(app.stored(K.entries)), [TODAY]);
    assert.deepEqual(app.stored(K.entries)[TODAY].evening, { t: app.now(), v: 6, e: 4 });
  });

  test('okna liczone od początku doby; wieczór kończy się o „Rano od” następnego dnia', () => {
    const app = boot({ storage: { [K.settings]: { dayStart: '04:00', windows: { afternoon: '12:00', evening: '18:00' }, onboarded: true } } });
    assert.deepEqual(plain(app.run('slotWindows()')), { morning: [240, 720], afternoon: [720, 1080], evening: [1080, 1680] });
  });

  test('własny wieczór może zaczynać się po północy', async () => {
    const app = boot({ storage: DS4, now: new Date(2026, 9, 23, 23, 30) });
    await app.change({ dataset: { win: 'afternoon' }, value: '12:00' });
    await app.change({ dataset: { win: 'evening' }, value: '00:30' });
    assert.deepEqual(app.stored(K.settings).windows, { afternoon: '12:00', evening: '00:30' });
    assert.equal(app.run('currentSlot()'), 'afternoon');
    app.setNow(new Date(2026, 9, 24, 1, 0));
    assert.equal(app.run('currentSlot()'), 'evening');
    assert.equal(app.run('todayK()'), TODAY);
  });

  test('okna automatyczne bez „Rano od” — jak dotychczas', () => {
    const app = boot();
    assert.deepEqual(plain(app.run('slotWindows()')), { morning: [0, 660], afternoon: [660, 960], evening: [960, 1440] });
  });

  test('przypomnienie o godzinie po północy należy do doby aplikacji; stan dla SW zawiera dayStart', async () => {
    const app = boot({
      notification: 'granted', caches: true, now: new Date(2026, 9, 24, 0, 45),
      storage: { [K.settings]: { dayStart: '04:00', notify: true, times: { morning: '09:00', afternoon: '14:00', evening: '00:30' }, onboarded: true } },
    });
    await app.run('checkReminders()');
    assert.deepEqual(app.stored(K.notified), { [`${TODAY}|evening`]: true });
    await app.run('syncState()');
    const state = JSON.parse(app.cacheStore.get('./__state'));
    assert.equal(state.today, TODAY);
    assert.equal(state.dayStart, '04:00');
  });
});

describe('pasek doby: przeciąganie godzin', () => {
  const DS4 = { [K.settings]: { dayStart: '04:00', onboarded: true } };

  test('barMinFromX: krawędzie paska, skalowanie SVG, przesunięta oś', () => {
    const app = boot();
    const X0 = app.g('PD.X0'), BW = app.g('PD.BW');
    assert.equal(app.call('barMinFromX', X0, { left: 0, width: 320 }, 0), 0);
    assert.equal(app.call('barMinFromX', X0 + BW, { left: 0, width: 320 }, 0), 1440);
    assert.equal(app.call('barMinFromX', 2 * (X0 + BW / 2), { left: 0, width: 640 }, 240), 240 + 720);   // SVG 2× szerszy
    assert.equal(app.call('barMinFromX', 100 + X0, { left: 100, width: 320 }, 240), 240);
  });

  test('snapMin: co 30 min, także po północy (minuty doby > 1440)', () => {
    const app = boot();
    assert.equal(app.call('snapMin', 615), 630);
    assert.equal(app.call('snapMin', 614), 600);
    assert.equal(app.call('snapMin', 1505), 1500);   // 01:05 następnego dnia → 01:00
  });

  test('clampBound: każda pora min. 1 h, krawędzie tylko do środka, godzina wpisu w obrębie doby', () => {
    const app = boot();
    const b = { s: 240, a: 660, e: 960 };   // „Rano od” 04:00, popołudnie 11:00, wieczór 16:00
    const c = (id, m) => app.call('clampBound', id, m, b);
    assert.equal(c('ds-l', 100), 240);       // lewa krawędź nie idzie w lewo
    assert.equal(c('ds-l', 900), 600);       // najwyżej do popołudnia − 1 h
    assert.equal(c('ds-r', 1800), 1680);     // prawa krawędź nie idzie w prawo
    assert.equal(c('ds-r', 500), 1020);      // najwyżej do wieczoru + 1 h
    assert.equal(c('win-afternoon', 200), 300);
    assert.equal(c('win-afternoon', 1000), 900);
    assert.equal(c('win-evening', 600), 720);
    assert.equal(c('win-evening', 2000), 1620);
    assert.equal(c('t-evening', 1500), 1500); // 01:00 po północy — w dobie
    assert.equal(c('t-evening', 1700), 1679);
    assert.equal(c('t-morning', 100), 240);
  });

  test('setEntryTime: zapis godziny wpisu; zła wartość nic nie zapisuje', () => {
    const app = boot();
    assert.equal(app.call('setEntryTime', 'evening', '22:30'), true);
    assert.equal(app.stored(K.settings).times.evening, '22:30');
    assert.equal(app.toasts.at(-1), 'Zapisano godzinę wpisu');
    const w = app.ls.writes;
    assert.equal(app.call('setEntryTime', 'evening', '25:00'), false);
    assert.equal(app.call('setEntryTime', 'noc', '01:00'), false);
    assert.equal(app.ls.writes, w);
  });

  test('setWindowBound: pierwsza zmiana przełącza okna na własne (obie granice), limit 1 h jak w polu godziny', () => {
    const app = boot();
    assert.equal(app.call('setWindowBound', 'evening', '18:30'), true);
    assert.deepEqual(app.stored(K.settings).windows, { afternoon: '11:00', evening: '18:30' });
    assert.equal(app.toasts.at(-1), 'Zapisano okno pory');
    assert.equal(app.call('setWindowBound', 'afternoon', '18:00'), false);
    assert.equal(app.toasts.at(-1), 'Każda pora musi trwać co najmniej godzinę');
    assert.deepEqual(app.stored(K.settings).windows, { afternoon: '11:00', evening: '18:30' });
  });

  test('pdCommit: uchwyty zapisują przez te same funkcje co pola (krawędzie = „Rano od”)', () => {
    const app = boot({ storage: DS4 });
    app.call('pdCommit', 'ds-r', 1440 + 240 - 60);    // prawa krawędź o godzinę w lewo → 03:00
    assert.equal(app.stored(K.settings).dayStart, '03:00');
    app.call('pdCommit', 'ds-l', 300);                // lewa krawędź w prawo → 05:00
    assert.equal(app.stored(K.settings).dayStart, '05:00');
    app.call('pdCommit', 'win-afternoon', 750);
    assert.equal(app.stored(K.settings).windows.afternoon, '12:30');
    app.call('pdCommit', 't-evening', 1440 + 30);     // 00:30 po północy
    assert.equal(app.stored(K.settings).times.evening, '00:30');
  });
});

describe('Dziś: leki przy porach dnia', () => {
  const MED = { id: 'm1', name: 'Lek', unit: 'mg', doses: [1], color: '#e75a8d', onTime: 30, late: 120, note: '',
    from: '2020-01-01', sched: [{ from: '2020-01-01', times: ['08:00', '15:00'] }] };
  const storage = log => ({
    [K.settings]: { onboarded: true, dayStart: '00:00', windows: { afternoon: '12:00', evening: '14:00' } },
    'jt.meds.v1': [MED], 'jt.medpacks.v1': [], 'jt.medlog.v1': log || {},
  });

  test('godzina leku trafia do okna pory (rano 00–12, popołudnie 12–14, wieczór 14–24)', () => {
    const app = boot({ storage: storage() });
    assert.equal(app.call('medSlotOf', '08:00'), 'morning');
    assert.equal(app.call('medSlotOf', '12:00'), 'afternoon');
    assert.equal(app.call('medSlotOf', '15:00'), 'evening');
  });

  test('pigułki na osi i karty leków tylko przy porach z dawkami', () => {
    const app = boot({ storage: storage({ [TODAY]: [{ id: 'x1', m: 'm1', s: '08:00', t: 1, src: 'tap', d: 1 }] }) });
    assert.deepEqual(plain(app.call('medRailTimes', TODAY, 'morning')), [{ s: '08:00', done: true }]);
    assert.deepEqual(plain(app.call('medRailTimes', TODAY, 'afternoon')), []);
    assert.deepEqual(plain(app.call('medRailTimes', TODAY, 'evening')), [{ s: '15:00', done: false }]);
    assert.match(app.call('medsTodayHtml', TODAY, 'morning'), /08:00/);
    assert.doesNotMatch(app.call('medsTodayHtml', TODAY, 'morning'), /15:00/);
    assert.equal(app.call('medsTodayHtml', TODAY, 'afternoon'), '');
    assert.match(app.call('medsTodayHtml', TODAY, 'evening'), /15:00/);
  });
});

describe('Energia: dzisiejsze operacje na osi doby', () => {
  test('operacje chronologicznie, wypłata ⊖ i wpłata ⊕ na osi, godziny pór bez pomiarów i leków', () => {
    const app = boot({ storage: { [K.settings]: { onboarded: true, dayStart: '00:00', windows: { afternoon: '12:00', evening: '14:00' } } } });
    const at = (h, m) => { const d = new Date(`${TODAY}T00:00:00`); d.setHours(h, m); return d.getTime(); };
    const list = [
      { id: 'l2', a: 'a', n: 'Spacer', k: 'd', v: 10, t: at(15, 0) },
      { id: 'l1', a: 'b', n: 'Praca', k: 'w', v: 20, t: at(9, 0) },
    ];
    const html = app.call('opsTimelineHtml', list.slice().sort((a, b) => a.t - b.t));
    assert.equal((html.match(/class="tl-op w"/g) || []).length, 1);
    assert.equal((html.match(/class="tl-op d"/g) || []).length, 1);
    assert.ok(html.indexOf('Praca') < html.indexOf('Spacer'));
    for (const h of ['00:00', '12:00', '14:00']) assert.match(html, new RegExp(`tl-hr[^>]*>${h}<`));
    assert.doesNotMatch(html, /tl-dot|tl-pill/);
  });
});

describe('Energia: zmiana godziny operacji z osi doby', () => {
  const at = (h, m) => { const d = new Date(`${TODAY}T00:00:00`); d.setHours(h, m); return d.getTime(); };
  const st = () => ({
    [K.settings]: { onboarded: true, dayStart: '06:00' },
    'jt.energy.v1': { [TODAY]: [{ id: 'l1', a: 'a', n: 'Praca', k: 'w', v: 20, t: at(9, 10) }] },
  });

  test('opSetTime zapisuje nową godzinę w tym samym dniu (także po północy przed „Rano od”)', () => {
    const app = boot({ storage: st() });
    assert.equal(app.call('opSetTime', 'l1', 13 * 60 + 30), true);
    assert.equal(app.stored('jt.energy.v1')[TODAY][0].t, at(13, 30));
    app.call('opSetTime', 'l1', 24 * 60 + 60);              // 01:00 następnego dnia kalendarzowego
    const t = app.stored('jt.energy.v1')[TODAY][0].t;
    assert.equal(t, at(13, 30) + (11 * 60 + 30) * 60000);
    assert.deepEqual(Object.keys(app.stored('jt.energy.v1')), [TODAY]);
  });

  test('opSetTime trzyma się doby aplikacji, bez zmiany nic nie zapisuje', () => {
    const app = boot({ storage: st() });
    app.call('opSetTime', 'l1', 2 * 60);                    // przed „Rano od” → początek doby
    assert.equal(app.stored('jt.energy.v1')[TODAY][0].t, at(6, 0));
    const before = app.ls.snapshot();
    assert.equal(app.call('opSetTime', 'l1', 6 * 60), false);
    assert.deepEqual(app.ls.snapshot(), before);
    assert.equal(app.call('opSetTime', 'brak', 600), false);
  });

  test('opStep skacze do pełnych półgodzin', () => {
    const app = boot({ storage: st() });
    assert.equal(app.call('opStep', 9 * 60 + 10, 1), 9 * 60 + 30);
    assert.equal(app.call('opStep', 9 * 60 + 10, -1), 9 * 60);
    assert.equal(app.call('opStep', 9 * 60 + 30, 1), 10 * 60);
    assert.equal(app.call('opStep', 6 * 60, -1), 6 * 60);
  });
});

describe('Energia: wartości przy dzisiejszych operacjach', () => {
  const st = def => ({
    [K.settings]: { onboarded: true },
    'jt.activities.v1': [{ id: 'a1', name: 'Praca', kind: 'w', cat: 'praca', def, archived: false }],
  });
  test('skrócone etykiety, domyślna spoza podstawowych jako sama liczba w kolejności', () => {
    const app = boot({ storage: st(15) });
    assert.deepEqual(plain(app.call('opChips', { a: 'a1' })), [[10, 'mała'], [15, ''], [25, 'śred'], [50, 'duża'], [80, 'ogro']]);
  });
  test('domyślna równa podstawowej — bez dodatkowej wartości', () => {
    const app = boot({ storage: st(25) });
    assert.equal(app.call('opChips', { a: 'a1' }).length, 4);
  });
});

describe('Energia: rozmiar znaczników i suma dnia', () => {
  test('znacznik rośnie z wartością w wąskim zakresie', () => {
    const app = boot({ storage: { [K.settings]: { onboarded: true } } });
    assert.equal(app.call('opSize', 10), 16);
    assert.equal(app.call('opSize', 80), 26);
    assert.ok(app.call('opSize', 25) < app.call('opSize', 50));
    assert.equal(app.call('opSize', 200), 26);
    assert.equal(app.call('opSize', 1), 16);
  });
  test('suma dnia = wpłaty − wypłaty, w tytule ze znakiem', () => {
    const app = boot({ storage: { [K.settings]: { onboarded: true } } });
    assert.equal(app.call('opsSum', [{ k: 'w', v: 80 }, { k: 'd', v: 10 }, { k: 'd', v: 25 }]), -45);
    assert.equal(app.call('signed', 15), '+15');
    assert.equal(app.call('signed', -45), '−45');
  });
});

describe('Dziś: skala energii (hasła i ikony)', () => {
  test('każdy poziom 1–10 ma hasło i ikonę baterii SVG', () => {
    const app = boot({ storage: { [K.settings]: { onboarded: true } } });
    for (let n = 1; n <= 10; n++) {
      const [, label] = app.call('energyLevel', n);
      assert.ok(label && label.length > 3, `hasło dla ${n}`);
      assert.match(app.call('energyIcon', n), /^<svg class="bat"/, `bateria dla ${n}`);
    }
    assert.equal(app.call('energyLevel', 1)[1], 'Shutdown, meltdown, zero mocy');
    assert.equal(app.call('energyLevel', 10)[1], 'Mogę góry przenosić');
  });
  test('wartości spoza skali i ułamki są przycinane i zaokrąglane', () => {
    const app = boot({ storage: { [K.settings]: { onboarded: true } } });
    assert.equal(app.call('energyLevel', 0)[1], app.call('energyLevel', 1)[1]);
    assert.equal(app.call('energyLevel', 14)[1], app.call('energyLevel', 10)[1]);
    assert.equal(app.call('energyLevel', 4.6)[1], app.call('energyLevel', 5)[1]);
  });
  test('bateria: pusta na 1, ⅓ na 3, ½ na 5, pełna na 10, rośnie z każdym poziomem', () => {
    const app = boot({ storage: { [K.settings]: { onboarded: true } } });
    const fill = n => { const m = app.call('energyIcon', n).match(/x="5" y="7" width="([\d.]+)"/); return m ? Number(m[1]) : 0; };
    assert.equal(fill(1), 0);
    assert.equal(fill(3), 8.3);
    assert.equal(fill(5), 12.5);
    assert.equal(fill(10), 25);
    for (let n = 2; n <= 10; n++) assert.ok(fill(n) > fill(n - 1), `rośnie ${n - 1}→${n}`);
  });
});

describe('Dziś: kropka i kreska „teraz” na osi doby', () => {
  test('kropka rozwija kartę pory, ponowne dotknięcie ją zwija', async () => {
    const app = boot({ storage: { [K.settings]: { onboarded: true } } });   // 23.10, 12:00 — bieżąca pora to nie „rano”
    const k = `${TODAY}|morning`;
    await app.click('slot-dot', { key: TODAY, slot: 'morning' });
    assert.equal(app.g('ui.open')[k], true);
    await app.click('slot-dot', { key: TODAY, slot: 'morning' });
    assert.equal(app.g('ui.open')[k], undefined);
  });

  test('kreska „teraz” pokazuje dzień tygodnia, datę i godzinę', async () => {
    const app = boot({ now: new Date(2026, 9, 31, 9, 5), storage: { [K.settings]: { onboarded: true } } });
    await app.click('now-time');
    assert.equal(app.toasts.length, 0, 'dymek obok kreski, nie na dole ekranu');
    assert.equal(app.call('nowText'), 'Sobota, 31-10-2026, 09:05. Miłego dnia!');
    assert.equal(app.call('nowText', new Date(2026, 10, 2, 23, 59)), 'Poniedziałek, 02-11-2026, 23:59. Miłego dnia!');
  });
});
