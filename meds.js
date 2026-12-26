/* =========================================================
   Moduł „Leki”: lista leków, pakiety, odhaczanie, dzienniczek punktualności.
   Ładowany po energy.js, przed app.js (wspólny zakres globalny).
   Korzysta z: $, esc, dkey, parseKey, addDays, fmt, hhmm, avg, round1, store, load, toast,
   settings, ui, rerender, show (app.js) oraz uid, openSheet, closeSheet, todayKey (energy.js).

   Dane (localStorage, tylko nowe klucze):
   jt.meds.v1     [{ id, name, unit, doses: [domyślna, alt1?, alt2?], color, onTime, late, note, from,
                          sched: [{ from: 'YYYY-MM-DD', times: ['08:00', …], days: [0–6] } | { from, off: true }] }]
                        times: [] = lek ad hoc (doraźny); off: true = od tego dnia lek nie jest brany.
                        Wersje harmonogramu są tylko dopisywane, więc zmiana nie przepisuje historii.
   jt.medpacks.v1 [{ id, name, at: '08:00', items: [medId, …] }]
   jt.medlog.v1   { 'YYYY-MM-DD': [{ id, m, s: '08:00' | null, t, d?, skip?, src, p? }] }
                        klucz = dzień PLANOWANEJ dawki; s = migawka planowanej godziny (null = ad hoc);
                        t = faktyczny czas wzięcia (ms); jeden wpis na (dzień, lek, s), gdy s ≠ null.
   ========================================================= */
const KEY_MEDS = 'jt.meds.v1';
const KEY_MEDPACKS = 'jt.medpacks.v1';
const KEY_MEDLOG = 'jt.medlog.v1';

// Paleta domyślnych kolorów leków (kolejny wolny dostaje nowy lek; użytkownik może wybrać inny)
const MED_COLORS = ['#e75a8d', '#7b5cd6', '#2f86c4', '#17998a', '#e0861b', '#5c9a2c', '#b8433a', '#8e2c66'];
const MED_DEFAULT_SETTINGS = { chart: 'meds', share: false };   // chart: 'meds' | 'packs'; share: leki w wyciągu i podsumowaniu
// [skrót, numer dnia jak getDay()] — kolejność od pierwszego dnia tygodnia w regionie; w danych zawsze numery
const medDow = () => [...Array(7)].map((_, i) => (i + LOCALE.weekStart) % 7).map(d => [tr(`meds.dow.${d}`), d]);
const MED_STATE = {};   // stan dawki → podpis w bieżącym języku
for (const st of ['ok', 'late', 'early', 'vlate', 'vearly', 'skip', 'miss', 'wait']) {
  Object.defineProperty(MED_STATE, st, { enumerable: true, get: () => tr(`meds.state.${st}`) });
}
const UNDO_MS = 6000;
const PACK_COLOR = '#c2185b';   // kolor wierszy pakietów na wykresie

let meds = [], medpacks = [], medlog = {};
const mui = {
  open: {},          // rozwinięte pakiety na ekranie Dziś: "YYYY-MM-DD|packId" -> true
  undo: null,        // { ids, label, until } — ostatnie szybkie odhaczenie (do cofnięcia)
  undoTimer: null,
  es: null,          // arkusz wpisu: { m, k, s, eid, d }
  form: null,        // arkusz leku (szkic)
  pack: null,        // arkusz pakietu (szkic)
  sel: { week: null, month: null },
};

/* ---------- start, zapis ---------- */
function medsInit() {
  meds = load(KEY_MEDS, []);
  medpacks = load(KEY_MEDPACKS, []);
  medlog = load(KEY_MEDLOG, {});
  if (!Array.isArray(meds)) meds = [];
  if (!Array.isArray(medpacks)) medpacks = [];
  if (!medlog || typeof medlog !== 'object' || Array.isArray(medlog)) medlog = {};
  settings.meds = { ...MED_DEFAULT_SETTINGS, ...(settings.meds || {}) };
}
const saveMeds = () => store(KEY_MEDS, meds);
const savePacks = () => store(KEY_MEDPACKS, medpacks);
const saveMedlog = () => store(KEY_MEDLOG, medlog);
const medById = id => meds.find(m => m.id === id);
const packById = id => medpacks.find(p => p.id === id);

/* ---------- drobiazgi ---------- */
const fmtNum = n => fmtNumber(n, 2);
const parseNum = v => { const t = String(v ?? '').replace(',', '.').trim(); if (!t) return null; const n = Number(t); return Number.isFinite(n) ? n : null; };
const doseTxt = (m, d) => `${fmtNum(d)}${m.unit ? ` ${m.unit}` : ''}`;
const timeTs = (k, s) => { const [h, mm] = s.split(':').map(Number); const d = parseKey(k); d.setHours(h, mm, 0, 0); return d.getTime(); };
const isTime = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
function fmtDelta(min) {
  if (Math.abs(min) < 1) return tr('meds.dur.exact');
  const a = Math.round(Math.abs(min)), h = Math.floor(a / 60), mm = a % 60;
  return `${min > 0 ? '+' : '−'}${tr(h ? (mm ? 'meds.dur.hm' : 'meds.dur.h') : 'meds.dur.m', { h, m: mm })}`;
}
function daysTxt(days) {
  if (!days || days.length === 7) return tr('meds.days.all');
  if (days.length === 5 && [1, 2, 3, 4, 5].every(d => days.includes(d))) return tr('meds.days.workdays');
  if (days.length === 2 && days.includes(6) && days.includes(0)) return tr('meds.days.weekend');
  if (days.length === 6 && !days.includes(0)) return tr('meds.days.monSat');
  return medDow().filter(([, d]) => days.includes(d)).map(([l]) => l).join(', ');
}
function nextColor() {
  const used = new Set(meds.filter(m => !medEnded(m)).map(m => m.color));
  return MED_COLORS.find(c => !used.has(c)) || MED_COLORS[meds.length % MED_COLORS.length];
}

/* ---------- harmonogram ---------- */
// Wersja harmonogramu obowiązująca w dniu k (ostatnia z from ≤ k; przy równych datach — późniejsza w tablicy)
function medVersion(m, k) {
  let v = null;
  for (const x of m.sched || []) if (x.from <= k && (!v || x.from >= v.from)) v = x;
  return v;
}
// Plan leku w dniu k: null = lek niebrany; { times: [] , adhoc: true } = doraźny; { times: […] } = planowy
function medDay(m, k) {
  if (!m || (m.from && k < m.from)) return null;
  const v = medVersion(m, k);
  if (!v || v.off) return null;
  if (!v.times.length) return { times: [], adhoc: true };
  if (v.days && v.days.length < 7 && !v.days.includes(parseKey(k).getDay())) return { times: [], adhoc: false };
  return { times: v.times.slice().sort(), adhoc: false };
}
const medCurrent = m => {   // wersja na dziś albo pierwsza przyszła (lek zaczynający się później)
  const tk = todayKey();
  return medVersion(m, tk) || (m.sched || []).slice().sort((a, b) => a.from.localeCompare(b.from))[0] || null;
};
const medEnded = m => !!medCurrent(m)?.off;
const medIsAdhoc = m => { const v = medCurrent(m); return !!v && !v.off && !v.times.length; };

// Planowane dawki dnia (bez doraźnych), posortowane po godzinie
function medDoses(k) {
  const out = [];
  for (const m of meds) { const d = medDay(m, k); if (d) for (const s of d.times) out.push({ m, s }); }
  return out.sort((a, b) => a.s.localeCompare(b.s) || cmpText(a.m.name, b.m.name));
}
const medEntry = (k, mid, s) => (medlog[k] || []).find(x => x.m === mid && x.s === s) || null;
const adhocEntries = (k, mid) => (medlog[k] || []).filter(x => x.m === mid && x.s == null).sort((a, b) => a.t - b.t);
const medDelta = (k, s, t) => Math.round((t - timeTs(k, s)) / 60000);

// Stan planowanej dawki
function medState(m, k, s, e, now = Date.now()) {
  if (e?.skip) return 'skip';
  if (e) {
    const d = medDelta(k, s, e.t), a = Math.abs(d);
    if (a <= m.onTime) return 'ok';
    if (a <= m.late) return d > 0 ? 'late' : 'early';
    return d > 0 ? 'vlate' : 'vearly';
  }
  return now > timeTs(k, s) + m.late * 60000 ? 'miss' : 'wait';
}
const TAKEN = new Set(['ok', 'late', 'early', 'vlate', 'vearly']);

// Informacja o dawce do wykresu: stan, położenie względem planu (−1…1 = granica progu „z opóźnieniem”)
function doseInfo(m, k, s, now) {
  const e = medEntry(k, m.id, s);
  const st = medState(m, k, s, e, now);
  const norm = TAKEN.has(st) ? medDelta(k, s, e.t) / Math.max(1, m.late) : 0;
  return { st, norm, on: m.onTime / Math.max(1, m.late), m, s, e };
}

// Łączny stan kilku dawek (pakiet albo cały dzień w widoku miesiąca)
function aggregate(items) {
  const taken = items.filter(x => TAKEN.has(x.st));
  const has = st => items.some(x => x.st === st);
  if (!taken.length) {
    if (items.every(x => x.st === 'skip')) return { st: 'skip', norm: 0 };
    return { st: has('miss') ? 'miss' : 'wait', norm: 0 };
  }
  const worst = taken.reduce((w, x) => (Math.abs(x.norm) > Math.abs(w.norm) ? x : w));
  if (has('miss') || has('wait')) return { st: 'part', norm: worst.norm };
  return { st: worst.st, norm: worst.norm };
}

// Pakiety i pojedyncze dawki na dzień k (lek w pakiecie nie jest pokazywany osobno)
function medUnits(k) {
  const doses = medDoses(k);
  const used = new Set();
  const out = [];
  for (const p of medpacks) {
    const members = doses.filter(x => x.s === p.at && p.items.includes(x.m.id) && !used.has(`${x.m.id}|${x.s}`));
    if (!members.length) continue;
    members.forEach(x => used.add(`${x.m.id}|${x.s}`));
    out.push({ type: 'pack', p, s: p.at, members });
  }
  for (const x of doses) if (!used.has(`${x.m.id}|${x.s}`)) out.push({ type: 'med', m: x.m, s: x.s });
  return out.sort((a, b) => a.s.localeCompare(b.s) || (a.type === 'pack' ? -1 : 1) - (b.type === 'pack' ? -1 : 1));
}
const adhocMedsOn = k => meds.filter(m => medDay(m, k)?.adhoc);

/* ---------- zapis dawek ---------- */
function medPut(k, entry) {
  const list = (medlog[k] ||= []);
  const i = entry.s != null ? list.findIndex(x => x.m === entry.m && x.s === entry.s)
    : list.findIndex(x => x.id === entry.id);
  if (i >= 0) list[i] = { ...entry, id: list[i].id };
  else list.push({ ...entry, id: entry.id || uid() });
  saveMedlog();
  return i >= 0 ? list[i].id : list[list.length - 1].id;
}
function medDel(k, id) {
  if (!medlog[k]) return;
  medlog[k] = medlog[k].filter(x => x.id !== id);
  if (!medlog[k].length) delete medlog[k];
  saveMedlog();
}
function findMedEntry(id) {
  for (const [k, list] of Object.entries(medlog)) { const e = list.find(x => x.id === id); if (e) return [k, e]; }
  return [null, null];
}
function setUndo(ids, label) {
  mui.undo = { ids, label, until: Date.now() + UNDO_MS };
  clearTimeout(mui.undoTimer);
  mui.undoTimer = setTimeout(() => { mui.undo = null; if (ui.view === 'today') rerender(); }, UNDO_MS);
}

/* =========================================================
   Ekran „Dziś”: karta „Leki”
   ========================================================= */
function stateLine(m, k, s, e, st) {
  if (st === 'skip') return MED_STATE.skip;
  if (e) return `✓ ${showTime(e.t)} · ${fmtDelta(medDelta(k, s, e.t))} · ${doseTxt(m, e.d ?? m.doses[0])}`;
  return `${doseTxt(m, m.doses[0])} · ${MED_STATE[st]}`;
}

function medRowHtml(m, k, s, sub = false) {
  const e = medEntry(k, m.id, s);
  const st = medState(m, k, s, e);
  const done = !!e;
  return `
    <div class="mrow st-${st}${sub ? ' sub' : ''}" style="--mc:${esc(m.color)}">
      ${sub ? '' : `<span class="mtime">${fmtHM(s)}</span>`}
      <button class="mname" data-act="med-entry" data-m="${m.id}" data-k="${k}" data-s="${s}">
        <b><i class="mdot" aria-hidden="true"></i>${esc(m.name)}</b><small>${esc(stateLine(m, k, s, e, st))}</small>
      </button>
      <button class="mcheck${done ? (e.skip ? ' skipped' : ' done') : ''}" data-act="med-take" data-m="${m.id}" data-k="${k}" data-s="${s}"
              aria-label="${tr(done ? 'meds.row.edit' : 'meds.row.take', { name: esc(m.name) })}">${e?.skip ? '–' : '✓'}</button>
    </div>`;
}

function packRowHtml(u, k) {
  const infos = u.members.map(x => doseInfo(x.m, k, x.s));
  const ag = aggregate(infos);
  const taken = infos.filter(x => x.e).length;
  const open = !!mui.open[`${k}|${u.p.id}`];
  const times = infos.filter(x => x.e && !x.e.skip).map(x => x.e.t);
  const sub = taken === infos.length
    ? (times.length ? trn(times.some(t => hhmm(t) !== hhmm(times[0])) ? 'meds.pack.takenFrom' : 'meds.pack.takenAt', infos.length, { time: showTime(Math.min(...times)) }) : MED_STATE.skip)
    : taken ? tr('meds.pack.partial', { done: taken, n: infos.length }) : trn('meds.pack.list', infos.length, { names: u.members.map(x => x.m.name).join(', ') });
  return `
    <div class="mrow pack st-${ag.st}">
      <span class="mtime">${fmtHM(u.s)}</span>
      <button class="mname" data-act="med-pack-open" data-p="${u.p.id}" data-k="${k}" aria-expanded="${open}">
        <b>${esc(u.p.name)} <span class="mchev" aria-hidden="true">${open ? '⌃' : '⌄'}</span></b><small>${esc(sub)}</small>
      </button>
      <button class="mcheck${taken === infos.length ? ' done' : ''}" data-act="med-pack-take" data-p="${u.p.id}" data-k="${k}"
              aria-label="${tr(taken === infos.length ? 'meds.pack.saved' : 'meds.pack.takeAll', { name: esc(u.p.name) })}">✓</button>
    </div>
    ${open ? `<div class="mpack-items">${u.members.map(x => medRowHtml(x.m, k, x.s, true)).join('')}</div>` : ''}`;
}

// Pora dnia (okno samopoczucia), w którą wypada planowana godzina leku „HH:MM”.
function medSlotOf(s) {
  const m = logMin(minutesOf(s)), { a, e } = slotBounds();
  return m < a ? 'morning' : m < e ? 'afternoon' : 'evening';
}
// Pora, do której należy ostatnia akcja „Cofnij” (doraźne → wieczór, razem z sekcją „Doraźnie”).
function medUndoSlot(undo) {
  const e = undo?.ids?.length ? findMedEntry(undo.ids[0][1])[1] : null;
  return e?.s ? medSlotOf(e.s) : 'evening';
}
// Godziny leków na osi doby dla pory: [{ s, done }] — done = wszystkie dawki o tej godzinie zapisane.
function medRailTimes(k, slot) {
  const by = new Map();
  for (const x of medDoses(k)) {
    if (medSlotOf(x.s) !== slot) continue;
    const e = medEntry(k, x.m.id, x.s);
    by.set(x.s, (by.get(x.s) ?? true) && !!e);
  }
  return [...by].map(([s, done]) => ({ s, done }));
}

// Karta „Leki” na Dziś. slot = pora dnia: tylko dawki z jej okna (doraźne przy wieczorze);
// bez slot = wszystkie dawki dnia w jednej karcie.
function medsTodayHtml(k, slot) {
  const inSlot = s => !slot || medSlotOf(s) === slot;
  const withAdhoc = !slot || slot === 'evening';
  const units = medUnits(k).filter(u => inSlot(u.s));
  const adhoc = withAdhoc ? adhocMedsOn(k) : [];
  const adhocLogged = withAdhoc ? (medlog[k] || []).filter(x => x.s == null && medById(x.m)) : [];
  if (!units.length && !adhoc.length && !adhocLogged.length) return '';
  const doses = medDoses(k).filter(x => inSlot(x.s));
  const done = doses.filter(x => medEntry(k, x.m.id, x.s)).length;
  let undo = mui.undo && mui.undo.until > Date.now() ? mui.undo : null;
  if (undo && slot && medUndoSlot(undo) !== slot) undo = null;
  return `
    <section class="card meds" aria-label="${tr('meds.title')}">
      <div class="meds-head"><h3>💊 ${tr('meds.title')}</h3>${doses.length ? `<small>${done}/${doses.length}</small>` : ''}</div>
      ${units.map(u => (u.type === 'pack' ? packRowHtml(u, k) : medRowHtml(u.m, k, u.s))).join('')}
      ${adhoc.length || adhocLogged.length ? `
        <div class="madhoc">
          <p class="sub">${tr('meds.adhoc.title')}</p>
          ${adhocLogged.sort((a, b) => a.t - b.t).map(x => { const m = medById(x.m); return `
            <div class="mrow st-ok" style="--mc:${esc(m.color)}">
              <span class="mtime">${showTime(x.t)}</span>
              <button class="mname" data-act="med-entry" data-m="${m.id}" data-k="${k}" data-eid="${x.id}">
                <b><i class="mdot" aria-hidden="true"></i>${esc(m.name)}</b><small>✓ ${esc(doseTxt(m, x.d ?? m.doses[0]))}</small>
              </button>
              <button class="mcheck done" data-act="med-entry" data-m="${m.id}" data-k="${k}" data-eid="${x.id}" aria-label="${tr('meds.adhoc.edit', { name: esc(m.name) })}">✓</button>
            </div>`; }).join('')}
          ${adhoc.length ? `<div class="chips">${adhoc.map(m => `<button class="chip mchip" style="--mc:${esc(m.color)}" data-act="med-adhoc" data-m="${m.id}" data-k="${k}">＋ ${esc(m.name)} <small>${esc(doseTxt(m, m.doses[0]))}</small></button>`).join('')}</div>` : ''}
        </div>` : ''}
      ${undo ? `<div class="mundo" role="status"><span>${esc(undo.label)}</span><button class="link" data-act="med-undo">${tr('meds.undo')}</button></div>` : ''}
    </section>`;
}

/* ---------- arkusz wpisu (dawka, godzina, pominięcie) ---------- */
function openEntrySheet(mid, k, s, eid) {
  const m = medById(mid);
  if (!m) return;
  const e = eid ? findMedEntry(eid)[1] : (s ? medEntry(k, mid, s) : null);
  mui.es = { m: mid, k, s: s || null, eid: e?.id || null, d: e?.d ?? m.doses[0], time: null };
  renderEntrySheet();
}
function renderEntrySheet() {
  const es = mui.es, m = medById(es.m);
  const e = es.eid ? findMedEntry(es.eid)[1] : null;
  const isToday = es.k === todayKey();
  const defTime = e && !e.skip ? hhmm(e.t) : (isToday ? hhmm(Date.now()) : (es.s || '12:00'));
  const time = es.time ?? defTime;
  const opts = [...new Set(m.doses.filter(d => d > 0))];
  const custom = !opts.includes(es.d);
  const day = fmt(parseKey(es.k), { weekday: 'long', day: 'numeric', month: 'long' });
  openSheet(`
    <div class="sheet-head"><h2><i class="mdot big" style="--mc:${esc(m.color)}" aria-hidden="true"></i>${esc(m.name)}</h2><button class="x" data-act="sheet-close" aria-label="${tr('common.close')}">×</button></div>
    <p class="note" style="margin-top:0">${esc(day)} · ${es.s ? tr('meds.entry.plan', { time: fmtHM(es.s) }) : tr('meds.adhoc.word')}${e?.skip ? ` · ${tr('meds.entry.wasSkipped')}` : ''}</p>
    <div class="card">
      <h3>${tr('meds.entry.dose')}</h3>
      <div class="chips">${opts.map(d => `<button class="chip ${es.d === d ? 'on' : ''}" data-act="me-dose" data-v="${d}">${esc(doseTxt(m, d))}${d === m.doses[0] ? ` <small>${tr('meds.entry.default')}</small>` : ''}</button>`).join('')}</div>
      <label class="numrow">${tr('meds.entry.other')}${m.unit ? ` (${esc(m.unit)})` : ''} <input type="text" inputmode="decimal" id="me-dose" value="${custom ? fmtNum(es.d) : ''}" placeholder="${tr('meds.entry.other.ph')}"></label>
    </div>
    <div class="card">
      <h3>${tr('meds.entry.time')}</h3>
      <div class="row" style="padding:0">
        <input type="time" id="me-time" value="${time}">
        ${isToday ? `<button class="btn soft sm" data-act="me-now">${tr('meds.entry.now')}</button>` : ''}
      </div>
      ${es.s ? `<p class="note">${tr('meds.entry.midnight')}</p>` : ''}
    </div>
    <div class="stack">
      <button class="btn primary block" data-act="me-save">${e && !e.skip ? tr('meds.entry.save') : tr('meds.entry.saveTaken')}</button>
      ${es.s ? `<button class="btn soft block" data-act="me-skip">${e?.skip ? tr('meds.entry.skipOn') : tr('meds.entry.skip')}</button>` : ''}
      ${e ? `<button class="btn ghost block" data-act="me-del">${tr('meds.entry.del')}</button>` : ''}
    </div>
  `);
}
function entryTimeTs(k, s, time) {
  const [h, mm] = time.split(':').map(Number);
  const d = parseKey(k); d.setHours(h, mm, 0, 0);
  let t = d.getTime();
  if (s && t < timeTs(k, s) - 12 * 3600e3) t += 24 * 3600e3;   // po północy — następny dzień kalendarzowy
  return t;
}
function readEntryForm() {
  const es = mui.es;
  const tv = $('#me-time')?.value;
  if (tv) es.time = tv;
  const c = parseNum($('#me-dose')?.value);
  if ($('#me-dose')?.value.trim() && c != null && c > 0) es.d = c;
}

/* =========================================================
   Widok „Leki” (zarządzanie; otwierany z Ustawień)
   ========================================================= */
function medSummary(m) {
  const v = medCurrent(m);
  if (!v || v.off) return tr('meds.sum.ended');
  const tk = todayKey();
  const endV = (m.sched || []).filter(x => x.off && x.from > tk).sort((a, b) => a.from.localeCompare(b.from))[0];
  const start = (m.from > tk ? ` · ${tr('meds.sum.from', { date: fmt(parseKey(m.from), { day: 'numeric', month: 'short' }) })}` : '')
    + (endV ? ` · ${endV.from === dkey(addDays(today0(), 1)) ? tr('meds.sum.lastToday') : tr('meds.sum.last', { date: fmt(addDays(parseKey(endV.from), -1), { day: 'numeric', month: 'short' }) })}` : '');
  if (!v.times.length) return `${tr('meds.sum.adhoc')} · ${doseTxt(m, m.doses[0])}${start}`;
  return `${doseTxt(m, m.doses[0])} · ${v.times.map(fmtHM).join(', ')} · ${daysTxt(v.days)}${start}`;
}

function renderMeds() {
  const active = meds.filter(m => !medEnded(m));
  const ended = meds.filter(medEnded);
  const row = (m, btns) => `
    <div class="logrow" style="--mc:${esc(m.color)}">
      <i class="mdot big" aria-hidden="true"></i>
      <span class="nm">${esc(m.name)}<small>${esc(medSummary(m))}</small></span>
      ${btns}
    </div>`;
  $('#view-meds').innerHTML = `
    <header class="head">
      <button class="icon-btn" data-act="med-back" aria-label="${tr('meds.list.back')}">‹</button>
      <div><div class="eyebrow">${tr('meds.list.eyebrow')}</div><h1>${tr('meds.title')}</h1></div><span></span>
    </header>
    <p class="lead">${tr('meds.list.lead')}</p>
    <div class="card">
      <h3>${tr('meds.list.active')}</h3>
      ${active.length ? active.map(m => row(m, `
        <button class="link" data-act="mf-edit" data-m="${m.id}">${tr('meds.list.edit')}</button>
        <button class="link" data-act="med-end" data-m="${m.id}">${tr('meds.list.end')}</button>`)).join('')
        : `<p class="note" style="margin:0 0 10px">${tr('meds.list.empty')}</p>`}
      <button class="btn soft block" data-act="mf-new" style="margin-top:10px">${tr('meds.list.new')}</button>
    </div>
    <div class="card">
      <h3>${tr('meds.packs.title')}</h3>
      <p class="note" style="margin:0 0 8px">${tr('meds.packs.note')}</p>
      ${medpacks.map(p => { const names = p.items.map(id => medById(id)).filter(Boolean).filter(m => !medEnded(m)).map(m => m.name); return `
        <div class="logrow">
          <span class="k d">${fmtHM(p.at)}</span>
          <span class="nm">${esc(p.name)}<small>${names.length ? esc(names.join(', ')) : tr('meds.packs.none')}</small></span>
          <button class="link" data-act="mp-edit" data-p="${p.id}">${tr('meds.list.edit')}</button>
        </div>`; }).join('')}
      <button class="btn soft block" data-act="mp-new" style="margin-top:10px" ${meds.some(m => !medEnded(m) && !medIsAdhoc(m)) ? '' : 'disabled'}>${tr('meds.packs.new')}</button>
    </div>
    ${ended.length ? `
    <details class="card fold">
      <summary><h3>${tr('meds.ended.title')}</h3><small>${ended.length}</small></summary>
      ${ended.map(m => row(m, `
        <button class="link" data-act="med-resume" data-m="${m.id}">${tr('meds.ended.resume')}</button>
        <button class="link" data-act="med-delete" data-m="${m.id}">${tr('meds.ended.del')}</button>`)).join('')}
      <p class="note">${tr('meds.ended.note')}</p>
    </details>` : ''}
    <p class="note">${tr('meds.list.privacy')}</p>
  `;
}

/* ---------- arkusz leku ---------- */
function medFormOpen(id) {
  const m = id ? medById(id) : null;
  const v = m ? medCurrent(m) : null;
  const vv = v && !v.off ? v : (m?.sched || []).filter(x => !x.off).slice(-1)[0];
  mui.form = m ? {
    id: m.id, name: m.name, unit: m.unit, doses: [...m.doses], color: m.color, onTime: m.onTime, late: m.late, note: m.note || '',
    from: m.from, adhoc: !(vv?.times.length), times: vv?.times.length ? [...vv.times] : ['08:00'],
    days: vv?.days ? [...vv.days] : [0, 1, 2, 3, 4, 5, 6], apply: 'today',
  } : {
    id: null, name: '', unit: tr('meds.form.unitDefault'), doses: [1], color: nextColor(), onTime: 30, late: 120, note: '',
    from: todayKey(), adhoc: false, times: ['08:00'], days: [0, 1, 2, 3, 4, 5, 6], apply: 'today',
  };
  renderMedForm();
}
function readMedForm() {
  const f = mui.form;
  if (!$('#mf-name')) return f;
  f.name = $('#mf-name').value;
  f.unit = $('#mf-unit').value;
  f.doses = [0, 1, 2].map(i => parseNum($(`#mf-d${i}`).value));
  f.times = [...document.querySelectorAll('.mf-time')].map(i => i.value);
  const on = parseNum($('#mf-on')?.value), late = parseNum($('#mf-late')?.value);
  if (on != null) f.onTime = on;
  if (late != null) f.late = late;
  f.from = $('#mf-from').value || f.from;
  f.note = $('#mf-note').value;
  const ap = document.querySelector('input[name="mf-apply"]:checked');
  if (ap) f.apply = ap.value;
  return f;
}
function renderMedForm() {
  const f = mui.form;
  const dz = i => (f.doses[i] == null ? '' : fmtNum(f.doses[i]));
  const custom = !MED_COLORS.includes(f.color);
  openSheet(`
    <div class="sheet-head"><h2>${f.id ? tr('meds.form.edit') : tr('meds.form.new')}</h2><button class="x" data-act="sheet-close" aria-label="${tr('common.close')}">×</button></div>
    <div class="card medform">
      <label class="fl">${tr('meds.form.name')}<input type="text" id="mf-name" maxlength="60" value="${esc(f.name)}" placeholder="${tr('meds.form.name.ph')}"></label>
      <label class="fl">${tr('meds.form.unit')}<input type="text" id="mf-unit" maxlength="16" value="${esc(f.unit)}" placeholder="${tr('meds.form.unit.ph')}"></label>
      <p class="sub">${tr('meds.form.doses')}</p>
      <div class="dose3">
        <label>${tr('meds.form.dose1')}<input type="text" inputmode="decimal" id="mf-d0" value="${dz(0)}"></label>
        <label>${tr('meds.form.dose2')}<input type="text" inputmode="decimal" id="mf-d1" value="${dz(1)}" placeholder="${tr('meds.form.optional')}"></label>
        <label>${tr('meds.form.dose3')}<input type="text" inputmode="decimal" id="mf-d2" value="${dz(2)}" placeholder="${tr('meds.form.optional')}"></label>
      </div>
      <p class="sub">${tr('meds.form.when')}</p>
      <div class="seg" role="radiogroup">
        <button class="chip ${f.adhoc ? '' : 'on'}" data-act="mf-mode" data-v="plan" role="radio" aria-checked="${!f.adhoc}">${tr('meds.form.plan')}</button>
        <button class="chip ${f.adhoc ? 'on' : ''}" data-act="mf-mode" data-v="adhoc" role="radio" aria-checked="${f.adhoc}">${tr('meds.form.adhoc')}</button>
      </div>
      ${f.adhoc ? `<p class="note">${tr('meds.form.adhocNote')}</p>` : `
      <div class="mtimes">
        ${f.times.map((t, i) => `<span class="mtime-in"><input type="time" class="mf-time" value="${t}" aria-label="${tr('meds.form.timeN', { n: i + 1 })}">${f.times.length > 1 ? `<button class="x" data-act="mf-time-del" data-i="${i}" aria-label="${tr('meds.form.timeDel')}">×</button>` : ''}</span>`).join('')}
        ${f.times.length < 8 ? `<button class="btn soft sm" data-act="mf-time-add">${tr('meds.form.timeAdd')}</button>` : ''}
      </div>
      <div class="chips days">${medDow().map(([l, d]) => `<button class="chip ${f.days.includes(d) ? 'on' : ''}" data-act="mf-day" data-d="${d}" aria-pressed="${f.days.includes(d)}">${l}</button>`).join('')}</div>
      <p class="sub">${tr('meds.form.punct')}</p>
      <label class="numrow">${tr('meds.form.onTime')} <input type="text" inputmode="numeric" id="mf-on" value="${f.onTime}"></label>
      <label class="numrow">${tr('meds.form.late')} <input type="text" inputmode="numeric" id="mf-late" value="${f.late}"></label>
      <p class="note">${tr('meds.form.lateNote')}</p>`}
      <p class="sub">${tr('meds.form.color')}</p>
      <div class="swatches">
        ${MED_COLORS.map(c => `<button class="sw ${f.color === c ? 'on' : ''}" style="--mc:${c}" data-act="mf-color" data-c="${c}" aria-label="${tr('meds.form.colorN', { c })}" aria-pressed="${f.color === c}"></button>`).join('')}
        <label class="sw custom ${custom ? 'on' : ''}" style="--mc:${esc(f.color)}" aria-label="${tr('meds.form.colorOwn')}"><input type="color" id="mf-color" value="${esc(f.color)}"></label>
      </div>
      <label class="fl">${tr('meds.form.from')}<input type="date" id="mf-from" value="${f.from}"></label>
      <label class="fl">${tr('meds.form.note')}<input type="text" id="mf-note" maxlength="80" value="${esc(f.note)}" placeholder="${tr('meds.form.note.ph')}"></label>
      ${f.id ? `
      <p class="sub">${tr('meds.form.apply')}</p>
      <label class="opt"><input type="radio" name="mf-apply" value="today" ${f.apply !== 'all' ? 'checked' : ''}><span>${tr('meds.form.applyToday')}</span></label>
      <label class="opt"><input type="radio" name="mf-apply" value="all" ${f.apply === 'all' ? 'checked' : ''}><span>${tr('meds.form.applyAll')}</span></label>` : ''}
    </div>
    <div class="stack">
      <button class="btn primary block" data-act="mf-save">${f.id ? tr('common.save') : tr('meds.form.add')}</button>
      ${f.id ? `<button class="btn danger block" data-act="mf-delete">${tr('meds.form.del')}</button>` : ''}
    </div>
  `);
}
function saveMedForm() {
  const f = readMedForm();
  const name = f.name.trim();
  if (!name) { toast(tr('meds.form.err.name')); return; }
  const doses = f.doses.filter(d => d != null && d > 0);
  if (f.doses[0] == null || f.doses[0] <= 0) { toast(tr('meds.form.err.dose')); return; }
  const times = [...new Set(f.times.filter(isTime))].sort();
  if (!f.adhoc && !times.length) { toast(tr('meds.form.err.time')); return; }
  if (!f.adhoc && !f.days.length) { toast(tr('meds.form.err.day')); return; }
  const onTime = Math.max(0, Math.round(f.onTime)), late = Math.max(onTime, Math.round(f.late), 1);
  const from = isKey(f.from) ? f.from : todayKey();
  const ver = f.adhoc ? { times: [] } : { times, days: [...f.days].sort() };
  const base = { name: name.slice(0, 60), unit: f.unit.trim().slice(0, 16), doses: [...new Set(doses)].slice(0, 3), color: f.color,
    onTime, late, note: f.note.trim().slice(0, 80) };
  if (!f.id) {
    meds.push({ id: uid(), ...base, from, sched: [{ from, ...ver }] });
    toast(tr('meds.toast.added', { name: base.name }));
  } else {
    const m = medById(f.id);
    if (!m) return;
    let msg = tr('meds.toast.saved');
    Object.assign(m, base);
    const cur = medCurrent(m);
    const changed = !cur || cur.off || JSON.stringify(cur.times) !== JSON.stringify(ver.times)
      || JSON.stringify(cur.days || null) !== JSON.stringify(ver.days || null);
    if (from !== m.from) {
      m.from = from;
      const first = m.sched.slice().sort((a, b) => a.from.localeCompare(b.from))[0];
      if (first && first.from > from) first.from = from;
    }
    if (changed) {
      if (f.apply === 'all') m.sched = [{ from: m.from, ...ver }];
      else {
        let tk = todayKey() > m.from ? todayKey() : m.from;
        // dzisiejsze wpisy o godzinach, których nowy plan nie ma, zostają widoczne — zmiana od jutra
        if ((medlog[tk] || []).some(x => x.m === m.id && x.s && !ver.times.includes(x.s))) {
          tk = dkey(addDays(parseKey(tk), 1));
          msg = tr('meds.toast.fromTomorrow');
        }
        m.sched = m.sched.filter(x => x.from !== tk);
        m.sched.push({ from: tk, ...ver });
      }
    }
    toast(msg);
  }
  saveMeds(); closeSheet(); mui.form = null; rerender();
}

/* ---------- arkusz pakietu ---------- */
function packFormOpen(id) {
  const p = id ? packById(id) : null;
  const firstTime = meds.map(m => medCurrent(m)).find(v => v && !v.off && v.times.length)?.times[0] || '08:00';
  mui.pack = p ? { id: p.id, name: p.name, at: p.at, items: [...p.items] } : { id: null, name: '', at: firstTime, items: [] };
  renderPackForm();
}
function readPackForm() {
  const f = mui.pack;
  if (!$('#mp-name')) return f;
  f.name = $('#mp-name').value;
  if (isTime($('#mp-at').value)) f.at = $('#mp-at').value;
  f.items = [...document.querySelectorAll('[data-mp-item]')].filter(c => c.checked).map(c => c.dataset.mpItem);
  return f;
}
function renderPackForm() {
  const f = mui.pack;
  const cands = meds.filter(m => { const v = medCurrent(m); return v && !v.off && v.times.includes(f.at); });
  const taken = id => medpacks.find(p => p.id !== f.id && p.at === f.at && p.items.includes(id));
  const allTimes = [...new Set(meds.flatMap(m => { const v = medCurrent(m); return v && !v.off ? v.times : []; }))].sort();
  openSheet(`
    <div class="sheet-head"><h2>${f.id ? tr('meds.pform.edit') : tr('meds.pform.new')}</h2><button class="x" data-act="sheet-close" aria-label="${tr('common.close')}">×</button></div>
    <div class="card medform">
      <label class="fl">${tr('meds.form.name')}<input type="text" id="mp-name" maxlength="40" value="${esc(f.name)}" placeholder="${tr('meds.pform.name.ph')}"></label>
      <label class="fl">${tr('meds.pform.time')}<input type="time" id="mp-at" value="${f.at}"></label>
      ${allTimes.length ? `<div class="chips">${allTimes.map(t => `<button class="chip ${t === f.at ? 'on' : ''}" data-act="mp-at" data-t="${t}">${fmtHM(t)}</button>`).join('')}</div>` : ''}
      <p class="sub">${tr('meds.pform.items')}</p>
      ${cands.length ? cands.map(m => { const other = taken(m.id); return `
        <label class="opt mopt" style="--mc:${esc(m.color)}"><input type="checkbox" data-mp-item="${m.id}" ${f.items.includes(m.id) && !other ? 'checked' : ''} ${other ? 'disabled' : ''}>
          <span><i class="mdot" aria-hidden="true"></i>${esc(m.name)}${other ? ` <small>${tr('meds.pform.inOther', { name: esc(other.name) })}</small>` : ''}</span></label>`; }).join('')
      : `<p class="note">${tr('meds.pform.none')}</p>`}
    </div>
    <div class="stack">
      <button class="btn primary block" data-act="mp-save">${f.id ? tr('common.save') : tr('meds.pform.add')}</button>
      ${f.id ? `<button class="btn danger block" data-act="mp-delete">${tr('meds.pform.del')}</button>` : ''}
    </div>
    <p class="note">${tr('meds.pform.note')}</p>
  `);
}
function savePackForm() {
  const f = readPackForm();
  const items = f.items.filter(id => medById(id));
  if (!items.length) { toast(tr('meds.pform.err.items')); return; }
  const name = (f.name.trim() || tr('meds.pform.defName', { time: fmtHM(f.at) })).slice(0, 40);
  if (f.id) Object.assign(packById(f.id), { name, at: f.at, items });
  else medpacks.push({ id: uid(), name, at: f.at, items });
  savePacks(); closeSheet(); mui.pack = null; rerender();
  toast(tr('meds.toast.packSaved'));
}

/* ---------- zakończenie / wznowienie / usunięcie ---------- */
function endMed(m, lastDay) {
  const off = dkey(addDays(parseKey(lastDay), 1));
  m.sched = m.sched.filter(x => x.from < off);   // przyszłe wersje przestają obowiązywać
  m.sched.push({ from: off, off: true });
  saveMeds();
}
function resumeMed(m) {
  const tk = todayKey();
  const last = m.sched.filter(x => !x.off).sort((a, b) => a.from.localeCompare(b.from)).slice(-1)[0] || { times: [] };
  m.sched = m.sched.filter(x => x.from < tk);   // także zaplanowane zakończenie przestaje obowiązywać
  m.sched.push({ from: tk, times: [...last.times], ...(last.days ? { days: [...last.days] } : {}) });
  saveMeds();
}
function deleteMed(id) {
  meds = meds.filter(m => m.id !== id);
  for (const p of medpacks) p.items = p.items.filter(x => x !== id);
  for (const k of Object.keys(medlog)) { medlog[k] = medlog[k].filter(x => x.m !== id); if (!medlog[k].length) delete medlog[k]; }
  saveMeds(); savePacks(); saveMedlog();
}

/* =========================================================
   Dzienniczek: Tydzień / Miesiąc
   ========================================================= */
const MW = 360, ML = 96, MR = 8, MTOP = 22;

// Wiersze wykresu dla dni `keys`: { key, label, color, on, cells: { k: [info…] }, adhoc }
function chartRows(keys, mode) {
  const rows = new Map();
  const now = Date.now(), tk = todayKey();
  const row = (key, label, color, order) => {
    if (!rows.has(key)) rows.set(key, { key, label, color, order, on: 1, cells: {}, adhoc: false });
    return rows.get(key);
  };
  for (const k of keys) {
    const units = mode === 'packs' ? medUnits(k) : medDoses(k).map(x => ({ type: 'med', m: x.m, s: x.s }));
    for (const u of units) {
      if (u.type === 'pack') {
        const r = row(`p:${u.p.id}`, u.p.name, PACK_COLOR, u.s);
        const infos = u.members.map(x => doseInfo(x.m, k, x.s, now));
        r.on = Math.min(r.on, ...infos.map(x => x.on));
        if (k <= tk) (r.cells[k] ||= []).push({ ...aggregate(infos), items: infos, s: u.s });
      } else {
        const r = row(`m:${u.m.id}`, u.m.name, u.m.color, u.s);
        const info = doseInfo(u.m, k, u.s, now);
        r.on = Math.min(r.on, info.on);
        if (k <= tk) (r.cells[k] ||= []).push({ ...info, items: [info] });
      }
    }
    for (const m of meds) {
      const list = adhocEntries(k, m.id);
      if (!list.length && !medDay(m, k)?.adhoc) continue;
      const r = row(`a:${m.id}`, m.name, m.color, '99');
      r.adhoc = true;
      if (list.length) r.cells[k] = list.map(e => ({ st: 'adhoc', norm: 0, e, m, items: [] }));
    }
  }
  return [...rows.values()].sort((a, b) => a.order.localeCompare(b.order) || cmpText(a.label, b.label));
}

function markSvg(x, cy, c, color, A, r) {
  const col = esc(color);
  if (c.st === 'adhoc') return `<circle cx="${x}" cy="${cy}" r="${r}" fill="${col}"/>`;
  if (c.st === 'miss') return `<circle cx="${x}" cy="${cy}" r="${r - 0.7}" fill="none" style="stroke:var(--ink-soft)" stroke-width="1.4" opacity=".55"/>`;
  if (c.st === 'wait') return `<circle cx="${x}" cy="${cy}" r="${r - 0.7}" fill="none" stroke="${col}" stroke-width="1.4" stroke-dasharray="2 2" opacity=".7"/>`;
  if (c.st === 'skip') return `<g style="stroke:var(--ink-soft)" stroke-width="1.4" opacity=".7"><circle cx="${x}" cy="${cy}" r="${r - 0.7}" fill="none"/><line x1="${x - r + 1.5}" y1="${cy + r - 1.5}" x2="${x + r - 1.5}" y2="${cy - r + 1.5}"/></g>`;
  const n = Math.max(-1, Math.min(1, c.norm));
  const y = cy + n * A;
  const over = Math.abs(c.norm) > 1;
  let s = '';
  if (c.st === 'part') {
    s = `<circle cx="${x}" cy="${y}" r="${r - 0.7}" style="fill:var(--card)" stroke="${col}" stroke-width="1.6"/>`
      + `<path d="M${x - r + 0.7},${y} A${r - 0.7},${r - 0.7} 0 0 0 ${x + r - 0.7},${y} Z" fill="${col}"/>`;
  } else s = `<circle cx="${x}" cy="${y}" r="${r}" fill="${col}"/>`;
  if (over) {   // poza progiem „z opóźnieniem” — strzałka na krawędzi
    const d = c.norm > 0 ? 1 : -1, ty = y + d * (r + 2);
    s += `<path d="M${x - 3.2},${ty} L${x + 3.2},${ty} L${x},${ty + d * 4} Z" fill="${col}"/>`;
  }
  return s;
}

function medsChartSvg(keys, scope) {
  const mode = settings.meds.chart === 'packs' && medpacks.length ? 'packs' : 'meds';
  const rows = chartRows(keys, mode);
  if (!rows.length) return { svg: '', rows };
  const n = keys.length, PW = MW - ML - MR, colW = PW / n;
  const RH = scope === 'week' ? 40 : 30, A = scope === 'week' ? 13 : 10;
  const H = MTOP + rows.length * RH + 4;
  const tk = todayKey();
  const sel = mui.sel[scope];
  let s = `<svg class="chart medchart" viewBox="0 0 ${MW} ${H}" role="img" aria-label="${tr('meds.chart.aria')}">`;
  keys.forEach((k, i) => {
    const x = ML + colW * i;
    if (k === tk) s += `<rect x="${x}" y="${MTOP - 4}" width="${colW}" height="${H - MTOP + 2}" rx="6" style="fill:var(--bg)"/>`;
    const d = parseKey(k);
    const lbl = scope === 'week' ? fmt(d, { weekday: 'short' }).replace('.', '') : ([1, 5, 10, 15, 20, 25, 30].includes(d.getDate()) ? d.getDate() : '');
    if (lbl !== '') s += `<text x="${x + colW / 2}" y="12" text-anchor="middle" class="${k === tk ? 'today-lbl' : ''}">${lbl}</text>`;
  });
  rows.forEach((r, ri) => {
    const cy = MTOP + ri * RH + RH / 2;
    const name = r.label.length > 13 ? `${r.label.slice(0, 12)}…` : r.label;
    s += `<g><title>${esc(r.label)}</title><circle cx="6" cy="${cy}" r="4" fill="${esc(r.color)}"/><text x="14" y="${cy + 4}" class="mlabel">${esc(name)}</text></g>`;
    if (ri) s += `<line class="grid" x1="0" x2="${MW - MR}" y1="${MTOP + ri * RH}" y2="${MTOP + ri * RH}"/>`;
    if (!r.adhoc) {
      const bh = Math.max(2, r.on * A);
      s += `<rect x="${ML}" y="${cy - bh}" width="${PW}" height="${bh * 2}" fill="${esc(r.color)}" opacity=".10"/>`;
      s += `<line x1="${ML}" x2="${ML + PW}" y1="${cy}" y2="${cy}" stroke="${esc(r.color)}" stroke-opacity=".35" stroke-dasharray="2 3"/>`;
    }
    keys.forEach((k, i) => {
      const cells = r.cells[k];
      if (!cells?.length) return;
      const x0 = ML + colW * i;
      if (scope === 'month') {
        const c = r.adhoc ? { st: 'adhoc', norm: 0 } : aggregate(cells.flatMap(c => c.items));
        s += markSvg(x0 + colW / 2, cy, c, r.color, A, 3.1);
        if (r.adhoc && cells.length > 1) s += `<text x="${x0 + colW / 2}" y="${cy + 12}" text-anchor="middle" class="mkt">${cells.length}</text>`;
      } else {
        const show = r.adhoc ? cells.slice(0, 1) : cells;
        const rr = show.length > 3 ? 3.2 : 4.4;
        show.forEach((c, j) => { s += markSvg(x0 + colW * (j + 1) / (show.length + 1), cy, c, r.color, A, rr); });
        if (r.adhoc && cells.length > 1) s += `<text x="${x0 + colW / 2 + 9}" y="${cy + 4}" class="mkt">×${cells.length}</text>`;
      }
    });
  });
  keys.forEach((k, i) => {
    if (k > tk) return;
    s += `<rect class="hit ${sel === k ? 'msel' : ''}" x="${ML + colW * i}" y="0" width="${colW}" height="${H}" rx="6" data-act="med-pick" data-scope="${scope}" data-day="${k}"/>`;
  });
  return { svg: `${s}</svg>`, rows };
}

// Statystyki planowanych dawek z dni ≤ dziś: wzięte / należne (bez pominiętych świadomie i czekających)
function medStats(keys, filter = () => true) {
  const tk = todayKey(), now = Date.now();
  let taken = 0, due = 0, ok = 0, skip = 0;
  const dev = [];
  for (const k of keys) {
    if (k > tk) continue;
    for (const { m, s } of medDoses(k)) {
      if (!filter(m)) continue;
      const i = doseInfo(m, k, s, now);
      if (i.st === 'wait') continue;
      if (i.st === 'skip') { skip++; continue; }
      due++;
      if (TAKEN.has(i.st)) { taken++; if (i.st === 'ok') ok++; dev.push(Math.abs(medDelta(k, s, i.e.t))); }
    }
  }
  dev.sort((a, b) => a - b);
  const median = dev.length ? (dev.length % 2 ? dev[(dev.length - 1) / 2] : (dev[dev.length / 2 - 1] + dev[dev.length / 2]) / 2) : null;
  return { taken, due, ok, skip, pct: due ? Math.round(100 * taken / due) : null, onPct: taken ? Math.round(100 * ok / taken) : null, median };
}
const fmtMin = v => (v == null ? '–' : v < 60 ? tr('meds.dur.m', { m: Math.round(v) }) : tr('meds.dur.hm', { h: Math.floor(v / 60), m: Math.round(v % 60) }));

function medDayDetail(k) {
  if (!k) return `<span class="muted">${tr('meds.day.pick')}</span>`;
  const lines = medDoses(k).map(({ m, s }) => {
    const e = medEntry(k, m.id, s), st = medState(m, k, s, e);
    const what = e && !e.skip ? `${showTime(e.t)} (${fmtDelta(medDelta(k, s, e.t))}) · ${doseTxt(m, e.d ?? m.doses[0])}` : MED_STATE[st];
    return `<div class="drow"><i style="background:${esc(m.color)}"></i>${esc(m.name)} · ${fmtHM(s)} → <b>${esc(what)}</b></div>`;
  });
  for (const m of meds) for (const e of adhocEntries(k, m.id)) {
    lines.push(`<div class="drow"><i style="background:${esc(m.color)}"></i>${esc(m.name)} · ${tr('meds.adhoc.word')} → <b>${showTime(e.t)} · ${esc(doseTxt(m, e.d ?? m.doses[0]))}</b></div>`);
  }
  return `<b>${esc(fmt(parseKey(k), { weekday: 'long', day: 'numeric', month: 'long' }))}</b>${lines.join('') || `<div class="muted">${tr('meds.day.none')}</div>`}`;
}

function medsChartCard(keys, scope) {
  if (!meds.length) return '';
  const { svg, rows } = medsChartSvg(keys, scope);
  if (!rows.length) return '';
  const st = medStats(keys);
  const mode = settings.meds.chart === 'packs' && medpacks.length ? 'packs' : 'meds';
  const per = rows.filter(r => r.key.startsWith('m:')).map(r => {
    const id = r.key.slice(2), x = medStats(keys, m => m.id === id);
    return x.due ? `<span><i style="background:${esc(r.color)}"></i>${esc(r.label)} <b>${x.pct}%</b></span>` : '';
  }).join('');
  return `
    <div class="card chart-card meds-chart">
      <div class="mchart-head">
        <h3>💊 ${tr('meds.title')}</h3>
        ${medpacks.length ? `<div class="seg sm" role="radiogroup" aria-label="${tr('meds.chart.rows')}">
          <button class="chip ${mode === 'meds' ? 'on' : ''}" data-act="med-chart" data-v="meds" role="radio" aria-checked="${mode === 'meds'}">${tr('meds.title')}</button>
          <button class="chip ${mode === 'packs' ? 'on' : ''}" data-act="med-chart" data-v="packs" role="radio" aria-checked="${mode === 'packs'}">${tr('meds.packs.title')}</button>
        </div>` : ''}
      </div>
      <div class="mstats">
        <div><b>${st.pct == null ? '–' : `${st.pct}%`}</b><small>${tr('meds.chart.taken')}${st.due ? ` (${st.taken}/${st.due})` : ''}</small></div>
        <div><b>${st.onPct == null ? '–' : `${st.onPct}%`}</b><small>${tr('meds.chart.onTime')}</small></div>
        <div><b>${fmtMin(st.median)}</b><small>${tr('meds.chart.median')}</small></div>
      </div>
      ${svg}
      <div class="legend mlegend">
        <span><i class="mk-band"></i>${tr('meds.legend.window')}</span>
        <span>${tr('meds.legend.axis')}</span>
        <span><i class="mk-miss"></i>${tr('meds.legend.miss')}</span>
        <span><i class="mk-skip"></i>${tr('meds.legend.skip')}</span>
        <span><i class="mk-part"></i>${tr('meds.legend.part')}</span>
      </div>
      ${per && mode === 'meds' ? `<div class="legend">${per}</div>` : ''}
      <div class="detail">${medDayDetail(mui.sel[scope])}</div>
      ${st.skip ? `<p class="note">${tr('meds.chart.skipNote', { n: st.skip })}</p>` : ''}
    </div>`;
}

/* =========================================================
   Wyciąg miesięczny i podsumowanie (tylko po zaznaczeniu)
   ========================================================= */
function medsStatementToggle() {
  if (!meds.length) return '';
  return `<label class="opt noprint mshare"><input type="checkbox" id="med-share-stmt" ${settings.meds.share ? 'checked' : ''}><span>${tr('meds.stmt.include')}</span></label>`;
}
function medsStatementHtml(keys) {
  if (!settings.meds.share || !meds.length) return '';
  const lines = meds.map(m => {
    const x = medStats(keys, mm => mm.id === m.id);
    const ad = keys.reduce((n, k) => n + adhocEntries(k, m.id).length, 0);
    if (!x.due && !x.skip && !ad) return '';
    const parts = [];
    if (x.due) parts.push(tr('meds.stmt.taken', { taken: x.taken, due: x.due, pct: x.pct }), tr('meds.stmt.onTime', { pct: x.onPct ?? '–' }), tr('meds.stmt.median', { time: fmtMin(x.median) }));
    if (x.skip) parts.push(tr('meds.stmt.skipped', { n: x.skip }));
    if (ad) parts.push(tr('meds.stmt.adhoc', { n: ad }));
    return `<li><span>${esc(m.name)}</span><small>${esc(parts.join(' · '))}</small></li>`;
  }).join('');
  return lines ? `<h3>${tr('meds.title')}</h3><ol class="rank">${lines}</ol>` : '';
}
function medsDayCell(k) {
  const x = medStats([k]);
  return x.due ? `${x.taken}/${x.due}` : '';
}
function medsShareLine() {
  if (!settings.meds.share || !meds.length) return '';
  const keys = [...Array(7)].map((_, i) => dkey(addDays(today0(), i - 6)));
  const x = medStats(keys);
  return x.due ? tr('meds.share.week', { taken: x.taken, due: x.due, pct: x.pct }) : '';
}

/* =========================================================
   Ustawienia
   ========================================================= */
function medsSettingsHtml() {
  const n = meds.filter(m => !medEnded(m)).length;
  return `
    <div class="card" data-sec="Leki">
      <h3>💊 ${tr('meds.title')}</h3>
      <div class="row">
        <label for="medsModule">${tr('meds.set.module')}<small>${tr('meds.set.moduleHint')}</small></label>
        <span class="switch"><input type="checkbox" id="medsModule" ${settings.medsModule !== false ? 'checked' : ''}><span></span></span>
      </div>
      <button class="btn soft block" data-act="med-manage">${tr('meds.set.manage')}${n ? ` (${n})` : ''}</button>
      <div class="row">
        <label for="med-chart-sel">${tr('meds.set.chart')}<small>${tr('meds.set.chartHint')}</small></label>
        <select id="med-chart-sel" class="sel narrow"><option value="meds" ${settings.meds.chart !== 'packs' ? 'selected' : ''}>${tr('meds.set.chartMeds')}</option><option value="packs" ${settings.meds.chart === 'packs' ? 'selected' : ''}>${tr('meds.set.chartPacks')}</option></select>
      </div>
      <div class="row">
        <label for="med-share">${tr('meds.set.share')}<small>${tr('meds.set.shareHint')}</small></label>
        <span class="switch"><input type="checkbox" id="med-share" ${settings.meds.share ? 'checked' : ''}><span></span></span>
      </div>
    </div>`;
}

/* =========================================================
   Zdarzenia (wywoływane z app.js przed energyClick)
   ========================================================= */
function medsClick(act, el) {
  const d = el.dataset;
  switch (act) {
    case 'med-manage': show('meds'); return true;
    case 'med-back': show('settings'); return true;

    case 'med-take': {
      const m = medById(d.m);
      if (!m) return true;
      if (medEntry(d.k, m.id, d.s)) { openEntrySheet(m.id, d.k, d.s); return true; }   // nigdy drugi zapis
      const isToday = d.k === todayKey();
      const id = medPut(d.k, { m: m.id, s: d.s, t: isToday ? Date.now() : timeTs(d.k, d.s), d: m.doses[0], src: 'tap' });
      setUndo([[d.k, id]], isToday ? tr('meds.undo.taken', { name: m.name, time: showTime(Date.now()) }) : tr('meds.undo.savedAt', { name: m.name, time: fmtHM(d.s) }));
      rerender(); return true;
    }
    case 'med-pack-take': {
      const k = d.k, isToday = k === todayKey();
      const u = medUnits(k).find(x => x.type === 'pack' && x.p.id === d.p);
      if (!u) return true;
      const todo = u.members.filter(x => !medEntry(k, x.m.id, x.s));
      if (!todo.length) { mui.open[`${k}|${u.p.id}`] = true; toast(tr('meds.toast.packDone')); rerender(); return true; }
      const t = isToday ? Date.now() : timeTs(k, u.s);
      const ids = todo.map(x => [k, medPut(k, { m: x.m.id, s: x.s, t, d: x.m.doses[0], src: 'pack', p: u.p.id })]);
      setUndo(ids, trn('meds.undo.pack', todo.length, { name: u.p.name, time: showTime(t) }));
      rerender(); return true;
    }
    case 'med-pack-open': {
      const key = `${d.k}|${d.p}`;
      if (mui.open[key]) delete mui.open[key]; else mui.open[key] = true;
      rerender(); return true;
    }
    case 'med-adhoc': {
      const m = medById(d.m);
      if (!m) return true;
      if (d.k !== todayKey()) { openEntrySheet(m.id, d.k, null, null); return true; }
      const id = medPut(d.k, { m: m.id, s: null, t: Date.now(), d: m.doses[0], src: 'tap' });
      setUndo([[d.k, id]], `${m.name}: ${doseTxt(m, m.doses[0])} · ${showTime(Date.now())}`);
      rerender(); return true;
    }
    case 'med-undo': {
      if (mui.undo) for (const [k, id] of mui.undo.ids) medDel(k, id);
      mui.undo = null; clearTimeout(mui.undoTimer);
      toast(tr('meds.toast.undone')); rerender(); return true;
    }
    case 'med-entry': openEntrySheet(d.m, d.k, d.s || null, d.eid || null); return true;

    case 'me-dose': readEntryForm(); mui.es.d = Number(d.v); $('#me-dose').value = ''; renderEntrySheet(); return true;
    case 'me-now': mui.es.time = hhmm(Date.now()); $('#me-time').value = mui.es.time; return true;
    case 'me-save': case 'me-skip': {
      readEntryForm();
      const es = mui.es, m = medById(es.m);
      if (!m) return true;
      const t = entryTimeTs(es.k, es.s, es.time || $('#me-time').value || hhmm(Date.now()));
      const entry = act === 'me-skip'
        ? { m: m.id, s: es.s, t: Date.now(), skip: true, src: 'manual' }
        : { m: m.id, s: es.s, t, d: es.d > 0 ? es.d : m.doses[0], src: 'manual' };
      if (es.eid) entry.id = es.eid;
      const old = es.eid ? findMedEntry(es.eid)[1] : null;
      if (old?.p) entry.p = old.p;
      medPut(es.k, entry);
      closeSheet(); mui.es = null; rerender();
      toast(act === 'me-skip' ? tr('meds.toast.skipped', { name: m.name }) : `${m.name}: ${showTime(t)} · ${doseTxt(m, entry.d)}`);
      return true;
    }
    case 'me-del': {
      const es = mui.es;
      if (es?.eid) medDel(es.k, es.eid);
      closeSheet(); mui.es = null; rerender(); toast(tr('meds.toast.entryDel'));
      return true;
    }

    case 'mf-new': medFormOpen(null); return true;
    case 'mf-edit': medFormOpen(d.m); return true;
    case 'mf-mode': readMedForm(); mui.form.adhoc = d.v === 'adhoc'; renderMedForm(); return true;
    case 'mf-time-add': {
      readMedForm();
      const last = mui.form.times[mui.form.times.length - 1] || '08:00';
      const [h, mm] = last.split(':').map(Number);
      mui.form.times.push(`${String(Math.min(23, h + 4)).padStart(2, '0')}:${String(mm).padStart(2, '0')}`);
      renderMedForm(); return true;
    }
    case 'mf-time-del': readMedForm(); mui.form.times.splice(Number(d.i), 1); renderMedForm(); return true;
    case 'mf-day': {
      readMedForm();
      const n = Number(d.d), days = mui.form.days;
      mui.form.days = days.includes(n) ? days.filter(x => x !== n) : [...days, n];
      renderMedForm(); return true;
    }
    case 'mf-color': readMedForm(); mui.form.color = d.c; renderMedForm(); return true;
    case 'mf-save': saveMedForm(); return true;
    case 'mf-delete': {
      const m = medById(mui.form?.id);
      if (m && confirm(tr('meds.ask.delHint', { name: m.name }))) {
        deleteMed(m.id); closeSheet(); mui.form = null; rerender(); toast(tr('meds.toast.deleted'));
      }
      return true;
    }
    case 'med-end': {
      const m = medById(d.m);
      if (!m) return true;
      const tk = todayKey(), yk = dkey(addDays(today0(), -1));
      openSheet(`
        <div class="sheet-head"><h2>${tr('meds.end.title', { name: esc(m.name) })}</h2><button class="x" data-act="sheet-close" aria-label="${tr('common.close')}">×</button></div>
        <p class="note" style="margin-top:0">${tr('meds.end.note')}</p>
        <div class="stack">
          <button class="btn primary block" data-act="med-end-on" data-m="${m.id}" data-k="${tk}">${tr('meds.end.today')}</button>
          <button class="btn soft block" data-act="med-end-on" data-m="${m.id}" data-k="${yk}">${tr('meds.end.yesterday')}</button>
        </div>`);
      return true;
    }
    case 'med-end-on': {
      const m = medById(d.m);
      if (m) { endMed(m, d.k); toast(tr('meds.toast.ended', { name: m.name })); }
      closeSheet(); rerender(); return true;
    }
    case 'med-resume': {
      const m = medById(d.m);
      if (m) { resumeMed(m); toast(tr('meds.toast.resumed', { name: m.name })); rerender(); }
      return true;
    }
    case 'med-delete': {
      const m = medById(d.m);
      if (m && confirm(tr('meds.ask.del', { name: m.name }))) { deleteMed(m.id); rerender(); toast(tr('meds.toast.deleted')); }
      return true;
    }

    case 'mp-new': packFormOpen(null); return true;
    case 'mp-edit': packFormOpen(d.p); return true;
    case 'mp-at': readPackForm(); mui.pack.at = d.t; renderPackForm(); return true;
    case 'mp-save': savePackForm(); return true;
    case 'mp-delete': {
      const p = packById(mui.pack?.id);
      if (p && confirm(tr('meds.ask.packDel', { name: p.name }))) {
        medpacks = medpacks.filter(x => x.id !== p.id); savePacks(); closeSheet(); mui.pack = null; rerender();
      }
      return true;
    }

    case 'med-chart': settings.meds.chart = d.v; store(KEY_SETTINGS, settings); rerender(); return true;
    case 'med-pick': mui.sel[d.scope] = d.day; rerender(); return true;
  }
  return false;
}

function medsChange(t) {
  if (t.id === 'medsModule') { settings.medsModule = t.checked; store(KEY_SETTINGS, settings); toast(tr(t.checked ? 'common.moduleOn' : 'common.moduleOff')); return true; }
  if (t.id === 'mp-at' && mui.pack) { readPackForm(); renderPackForm(); return true; }
  if (t.id === 'mf-color' && mui.form) { readMedForm(); mui.form.color = t.value; renderMedForm(); return true; }
  if (t.id === 'med-share' || t.id === 'med-share-stmt') {
    settings.meds.share = t.checked; store(KEY_SETTINGS, settings);
    if (t.id === 'med-share-stmt') renderStatement();
    else toast(t.checked ? tr('meds.toast.shareOn') : tr('meds.toast.shareOff'));
    return true;
  }
  if (t.id === 'med-chart-sel') { settings.meds.chart = t.value; store(KEY_SETTINGS, settings); toast(tr('common.saved')); return true; }
  if (t.id === 'me-dose' && mui.es) {
    const v = parseNum(t.value);
    if (t.value.trim() && v != null && v > 0) {
      mui.es.d = v;
      document.querySelectorAll('[data-act="me-dose"]').forEach(c => c.classList.toggle('on', Number(c.dataset.v) === v));
    }
    return true;
  }
  return false;
}

/* =========================================================
   Eksport / import / usunięcie (wywoływane z energy.js)
   ========================================================= */
function medsExport() {
  return { meds, medpacks, medlog };
}

function medsImport(data) {
  const n = { meds: 0, medlogs: 0 };
  const cleanVer = v => {
    if (!v || !isKey(v.from)) return null;
    if (v.off) return { from: v.from, off: true };
    const times = Array.isArray(v.times) ? [...new Set(v.times.filter(isTime))].sort() : [];
    const out = { from: v.from, times };
    if (Array.isArray(v.days)) out.days = [...new Set(v.days.map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))].sort();
    return out;
  };
  if (Array.isArray(data.meds)) {
    for (const m of data.meds) {
      if (!m || typeof m.id !== 'string' || typeof m.name !== 'string' || !m.name.trim()) continue;
      const sched = (Array.isArray(m.sched) ? m.sched : []).map(cleanVer).filter(Boolean);
      if (!sched.length) continue;
      const doses = (Array.isArray(m.doses) ? m.doses : []).map(Number).filter(x => Number.isFinite(x) && x > 0).slice(0, 3);
      const onTime = Math.max(0, Math.round(Number(m.onTime) || 30));
      const clean = {
        id: m.id, name: m.name.slice(0, 60), unit: String(m.unit ?? '').slice(0, 16), doses: doses.length ? doses : [1],
        color: /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : MED_COLORS[0],
        onTime, late: Math.max(onTime, 1, Math.round(Number(m.late) || 120)), note: String(m.note ?? '').slice(0, 80),
        from: isKey(m.from) ? m.from : sched.map(v => v.from).sort()[0], sched,
      };
      const i = meds.findIndex(x => x.id === m.id);
      if (i >= 0) meds[i] = clean; else meds.push(clean);
      n.meds++;
    }
    saveMeds();
  }
  if (Array.isArray(data.medpacks)) {
    for (const p of data.medpacks) {
      if (!p || typeof p.id !== 'string' || !isTime(p.at) || !Array.isArray(p.items)) continue;
      const clean = { id: p.id, name: String(p.name || tr('meds.pform.defName', { time: fmtHM(p.at) })).slice(0, 40), at: p.at, items: p.items.filter(x => typeof x === 'string') };
      const i = medpacks.findIndex(x => x.id === p.id);
      if (i >= 0) medpacks[i] = clean; else medpacks.push(clean);
    }
    savePacks();
  }
  if (data.medlog && typeof data.medlog === 'object') {
    for (const [k, list] of Object.entries(data.medlog)) {
      if (!isKey(k) || !Array.isArray(list)) continue;
      const cur = (medlog[k] ||= []);
      for (const x of list) {
        if (!x || typeof x.id !== 'string' || typeof x.m !== 'string' || !Number.isFinite(Number(x.t))) continue;
        const s = isTime(x.s) ? x.s : null;
        if (cur.some(y => y.id === x.id || (s && y.m === x.m && y.s === s))) continue;
        const e = { id: x.id, m: x.m, s, t: Number(x.t), src: ['tap', 'pack', 'manual'].includes(x.src) ? x.src : 'manual' };
        if (x.skip) e.skip = true;
        else { const dd = Number(x.d); if (Number.isFinite(dd) && dd > 0) e.d = dd; }
        if (typeof x.p === 'string') e.p = x.p;
        cur.push(e);
        n.medlogs++;
      }
      if (!cur.length) delete medlog[k];
    }
    saveMedlog();
  }
  return n;
}

function medsWipe() {
  meds = []; medpacks = []; medlog = {};
  for (const k of [KEY_MEDS, KEY_MEDPACKS, KEY_MEDLOG]) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
}
function medsCounts() {
  return { meds: meds.length, logs: Object.values(medlog).reduce((n, l) => n + l.length, 0) };
}
