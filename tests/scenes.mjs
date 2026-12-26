// Sceny: pełny przegląd tekstów aplikacji — każdy widok, formularz, arkusz, komunikat i eksport.
// scenes(lang?) → { nazwa: tekst/HTML }. Stały zegar i stała „losowość”, więc wynik jest powtarzalny.
// Używane przez i18n-snapshot.test.mjs (polski bez zmian) i testy języków.
import { boot, fixture, storageFromExport, dayKey, DEFAULT_NOW } from './harness.mjs';

const DAY = 864e5;
const key = n => dayKey(DEFAULT_NOW + n * DAY);
const at = (n, h, m = 0) => { const d = new Date(DEFAULT_NOW + n * DAY); d.setHours(h, m, 0, 0); return d.getTime(); };
const VIEWS = ['#view-today', '#view-energy', '#view-week', '#view-month', '#view-settings', '#view-meds'];

/** telefon z bogatymi danymi: debet, słabnące wpłaty, plany, badania, leki, pakiety, dawki doraźne */
export function richStorage(over = {}) {
  const s = storageFromExport(fixture('export-v2.json'));
  s['jt.settings.v1'] = { ...s['jt.settings.v1'], notify: false, meds: { chart: 'meds', share: true }, ...over };
  const en = s['jt.energy.v1'], ent = s['jt.entries.v1'];
  let id = 0;
  const op = (n, h, a, name, k, v) => (en[key(n)] ||= []).push({ id: `s-${++id}`, a, n: name, k, v, t: at(n, h) });
  for (const n of [-30, -25, -20, -16]) op(n, 10, 'act-spacer', 'Spacer w lesie / na zewnątrz', 'd', 40);
  for (const n of [-6, -4, -1]) op(n, 10, 'act-spacer', 'Spacer w lesie / na zewnątrz', 'd', 10);
  for (const n of [-4, -3, -2, -1, 0]) op(n, 9, 'act-spotkanie', 'Spotkanie towarzyskie', 'w', 80);
  op(0, 11, 'act-wlasna', 'Układanie klocków', 'd', 40);
  op(0, 11, 'act-usunieta', 'Usunięta czynność', 'w', 5);
  for (const n of [-5, -4, -3, -2, -1]) {
    ent[key(n)] = { ...(ent[key(n)] || {}), morning: { v: 3, e: 4, t: at(n, 9) }, afternoon: { v: 2, e: 3, t: at(n, 15) } };
  }
  ent[key(-10)] = { morning: { v: 8, e: 9, t: at(-10, 9) }, evening: { v: 7, e: 8, t: at(-10, 21) } };
  ent[key(0)] = { morning: { v: 4, e: 2, t: at(0, 9, 5) } };
  s['jt.plan.v1'][key(0)] = [{ id: 'p-t', a: 'act-spacer' }];
  s['jt.plan.v1'][key(1)] = [{ id: 'p-j', a: 'act-spotkanie' }];
  const log = s['jt.medlog.v1'];
  (log[key(-1)] ||= []).push({ id: 'm-1', m: 'med-a', s: '08:00', t: at(-1, 11), src: 'manual', d: 1 });
  (log[key(-2)] ||= []).push({ id: 'm-2', m: 'med-a', s: '08:00', t: at(-2, 9), src: 'tap', d: 1 });
  (log[key(-7)] ||= []).push({ id: 'm-3', m: 'med-a', s: '08:00', t: at(-7, 7), src: 'tap', d: 1 });
  (log[key(-8)] ||= []).push({ id: 'm-4', m: 'med-a', s: '08:00', t: at(-8, 5), src: 'tap', d: 1.5 });
  (log[key(0)] ||= []).push({ id: 'm-5', m: 'med-b', s: null, t: at(0, 10), src: 'tap', d: 1 });
  return s;
}

function open(storage, opts = {}) {
  const now = opts.now ?? DEFAULT_NOW;
  const app = boot({ storage, ...opts, now });
  // stałe „losowe” id i wybory
  app.run('{ let n = 0; Math.random = () => ((n = (n + 7) % 100) / 100); }');
  app.dom(Object.fromEntries([...VIEWS, '#sheet', '#tut', '#ask', '#compliment'].map(s => [s, { innerHTML: '', hidden: s[1] !== 'v' }])));
  // widoki rysowane przy starcie powstały przed podmianą elementów — narysuj jeszcze raz
  app.run('rerender()');
  return app;
}

export async function scenes(lang) {
  const out = {};
  const L = lang ? { lang } : {};
  const put = (name, text) => { if (name in out) throw new Error(`powtórzona scena ${name}`); out[name] = String(text); };
  const html = (app, sel) => app.run(`document.querySelector('${sel}').innerHTML`);
  const view = (app, name, v) => { app.call('showView', v); put(name, html(app, `#view-${v}`)); };
  const sheet = (app, name) => put(name, html(app, '#sheet'));
  // komunikaty (toast) wywołane przez krok; z grafiką — także wersja HTML
  const says = async (app, name, step) => {
    const n = app.toasts.length, c = app.confirms.length;
    app.run("$('#toast').innerHTML = ''");
    await step();
    put(name, [...app.confirms.slice(c).map(x => `? ${x}`), ...app.toasts.slice(n), app.run("$('#toast').innerHTML") || ''].filter(Boolean).join('\n'));
  };

  /* ---------- pusty telefon ---------- */
  {
    const app = open({ 'jt.settings.v1': { onboarded: true, autModule: true, ...L } });
    for (const v of ['today', 'energy', 'week', 'month', 'settings', 'meds']) view(app, `pusty/${v}`, v);
    app.call('showView', 'energy');
    app.domAll('[data-tpl]', []);
    await says(app, 'toast/konto-puste', () => app.click('e-setup'));
    app.domAll('[data-tpl]', app.run('TEMPLATES.map((t, i) => i)').map(i => ({ checked: true, dataset: { tpl: String(i) } })));
    await says(app, 'toast/konto', () => app.click('e-setup'));
    put('energia/nowe-konto', html(app, '#view-energy'));
    for (let i = 0; i < 23; i++) app.call('logActivity', app.g('acts')[i].id);
    view(app, 'energia/wszystkie-szablony', 'energy');
    await app.click('qa-more'); put('energia/skroty-wszystkie', html(app, '#view-energy')); await app.click('qa-more');
    await app.click('qa-new', { kind: 'w' }); sheet(app, 'arkusz/moja-wyplata');
    await app.click('qa-new', { kind: 'd' }); sheet(app, 'arkusz/moja-wplata');
    app.dom({ '#qa-name': '' });
    await says(app, 'toast/podaj-nazwe', () => app.click('qa-save'));
    app.dom({ '#qa-name': 'Herbata', '#qa-def': '10', '#qa-cat': 'sens', '#qa-pin': { checked: true } });
    await says(app, 'toast/dodano-czynnosc', () => app.click('qa-save'));
    app.call('showView', 'energy');
    await app.click('act-new'); put('energia/nowa-czynnosc', html(app, '#view-energy'));
    app.dom({ '#af-name': '', '#af-def': '10', '#af-kind': 'w', '#af-cat': 'sens', '#af-pin': { checked: false } });
    await says(app, 'toast/czynnosc-bez-nazwy', () => app.click('act-save'));
    app.dom({ '#af-name': 'Test' });
    await says(app, 'toast/czynnosc-zapis', () => app.click('act-save'));
  }

  /* ---------- samouczek ---------- */
  {
    const app = open({ 'jt.settings.v1': { ...L } });
    app.call('tutOpen', 'start');
    for (let i = 0; i < app.run('TUT_STEPS'); i++) { put(`samouczek/${i + 1}`, html(app, '#tut')); await app.click('tut-next'); }
    await app.click('tut-save'); put('samouczek/aktywny', html(app, '#tut'));
    await says(app, 'toast/samouczek-zapis', () => app.click('tut-save'));
    app.call('tutOpen', 'settings'); app.run('tut.step = TUT_STEPS - 1; tutRender()');
    put('samouczek/istniejacy-wpis', html(app, '#tut'));
    await app.click('tut-skip');
    const app2 = open({ 'jt.settings.v1': { ...L } });
    app2.call('tutOpen', 'start'); app2.run('tut.step = TUT_STEPS - 1; tut.v = null; tut.e = 5; tut.te = true');
    await says(app2, 'toast/samouczek-energia', () => app2.click('tut-save'));
  }

  /* ---------- bogate dane ---------- */
  const app = open(richStorage(L));
  for (const v of ['today', 'energy', 'week', 'month', 'settings', 'meds']) view(app, `pelny/${v}`, v);
  app.call('showView', 'today');
  app.run(`ui.open['${key(0)}|morning'] = true; ui.open['${key(0)}|evening'] = true; mui.open['${key(0)}|pack-1'] = true; renderToday()`);
  put('dzis/rozwiniete', html(app, '#view-today'));
  app.run(`ui.drafts['${key(0)}|morning'] = 9; ui.drafts['${key(0)}|morning|e'] = 9; renderToday()`);
  put('dzis/szkic', html(app, '#view-today'));
  app.run('ui.drafts = {}; ui.open = {}');
  for (const n of [-1, -3]) {
    app.run(`ui.day = addDays(today0(), ${n})`);
    view(app, `dzien${n}/today`, 'today'); view(app, `dzien${n}/energy`, 'energy');
  }
  app.run('ui.day = addDays(today0(), -60)'); view(app, 'dzien-60/today', 'today'); view(app, 'dzien-60/energy', 'energy');
  app.run('ui.day = today0()');
  put('skale/samopoczucie', app.run('JSON.stringify(Array.from({ length: 10 }, (_, i) => mood(i + 1)))'));
  put('skale/energia', app.run('JSON.stringify(Array.from({ length: 10 }, (_, i) => energyLevel(i + 1)[1]))'));
  put('dymek/teraz', app.run('Array.from({ length: 7 }, (_, i) => nowText(addDays(new Date(), i))).join("\\n")'));
  await app.click('pick-week', { day: key(-1) }); put('tydzien/dzien', html(app, '#view-week'));
  await app.click('week-prev'); put('tydzien/poprzedni', html(app, '#view-week')); await app.click('week-next');
  await app.click('pick-month', { day: key(-1) }); put('miesiac/dzien', html(app, '#view-month'));
  await app.click('month-prev'); put('miesiac/poprzedni', html(app, '#view-month')); await app.click('month-next');
  app.call('showView', 'week');
  await app.click('med-pick', { scope: 'week', day: key(0) }); put('tydzien/leki-dzien', html(app, '#view-week'));
  await app.click('med-pick', { scope: 'week', day: key(-2) }); put('tydzien/leki-dzien2', html(app, '#view-week'));
  await app.click('med-chart', { v: 'packs' }); put('tydzien/pakiety', html(app, '#view-week')); await app.click('med-chart', { v: 'meds' });

  /* oceny */
  app.call('showView', 'today');
  const card = { key: key(0), slot: 'afternoon' };
  app.run(`ui.drafts['${key(0)}|afternoon'] = 6; ui.drafts['${key(0)}|afternoon|e'] = 7`);
  await says(app, 'toast/ocena', () => app.click('save', {}, { card }));
  app.run(`ui.drafts['${key(0)}|evening|e'] = 7`);
  await says(app, 'toast/ocena-energia', () => app.click('save', {}, { card: { ...card, slot: 'evening' } }));
  await says(app, 'toast/ocena-usun', () => app.click('del', {}, { card }));
  app.call('navAskOpen', 0); put('okno/niezapisana', html(app, '#ask')); app.run("nav.ask = null; $('#ask').hidden = true");

  /* energia */
  app.call('showView', 'energy');
  await app.click('act-edit', { id: 'act-spacer' }); put('energia/edycja', html(app, '#view-energy')); await app.click('act-cancel');
  await says(app, 'toast/operacja', () => app.click('elog', { id: 'act-spacer' }));
  app.run('ui.day = addDays(today0(), -1)');
  await says(app, 'toast/operacja-wczoraj', () => app.click('elog', { id: 'act-spotkanie' }));
  app.run('ui.day = today0()');
  await says(app, 'toast/przypnij', () => app.click('act-pin', { id: 'act-wlasna' }));
  await says(app, 'toast/odepnij', () => app.click('act-pin', { id: 'act-wlasna' }));
  app.run("opDrag = { el: document.createElement('i'), id: 's-13', rail: document.createElement('i'), m0: 0, m: 870 }");
  await says(app, 'toast/godzina-operacji', () => app.call('opEnd', true));
  for (const type of ['cbi', 'aut']) {
    await app.click('survey', { type }); sheet(app, `ankieta/${type}`);
    for (const [lvl, v] of [['niski', 25], ['sredni', 50], ['wysoki', 100]]) {
      app.run(`eui.survey = { type: '${type}', answers: Array(6).fill(${v}) }`);
      await app.click('sv-submit'); sheet(app, `ankieta/${type}-${lvl}`);
      app.tick(1000);
    }
  }
  view(app, 'energia/po-badaniach', 'energy');
  put('energia/pasek-salda', app.call('balanceChipHtml'));
  const btn = {};
  app.run("eui.survey = { type: 'cbi', answers: [25, null, null, null, null, null] }");
  app.dom({ '[data-act="sv-submit"]': btn });
  await app.change({ value: '50', dataset: { q: '1' }, _matches: ['input[data-q]'] }).catch(() => {});
  app.run("energyChange({ id: '', matches: () => true, dataset: { q: '1' }, value: '50' })");
  put('ankieta/licznik', app.run(`document.querySelector('[data-act="sv-submit"]').textContent`));
  await app.click('stmt'); sheet(app, 'wyciag/miesiac');
  await app.click('stmt-csv');
  await app.click('stmt-prev'); sheet(app, 'wyciag/poprzedni');
  await app.click('stmt-csv');
  app.run('settings.meds.share = false; renderStatement()'); sheet(app, 'wyciag/bez-lekow'); await app.click('stmt-csv');
  app.run('settings.meds.share = true');
  let shared = '';
  app.ctx.navigator.share = async o => { shared = o.text; };
  await app.click('share'); put('podsumowanie/tekst', shared);
  delete app.ctx.navigator.share; app.ctx.navigator.clipboard = { writeText: async t => { shared = t; } };
  await says(app, 'toast/skopiowano', () => app.click('share'));
  for (const lv of [0, 1, 2]) put(`energia/status-${lv}`, app.run(`balanceCard({ dep: 1, wd: 2, carryIn: 3, balance: ${lv - 1} }, { level: ${lv}, reasons: [] })`));
  put('energia/zwolnij', app.run('recoveryHtml({ level: 1 }) + recoveryHtml({ level: 2 })'));
  app.run(`entries['${key(0)}'] = { morning: { e: 2, v: 3, t: 1 } }`); put('energia/wskazowka-malo', app.run('calibrationHtml(10)'));
  app.run(`entries['${key(0)}'] = { morning: { e: 9, v: 3, t: 1 } }`); put('energia/wskazowka-duzo', app.run('calibrationHtml(-40)'));
  {
    const a = open(richStorage({ energyModule: false, ...L })); view(a, 'energia/tylko-badania', 'energy');
    const st = richStorage(L); st['jt.strategies.v1'] = []; st['jt.plan.v1'] = {};
    const b = open(st); view(b, 'energia/bez-strategii', 'energy');
    // status() — powody, każdy próg
    const base = storageFromExport(fixture('export-v2.json'));
    base['jt.settings.v1'] = { ...base['jt.settings.v1'], ...L };
    const neg = n => { const s = structuredClone(base); s['jt.energy.v1'] = {}; for (let i = 0; i < n; i++) s['jt.energy.v1'][key(-i)] = [{ id: `n${i}`, a: 'act-spotkanie', n: 'Spotkanie towarzyskie', k: 'w', v: 60, t: at(-i, 9) }]; return s; };
    for (const n of [1, 2, 3, 5]) put(`status/debet-${n}`, open(neg(n)).run('status().reasons.join("\\n")'));
    const sum = open({ 'jt.settings.v1': { ...L } });
    let txt = ''; sum.ctx.navigator.share = async o => { txt = o.text; };
    await sum.click('share'); put('podsumowanie/puste', txt);
  }

  /* leki */
  put('leki/dzien-bez-lekow', app.call('medDayDetail', '2026-08-01'));
  put('leki/stany', app.run('JSON.stringify(MED_STATE)'));
  app.run("medpacks.push({ id: 'pack-x', name: 'Pusty', at: '10:00', items: [] })"); view(app, 'leki/pusty-pakiet', 'meds'); app.run('medpacks.pop()');
  app.call('showView', 'meds');
  await app.click('mf-new'); sheet(app, 'leki/nowy');
  const form = o => app.dom({ '#mf-name': 'Lek testowy', '#mf-unit': 'mg', '#mf-d0': '1,5', '#mf-d1': '', '#mf-d2': '', '#mf-on': '30', '#mf-late': '120', '#mf-from': key(0), '#mf-note': '', ...o });
  app.domAll('.mf-time', [{ value: '08:00' }]);
  form({ '#mf-name': '' }); await says(app, 'toast/lek-nazwa', () => app.click('mf-save'));
  form({ '#mf-d0': '' }); await says(app, 'toast/lek-dawka', () => app.click('mf-save'));
  app.domAll('.mf-time', []); form({}); await says(app, 'toast/lek-godzina', () => app.click('mf-save'));
  app.domAll('.mf-time', [{ value: '08:00' }]);
  app.run('mui.form.days = []'); await says(app, 'toast/lek-dzien', () => app.click('mf-save'));
  app.run('mui.form.days = [1, 2, 3, 4, 5, 6]'); await says(app, 'toast/lek-dodano', () => app.click('mf-save'));
  await app.click('mf-new'); app.run('mui.form.adhoc = true; renderMedForm()'); sheet(app, 'leki/dorazny');
  app.run("mui.form.adhoc = false; mui.form.times = ['08:00', '14:30']; mui.form.color = '#123456'; renderMedForm()"); sheet(app, 'leki/dwie-godziny');
  await app.click('mf-edit', { m: 'med-a' }); sheet(app, 'leki/edycja');
  form({ '#mf-name': 'Lek poranny' }); app.domAll('.mf-time', [{ value: '08:00' }, { value: '20:00' }]);
  await says(app, 'toast/lek-zapis', () => app.click('mf-save'));
  app.run(`medPut('${key(0)}', { m: 'med-a', s: '08:00', t: ${at(0, 8)}, d: 1, src: 'tap' })`);
  await app.click('mf-edit', { m: 'med-a' }); app.domAll('.mf-time', [{ value: '09:00' }]);
  await says(app, 'toast/lek-od-jutra', () => app.click('mf-save'));
  for (const days of [[0, 1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5], [0, 6], [1, 2, 3, 4, 5, 6], [1, 3, 0]]) put(`leki/dni-${days.join('')}`, app.call('daysTxt', days));
  for (const d of [0, 5, -5, 60, -95]) put(`leki/roznica${d}`, app.call('fmtDelta', d));
  await app.click('med-end', { m: 'med-a' }); sheet(app, 'leki/zakoncz');
  await says(app, 'toast/lek-koniec', () => app.click('med-end-on', { m: 'med-a', k: key(0) }));
  view(app, 'leki/ostatni-dzien-dzis', 'meds');
  await says(app, 'toast/lek-wznow', () => app.click('med-resume', { m: 'med-a' }));
  app.run(`endMed(medById('med-a'), '${key(5)}'); medById('med-b').from = '${key(3)}'`); view(app, 'leki/przyszle-daty', 'meds');
  app.run(`resumeMed(medById('med-a')); medById('med-b').from = '2026-10-01'`);
  await app.click('mp-new'); sheet(app, 'leki/nowy-pakiet');
  app.dom({ '#mp-name': '', '#mp-at': '09:00' }); app.domAll('[data-mp-item]', []);
  await says(app, 'toast/pakiet-pusty', () => app.click('mp-save'));
  app.domAll('[data-mp-item]', [{ checked: true, dataset: { mpItem: 'med-a' } }]);
  await says(app, 'toast/pakiet', () => app.click('mp-save'));
  put('leki/nazwa-pakietu', app.run('medpacks.at(-1).name'));
  await app.click('mp-edit', { p: 'pack-1' }); sheet(app, 'leki/edycja-pakietu');
  app.run("mui.pack.at = '09:00'; renderPackForm()"); sheet(app, 'leki/lek-w-innym-pakiecie');
  app.run("mui.pack.at = '03:00'; renderPackForm()"); sheet(app, 'leki/pakiet-bez-lekow');
  app.setConfirm(false);
  await says(app, 'pytanie/usun-pakiet', () => app.click('mp-delete'));
  await app.click('mf-edit', { m: 'med-a' }); await says(app, 'pytanie/usun-lek-formularz', () => app.click('mf-delete'));
  await says(app, 'pytanie/usun-lek', () => app.click('med-delete', { m: 'med-c' }));
  await says(app, 'pytanie/usun-dane', () => app.click('wipe'));
  app.setConfirm(true);
  await says(app, 'toast/lek-usunieto', () => app.click('med-delete', { m: 'med-c' }));
  {
    const a = open(richStorage(L));
    a.call('showView', 'today');
    await a.click('med-entry', { m: 'med-a', k: key(0), s: '08:00' }); sheet(a, 'leki/wpis-nowy');
    await a.click('sheet-close');
    a.run(`medpacks[0].items.push('med-b'); medById('med-b').sched = [{ from: '2026-10-01', times: ['08:00'] }]; renderToday()`); put('leki/pakiet-2', html(a, '#view-today'));
    await a.click('med-take', { m: 'med-a', k: key(0), s: '08:00' }); put('leki/pakiet-czesc', html(a, '#view-today'));
    await a.click('med-pack-take', { p: 'pack-1', k: key(0) }); put('leki/pakiet-caly', html(a, '#view-today'));
    await says(a, 'toast/pakiet-juz', () => a.click('med-pack-take', { p: 'pack-1', k: key(0) }));
    await says(a, 'toast/cofnieto', () => a.click('med-undo'));
    await a.click('med-entry', { m: 'med-a', k: key(0), s: '08:00' }); sheet(a, 'leki/wpis-edycja');
    a.dom({ '#me-time': '08:10', '#me-dose': '' });
    await says(a, 'toast/wpis-zapis', () => a.click('me-save'));
    await a.click('med-entry', { m: 'med-a', k: key(0), s: '08:00' });
    await says(a, 'toast/wpis-pominiety', () => a.click('me-skip'));
    put('leki/dzis-pominiety', html(a, '#view-today'));
    await a.click('med-entry', { m: 'med-a', k: key(0), s: '08:00' }); sheet(a, 'leki/wpis-pominiety');
    await says(a, 'toast/wpis-usun', () => a.click('me-del'));
    await a.click('med-pack-take', { p: 'pack-1', k: key(0) }); put('leki/pakiet-dwa', html(a, '#view-today'));
    a.run('ui.day = addDays(today0(), -1); renderToday()');
    await a.click('med-take', { m: 'med-b', k: key(-1), s: '08:00' }); put('leki/wczoraj', html(a, '#view-today'));
    const b = open(richStorage(L));
    b.call('showView', 'today');
    await b.click('med-adhoc', { m: 'med-b', k: key(0) }); put('leki/dorazny-cofnij', html(b, '#view-today'));
    await b.click('med-entry', { m: 'med-b', k: key(0), eid: 'm-5' }); sheet(b, 'leki/wpis-dorazny');
    b.setNow(at(0, 21)); b.run('renderToday()'); put('dzis/wieczor', html(b, '#view-today'));
    for (const v of [30, 61, null]) put(`leki/mediana-${v}`, b.call('fmtMin', v));
  }

  /* ustawienia */
  {
    const a = open({ ...richStorage({ windows: { afternoon: '13:00', evening: '20:00' }, dayStart: '04:00', times: { morning: '09:00', afternoon: '12:00', evening: '21:00' }, ...L }) }, { notification: 'granted', caches: true });
    a.ctx.navigator.serviceWorker = { ready: Promise.resolve({ showNotification: async (t, o) => { note.push(`${t}\n${o.body}`); } }), addEventListener() {} };
    const note = [];
    view(a, 'ustawienia/wlasne-okna', 'settings');
    a.run('installPrompt = {}'); view(a, 'ustawienia/instalacja', 'settings');
    const ch = (name, t) => says(a, `toast/${name}`, () => a.run(`energyChange(${t}) || medsChange(${t})`));
    await says(a, 'toast/godzina-wpisu', () => a.call('setEntryTime', 'morning', '08:00'));
    put('ustawienia/cofnij', html(a, '#view-settings') && a.call('slotsCardHtml'));
    await says(a, 'toast/okno', () => a.call('setWindowBound', 'evening', '19:00'));
    await says(a, 'toast/okno-zle', () => a.call('setWindowBound', 'evening', '13:10'));
    await says(a, 'toast/doba', () => a.call('setDayStart', '03:00'));
    await says(a, 'toast/okno-cofnij', () => a.click('slots-undo'));
    await says(a, 'toast/calm-on', () => a.click('calm-toggle')); await says(a, 'toast/calm-off', () => a.click('calm-toggle'));
    for (const id of ['ds-l', 'win-afternoon', 'win-evening', 't-morning', 't-afternoon', 't-evening']) put(`ustawienia/uchwyt-${id}`, a.call('pdHandleLabel', id, 600));
    const chk = (id, on, extra = '') => `{ id: '${id}', name: '', checked: ${on}, value: '0.5', matches: () => false${extra} }`;
    for (const m of ['energyModule', 'cbiModule', 'autModule', 'medsModule', 'med-share']) for (const on of [false, true]) await ch(`${m}-${on}`, chk(m, on));
    await ch('carry', chk('carry', true));
    await says(a, 'toast/powiadomienia-wl', () => a.call('setNotifications', true));
    a.run('settings.notify = true'); a.run('document').visibilityState = 'visible';
    a.run('entries = {}');
    a.run('settings.dayStart = undefined; delete settings.windows');
    for (const [slot, h] of [['rano', 9], ['popoludnie', 14], ['wieczor', 21]]) {
      a.setNow(at(3, h, 5)); a.run('localStorage.removeItem(KEY_NOTIFIED)');
      a.run('document').visibilityState = 'visible';
      await says(a, `toast/przypomnienie-${slot}`, () => a.call('checkReminders'));
      a.run('localStorage.removeItem(KEY_NOTIFIED)'); a.run('document').visibilityState = 'hidden';
      await a.call('checkReminders'); put(`powiadomienie/${slot}`, note.splice(0).join('\n'));
    }
    put('sw/stan', JSON.stringify(JSON.parse(a.cacheStore.get('./__state')).labels));
    const noApi = open({ 'jt.settings.v1': { ...L } });
    await says(noApi, 'toast/powiadomienia-brak', () => noApi.call('setNotifications', true));
    const denied = open({ 'jt.settings.v1': { ...L } }, { notification: 'denied' });
    await says(denied, 'toast/powiadomienia-odmowa', () => denied.call('setNotifications', true));
    await a.click('ics');
    put('pobrane/ics', a.downloads.map(d => `${d.name}\n${d.content}`).join('\n').replace(/\r/g, ''));
    // przyciski zwijania sekcji
    for (const shut of [true, false]) {
      a.dom({ '#view-settings .tut-all': {} });
      a.domAll('#view-settings > .card.sec', [{ dataset: { sec: 'data' }, classList: { contains: () => shut } }]);
      a.run('secAllLabel()');
      put(`ustawienia/wszystkie-${shut}`, a.run("document.querySelector('#view-settings .tut-all').textContent"));
      a.run(`{ const at = {}, b = { setAttribute: (k, v) => { at[k] = v; } };
        const c = { dataset: { sec: 'Dane' }, classList: { toggle() {} }, querySelector: q => (q === 'h3' ? { textContent: '💊 Dane' } : b) };
        secSet(c, ${shut}); globalThis.__sec = at['aria-label']; }`);
      put(`ustawienia/sekcja-${shut}`, a.g('__sec'));
    }
  }
  put('pobrane/csv', app.downloads.map(d => `${d.name}\n${d.content}`).join('\n').replace(/\r/g, ''));

  /* import, eksport, błędy, komplementy */
  {
    const a = open({ 'jt.settings.v1': { onboarded: true, ...L } });
    await says(a, 'toast/import', () => a.importJson(fixture('export-v2.json')));
    await says(a, 'toast/import-stary', () => a.importJson(fixture('export-v1.json')));
    await says(a, 'toast/import-zly', () => a.importJson('x'));
    await a.click('compliment');
    put('komplement/dymek', html(a, '#compliment'));
    await says(a, 'toast/usunieto-dane', () => a.click('wipe'));
    a.ls.quota = 0;
    await says(a, 'toast/pelna-pamiec', () => a.call('store', 'jt.settings.v1', {}));
    put('komplementy/ogolne', a.run('JSON.stringify(COMPLIMENTS)'));
    put('komplementy/czynnosci', a.run('JSON.stringify(COMPLIMENTS_BY_ACTIVITY)'));
    put('komplementy/kategorie', a.run('JSON.stringify(COMPLIMENTS_BY_CATEGORY)'));
  }
  return out;
}
