'use strict';

/* =========================================================
   JakoTako — ocena samopoczucia 3× dziennie (PWA, offline)
   Dane trzymane lokalnie w przeglądarce (localStorage).
   ========================================================= */

// label — nazwa pory, inText — nazwa w środku zdania („Zapisano: rano”)
const SLOTS = [
  { id: 'morning',   get label() { return tr('slot.morning'); },   get inText() { return tr('slot.in.morning'); },   icon: '🌤️', color: '#f28bb6' },
  { id: 'afternoon', get label() { return tr('slot.afternoon'); }, get inText() { return tr('slot.in.afternoon'); }, icon: '☀️',  color: '#e75a8d' },
  { id: 'evening',   get label() { return tr('slot.evening'); },   get inText() { return tr('slot.in.evening'); },   icon: '🌙', color: '#8e2c66' },
];
const AVG_COLOR = '#c2185b';
const KEY_ENTRIES = 'jt.entries.v1';
const KEY_SETTINGS = 'jt.settings.v1';
const KEY_NOTIFIED = 'jt.notified.v1';
const KEY_COMPL2 = 'jt.compliment.v2';  // { recent: [tekst, …] } — ostatnio pokazane komplementy
const STATE_CACHE = 'jt-state';
const DEFAULT_SETTINGS = {
  times: { morning: '09:00', afternoon: '14:00', evening: '21:00' },
  notify: false,
  carry: 0.5,          // przeniesienie salda energii na następny dzień
  cbiModule: true,     // wypalenie osobiste (CBI) w zakładce Energia
  autModule: false,    // samoocena wypalenia autystycznego
  lowSensory: false,   // tryb niskiej stymulacji
  defaults: { mode: 'last', v: 5, e: 5 },   // wartości startowe suwaków na Dziś: 'last' | 'five' | 'custom'
};

/* ---------- utils ---------- */
const $ = (s, r = document) => r.querySelector(s);
const pad2 = n => String(n).padStart(2, '0');
const dkey = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfWeek = d => { const x = startOfDay(d); return addDays(x, -((x.getDay() - LOCALE.weekStart + 7) % 7)); };   // pierwszy dzień wg regionu
const startOfMonth = d => new Date(d.getFullYear(), d.getMonth(), 1);
const daysInMonth = d => new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
const fmt = fmtDate;   // data w wybranym języku (i18n/i18n.js)
const hhmm = ts => { const d = new Date(ts); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
const showTime = ts => fmtHM(hhmm(ts));   // godzina DO WYŚWIETLENIA (14:30 / 2:30 PM); do danych i pól formularza zawsze hhmm()
const minutesOf = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const nowMinutes = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
// Dymek po dotknięciu kreski „teraz” na osi doby: „Sobota, 31-10-2026, 14:52. Miłego dnia!”
const nowText = (d = new Date()) => tr('today.now', {
  dow: capital(fmt(d, { weekday: 'long' })), date: REGION === 'pl' ? `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}` : fmt(d, { day: 'numeric', month: 'long', year: 'numeric' }), time: showTime(d) });
// Dymek stoi tuż obok klikniętej kreski (w tym samym odcinku osi); ponowne dotknięcie lub 4 s — znika
let nowTipTimer;
function nowTipToggle(btn) {
  const old = document.querySelector('.tl-tip');
  clearTimeout(nowTipTimer);
  if (old) { const same = old.previousElementSibling === btn; old.remove(); if (same) return; }
  const tip = document.createElement('span');
  tip.className = 'tl-tip';
  tip.setAttribute('role', 'status');
  tip.style.top = btn.style.top;
  tip.textContent = nowText();
  btn.after(tip);
  nowTipTimer = setTimeout(() => tip.remove(), 4000);
}
const round1 = v => (v == null ? '–' : fmtNumber(v));
const avg = arr => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Skala samopoczucia 1–10: emotki tutaj, opisy autora w słownikach (i18n/*.js, klucze mood.1–mood.10).
const MOODS = [null, '🆘', '😭', '😣', '😕', '😐', '🙂', '😎', '😄', '🤩', '🚀'];
function mood(v) {
  const n = Math.max(1, Math.min(10, Math.round(v)));
  return [MOODS[n], tr(`mood.${n}`)];
}

// Skala energii 1–10: naładowanie baterii 0–1; hasła autora w słownikach (energyLevel.1–energyLevel.10). Bateria SVG od pustej (1) do pełnej (10);
// 3 = ⅓, 5 = ½, dalej co 10%. Kolory wypełnienia: --bat-1…--bat-10 w styles.css.
const ENERGIES = [null, 0, 1 / 6, 1 / 3, 5 / 12, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const energyN = v => Math.max(1, Math.min(10, Math.round(v)));
function energyLevel(v) {
  const n = energyN(v);
  return [ENERGIES[n], tr(`energyLevel.${n}`)];
}
function batterySvg(n, fill) {
  const w = Math.round(25 * fill * 10) / 10;
  const stroke = n === 1 ? 'var(--bat-1)' : 'currentColor';   // pusta bateria: czerwony obrys
  return `<svg class="bat" viewBox="0 0 40 24" aria-hidden="true">`
    + `<rect x="1.5" y="3.5" width="32" height="17" rx="4.5" fill="none" stroke="${stroke}" stroke-width="2.5"/>`
    + `<rect x="35" y="9" width="3.5" height="6" rx="1.5" fill="${stroke}"/>`
    + (w ? `<rect x="5" y="7" width="${w}" height="10" rx="2" fill="var(--bat-${n})"/>` : '')
    + `</svg>`;
}
function energyIcon(v) {
  const n = energyN(v);
  return batterySvg(n, ENERGIES[n]);
}
// Nagłówek nad oceną samopoczucia (karta pory i samouczek); ikona = status 5 ze skali MOODS.
const moodHeadHtml = () => `<div class="rate-head mood-head">${MOODS[5]} ${tr('common.mood')}</div>`;
// Wiersz energii jak wiersz nastroju: ikona, liczba, hasło (karta pory i samouczek).
function energyRowHtml(en, idle) {
  const ie = idle ? ' idle' : '';
  return `<div class="rate-head">🔋 ${tr('common.energy')}</div>
      <div class="en-mood" aria-live="polite">
        <span class="en-emo${ie}" aria-hidden="true">${energyIcon(en)}</span>
        <span class="en-val${ie}">${en}</span>
        <span class="en-txt">${energyLevel(en)[1]}</span>
      </div>`;
}
function energyRowUpdate(box, v) {
  const ev = $('.en-val', box), ic = $('.en-emo', box);
  ev.textContent = v; ev.classList.remove('idle');
  ic.innerHTML = energyIcon(v); ic.classList.remove('idle');
  $('.en-txt', box).textContent = energyLevel(v)[1];
}

function load(k, def) {
  try { const v = JSON.parse(localStorage.getItem(k)); return v ?? def; } catch { return def; }
}
function store(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); return true; }
  catch { toast(tr('common.storeFail')); return false; }
}

let toastTimer;
// html (opcjonalnie): wersja z grafiką (np. baterią SVG); msg zostaje wersją tekstową.
function toast(msg, html) {
  const t = $('#toast');
  t.textContent = msg;
  if (html) t.innerHTML = html;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------- data ---------- */
let entries = load(KEY_ENTRIES, {});
let settings = { ...DEFAULT_SETTINGS, ...load(KEY_SETTINGS, {}) };
settings.times = { ...DEFAULT_SETTINGS.times, ...(settings.times || {}) };
// Link ze strony „pobierz” (?lang=en-GB) przenosi wybrany tam język — tylko nowej osobie, bez wpisów i bez wybranego języka.
{
  const fromLink = new URLSearchParams(location.search).get('lang');
  if (!load(KEY_SETTINGS, {}).lang && !settings.onboarded && !Object.keys(entries).length && localesReady().includes(fromLink)) {
    settings.lang = fromLink;
    store(KEY_SETTINGS, settings);
  }
}
setLocale(settings.lang);   // przed ui.week (początek tygodnia zależy od regionu)

const getEntry = (k, s) => entries[k]?.[s] ?? null;
function setEntry(k, s, v, e) {
  // „v” (nastrój) i „e” (energia 1–10) są opcjonalne — zapisujemy tylko to, co użytkownik ustawił.
  // Stare wpisy { v, t } działają bez zmian; nowe mogą być też { e, t } (tylko energia).
  const rec = { t: Date.now() };
  if (v != null) rec.v = v;
  if (e != null) rec.e = e;
  (entries[k] ||= {})[s] = rec;
  store(KEY_ENTRIES, entries);
  syncState();
}
function delEntry(k, s) {
  if (!entries[k]) return;
  delete entries[k][s];
  if (!Object.keys(entries[k]).length) delete entries[k];
  store(KEY_ENTRIES, entries);
  syncState();
}
function dayValues(k) {
  const e = entries[k];
  return e ? SLOTS.map(s => e[s.id]?.v).filter(v => v != null) : [];
}
const dayAvg = k => avg(dayValues(k));

// Ostatnia zapisana wartość danego pola ('v' nastrój, 'e' energia) — punkt startowy suwaka
// Wartość startowa suwaka (f: 'v' nastrój, 'e' energia) wg ustawienia „Wartości domyślne”.
function defaultValue(f) {
  const d = settings.defaults || DEFAULT_SETTINGS.defaults;
  if (d.mode === 'five') return 5;
  if (d.mode === 'custom') { const n = Number(d[f]); return Number.isInteger(n) && n >= 1 && n <= 10 ? n : 5; }
  return lastValue(f) ?? 5;   // 'last' — jak poprzedni pomiar (domyślnie)
}

function lastValue(f) {
  let best = null, bt = -Infinity;
  for (const day of Object.values(entries)) for (const r of Object.values(day || {})) {
    if (r && Number.isInteger(r[f]) && (r.t || 0) > bt) { best = r[f]; bt = r.t || 0; }
  }
  return best;
}

// Okna pór dnia — decydują, która karta jest rozwinięta na ekranie Dziś (tylko dziś, bieżąca pora; pozostałe karty — także w innych dniach — są zwinięte; wpis można zrobić zawsze).
// Doba aplikacji zaczyna się o godzinie „Rano od” (settings.dayStart, domyślnie 00:00) i trwa 24 h,
// więc przy np. 04:00 sobota 03:00 to jeszcze piątek: „Dziś” pokazuje piątek, a wpis trafia do piątku.
// Doba dzielona jest dwiema granicami na trzy przylegające przedziały:
//   rano       — początek doby → granica „popołudnie”
//   popołudnie — granica „popołudnie” → granica „wieczór”
//   wieczór    — granica „wieczór” → początek następnej doby (24:00 przy początku 00:00)
// settings.windows = { afternoon: 'HH:MM', evening: 'HH:MM' } — ustawione ręcznie (godziny zegarowe;
// godzina przed początkiem doby oznacza noc po północy, np. wieczór od 00:30).
// Brak pola = okna automatyczne: każda pora zaczyna się 2 h po godzinie wpisu poprzedniej
// (tak działała aplikacja przed wprowadzeniem okien). Przypomnienia (settings.times) są niezależne.
// Wewnątrz liczymy w „minutach doby aplikacji”: od północy dnia, do którego należy wpis (0…2879).
const WIN_AUTO_OFFSET = 120;
const WIN_MIN = 60;          // minimalna długość okna
const DAY_MIN = 1440;
const isHHMM = s => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const clockMin = m => { const c = ((m % DAY_MIN) + DAY_MIN) % DAY_MIN; return `${pad2(Math.floor(c / 60))}:${pad2(c % 60)}`; };
// Do wyświetlania: pełna godzina, koniec okna (24:00 / midnight), krótka forma na osie
const showMin = m => fmtHM(clockMin(m));
const fmtSlotMin = m => m === DAY_MIN ? tr('slots.midnight') : showMin(m);
const axisMin = m => fmtHMShort(clockMin(m));
// Początek doby aplikacji w minutach od północy (0 = jak dotąd, o północy).
const dayStartMin = () => (isHHMM(settings.dayStart) ? minutesOf(settings.dayStart) : 0);
// Godzina zegarowa → minuta doby aplikacji (godziny przed początkiem doby należą do jej końca).
const logMin = (m, s = dayStartMin()) => (m < s ? m + DAY_MIN : m);
const validBounds = (s, a, e) => a - s >= WIN_MIN && e - a >= WIN_MIN && s + DAY_MIN - e >= WIN_MIN;
function slotBounds(s = dayStartMin(), w = settings.windows) {
  if (w && isHHMM(w.afternoon) && isHHMM(w.evening)) {
    const a = logMin(minutesOf(w.afternoon), s), e = logMin(minutesOf(w.evening), s);
    if (validBounds(s, a, e)) return { s, a, e, auto: false };
  }
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const a = clamp(logMin(minutesOf(settings.times.morning), s) + WIN_AUTO_OFFSET, s + WIN_MIN, s + DAY_MIN - 2 * WIN_MIN);
  const e = clamp(logMin(minutesOf(settings.times.afternoon), s) + WIN_AUTO_OFFSET, a + WIN_MIN, s + DAY_MIN - WIN_MIN);
  return { s, a, e, auto: true };
}
// Okna jako [od, do) w minutach doby aplikacji.
function slotWindows() {
  const { s, a, e } = slotBounds();
  return { morning: [s, a], afternoon: [a, e], evening: [e, s + DAY_MIN] };
}
function currentSlot() {
  const m = logMin(nowMinutes()), { a, e } = slotBounds();
  return m < a ? 'morning' : m < e ? 'afternoon' : 'evening';
}

/* ---------- UI state ---------- */
// „Dziś” aplikacji: przed godziną „Rano od” to jeszcze poprzedni dzień kalendarzowy.
const today0 = () => startOfDay(nowMinutes() < dayStartMin() ? addDays(new Date(), -1) : new Date());
const todayK = () => dkey(today0());
const ui = {
  view: 'today',
  day: today0(),
  week: startOfWeek(today0()),
  month: startOfMonth(today0()),
  drafts: {},          // niezapisane wartości suwaków: "YYYY-MM-DD|slot" -> v
  selWeek: null,       // zaznaczony dzień na wykresie tygodniowym
  selMonth: null,
  open: {},            // ręcznie rozwinięte zwinięte karty: "YYYY-MM-DD|slot" -> true
  active: null,        // ostatnio wyliczona aktywna pora (do odświeżania o pełnej minucie)
};
let installPrompt = null;

/* =========================================================
   Widok: Dziś
   ========================================================= */
function renderToday() {
  const key = dkey(ui.day);
  const isToday = key === todayK();
  const cur = isToday ? currentSlot() : null;
  ui.active = cur;
  ui.todayKey = todayK();

  $('#view-today').innerHTML = `
    ${dayHeadHtml(`
        <div class="eyebrow">${isToday ? tr('common.today') : esc(fmt(ui.day, { weekday: 'long' }))}</div>
        <h1>${esc(fmt(ui.day, { day: 'numeric', month: 'long' }))}</h1>`)}
    ${energyOn() ? balanceChipHtml(key) : ''}
    <div class="tl" role="group" aria-label="${tr('today.axis', { from: showMin(dayStartMin()), to: showMin(dayStartMin()) })}">
      ${SLOTS.map((s, i) => `<div class="tl-row">
        ${dayRailSeg(s, i, key, isToday)}
        <div class="tl-card">${(s.id !== cur && !ui.open[`${key}|${s.id}`])
          ? slotCompact(s, key)
          : slotCard(s, key, s.id === cur, s.id !== cur)}${medsOn() ? medsTodayHtml(key, s.id) : ''}</div>
      </div>`).join('')}
    </div>
  `;
}

// Nagłówek z przewijaniem dni — wspólny dla Dziś i Energii (jeden oglądany dzień: ui.day).
// ‹ poprzedni dzień, › następny (nie dalej niż dziś), » wraca do dziś — widoczny od przedwczoraj wstecz.
function dayHeadHtml(inner) {
  const k = dkey(ui.day), tk = todayK();
  const jump = k < dkey(addDays(today0(), -1));
  return `<header class="head${jump ? ' jump' : ''}">
      <button class="icon-btn" data-act="day-prev" aria-label="${tr('today.prev')}">‹</button>
      <div>${inner}</div>
      <span class="head-r">
        <button class="icon-btn" data-act="day-next" aria-label="${tr('today.next')}" ${k >= tk ? 'disabled' : ''}>›</button>
        ${jump ? `<button class="icon-btn" data-act="day-today" aria-label="${tr('common.backToday')}" title="${tr('common.backToday')}">»</button>` : ''}
      </span>
    </header>`;
}

// Pionowa oś doby obok kart: od „Rano od” (góra) do tej samej godziny następnego dnia (dół).
// Każda pora ma swój odcinek o wysokości swojej karty (zwinięta = krótki, rozwinięta = długi),
// w kolorze pory jak pasek w Ustawieniach → Pory dnia. Godziny zmiany pór na kresce, na tle aplikacji.
// Wewnątrz odcinka pozycja jest proporcjonalna do czasu w oknie tej pory.
// Kropka pełna = wpis (na godzinie zapisu, jeśli zapis był w tej dobie), pusta = planowana godzina wpisu.
// Kreska przerywana = teraz (tylko dziś); dotknięcie pokazuje datę i godzinę.
// Kropka rozwija kartę danej pory, ponowne dotknięcie ją zwija (bieżąca pora jest zawsze rozwinięta).
// Moduł Leki: pigułka = godzina planowanych leków (stan w podpowiedzi: zapisane / nie);
// karta „Leki” danej pory stoi pod kartą pory w tym samym odcinku osi.
function dayRailSeg(sl, i, key, isToday) {
  const b = slotBounds(), [f, t] = slotWindows()[sl.id];
  const pct = m => `${(100 * Math.min(1, Math.max(0, (m - f) / (t - f)))).toFixed(2)}%`;
  const dayStart = ui.day.getTime() + b.s * 60000;
  const entryMin = ts => {
    if (!ts || ts < dayStart || ts >= dayStart + DAY_MIN * 60000) return null;
    const d = new Date(ts);
    return logMin(d.getHours() * 60 + d.getMinutes(), b.s);
  };
  const e = getEntry(key, sl.id);
  const m = entryMin(e?.t) ?? logMin(minutesOf(settings.times[sl.id]), b.s);
  const lab = e ? tr(e.t ? 'today.dot.entryAt' : 'today.dot.entry', { slot: sl.label, time: e.t ? showTime(e.t) : '' })
    : tr('today.dot.plan', { slot: sl.label, time: fmtHM(settings.times[sl.id]) });
  const nowM = logMin(nowMinutes(), b.s);
  const open = !!ui.open[`${key}|${sl.id}`];
  const first = i === 0, last = i === SLOTS.length - 1;
  return `<div class="tl-seg${first ? ' first' : ''}${last ? ' last' : ''}" style="--c:var(--c-${sl.id})">
    <i class="tl-line" aria-hidden="true"></i>
    ${isToday && nowM >= f && nowM < t ? `<button class="tl-now" style="top:${pct(nowM)}" data-act="now-time" aria-label="${tr('today.nowLabel')}"></button>` : ''}
    <span class="tl-hr${first ? ' edge' : ''}" style="top:0">${axisMin(f)}</span>
    ${last ? `<span class="tl-hr edge" style="top:100%">${axisMin(b.s)}</span>` : ''}
    ${medsOn() ? medRailTimes(key, sl.id).map(x => `<span class="tl-pill${x.done ? ' done' : ''}" style="top:${pct(logMin(minutesOf(x.s), b.s))}"
      title="${tr(x.done ? 'today.pill.done' : 'today.pill', { time: fmtHM(x.s) })}" aria-hidden="true">💊</span>`).join('') : ''}
    <button class="tl-dot${e ? ' on' : ''}" style="top:${pct(m)}" data-act="slot-dot" data-key="${key}" data-slot="${sl.id}"
      aria-label="${esc(tr(open ? 'today.dot.close' : 'today.dot.open', { what: lab }))}" title="${esc(lab)}"></button>
  </div>`;
}

// Zwinięta karta: intensywna z wartościami, jeśli jest wpis; wyblakła bez wartości, jeśli nie ma
function slotCompact(s, key) {
  const e = getEntry(key, s.id);
  const vals = e
    ? `<span class="c-vals"><span class="c-m">${e.v != null ? `${mood(e.v)[0]} <b>${e.v}</b>` : `${mood(5)[0]} <b>–</b>`}</span><span class="c-e">⚡ <b>${e.e ?? '–'}</b></span></span>`
    : `<span class="c-vals c-none"><span class="c-dim" aria-hidden="true">${mood(5)[0]} ⚡</span>${tr('today.noEntry')}</span>`;
  const none = tr('today.none');
  const aria = e ? tr('today.compact', { slot: s.label, mood: e.v ?? none, energy: e.e != null ? `${e.e} (${energyLevel(e.e)[1]})` : none })
    : tr('today.compact.empty', { slot: s.label });
  return `
    <button class="card slot-compact ${e ? 'filled' : 'empty'}" data-act="slot-open" data-key="${key}" data-slot="${s.id}"
            aria-label="${esc(aria)}">
      <span class="slot-icon" aria-hidden="true">${s.icon}</span>
      <span class="c-name">${s.label}<small>${e ? tr('today.at', { time: showTime(e.t) }) : tr('today.about', { time: fmtHM(settings.times[s.id]) })}</small></span>
      ${vals}
      <span class="c-chev" aria-hidden="true">⌄</span>
    </button>`;
}

function slotCard(s, key, isNow, collapsible = false) {
  const e = getEntry(key, s.id);
  const dk = `${key}|${s.id}`;
  // Szary (idle) = wartość domyślna, której użytkownik nie ustawił: brak w wpisie i brak szkicu.
  // Wartość domyślna wg ustawień (defaultValue): poprzedni pomiar / 5 / własna.
  const idleM = ui.drafts[dk] == null && e?.v == null;
  const idleE = ui.drafts[`${dk}|e`] == null && e?.e == null;
  const v = ui.drafts[dk] ?? e?.v ?? defaultValue('v');
  const en = ui.drafts[`${dk}|e`] ?? e?.e ?? defaultValue('e');
  const [emo, label] = mood(v);
  const dirty = (ui.drafts[dk] != null && ui.drafts[dk] !== e?.v)
    || (ui.drafts[`${dk}|e`] != null && ui.drafts[`${dk}|e`] !== e?.e);
  const im = idleM ? ' idle' : '', ie = idleE ? ' idle' : '';
  const sub = e ? tr('today.savedAt', { time: showTime(e.t) }) : tr('today.about', { time: fmtHM(settings.times[s.id]) });
  const badge = e ? `<span class="check" aria-label="${tr('common.saved')}">✓</span>`
    : isNow ? `<span class="pill">${tr('common.now')}</span>` : '';
  const btn = e ? (dirty ? tr('common.update') : tr('common.savedTick')) : tr('common.save');
  return `
    <section class="card slot ${e ? 'saved' : ''} ${isNow && !e ? 'now' : ''}" data-slot="${s.id}" data-key="${key}">
      <div class="slot-head">
        <span class="slot-icon" aria-hidden="true">${s.icon}</span>
        <div><h2>${s.label}</h2><small>${sub}</small></div>
        ${badge}
        ${collapsible ? `<button class="c-close" data-act="slot-close" aria-label="${tr('common.collapse')}">⌃</button>` : ''}
      </div>
      ${moodHeadHtml()}
      <div class="mood" aria-live="polite">
        <span class="emo${im}" aria-hidden="true">${emo}</span>
        <span class="val${im}">${v}</span>
        <span class="lbl">${label}</span>
      </div>
      <input type="range" class="${im.trim()}" min="1" max="10" step="1" value="${v}" data-kind="mood" style="--p:${((v - 1) / 9) * 100}%"
             aria-label="${tr('today.slider.mood', { slot: s.label })}">
      <div class="scale"><span>${tr('scale.mood.min')}</span><span>${tr('scale.mood.max')}</span></div>
      ${energyRowHtml(en, idleE)}
      <input type="range" class="en${ie}" min="1" max="10" step="1" value="${en}" data-kind="energy" style="--p:${((en - 1) / 9) * 100}%"
             aria-label="${tr('today.slider.energy', { slot: s.label })}">
      <div class="scale"><span>${tr('scale.energy.min')}</span><span>${tr('scale.energy.max')}</span></div>
      <div class="actions">
        ${e ? `<button class="btn ghost" data-act="del">${tr('common.del')}</button>` : ''}
        <button class="btn primary" data-act="save" ${e && !dirty ? 'disabled' : ''}>${btn}</button>
      </div>
    </section>`;
}

function onSlider(input) {
  const card = input.closest('.slot');
  const { key, slot } = card.dataset;
  const v = Number(input.value);
  const e = getEntry(key, slot);
  input.style.setProperty('--p', `${((v - 1) / 9) * 100}%`);
  input.classList.remove('idle');   // dotknięty suwak staje się aktywny (różowy)
  if (input.dataset.kind === 'energy') {
    ui.drafts[`${key}|${slot}|e`] = v;
    energyRowUpdate(card, v);
  } else {
    ui.drafts[`${key}|${slot}`] = v;
    const [emo, label] = mood(v);
    $('.emo', card).textContent = emo;
    $('.val', card).textContent = v;
    $('.lbl', card).textContent = label;
    $('.emo', card).classList.remove('idle');
    $('.val', card).classList.remove('idle');
  }
  const btn = $('[data-act="save"]', card);
  if (e) {
    const dm = ui.drafts[`${key}|${slot}`], de = ui.drafts[`${key}|${slot}|e`];
    const dirty = (dm != null && dm !== e.v) || (de != null && de !== e.e);
    btn.disabled = !dirty;
    btn.textContent = dirty ? tr('common.update') : tr('common.savedTick');
  }
}

/* =========================================================
   Wykresy (czyste SVG, bez zewnętrznych bibliotek)
   Dwie serie o tej samej geometrii osi X: samopoczucie (v) i energia (e).
   ========================================================= */
const W = 360, L = 30, R = 12, T = 14, B = 36;
const IW = W - L - R;

// Wykres energii jest niższy — drugorzędny względem samopoczucia, ale z tą samą osią X.
const CHART_H = { mood: 230, energy: 170 };

// Paleta: samopoczucie w różach (jak dotąd), energia w zieleniach — pory od jasnej do ciemnej.
const SERIES = {
  mood: {
    field: 'v', slots: SLOTS.map(s => s.color), avg: AVG_COLOR, bar: SLOTS[1].color, trend: SLOTS[2].color,
  },
  energy: {
    field: 'e', slots: ['#8fd3a4', '#3fa36b', '#1d6b45'], avg: '#2e7d4f', bar: '#3fa36b', trend: '#1d6b45',
  },
};

const seriesValues = (k, kind) => {
  const e = entries[k], f = SERIES[kind].field;
  return e ? SLOTS.map(s => e[s.id]?.[f]).filter(v => v != null) : [];
};
const seriesAvg = (k, kind) => avg(seriesValues(k, kind));

function geom(kind) {
  const H = CHART_H[kind], IH = H - T - B;
  return { H, IH, yOf: v => T + IH * (10 - v) / 9 };
}

function gridSvg(g) {
  let s = '';
  for (const v of [1, 4, 7, 10]) {
    s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${g.yOf(v)}" y2="${g.yOf(v)}"/>`;
    s += `<text x="${L - 8}" y="${g.yOf(v) + 4}" text-anchor="end">${v}</text>`;
  }
  return s;
}

function segments(points) {
  // dzieli serię na ciągłe odcinki (przerwa tam, gdzie brak danych)
  const out = []; let cur = [];
  for (const p of points) {
    if (p) cur.push(p); else if (cur.length) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur);
  return out;
}
const pathOf = seg => seg.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');

// Pomiary tygodnia w kolejności chronologicznej: { i: indeks dnia, j: indeks pory, v: wartość }.
function weekPoints(keys, kind) {
  const f = SERIES[kind].field, out = [];
  keys.forEach((k, i) => SLOTS.forEach((sl, j) => {
    const v = getEntry(k, sl.id)?.[f];
    if (v != null) out.push({ i, j, v });
  }));
  return out;
}

function weekChart(days, kind = 'mood') {
  const S = SERIES[kind], g = geom(kind), { H, IH, yOf } = g;
  const curKey = todayK();
  const colW = IW / 7;
  const xOf = i => L + colW * (i + 0.5);
  const keys = days.map(dkey);
  const any = keys.some(k => seriesValues(k, kind).length);
  let s = gridSvg(g);

  keys.forEach((k, i) => {
    s += `<rect class="hit ${ui.selWeek === k ? 'sel' : ''}" x="${L + colW * i}" y="${T - 6}" width="${colW}" height="${IH + 12}" rx="10" data-act="pick-week" data-day="${k}"/>`;
  });

  // Ciągła kreska przez wszystkie pomiary po kolei (dni bez wpisów są pomijane, bez przerwy).
  // Każdy odcinek ma kolor punktu, do którego dochodzi.
  const off = [-9, 0, 9];
  const pts = weekPoints(keys, kind).map(p => ({ x: xOf(p.i) + off[p.j], y: yOf(p.v), c: S.slots[p.j] }));
  for (let n = 1; n < pts.length; n++) {
    const a = pts[n - 1], b = pts[n];
    s += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${b.c}" stroke-width="3" stroke-linecap="round" opacity=".75" pointer-events="none"/>`;
  }
  for (const p of pts) {
    s += `<circle cx="${p.x}" cy="${p.y}" r="5" fill="${p.c}" stroke="#fff" stroke-width="1.5" pointer-events="none"/>`;
  }

  days.forEach((d, i) => {
    const k = keys[i];
    const cls = k === curKey ? 'today-lbl' : '';
    s += `<text class="${cls}" x="${xOf(i)}" y="${H - 18}" text-anchor="middle">${esc(fmt(d, { weekday: 'short' }).replace('.', ''))}</text>`;
    s += `<text class="${cls}" x="${xOf(i)}" y="${H - 4}" text-anchor="middle">${d.getDate()}</text>`;
  });

  if (!any) s += `<text class="empty" x="${L + IW / 2}" y="${T + IH / 2}" text-anchor="middle">${tr('week.empty')}</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${tr(`chart.week.${kind}`)}">${s}</svg>`;
}

function monthChart(first, kind = 'mood') {
  const S = SERIES[kind], g = geom(kind), { H, IH, yOf } = g;
  const n = daysInMonth(first);
  const curKey = todayK();
  const colW = IW / n;
  const xOf = i => L + colW * (i + 0.5);
  const days = [...Array(n)].map((_, i) => addDays(first, i));
  const keys = days.map(dkey);
  const avgs = keys.map(k => seriesAvg(k, kind));
  let s = gridSvg(g);

  keys.forEach((k, i) => {
    s += `<rect class="hit ${ui.selMonth === k ? 'sel' : ''}" x="${L + colW * i}" y="${T - 6}" width="${colW}" height="${IH + 12}" rx="4" data-act="pick-month" data-day="${k}"/>`;
  });

  const bw = Math.max(3, colW * 0.62);
  avgs.forEach((a, i) => {
    if (a == null) return;
    const y = yOf(a), h = yOf(1) - y + 4;
    const op = 0.35 + 0.65 * (a - 1) / 9;
    s += `<rect x="${xOf(i) - bw / 2}" y="${y}" width="${bw}" height="${Math.max(h, 4)}" rx="${Math.min(4, bw / 2)}" fill="${S.bar}" fill-opacity="${op.toFixed(2)}" pointer-events="none"/>`;
  });

  // średnia krocząca z 7 dni (gdy w oknie są co najmniej 2 dni z danymi)
  const ma = avgs.map((_, i) => {
    const w = [];
    for (let j = Math.max(0, i - 6); j <= i; j++) if (avgs[j] != null) w.push(avgs[j]);
    return (w.length >= 2 && avgs[i] != null) ? [xOf(i), yOf(avg(w))] : null;
  });
  for (const seg of segments(ma)) {
    if (seg.length > 1) s += `<path d="${pathOf(seg)}" fill="none" stroke="${S.trend}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
  }

  days.forEach((d, i) => {
    const day = d.getDate();
    if (day === 1 || day % 5 === 0) {
      s += `<text class="${keys[i] === curKey ? 'today-lbl' : ''}" x="${xOf(i)}" y="${H - 10}" text-anchor="middle">${day}</text>`;
    }
  });

  if (!avgs.some(a => a != null)) s += `<text class="empty" x="${L + IW / 2}" y="${T + IH / 2}" text-anchor="middle">${tr('month.empty')}</text>`;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${tr(`chart.month.${kind}`)}">${s}</svg>`;
}

// Nagłówek sekcji wykresu: kolorowa kropka + tytuł (+ opcjonalny podpis po prawej).
function chartTitle(text, color, note = '') {
  return `<div class="chart-title"><h3><i style="background:${color}"></i>${text}</h3>${note ? `<span>${note}</span>` : ''}</div>`;
}

function statsFor(days) {
  const curKey = todayK();
  const past = days.filter(d => dkey(d) <= curKey);
  const vals = []; const per = { morning: [], afternoon: [], evening: [] };
  let best = null, worst = null;
  for (const d of past) {
    const k = dkey(d);
    for (const sl of SLOTS) { const e = getEntry(k, sl.id); if (e?.v != null) { vals.push(e.v); per[sl.id].push(e.v); } }
    const a = dayAvg(k);
    if (a != null) {
      if (!best || a > best.a) best = { d, a };
      if (!worst || a < worst.a) worst = { d, a };
    }
  }
  return {
    avg: avg(vals), count: vals.length, possible: past.length * 3, best, worst,
    per: Object.fromEntries(SLOTS.map(s => [s.id, avg(per[s.id])])),
  };
}

function detailHtml(k) {
  if (!k) return `<span class="muted">${tr('chart.tapDay')}</span>`;
  const d = parseKey(k);
  const row = kind => {
    const f = SERIES[kind].field;
    const parts = SLOTS.map(s => { const v = getEntry(k, s.id)?.[f]; return `${s.label}:&nbsp;<b>${v ?? '–'}</b>`; });
    const a = seriesAvg(k, kind);
    return `${parts.join(' · ')}${a != null ? ` · ${tr('chart.avg')}&nbsp;<b>${round1(a)}</b>` : ''}`;
  };
  return `<b>${esc(fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }))}</b>
          <div class="drow"><i style="background:${AVG_COLOR}"></i>${row('mood')}</div>
          <div class="drow en"><i style="background:${SERIES.energy.avg}"></i>${row('energy')}</div>`;
}

function deltaHtml(d) {
  if (d == null) return '';
  if (Math.abs(d) < 0.05) return `<div class="d same" title="${tr('chart.vsPrev')}">${tr('chart.same')}</div>`;
  return `<div class="d ${d > 0 ? 'up' : 'down'}" title="${tr('chart.vsPrev')}">${d > 0 ? '▲' : '▼'} ${round1(Math.abs(d))}</div>`;
}

function slotAvgHtml(per) {
  return `<div class="slotavg">${SLOTS.map(s => `
    <div><div class="n"><i style="background:${s.color}"></i>${round1(per[s.id])}</div><div class="t">${s.icon} ${s.label}</div></div>`).join('')}
  </div>`;
}

function legendHtml(extra, colors = SLOTS.map(s => s.color)) {
  return `<div class="legend">
    ${SLOTS.map((s, i) => `<span><i style="background:${colors[i]}"></i>${s.label}</span>`).join('')}
    ${extra}
  </div>`;
}

function monthLegendHtml(kind) {
  const S = SERIES[kind];
  return `<div class="legend">
    <span><i style="background:${S.bar}"></i>${tr('chart.dayAvg')}</span>
    <span><i class="line" style="background:${S.trend}"></i>${tr('chart.trend7')}</span>
  </div>`;
}

/* =========================================================
   Widok: Tydzień
   ========================================================= */
function renderWeek() {
  const days = [...Array(7)].map((_, i) => addDays(ui.week, i));
  const isCurrent = dkey(ui.week) === dkey(startOfWeek(today0()));
  const st = statsFor(days);
  const prev = statsFor([...Array(7)].map((_, i) => addDays(ui.week, i - 7)));
  const delta = st.avg != null && prev.avg != null ? st.avg - prev.avg : null;

  $('#view-week').innerHTML = `
    <header class="head">
      <button class="icon-btn" data-act="week-prev" aria-label="${tr('week.prev')}">‹</button>
      <div>
        <div class="eyebrow">${isCurrent ? tr('week.this') : tr('common.week')}</div>
        <h1>${esc(fmt(days[0], { day: 'numeric', month: 'short' }))} – ${esc(fmt(days[6], { day: 'numeric', month: 'short' }))}</h1>
      </div>
      <button class="icon-btn" data-act="week-next" aria-label="${tr('week.next')}" ${isCurrent ? 'disabled' : ''}>›</button>
    </header>
    <p class="lead">${esc(fmt(days[6], { year: 'numeric' }))}</p>
    <div class="stats">
      <div class="stat"><div class="n">${round1(st.avg)}</div><div class="t">${tr('chart.avg')}</div>
        ${deltaHtml(delta)}</div>
      <div class="stat"><div class="n">${st.count}<span style="font-size:15px">/${st.possible}</span></div><div class="t">${tr('chart.entries')}</div></div>
      <div class="stat"><div class="n">${st.best ? esc(fmt(st.best.d, { weekday: 'short' }).replace('.', '')) : '–'}</div><div class="t">${tr('chart.best')}</div></div>
    </div>
    <div class="card chart-card">
      ${chartTitle(tr('common.mood'), AVG_COLOR)}
      ${weekChart(days, 'mood')}
      ${legendHtml('')}
      <div class="chart-sep"></div>
      ${chartTitle(tr('common.energy'), SERIES.energy.avg, tr('chart.felt'))}
      ${weekChart(days, 'energy')}
      ${legendHtml('', SERIES.energy.slots)}
      <div class="detail" id="week-detail">${detailHtml(ui.selWeek)}</div>
    </div>
    ${medsOn() ? medsChartCard(days.map(dkey), 'week') : ''}
    <div class="card"><h3>${tr('chart.bySlot')}</h3>${slotAvgHtml(st.per)}</div>
  `;
}

/* =========================================================
   Widok: Miesiąc
   ========================================================= */
function renderMonth() {
  const first = ui.month;
  const n = daysInMonth(first);
  const days = [...Array(n)].map((_, i) => addDays(first, i));
  const isCurrent = dkey(first) === dkey(startOfMonth(today0()));
  const st = statsFor(days);
  const pFirst = new Date(first.getFullYear(), first.getMonth() - 1, 1);
  const prev = statsFor([...Array(daysInMonth(pFirst))].map((_, i) => addDays(pFirst, i)));
  const delta = st.avg != null && prev.avg != null ? st.avg - prev.avg : null;
  const title = fmt(first, { month: 'long' });

  $('#view-month').innerHTML = `
    <header class="head">
      <button class="icon-btn" data-act="month-prev" aria-label="${tr('common.prevMonth')}">‹</button>
      <div>
        <div class="eyebrow">${isCurrent ? tr('month.this') : tr('common.month')}</div>
        <h1>${esc(capital(title))}</h1>
      </div>
      <button class="icon-btn" data-act="month-next" aria-label="${tr('common.nextMonth')}" ${isCurrent ? 'disabled' : ''}>›</button>
    </header>
    <p class="lead">${first.getFullYear()}</p>
    <div class="stats">
      <div class="stat"><div class="n">${round1(st.avg)}</div><div class="t">${tr('chart.avg')}</div>
        ${deltaHtml(delta)}</div>
      <div class="stat"><div class="n">${st.count}<span style="font-size:15px">/${st.possible}</span></div><div class="t">${tr('chart.entries')}</div></div>
      <div class="stat"><div class="n">${st.best ? st.best.d.getDate() : '–'}</div><div class="t">${tr('chart.best')}</div></div>
    </div>
    <div class="card chart-card">
      ${chartTitle(tr('common.mood'), AVG_COLOR)}
      ${monthChart(first, 'mood')}
      ${monthLegendHtml('mood')}
      <div class="chart-sep"></div>
      ${chartTitle(tr('common.energy'), SERIES.energy.avg, tr('chart.felt'))}
      ${monthChart(first, 'energy')}
      ${monthLegendHtml('energy')}
      <div class="detail" id="month-detail">${detailHtml(ui.selMonth)}</div>
    </div>
    ${medsOn() ? medsChartCard(days.map(dkey), 'month') : ''}
    <div class="card"><h3>${tr('chart.bySlot')}</h3>${slotAvgHtml(st.per)}</div>
  `;
}

/* =========================================================
   Widok: Ustawienia
   ========================================================= */
/* ---------- Ustawienia: pory dnia (okna + przypomnienia) ---------- */
// Pasek doby aplikacji: 24 h od „Rano od” (oś) do „Rano od” następnego dnia.
// Nad paskiem godziny „od” (zmiany pór), pod paskiem kropki = godziny wpisu z podpisem, przerywana kreska = teraz.
// Uchwyty (przeciąganie i strzałki): kreski z szarą kropką na krawędziach = „Rano od”, szare kropki na granicach = popołudnie / wieczór od,
// kropki pod paskiem = godziny wpisu. Model paska: { axis, s, a, e, t: {slot: minuta doby}, drag } — minuty doby aplikacji
// liczone od osi (axis); w trakcie przeciągania „Rano od” s ≠ axis, a oś stoi w miejscu do puszczenia.
const PD = { W: 320, X0: 16, BY: 20, BH: 24, STEP: 30, HIT: 22 };
PD.BW = PD.W - 2 * PD.X0;
const PD_HANDLES = ['ds-l', 'ds-r', 'win-afternoon', 'win-evening', 't-morning', 't-afternoon', 't-evening'];
const pdX = (m, axis) => PD.X0 + PD.BW * (m - axis) / DAY_MIN;
// Czyste funkcje (testowane): piksel → minuta doby, przyciąganie, limity uchwytu.
function barMinFromX(clientX, rect, ds) {
  const vb = (clientX - rect.left) * PD.W / (rect.width || PD.W);
  return ds + (vb - PD.X0) / PD.BW * DAY_MIN;
}
const snapMin = (m, step = PD.STEP) => Math.round(m / step) * step;
// Zakres uchwytu w minutach doby (oś = b.s): każda pora min. 1 h, godzina wpisu — dowolna w dobie.
function clampBound(id, m, b) {
  const lim = {
    'ds-l': [b.s, b.a - WIN_MIN],                         // lewa krawędź: tylko w prawo
    'ds-r': [b.e + WIN_MIN, b.s + DAY_MIN],               // prawa krawędź: tylko w lewo
    'win-afternoon': [b.s + WIN_MIN, b.e - WIN_MIN],
    'win-evening': [b.a + WIN_MIN, b.s + DAY_MIN - WIN_MIN],
  }[id] || [b.s, b.s + DAY_MIN - 1];
  return Math.min(lim[1], Math.max(lim[0], Math.round(m)));
}
function barModel() {
  const b = slotBounds();
  return { axis: b.s, s: b.s, a: b.a, e: b.e, drag: null,
    t: Object.fromEntries(SLOTS.map(sl => [sl.id, logMin(minutesOf(settings.times[sl.id]), b.s)])) };
}
const pdHandleMin = (M, id) => (id === 'ds-l' ? M.s : id === 'ds-r' ? M.s + DAY_MIN
  : id === 'win-afternoon' ? M.a : id === 'win-evening' ? M.e : M.t[id.slice(2)]);
function pdHandleLabel(id, m) {
  const t = showMin(m);
  if (id === 'ds-l' || id === 'ds-r') return tr('slots.h.dayStart', { time: t });
  if (id.startsWith('win-')) return tr('slots.h.from', { slot: SLOTS.find(x => x.id === id.slice(4)).label, time: t });
  return tr('slots.h.entry', { slot: SLOTS.find(x => x.id === id.slice(2)).label, time: t });
}
// Podpisy bez nachodzenia: najpierw przeciągany, potem w podanej kolejności; zbyt bliskie pomijamy.
function pdLabels(items, y, drag) {
  const kept = [];
  items.sort((p, q) => (q.id === drag) - (p.id === drag)).forEach(it => {
    if (kept.every(k => Math.abs(k.x - it.x) >= 30)) kept.push(it);
  });
  return kept.map(it => {
    const x = Math.min(PD.X0 + PD.BW - 13, Math.max(PD.X0 + 13, it.x));
    return `<text x="${x}" y="${y}" text-anchor="middle" font-size="10"${it.bold ? ' font-weight="700"' : ''} style="fill:var(--ink${it.bold ? '' : '-soft'})">${it.t}</text>`;
  }).join('');
}
function dayBarInner(M) {
  const axis = M.axis, BY = PD.BY, BH = PD.BH, x = m => pdX(m, axis);
  const win = { morning: [M.s, M.a], afternoon: [M.a, M.e], evening: [M.e, M.s + DAY_MIN] };
  let s = `<defs><clipPath id="pd-clip"><rect x="${PD.X0}" y="${BY}" width="${PD.BW}" height="${BH}" rx="8"/></clipPath></defs><g clip-path="url(#pd-clip)">`;
  // okna (z przesunięciem o ±24 h — w trakcie przeciągania „Rano od” fragment osi należy do sąsiedniej doby)
  SLOTS.forEach(sl => {
    let big = null;
    [-DAY_MIN, 0, DAY_MIN].forEach(k => {
      const f = Math.max(win[sl.id][0] + k, axis), t = Math.min(win[sl.id][1] + k, axis + DAY_MIN);
      if (t <= f) return;
      s += `<rect x="${x(f)}" y="${BY}" width="${x(t) - x(f)}" height="${BH}" style="fill:var(--c-${sl.id})"/>`;
      if (!big || t - f > big[1] - big[0]) big = [f, t];
    });
    if (big && x(big[1]) - x(big[0]) > 26) s += `<text x="${(x(big[0]) + x(big[1])) / 2}" y="${BY + 17}" text-anchor="middle" font-size="13">${sl.icon}</text>`;
  });
  s += '</g>';
  const now = x(logMin(nowMinutes(), axis));
  s += `<line x1="${now}" x2="${now}" y1="${BY - 4}" y2="${BY + BH + 4}" stroke-width="2" stroke-dasharray="3 2" style="stroke:var(--ink)"/>`;
  // uchwyty
  const handle = (id, inner) => `<g class="pd-h${M.drag === id ? ' on' : ''}" data-h="${id}" role="slider" tabindex="0"
    aria-label="${esc(pdHandleLabel(id, pdHandleMin(M, id)))}" aria-valuetext="${esc(pdHandleLabel(id, pdHandleMin(M, id)))}"
    aria-valuemin="0" aria-valuemax="1439" aria-valuenow="${((pdHandleMin(M, id) % DAY_MIN) + DAY_MIN) % DAY_MIN}">${inner}</g>`;
  // w trakcie przeciągania jednej krawędzi druga wypada poza oś — nie rysujemy jej
  const onAxis = m => m >= axis && m <= axis + DAY_MIN;
  ['ds-l', 'ds-r'].filter(id => onAxis(pdHandleMin(M, id))).forEach(id => {
    const xx = x(pdHandleMin(M, id));
    s += handle(id, `<line x1="${xx}" x2="${xx}" y1="${BY}" y2="${BY + BH + 6}" stroke-width="${M.drag === id ? 4 : 3}" stroke-linecap="round" style="stroke:var(--ink${M.drag === id ? '' : '-soft'})"/>`
      + `<circle cx="${xx}" cy="${BY}" r="${M.drag === id ? 6 : 5}" stroke-width="1.5" style="fill:var(--ink${M.drag === id ? '' : '-soft'});stroke:var(--card)"/>`);
  });
  ['win-afternoon', 'win-evening'].forEach(id => {
    const xx = x(pdHandleMin(M, id));
    s += `<line x1="${xx}" x2="${xx}" y1="${BY}" y2="${BY + BH}" stroke-width="2" style="stroke:var(--card)"/>`;
    s += handle(id, `<circle cx="${xx}" cy="${BY}" r="${M.drag === id ? 6 : 5}" stroke-width="1.5" style="fill:var(--ink${M.drag === id ? '' : '-soft'});stroke:var(--card)"/>`);
  });
  SLOTS.forEach(sl => {
    const id = `t-${sl.id}`, xx = x(M.t[sl.id]);
    s += handle(id, `<circle cx="${xx}" cy="${BY + BH + 8}" r="${M.drag === id ? 5.5 : 4}" style="fill:var(--ink)"/>`);
  });
  // podpisy: nad paskiem godziny „od”, pod paskiem godziny wpisu
  s += pdLabels([
    { id: 'win-afternoon', x: x(M.a), t: axisMin(M.a), bold: true },
    { id: 'win-evening', x: x(M.e), t: axisMin(M.e), bold: true },
    ...(onAxis(M.s) ? [{ id: 'ds-l', x: x(M.s), t: axisMin(M.s), bold: true }] : []),
    ...(onAxis(M.s + DAY_MIN) ? [{ id: 'ds-r', x: x(M.s + DAY_MIN), t: axisMin(M.s), bold: true }] : []),
  ], 11, M.drag);
  s += pdLabels(SLOTS.map(sl => ({ id: `t-${sl.id}`, x: x(M.t[sl.id]), t: axisMin(M.t[sl.id]) })), PD.BY + PD.BH + 25, M.drag);
  return s;
}
function dayBarSvg(M = barModel()) {
  return `<svg class="pd-bar" viewBox="0 0 ${PD.W} 72" aria-label="${tr('slots.bar', { time: showMin(M.axis) })}">${dayBarInner(M)}</svg>`;
}

function slotsCardHtml() {
  const b = slotBounds(), win = slotWindows();
  const startInput = { morning: b.s, afternoon: b.a, evening: b.e };
  const warns = SLOTS.filter(s => {
    const m = logMin(minutesOf(settings.times[s.id])), [f, t] = win[s.id];
    return m < f || m >= t;
  }).map(s => `<p class="warn">${tr('slots.warn', { slot: s.inText, time: fmtHM(settings.times[s.id]) })}</p>`);
  return `
    <div class="card" id="slots-card" data-sec="Pory dnia">
      <h3>${tr('slots.title')}</h3>
      ${dayBarSvg()}
      ${SLOTS.map(s => {
        const [f, t] = win[s.id];
        return `
        <div class="pd-row">
          <div class="pd-name">${s.icon} ${s.label}<small>${tr('slots.window', { from: showMin(f), to: fmtSlotMin(t) })}</small></div>
          <div class="pd-ins">
            <label class="pd-in"><small>${tr('slots.from')}</small>${s.id === 'morning'
              ? `<input type="time" data-day-start value="${clockMin(b.s)}" aria-label="${tr('slots.aria.dayStart')}">`
              : `<input type="time" data-win="${s.id}" value="${clockMin(startInput[s.id])}" aria-label="${tr('slots.aria.window', { slot: s.label })}">`}</label>
            <label class="pd-in"><small>${tr('slots.entry')}</small><input type="time" id="t-${s.id}" data-time="${s.id}" value="${settings.times[s.id]}" aria-label="${tr('slots.aria.entry', { slot: s.label })}"></label>
          </div>
        </div>`;
      }).join('')}
      ${warns.join('')}
      <p class="note">${tr(b.auto ? 'slots.auto' : 'slots.own')}${slotsUndo.length ? ` <button class="pd-link" data-act="slots-undo">${tr('slots.undo')}</button>` : ''}</p>
      <p class="note">${tr('slots.note')}</p>
      <p class="note">${b.s ? tr('slots.day.late', { time: showMin(b.s) }) : tr('slots.day.midnight', { a: fmtHM('04:00'), b: fmtHM('01:00') })}</p>
    </div>`;
}
function refreshSlotsCard() {
  const c = document.getElementById('slots-card');
  if (c) c.outerHTML = slotsCardHtml();
}

// Cofanie zmian pór: stos poprzednich wersji (godziny wpisu, okna, „Rano od”) — tylko w pamięci, do zamknięcia aplikacji.
const slotsUndo = [];
const slotsState = () => JSON.parse(JSON.stringify({ times: settings.times, windows: settings.windows ?? null, dayStart: settings.dayStart ?? null }));
function undoSlots() {
  const prev = slotsUndo.pop();
  if (!prev) return false;
  settings.times = prev.times;
  if (prev.windows) settings.windows = prev.windows; else delete settings.windows;
  if (prev.dayStart) settings.dayStart = prev.dayStart; else delete settings.dayStart;
  store(KEY_SETTINGS, settings); syncState();
  refreshSlotsCard();
  toast(tr('slots.toast.undo'));
  return true;
}
// Zapis godzin pór — wspólny dla pól godziny i paska doby (walidacja w jednym miejscu).
// prev = stan sprzed zmiany; trafia na stos „Cofnij zmianę”, jeśli coś się zmieniło.
function saveSlots(msg, prev) {
  if (prev && JSON.stringify(prev) !== JSON.stringify(slotsState())) slotsUndo.push(prev);
  store(KEY_SETTINGS, settings); syncState();
  refreshSlotsCard();
  toast(msg);
  return true;
}
function slotsReject() {
  toast(tr('slots.toast.short'));
  refreshSlotsCard();
  return false;
}
function setEntryTime(id, hhmm) {
  if (!isHHMM(hhmm) || !settings.times[id]) return false;
  const prev = slotsState();
  settings.times[id] = hhmm;
  return saveSlots(tr('slots.toast.entry'), prev);
}
function setWindowBound(id, hhmm) {
  if (!isHHMM(hhmm) || !['afternoon', 'evening'].includes(id)) return false;
  const b = slotBounds();
  // pierwsza zmiana przełącza okna na własne: druga granica przepisana z bieżącego okna
  const next = { afternoon: clockMin(b.a), evening: clockMin(b.e), [id]: hhmm };
  if (!validBounds(b.s, logMin(minutesOf(next.afternoon), b.s), logMin(minutesOf(next.evening), b.s))) return slotsReject();
  const prev = slotsState();
  settings.windows = next;
  return saveSlots(tr('slots.toast.window'), prev);
}
function setDayStart(hhmm) {
  if (!isHHMM(hhmm)) return false;
  const s = minutesOf(hhmm), b = slotBounds();
  // Własne okna zostają przy swoich godzinach — muszą się zmieścić w nowej dobie.
  if (!b.auto && !validBounds(s, logMin(minutesOf(settings.windows.afternoon), s), logMin(minutesOf(settings.windows.evening), s))) return slotsReject();
  const prev = slotsState();
  if (s) settings.dayStart = hhmm; else delete settings.dayStart;
  return saveSlots(tr('slots.toast.day'), prev);
}
// Zapis wartości uchwytu paska (minuta doby aplikacji).
function pdCommit(id, m) {
  const t = clockMin(m);
  if (id === 'ds-l' || id === 'ds-r') return setDayStart(t);
  if (id.startsWith('win-')) return setWindowBound(id.slice(4), t);
  return setEntryTime(id.slice(2), t);
}

/* ---------- pasek doby: przeciąganie i klawiatura ---------- */
let pdDrag = null;   // { id, svg, pointerId, M0, M, m0, moved }
function pdField(id) {
  if (id === 'ds-l' || id === 'ds-r') return document.querySelector('#slots-card [data-day-start]');
  if (id.startsWith('win-')) return document.querySelector(`#slots-card [data-win="${id.slice(4)}"]`);
  return document.getElementById(`t-${id.slice(2)}`);
}
function pdApply(M, id, m) {
  const N = { ...M, t: { ...M.t }, drag: id };
  if (id === 'ds-l') N.s = m;
  else if (id === 'ds-r') N.s = m - DAY_MIN;
  else if (id === 'win-afternoon') N.a = m;
  else if (id === 'win-evening') N.e = m;
  else N.t[id.slice(2)] = m;
  return N;
}
function pdShow(svg, M, id, m) {
  svg.innerHTML = dayBarInner(M);
  const f = pdField(id);
  if (f) f.value = clockMin(m);
}
// Uchwyt najbliżej punktu dotknięcia (w jednostkach viewBox), w promieniu PD.HIT.
function pdHit(M, vx, vy) {
  let best = null, bd = Infinity;
  for (const id of PD_HANDLES) {
    const hx = pdX(pdHandleMin(M, id), M.axis);
    const ds = id === 'ds-l' || id === 'ds-r';
    const hy = id.startsWith('t-') ? PD.BY + PD.BH + 8 : PD.BY;
    const dy = ds ? Math.max(0, Math.abs(vy - (PD.BY + PD.BH / 2)) - PD.BH / 2) : vy - hy;
    const d = Math.hypot(vx - hx, dy);
    if (d <= PD.HIT && d < bd) { best = id; bd = d; }
  }
  return best;
}
function pdEnd(commit) {
  const d = pdDrag;
  if (!d) return;
  pdDrag = null;
  try { d.svg.releasePointerCapture?.(d.pointerId); } catch { /* ignore */ }
  const m = pdHandleMin(d.M, d.id);
  if (commit && m !== d.m0) pdCommit(d.id, m);
  else pdShow(d.svg, d.M0, d.id, d.m0);
}
document.addEventListener('pointerdown', ev => {
  const svg = ev.target.closest?.('.pd-bar');
  if (!svg || pdDrag || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  const r = svg.getBoundingClientRect(), k = PD.W / (r.width || PD.W);
  const M0 = barModel();
  const id = pdHit(M0, (ev.clientX - r.left) * k, (ev.clientY - r.top) * k);
  if (!id) return;
  ev.preventDefault();
  try { svg.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
  pdDrag = { id, svg, pointerId: ev.pointerId, M0, M: { ...M0, drag: id }, m0: pdHandleMin(M0, id) };
  pdShow(svg, pdDrag.M, id, pdDrag.m0);
});
document.addEventListener('pointermove', ev => {
  const d = pdDrag;
  if (!d || ev.pointerId !== d.pointerId) return;
  ev.preventDefault();
  const m = clampBound(d.id, snapMin(barMinFromX(ev.clientX, d.svg.getBoundingClientRect(), d.M0.axis)), d.M0);
  if (m === pdHandleMin(d.M, d.id)) return;
  d.M = pdApply(d.M0, d.id, m);
  pdShow(d.svg, d.M, d.id, m);
});
document.addEventListener('pointerup', ev => { if (pdDrag && ev.pointerId === pdDrag.pointerId) pdEnd(true); });
document.addEventListener('pointercancel', ev => { if (pdDrag && ev.pointerId === pdDrag.pointerId) pdEnd(false); });
// Strzałki na uchwycie: krok przyciągania, zapis od razu; fokus wraca na ten sam uchwyt po przerysowaniu.
function pdKey(id, dir) {
  const M = barModel(), m0 = pdHandleMin(M, id);
  const m = clampBound(id, dir > 0 ? Math.floor(m0 / PD.STEP) * PD.STEP + PD.STEP : Math.ceil(m0 / PD.STEP) * PD.STEP - PD.STEP, M);
  if (m === m0) return;
  pdCommit(id, m);
  document.querySelector(`#slots-card .pd-h[data-h="${id}"]`)?.focus?.();
}

function renderSettings() {
  const notifSupported = 'Notification' in window && 'serviceWorker' in navigator;
  const total = Object.values(entries).reduce((n, e) => n + Object.keys(e).length, 0);
  const ec = energyCounts();
  const mc = medsCounts();
  $('#view-settings').innerHTML = `
    <header class="head"><span></span><div><div class="eyebrow">${tr('settings.app')}</div><h1>${tr('common.settings')}</h1></div><span></span></header>
    <p class="lead">${tr('settings.lead')}</p>

    <div class="set-top">
      <button class="btn soft tut-btn" data-act="tut-toggle" aria-controls="tut-card">${tr('settings.tut')}</button>
      <button class="btn soft tut-all" data-act="sec-all"></button>
      <button class="btn soft calm-btn" data-act="calm-toggle" aria-pressed="${settings.lowSensory ? 'true' : 'false'}">${tr('settings.calm')}</button>
    </div>

    <div class="card tut-card" id="tut-card" data-sec="Samouczek">
      <h3>${tr('settings.tut')}</h3>
      <button class="btn soft tut-uni" data-act="tut-start" aria-label="${tr('settings.tut.start')}"><img src="icons/unicorn.svg" alt="" width="51" height="51"></button>
      <p class="note" style="text-align:center">${tr('settings.tut.note')}</p>
    </div>

    ${langCardHtml()}

    ${slotsCardHtml()}

    ${medsSettingsHtml()}

    ${energySettingsHtml()}

    ${installPrompt ? `
    <div class="card" data-sec="Instalacja">
      <h3>${tr('settings.install')}</h3>
      <button class="btn primary block" data-act="install">${tr('settings.install.btn')}</button>
    </div>` : ''}

    <div class="card" data-sec="Dane">
      <h3>${tr('settings.data')}</h3>
      <p class="note" style="margin:0 0 12px">${tr('settings.data.sum', { list: [trn('count.ratings', total), trn('count.logs', ec.logs), trn('count.acts', ec.acts), trn('count.results', ec.surveys),
        ...(mc.meds ? [tr('count.meds', { n: mc.meds, logs: mc.logs })] : [])].join(', ') })}</p>
      <div class="stack">
        <button class="btn soft block" data-act="export">${tr('settings.data.export')}</button>
        <button class="btn soft block" data-act="import">${tr('settings.data.import')}</button>
        <button class="btn danger block" data-act="wipe">${tr('settings.data.wipe')}</button>
      </div>
      <input type="file" id="import-file" accept="application/json,.json" hidden>
      <p class="note">${tr('settings.data.note')}</p>
    </div>
    <div class="card" data-sec="Przypomnienia">
      <h3>${tr('settings.rem')}</h3>
      <div class="row">
        <label for="notify">${tr('settings.rem.notif')}<small>${tr(notifSupported ? 'settings.rem.hint' : 'settings.rem.none')}</small></label>
        <span class="switch"><input type="checkbox" id="notify" ${settings.notify ? 'checked' : ''} ${notifSupported ? '' : 'disabled'}><span></span></span>
      </div>
      <div class="stack" style="margin-top:8px">
        <button class="btn soft block" data-act="ics">📅 ${tr('settings.rem.ics')}</button>
      </div>
      <p class="note">${tr('settings.rem.note')}</p>
    </div>

    <div class="card about" data-sec="O aplikacji">
      <h3>${tr('settings.about')}</h3>
      <p>${tr('settings.about.1')}</p>
      <p>${tr('settings.about.2', { mail: '<a href="mailto:jacekbrzeski9+jakotako@gmail.com">jacekbrzeski9+jakotako@gmail.com</a>' })}</p>
      <p>${tr('settings.about.3')} 💗</p>
    </div>
    <p class="footer">${tr('settings.footer')}</p>
  `;
  settingsCollapsible();
}

const langOptions = () => localesReady().map(id => `<option value="${id}" ${id === REGION ? 'selected' : ''}>${esc(LOCALES[id].label)}</option>`).join('');
function langCardHtml() {
  return `
    <div class="card" data-sec="Język">
      <h3>${tr('settings.lang.title')}</h3>
      <div class="row">
        <label for="lang">${tr('settings.lang.label')}<small>${esc(LOCALE.hint)}</small></label>
        <select id="lang" class="sel narrow">${langOptions()}</select>
      </div>
    </div>`;
}

// Zmiana języka zapisuje tylko settings.lang. Nieznana wartość jest ignorowana.
function setLang(id) {
  if (!localesReady().includes(id)) return false;
  const wasCurrent = dkey(ui.week) === dkey(startOfWeek(today0()));
  settings.lang = id;
  store(KEY_SETTINGS, settings);
  setLocale(id);
  // oglądany tydzień zaczyna się od pierwszego dnia tygodnia w nowym regionie
  ui.week = startOfWeek(wasCurrent ? today0() : ui.week);
  ui.selWeek = null; mui.sel.week = null;
  applyStatic();
  rerender();
  syncState();   // teksty powiadomień dla sw.js
  return true;
}

// Każda karta Ustawień z nagłówkiem dostaje przycisk zwijania po prawej.
// Stan zwinięcia zapamiętuje settings.collapsed. Samouczek się nie zapamiętuje:
// przy każdym otwarciu Ustawień jest zwinięty, otwiera go tylko przycisk „Samouczek”.
// Id sekcji = data-sec w szablonie: stały polski tytuł (takie wartości są już zapisane u użytkowników),
// niezależny od języka i od tego, co widać w nagłówku.
const SEC_TUT = 'Samouczek';
const secTogLabel = (card, shut) => tr(shut ? 'common.sec.open' : 'common.sec.close',
  { name: card.querySelector('h3').textContent.replace(/[^\p{L}\p{N} ]/gu, '').trim() });

function secClosed(id) {
  return id === SEC_TUT ? true : (settings.collapsed || []).includes(id);
}

function secSet(card, shut) {
  const id = card.dataset.sec;
  card.classList.toggle('sec-closed', shut);
  const b = card.querySelector('.sec-tog');
  b.textContent = shut ? '⌄' : '⌃';
  b.setAttribute('aria-expanded', String(!shut));
  b.setAttribute('aria-label', secTogLabel(card, shut));
  if (id === SEC_TUT) { tutBtnSync(); return; }
  const list = (settings.collapsed || []).filter(x => x !== id);
  if (shut) list.push(id);
  settings.collapsed = list;
}

// Przycisk „Zwiń/Rozwiń wszystkie” (pod Samouczkiem, zawsze widoczny): „Rozwiń”, gdy wszystkie sekcje są zwinięte.
function secAllLabel() {
  const b = $('#view-settings .tut-all');
  if (!b) return;
  const secs = [...document.querySelectorAll('#view-settings > .card.sec')].filter(c => c.dataset.sec !== SEC_TUT);
  const allShut = secs.length > 0 && secs.every(c => c.classList.contains('sec-closed'));
  b.dataset.mode = allShut ? 'open' : 'close';
  b.textContent = allShut ? `⌄ ${tr('settings.openAll')}` : `⌃ ${tr('settings.closeAll')}`;
}

// Przycisk „Samouczek” na górze pokazuje/ukrywa kartę Samouczka (jej nagłówek jest ukryty).
function tutBtnSync() {
  const b = $('#view-settings .tut-btn'), c = $('#tut-card');
  if (!b || !c) return;
  const open = !c.classList.contains('sec-closed');
  b.setAttribute('aria-expanded', String(open));
  b.classList.toggle('on', open);
}

function settingsCollapsible() {
  document.querySelectorAll('#view-settings > .card').forEach(card => {
    const h = card.querySelector(':scope > h3');
    if (!h) return;
    const id = card.dataset.sec;
    const head = document.createElement('div');
    head.className = 'sec-head';
    h.replaceWith(head);
    head.append(h);
    h.dataset.act = 'sec-toggle';   // dotknięcie tytułu też zwija/rozwija (przycisk ⌃/⌄ zostaje dla klawiatury i czytników)
    head.insertAdjacentHTML('beforeend', `<button class="sec-tog" data-act="sec-toggle"></button>`);
    card.classList.add('sec');
    const shut = secClosed(id);
    card.classList.toggle('sec-closed', shut);
    const b = head.lastElementChild;
    b.textContent = shut ? '⌄' : '⌃';
    b.setAttribute('aria-expanded', String(!shut));
    b.setAttribute('aria-label', secTogLabel(card, shut));
  });
  tutBtnSync();
  secAllLabel();
}

/* =========================================================
   Nawigacja i zdarzenia
   ========================================================= */
const renderers = { today: renderToday, energy: renderEnergy, week: renderWeek, month: renderMonth, settings: renderSettings,
  meds: renderMeds };



// Samo przełączenie widoku (bez historii). Z reszty kodu używaj show()/go().
function showView(view) {
  ui.view = view;
  document.querySelectorAll('.view').forEach(v => { v.hidden = v.dataset.view !== view; });
  const tabFor = view === 'meds' ? 'settings' : view;   // Leki → Ustawienia
  document.querySelectorAll('.tab').forEach(t => {
    if (t.dataset.tab === tabFor) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
  renderers[view]();
  window.scrollTo({ top: 0 });
}
const rerender = () => renderers[ui.view]();

/* ---------- Historia przeglądarki: „wstecz” / „dalej” (model androidowy) ----------
   Wpis bazowy (d = 0) to „Dziś”. Nad nim leżą wpisy z nav.stack (rodzaj = k):
     'view'  — karta inna niż Dziś (zmiana karty PODMIENIA ten wpis, więc „wstecz” zawsze wraca do Dziś),
     'sub'   — podwidok nad kartą (Leki nad Ustawieniami),
     'rate'  — formularz oceny na Dziś (szkic suwaków albo ręcznie rozwinięta karta),
     'act'   — edycja/dodawanie czynności (Energia),
     'sheet' — arkusz (#sheet), 'tut' — samouczek.
   Zasady: najpierw zmieniamy UI, potem historię. Obsługa popstate tylko doprowadza UI do stanu wpisu
   i nigdy nie robi pushState (wyjątek: „Wróć do oceny” w okienku — to kliknięcie użytkownika). */
const NAV_HASH = { energy: 'energy', week: 'week', month: 'month', settings: 'settings',
  meds: 'meds' };                // widoki, które można otworzyć z adresu
const NAV_SUB = { meds: 'settings' };
const NAV_LAYERS = ['rate', 'act', 'sheet', 'tut'];
const nav = { stack: [], pending: 0, queue: [], ask: null };

function navUrl(v) {
  const h = NAV_HASH[v];
  return h ? `#/${h}` : location.pathname + location.search;
}
function navViewFromHash() {
  const h = location.hash.replace(/^#\/?/, '');
  return Object.keys(NAV_HASH).find(v => NAV_HASH[v] === h) || 'today';
}
const navState = () => ({ nav: 1, d: nav.stack.length, k: nav.stack[nav.stack.length - 1] || 'base', v: ui.view });
function navReplace() { if (!nav.pending) history.replaceState(navState(), '', navUrl(ui.view)); }
function navPush(k) {
  if (nav.pending) { nav.queue.push(k); return; }     // trwa history.go() — dopiszemy po popstate
  nav.stack.push(k);
  history.pushState(navState(), '', navUrl(ui.view));
}
function navGo(n) { if (n > 0) { nav.pending++; history.go(-n); } else navReplace(); }

// Czy formularz oceny ma coś „otwartego” (szkic albo ręcznie rozwinięta karta)
const rateActive = () => Object.keys(ui.drafts).length > 0 || Object.keys(ui.open).length > 0;
// Czy szkic różni się od zapisanej oceny (wtedy „wstecz” pyta)
function unsavedRating() {
  return Object.entries(ui.drafts).some(([dk, val]) => {
    const [key, slot, e] = dk.split('|');
    const saved = getEntry(key, slot);
    return val !== (e ? saved?.e : saved?.v);
  });
}

// Docelowy stos wpisów dla widoku (warstwy „w pamięci” — szkic oceny, edycja czynności — wracają razem z widokiem)
function navTarget(v) {
  const t = v === 'today' ? [] : NAV_SUB[v] ? ['view', 'sub'] : ['view'];
  if (v === 'today' && rateActive()) t.push('rate');
  if (v === 'energy' && typeof eui !== 'undefined' && eui.editAct != null) t.push('act');
  return t;
}

// Dopasowuje historię do stosu t: zdejmuje nadmiarowe wpisy, jeden wpis podmienia zamiast zdjąć-i-dodać.
function navReconcile(t) {
  const s = nav.stack;
  let p = 0;
  while (p < s.length && p < t.length && s[p] === t[p]) p++;
  let pops = s.length - p;
  if (pops && p < t.length) { pops--; p++; }
  nav.stack = t.slice(0, p);
  const rest = t.slice(p);
  if (pops) { nav.queue.push(...rest); navGo(pops); }
  else { navReplace(); rest.forEach(navPush); }
}

// Zamyka UI warstwy bez ruszania historii (wpis jest już zdjęty z nav.stack)
function navCloseUI(k) {
  if (k === 'sheet') {
    if (!$('#sheet').hidden) closeSheet();
    if (typeof mui !== 'undefined') { mui.form = null; mui.pack = null; mui.es = null; }
  } else if (k === 'act') {
    if (eui.editAct != null) { eui.editAct = null; if (ui.view === 'energy') rerender(); }
  } else if (k === 'rate') {
    ui.drafts = {}; ui.open = {};
    if (ui.view === 'today') renderToday();
  } else if (k === 'tut') {
    if (!$('#tut').hidden) tutClose();
  } else if (k === 'sub') {
    showView(NAV_SUB[ui.view] || 'today');
  } else if (k === 'view') {
    showView('today');
  }
}

// Przejście do widoku z zapisem w historii.
function go(view) {
  if (!renderers[view]) view = 'today';
  // arkusz i samouczek nie przechodzą między kartami
  for (const k of ['tut', 'sheet']) if (nav.stack.includes(k) || nav.queue.includes(k)) {
    nav.stack = nav.stack.filter(x => x !== k); nav.queue = nav.queue.filter(x => x !== k);
    navCloseUI(k);
  }
  // podwidok tylko nad swoją kartą-rodzicem; w innym wypadku zwykła podmiana karty
  const from = ui.view;
  const keepSub = from === NAV_SUB[view] || (from === view && nav.stack[1] === 'sub');
  showView(view);
  const t = navTarget(view);
  if (NAV_SUB[view] && !keepSub) t.splice(1, 1);
  navReconcile(t);
}
function show(view) { go(view); }

// Warstwa otwarta przez kliknięcie → nowy wpis; zamknięta z UI (×, Zapisz) → zdejmujemy jej wpis.
function navLayerOpen(k) {
  if (!nav.stack.includes(k) && !nav.queue.includes(k)) navPush(k);
}
function navLayerClosed(k) {
  if (nav.queue.includes(k)) { nav.queue = nav.queue.filter(x => x !== k); return; }
  const i = nav.stack.lastIndexOf(k);
  if (i < 0) return;
  const above = nav.stack.slice(i + 1);
  const n = nav.stack.length - i;
  nav.stack.length = i;
  above.reverse().forEach(navCloseUI);
  navGo(n);
}
// Wywoływane po każdej zmianie szkicu / rozwinięcia kart na Dziś
function navRateSync() {
  const on = ui.view === 'today' && rateActive();
  if (on) navLayerOpen('rate'); else navLayerClosed('rate');
}

// Okienko: „wstecz” przy niezapisanej ocenie
function navAskOpen(d) {
  nav.ask = { d };
  const el = $('#ask');
  el.innerHTML = `
    <div class="sheet-in ask-in">
      <h2 id="ask-t">${tr('ask.title')}</h2>
      <p class="note" id="ask-d">${tr('ask.text')}</p>
      <div class="stack">
        <button class="btn primary block" data-act="ask-stay">${tr('ask.stay')}</button>
        <button class="btn soft block" data-act="ask-drop">${tr('ask.drop')}</button>
      </div>
    </div>`;
  el.hidden = false;
  document.body.classList.add('locked');
  $('[data-act="ask-stay"]', el).focus({ preventScroll: true });
}
function navAskHide() {
  const el = $('#ask');
  el.hidden = true; el.innerHTML = '';
  if ($('#sheet').hidden) document.body.classList.remove('locked');
  const a = nav.ask; nav.ask = null;
  return a;
}
function navAskStay() {
  const a = navAskHide();
  if (!a) return;
  // historia jest o poziom niżej niż UI — odtwarzamy brakujące wpisy (to kliknięcie, więc pushState jest bezpieczny)
  const missing = nav.stack.slice(a.d);
  nav.stack.length = a.d;
  missing.forEach(navPush);
}
function navAskDrop() {
  const a = navAskHide();
  if (!a) return;
  while (nav.stack.length > a.d) navCloseUI(nav.stack.pop());
  navReplace();
}

window.addEventListener('popstate', ev => {
  const s = ev.state;
  if (nav.pending) nav.pending--;
  if (nav.ask) navAskHide();                       // kolejne „wstecz”/„dalej” przy otwartym okienku
  if (!s || !s.nav) {                              // ręcznie wpisany adres / obcy wpis — traktujemy jako nową bazę
    while (nav.stack.length) navCloseUI(nav.stack.pop());
    nav.queue = [];
    showView(navViewFromHash());
    history.replaceState(navState(), '', navUrl(ui.view));
    return;
  }
  const d = s.d;
  // „wstecz”: zdejmujemy warstwy/widoki powyżej wpisu, na który wróciliśmy
  while (nav.stack.length > d) {
    const k = nav.stack[nav.stack.length - 1];
    if (k === 'rate' && ui.view === 'today' && unsavedRating()) { navAskOpen(d); return; }
    nav.stack.pop();
    navCloseUI(k);
  }
  // „dalej”: odtwarzamy tylko to, co da się odtworzyć (karta, podwidok, otwarty formularz oceny)
  if (d > nav.stack.length) {
    const ok = d === nav.stack.length + 1 && (
      ((s.k === 'view' || s.k === 'sub') && renderers[s.v]) ||
      (s.k === 'rate' && ui.view === 'today' && rateActive()));
    if (!ok) { navGo(d - nav.stack.length); return; }   // arkusza ani edycji nie odtworzymy — cofamy się
    if (s.k !== 'rate') {
      showView(s.v);
    }
    nav.stack.push(s.k);
  }
  navReplace();
  if (nav.queue.length && !nav.pending) { const q = nav.queue; nav.queue = []; q.forEach(navPush); }
});

// Start: wpis bazowy „Dziś” + ewentualnie widok z adresu (#/…). Po odświeżeniu (history.state) bez nowych wpisów.
function navInit() {
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const s = history.state;
  const t = navTarget(ui.view);
  if (s && s.nav && s.d > 0) {
    // odświeżenie strony nad bazą: dopasowujemy głębokość do widoku
    nav.stack = t.slice(0, s.d);
    if (s.d > t.length) { nav.queue = []; navGo(s.d - t.length); }
    else { navReplace(); t.slice(s.d).forEach(navPush); }
  } else {
    const v = ui.view;
    ui.view = 'today';
    history.replaceState(navState(), '', navUrl('today'));   // baza zawsze jako Dziś
    ui.view = v;
    t.forEach(navPush);
  }
}

// Kliknięcie powiadomienia, gdy aplikacja jest otwarta: sw.js prosi o przejście do Dziś
navigator.serviceWorker?.addEventListener('message', ev => {
  if (ev.data?.type !== 'nav') return;
  // nie przerywamy otwartego arkusza, edycji czynności ani samouczka
  if (['sheet', 'act', 'tut'].some(k => nav.stack.includes(k))) return;
  if (ev.data.view === 'today') ui.day = today0();
  go(ev.data.view || 'today');
});

document.addEventListener('click', async ev => {
  if (nav.ask) {                                   // okienko „Ocena nie jest zapisana”
    const a = ev.target.closest('[data-act]')?.dataset.act;
    if (a === 'ask-drop') navAskDrop();
    else if (a === 'ask-stay' || ev.target.id === 'ask') navAskStay();
    return;
  }
  const tab = ev.target.closest('.tab');
  if (tab) {
    show(tab.dataset.tab);
    return;
  }

  const el = ev.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const card = el.closest('.slot');

  switch (act) {
    case 'sec-toggle': {
      const box = el.closest('.card');
      secSet(box, !box.classList.contains('sec-closed'));
      store(KEY_SETTINGS, settings);
      secAllLabel();
      break;
    }
    case 'tut-toggle': {
      const c = $('#tut-card');
      secSet(c, !c.classList.contains('sec-closed'));
      store(KEY_SETTINGS, settings);
      secAllLabel();
      break;
    }
    case 'calm-toggle': {
      settings.lowSensory = !settings.lowSensory;
      store(KEY_SETTINGS, settings);
      applyCalm();
      el.setAttribute('aria-pressed', String(settings.lowSensory));
      toast(tr(settings.lowSensory ? 'settings.calm.on' : 'settings.calm.off'));
      break;
    }
    case 'sec-all': {
      const open = el.dataset.mode === 'open';
      // „Rozwiń wszystkie” nie otwiera Samouczka (ma własny przycisk); „Zwiń wszystkie” zamyka też jego.
      document.querySelectorAll('#view-settings > .card.sec').forEach(c => { if (!(open && c.dataset.sec === SEC_TUT)) secSet(c, !open); });
      store(KEY_SETTINGS, settings);
      secAllLabel();
      break;
    }
    case 'day-prev': ui.day = addDays(ui.day, -1); rerender(); break;   // Dziś albo Energia (wspólny dzień)
    case 'day-next': if (ui.day < today0()) { ui.day = addDays(ui.day, 1); rerender(); } break;
    case 'day-today': ui.day = today0(); rerender(); window.scrollTo({ top: 0 }); break;
    case 'week-prev': ui.week = addDays(ui.week, -7); ui.selWeek = null; renderWeek(); break;
    case 'week-next': ui.week = addDays(ui.week, 7); ui.selWeek = null; renderWeek(); break;
    case 'month-prev': ui.month = new Date(ui.month.getFullYear(), ui.month.getMonth() - 1, 1); ui.selMonth = null; renderMonth(); break;
    case 'month-next': ui.month = new Date(ui.month.getFullYear(), ui.month.getMonth() + 1, 1); ui.selMonth = null; renderMonth(); break;
    case 'pick-week': ui.selWeek = el.dataset.day; renderWeek(); break;
    case 'pick-month': ui.selMonth = el.dataset.day; renderMonth(); break;

    case 'save': {
      const { key, slot } = card.dataset;
      const dk = `${key}|${slot}`;
      const e = getEntry(key, slot);
      const dm = ui.drafts[dk], de = ui.drafts[`${dk}|e`];
      if (dm == null && de == null && !e) {
        // Nic nie ruszone: pierwsze „Zapisz” tylko aktywuje (różowi) obie wartości domyślne, nie zapisuje.
        ui.drafts[dk] = Number($('input[data-kind="mood"]', card).value);
        ui.drafts[`${dk}|e`] = Number($('input[data-kind="energy"]', card).value);
        renderToday();
        navRateSync();
        break;
      }
      // Zapisujemy tylko kategorie ustawione przez użytkownika (szkic) albo już zapisane wcześniej.
      const v = dm ?? e?.v ?? null;
      const en = de ?? e?.e ?? null;
      setEntry(key, slot, v, en);
      delete ui.drafts[dk];
      delete ui.drafts[`${dk}|e`];
      renderToday();
      navRateSync();
      // Potwierdzenie: nastrój (emoji) i energia (bateria jak w karcie pory) — to, co zostało zapisane.
      const pora = SLOTS.find(s => s.id === slot).inText;
      const m = v != null ? { emo: mood(v)[0], txt: `${v}/10` } : null;
      const txtE = en != null ? tr('today.toast.energy', { n: en }) : '';
      const lead = m ? m.emo : '🔋';
      const parts = [m?.txt, txtE].filter(Boolean);
      const htmlE = en != null ? `<span class="toast-en">${energyIcon(en)} ${en}/10</span>` : '';
      toast(`${lead} ${tr('today.toast.saved', { slot: pora, what: parts.join(' · ') })}`,
        `${m ? `${m.emo} ` : ''}${tr('today.toast.saved', { slot: esc(pora), what: [m?.txt, htmlE].filter(Boolean).join(' · ') })}`);
      break;
    }
    case 'del': {
      const { key, slot } = card.dataset;
      if (confirm(tr('today.confirmDel'))) {
        delEntry(key, slot);
        delete ui.drafts[`${key}|${slot}`];
        delete ui.drafts[`${key}|${slot}|e`];
        renderToday();
        navRateSync();
      }
      break;
    }

    case 'slot-open': ui.open[`${el.dataset.key}|${el.dataset.slot}`] = true; renderToday(); navRateSync(); break;
    case 'slot-dot': {   // kropka na osi: rozwiń / zwiń kartę pory
      const k = `${el.dataset.key}|${el.dataset.slot}`;
      if (ui.open[k]) delete ui.open[k]; else ui.open[k] = true;
      renderToday(); navRateSync(); break;
    }
    case 'now-time': nowTipToggle(el); break;
    case 'slot-close': delete ui.open[`${card.dataset.key}|${card.dataset.slot}`]; renderToday(); navRateSync(); break;
    case 'slots-undo': undoSlots(); break;
    case 'compliment': showCompliment(); break;
    case 'compl-close': hideCompliment(); break;
    case 'ics': downloadIcs(); break;
    case 'install':
      if (installPrompt) { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; renderSettings(); }
      break;
    case 'export': exportData(); break;
    case 'import': $('#import-file').click(); break;
    case 'wipe':
      if (confirm(tr('settings.data.confirm'))) {
        entries = {}; store(KEY_ENTRIES, entries); energyWipe(); syncState(); renderSettings(); toast(tr('settings.data.wiped'));
      }
      break;
    default:
      if (!tutClick(act, el) && !medsClick(act, el)) energyClick(act, el);
  }
});

document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && pdDrag) { ev.preventDefault(); pdEnd(false); return; }
  if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && ev.target.closest?.('.pd-h')) {
    ev.preventDefault(); pdKey(ev.target.closest('.pd-h').dataset.h, ev.key === 'ArrowRight' ? 1 : -1); return;
  }
  if (ev.key === 'Escape' && nav.ask) { ev.preventDefault(); navAskStay(); return; }
});

document.addEventListener('input', ev => {
  if (ev.target.matches('.slot input[type=range]')) { onSlider(ev.target); navRateSync(); }
  else if (ev.target.id === 'af-def') { /* bez akcji — wartość czytana przy zapisie */ }
});

document.addEventListener('change', async ev => {
  const t = ev.target;
  if (t.matches('[data-time]')) {
    if (t.value) setEntryTime(t.dataset.time, t.value);
  } else if (t.matches('[data-day-start]')) {
    if (isHHMM(t.value)) setDayStart(t.value);
  } else if (t.matches('[data-win]')) {
    if (t.value) setWindowBound(t.dataset.win, t.value);
  } else if (t.id === 'lang') {
    setLang(t.value);
  } else if (t.id === 'notify') {
    const ok = await setNotifications(t.checked);
    if (!ok) t.checked = false;
  } else if (t.id === 'import-file' && t.files[0]) {
    importData(t.files[0]);
    t.value = '';
  } else if (!medsChange(t)) {
    energyChange(t);
  }
});

/* ---------- komplementy (listy w compliments.js) ---------- */
// Losowanie dwuetapowe:
//   1. wybór źródła: komplementy ogólne albo czynność zapisana dziś. Gdy są dziś czynności
//      z komplementami, ogólne dostają stały udział (generalShare), a reszta dzieli się między
//      czynności według wag (waga maleje z czasem od zapisu; przy wypłatach rośnie z wartością),
//   2. równomierny wybór komplementu w źródle, z pominięciem 5 ostatnio pokazanych.
const COMPL = {
  recent: 5,              // ile ostatnich komplementów się nie powtarza
  general: 1,             // waga komplementów ogólnych, gdy nie ma dziś czynności z komplementami
  generalShare: 0.45,     // udział komplementów ogólnych, gdy są czynności (0,45 → 45% ogólne, 55% tematyczne)
  act: 4,                 // waga świeżo zapisanej czynności
  halfLife: 3 * 3600e3,   // co 3 h waga czynności spada o połowę
  wdRef: 25,              // wypłata o tej wartości ma mnożnik ×1
  wdMin: 0.4, wdMax: 3,   // zakres mnożnika wypłaty (10 → ×0,4, 80 → ×3)
  winkChance: 1 / 3,      // szansa, że jednorożiec w dymku mrugnie
};
const fallbackCompl = () => [['💗', tr('compl.fallback')]];
const validCompl = list => (Array.isArray(list) ? list.filter(c => Array.isArray(c) && typeof c[1] === 'string' && c[1]) : []);

// Listy w wybranym języku: compliments.js (polski), compliments.en.js (angielski).
// Brak pliku albo listy → {} / null (wtedy zapasowy komplement).
function complLists() {
  const en = LOCALE.lang === 'en' && typeof COMPLIMENTS_EN === 'object' && COMPLIMENTS_EN;
  if (en) {
    const us = (REGION === 'en-US' && en.us) || {};
    const loc = list => (Array.isArray(list) ? list.map(c => (Array.isArray(c) ? [c[0], us[c[1]] ?? c[1]] : c)) : list);
    const all = o => Object.fromEntries(Object.entries(o || {}).map(([k, l]) => [k, loc(l)]));
    return { general: loc(en.general), byTpl: all(en.byActivity), byCat: all(en.byCategory) };
  }
  const obj = x => (typeof x === 'object' && x ? x : {});
  return {
    general: typeof COMPLIMENTS !== 'undefined' ? COMPLIMENTS : null,
    byTpl: obj(typeof COMPLIMENTS_BY_ACTIVITY !== 'undefined' ? COMPLIMENTS_BY_ACTIVITY : null),
    byCat: obj(typeof COMPLIMENTS_BY_CATEGORY !== 'undefined' ? COMPLIMENTS_BY_CATEGORY : null),
  };
}

function recentCompliments() {
  const r = load(KEY_COMPL2, {})?.recent;
  return Array.isArray(r) ? r.filter(x => typeof x === 'string') : [];
}

// Źródła z dzisiejszych czynności: komplementy do szablonu, a gdy ich brak — do typu i kategorii.
// Kilka wpisów tego samego źródła liczy się raz, z największą wagą.
function complimentSources(now) {
  const { byTpl, byCat } = complLists();
  const groups = new Map();
  for (const x of todayActivities()) {
    let key = null, list = [];
    if (x.tpl) { list = validCompl(byTpl[x.tpl]); key = `tpl:${x.tpl}`; }
    if (!list.length && x.cat) { list = validCompl(byCat[`${x.kind}.${x.cat}`]); key = `cat:${x.kind}.${x.cat}`; }
    if (!list.length) continue;
    let w = COMPL.act * 0.5 ** (Math.max(0, now - x.t) / COMPL.halfLife);
    if (x.kind === 'w') w *= Math.max(COMPL.wdMin, Math.min(COMPL.wdMax, (Number(x.v) || COMPL.wdRef) / COMPL.wdRef));
    const g = groups.get(key);
    if (!g || w > g.w) groups.set(key, { key, w, list });
  }
  return [...groups.values()];
}

function pickCompliment(now = Date.now(), rnd = Math.random) {
  const general = validCompl(complLists().general);
  const sources = [{ key: 'ogolne', w: COMPL.general, list: general.length ? general : fallbackCompl() }, ...complimentSources(now)];
  const recent = recentCompliments();
  const pool = sources
    .map(s => ({ ...s, list: s.list.filter(c => !recent.includes(c[1])) }))
    .filter(s => s.list.length && s.w > 0);
  const gen = pool.find(s => s.key === 'ogolne');
  const themed = pool.reduce((sum, s) => sum + (s === gen ? 0 : s.w), 0);
  if (gen && themed > 0) gen.w = themed * COMPL.generalShare / (1 - COMPL.generalShare);
  let c;
  if (pool.length) {
    let r = rnd() * pool.reduce((sum, s) => sum + s.w, 0);
    const src = pool.find(s => (r -= s.w) < 0) || pool[pool.length - 1];
    c = src.list[Math.floor(rnd() * src.list.length)];
  } else {
    // wszystko było niedawno (bardzo krótkie listy) — najdawniej pokazany
    const all = sources.flatMap(s => s.list);
    c = all.reduce((best, x) => (recent.indexOf(x[1]) > recent.indexOf(best[1]) ? x : best));
  }
  store(KEY_COMPL2, { recent: [c[1], ...recent.filter(x => x !== c[1])].slice(0, COMPL.recent) });
  return c;
}

// Jednorożec w dymku wstawiany inline (nie <img>), żeby losowo wyłączać mrugnięcie klasą .no-wink.
let UNI_SVG = null;
fetch('icons/unicorn.svg').then(r => (r.ok ? r.text() : null)).then(t => { UNI_SVG = t; }).catch(() => {});
function uniMarkup() {
  if (!UNI_SVG) return '<img class="c-uni" src="icons/unicorn.svg" alt="" width="120" height="120">';
  return `<span class="c-uni${Math.random() < COMPL.winkChance ? '' : ' no-wink'}" aria-hidden="true">${UNI_SVG}</span>`;
}

let complTimer;
function showCompliment() {
  const [emo, txt] = pickCompliment();
  const el = $('#compliment');
  el.innerHTML = `<div class="c-bubble"><span class="c-emo" aria-hidden="true">${esc(emo)}</span><p>${esc(txt)}</p>
    <button class="x" data-act="compl-close" aria-label="${tr('compl.close')}">×</button><i class="c-bar" aria-hidden="true"></i></div>
    <i class="c-tail" aria-hidden="true"></i>${uniMarkup()}`;
  el.hidden = false;
  clearTimeout(complTimer);
  complTimer = setTimeout(hideCompliment, 9000);  // = długość animacji .c-bar (styles.css)
}
function hideCompliment() {
  clearTimeout(complTimer);
  const el = $('#compliment');
  el.hidden = true;
  el.innerHTML = '';
}

/* ---------- eksport / import ---------- */
function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportData() {
  const payload = { app: 'jakotako', version: 2, exportedAt: new Date().toISOString(), settings, entries, ...energyExport() };
  download(`jakotako-${dkey(new Date())}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

async function importData(file) {
  try {
    const data = JSON.parse(await file.text());
    const inc = data.entries;
    if (!inc || typeof inc !== 'object') throw new Error('format');
    let n = 0;
    for (const [k, day] of Object.entries(inc)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || typeof day !== 'object') continue;
      for (const s of SLOTS) {
        const e = day[s.id];
        if (!e) continue;
        const okV = Number.isInteger(e.v) && e.v >= 1 && e.v <= 10;
        const okE = Number.isInteger(e.e) && e.e >= 1 && e.e <= 10;
        if (okV || okE) {   // wpis może mieć sam nastrój, samą energię albo oba
          const rec = { t: Number(e.t) || Date.now() };
          if (okV) rec.v = e.v;
          if (okE) rec.e = e.e;
          (entries[k] ||= {})[s.id] = rec; n++;
        }
      }
    }
    store(KEY_ENTRIES, entries);
    const en = energyImport(data);   // pliki bez tych pól (najstarszy format kopii) — wtedy nic się nie dzieje
    syncState(); renderSettings();
    toast(tr('import.done', { list: [trn('count.ratingsShort', n),
      ...(en.logs || en.acts ? [trn('count.logs', en.logs), trn('count.acts', en.acts)] : []),
      ...(en.surveys ? [trn('count.surveys', en.surveys)] : []),
      ...(en.meds || en.medlogs ? [tr('count.meds', { n: en.meds, logs: en.medlogs })] : [])].join(', ') }));
  } catch {
    toast(tr('import.bad'));
  }
}

/* ---------- przypomnienia w kalendarzu (.ics) ---------- */
const icsText = s => s.replace(/[\\;,]/g, '\\$&');   // znaki specjalne w polach tekstowych iCalendar
function downloadIcs() {
  const d = dkey(new Date()).replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const url = location.origin + location.pathname;
  const events = SLOTS.map(s => {
    const [h, m] = settings.times[s.id].split(':');
    return [
      'BEGIN:VEVENT',
      `UID:jakotako-${s.id}-${d}@jakotako`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${d}T${h}${m}00`,
      'DURATION:PT5M',
      'RRULE:FREQ=DAILY',
      `SUMMARY:JakoTako – ${s.label}`,
      `DESCRIPTION:${icsText(tr('ics.desc', { url }))}`,
      `URL:${url}`,
      'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(tr('ics.alarm'))}`, 'TRIGGER:PT0M', 'END:VALARM',
      'END:VEVENT',
    ].join('\r\n');
  });
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//JakoTako//${LOCALE.lang.toUpperCase()}`, 'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR'].join('\r\n');
  download(`${tr('ics.file')}.ics`, ics, 'text/calendar');
}

/* ---------- powiadomienia ---------- */
async function setNotifications(on) {
  if (on) {
    if (!('Notification' in window)) { toast(tr('notif.unsupported')); return false; }
    const p = await Notification.requestPermission();
    if (p !== 'granted') { toast(tr('notif.denied')); return false; }
    try {
      const reg = await navigator.serviceWorker.ready;
      if ('periodicSync' in reg) {
        const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
        if (st.state === 'granted') await reg.periodicSync.register('jt-mood-reminder', { minInterval: 60 * 60 * 1000 });
      }
    } catch { /* best effort */ }
    toast(tr('notif.on'));
  } else {
    try { const reg = await navigator.serviceWorker.ready; await reg.periodicSync?.unregister('jt-mood-reminder'); } catch { /* ignore */ }
  }
  settings.notify = on;
  store(KEY_SETTINGS, settings);
  syncState();
  return true;
}

// Stan dla service workera (SW nie ma dostępu do localStorage)
async function syncState() {
  if (!('caches' in window)) return;
  const k = todayK();
  // dołącz znaczniki wysłanych przez SW powiadomień, by nie dublować przypomnień
  try {
    const prev = await (await caches.open(STATE_CACHE)).match('./__state');
    if (prev) {
      const n = load(KEY_NOTIFIED, {});
      for (const t of Object.keys((await prev.json()).notified || {})) if (t.startsWith(k)) n[t] = true;
      store(KEY_NOTIFIED, n);
    }
  } catch { /* ignore */ }
  const state = {
    times: settings.times,
    dayStart: clockMin(dayStartMin()),
    notify: settings.notify,
    today: k,
    filled: SLOTS.filter(s => getEntry(k, s.id)).map(s => s.id),
    labels: Object.fromEntries(SLOTS.map(s => [s.id, s.label])),
    texts: { title: tr('notif.title'), body: Object.fromEntries(SLOTS.map(s => [s.id, tr('notif.body', { slot: s.inText })])) },
    notified: load(KEY_NOTIFIED, {}),
  };
  try {
    const c = await caches.open(STATE_CACHE);
    await c.put('./__state', new Response(JSON.stringify(state), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* ignore */ }
}

// Sprawdzanie przypomnień, gdy aplikacja działa (także w tle, dopóki system jej nie uśpi)
async function checkReminders() {
  const k = todayK();
  if (ui.view === 'energy' && document.visibilityState === 'visible' && ui.todayKey && ui.todayKey !== k && dkey(ui.day) === ui.todayKey) {
    ui.day = today0(); renderEnergy();   // nowa doba aplikacji także na Energii (wspólny dzień)
  }
  if (ui.view === 'today' && document.visibilityState === 'visible') {
    // nowa doba aplikacji (godzina „Rano od”): ekran pokazujący dotąd „dziś” przechodzi na nowy dzień
    if (ui.todayKey && ui.todayKey !== k && dkey(ui.day) === ui.todayKey) { ui.day = today0(); renderToday(); }
    else if (dkey(ui.day) === k && ui.active && currentSlot() !== ui.active) renderToday();
  }
  if (!settings.notify || !('Notification' in window) || Notification.permission !== 'granted') return;
  const m = logMin(nowMinutes());
  const notified = load(KEY_NOTIFIED, {});
  for (const s of SLOTS) {
    const due = logMin(minutesOf(settings.times[s.id]));
    const tag = `${k}|${s.id}`;
    if (m >= due && m < due + 180 && !getEntry(k, s.id) && !notified[tag]) {
      notified[tag] = true;
      if (document.visibilityState === 'visible') {
        toast(`${s.icon} ${tr('notif.body', { slot: s.inText })}`);
      } else {
        try {
          const reg = await navigator.serviceWorker.ready;
          await reg.showNotification(tr('notif.title'), {
            body: tr('notif.body', { slot: s.inText }),
            icon: 'icons/icon-192.png', badge: 'icons/badge-96.png',
            tag: `jt-mood-${s.id}`, data: { slot: s.id },
          });
        } catch { /* ignore */ }
      }
    }
  }
  // sprzątanie starych znaczników
  for (const t of Object.keys(notified)) if (!t.startsWith(k)) delete notified[t];
  store(KEY_NOTIFIED, notified);
  syncState();
}

/* ---------- start ---------- */
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault(); installPrompt = e;
  if (ui.view === 'settings') renderSettings();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    // po powrocie do aplikacji (np. następnego dnia) odśwież „dziś”
    const t = today0();
    if ((ui.view === 'today' || ui.view === 'energy') && (ui.day > t || (ui.todayKey && dkey(ui.day) === ui.todayKey))) ui.day = t;
    rerender();
  }
  checkReminders();
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
navigator.storage?.persist?.().catch(() => {});

applyStatic();
energyInit();
medsInit();

if (location.search) history.replaceState(null, '', location.pathname + location.hash);
showView(navViewFromHash());
navInit();
tutMaybeStart();
syncState();
checkReminders();
setInterval(checkReminders, 60 * 1000);
