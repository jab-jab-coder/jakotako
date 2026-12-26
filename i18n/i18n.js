'use strict';

/* =========================================================
   Języki i regiony: wybór tekstu, liczba mnoga, daty, godziny, liczby.
   Ładuje się po słownikach (pl.js, en.js, en-US.js), przed resztą aplikacji.
   Region wybiera wyłącznie użytkownik (settings.lang) — bez zgadywania z telefonu.
   Decyzje i plan: docs/i18n.md.
   ========================================================= */

// ready: teksty kompletne — język jest na liście do wyboru.
const LOCALES = {
  'pl':    { lang: 'pl', intl: 'pl-PL', weekStart: 1, hour12: false, ready: true, label: 'Polski', hint: 'tydzień od poniedziałku, 24 h' },
  'en-GB': { lang: 'en', intl: 'en-GB', weekStart: 1, hour12: false, ready: true, label: 'English (UK)', hint: 'week starts on Monday, 24-hour clock' },
  'en-US': { lang: 'en', intl: 'en-US', weekStart: 0, hour12: true, ready: true, label: 'English (US)', hint: 'week starts on Sunday, AM/PM' },
};
let REGION = 'pl';
let LOCALE = LOCALES.pl;

const localesReady = () => Object.keys(LOCALES).filter(id => LOCALES[id].ready);
// Nieznany, niegotowy albo brakujący region → polski.
function setLocale(id) {
  REGION = localesReady().includes(id) ? id : 'pl';
  LOCALE = LOCALES[REGION];
  return REGION;
}

/* ---------- teksty ---------- */
// Szuka: region (en-US) → język (en) → polski. Brak w obcym języku → ostrzeżenie i polski tekst.
function trRaw(key) {
  for (const d of new Set([REGION, LOCALE.lang])) {
    const v = I18N[d]?.[key];
    if (v !== undefined) return v;
  }
  console.warn(`i18n: brak „${key}” (${REGION})`);
  return I18N.pl[key] ?? key;
}
// Wstawia {nazwa} z params. Tekstów użytkownika nie zabezpiecza — esc() zostaje po stronie wywołującego.
const trFill = (s, params) => (params ? String(s).replace(/\{(\w+)\}/g, (m, p) => (p in params ? params[p] : m)) : s);
const tr = (key, params) => trFill(trRaw(key), params);
// Liczba mnoga: { one, few, many, other }; {n} = liczba.
function trn(key, n, params) {
  const forms = trRaw(key);
  const f = new Intl.PluralRules(LOCALE.intl).select(n);
  return trFill(forms[f] ?? forms.other ?? forms.many, { n, ...params });
}

/* ---------- daty i liczby ---------- */
const fmtDate = (d, o) => d.toLocaleDateString(LOCALE.intl, o);
// Krótka data na osie: 23.10 | 23/10 | 10/23
const fmtDM = d => (REGION === 'pl' ? `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}` : fmtDate(d, { day: 'numeric', month: 'numeric' }));
const fmtNumber = (n, digits = 1) => (Math.round(n * 10 ** digits) / 10 ** digits).toLocaleString(LOCALE.intl);
const cmpText = (a, b) => String(a).localeCompare(String(b), LOCALE.intl);

/* ---------- godziny DO WYŚWIETLANIA ----------
   Dane i pola <input type="time"> zawsze mają „HH:MM” (24 h) — hhmm() / clockMin() w app.js.
   Poniższe funkcje służą tylko do pokazania godziny użytkownikowi. */
function fmtHM(s) {                       // 'HH:MM' → '14:30' | '2:30 PM'
  if (!LOCALE.hour12) return s;
  const [h, m] = s.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h % 24 < 12 ? 'AM' : 'PM'}`;
}
function fmtHMShort(s) {                  // osie wykresów: '14:30' | '2:30p'; pełna godzina: '9a'
  if (!LOCALE.hour12) return s;
  const [h, m] = s.split(':').map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h % 24 < 12 ? 'a' : 'p'}`;
}

/* ---------- teksty w index.html ---------- */
// data-i18n="klucz" → treść, data-i18n-label="klucz" → aria-label
function applyStatic() {
  document.documentElement.lang = REGION;
  // nazwa i opis przy instalacji; id i start_url te same w obu manifestach, więc to nadal jedna aplikacja
  document.querySelector('link[rel="manifest"]')?.setAttribute('href', LOCALE.lang === 'en' ? 'manifest.en.webmanifest' : 'manifest.webmanifest');
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = tr(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-label]').forEach(el => { el.setAttribute('aria-label', tr(el.dataset.i18nLabel)); });
}
