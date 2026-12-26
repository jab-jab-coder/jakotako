// Strona instalacji pobierz.html: polski w HTML, angielski w EN — komplet, przełącznik, link ?lang=en.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT } from './harness.mjs';

const HTML = fs.readFileSync(path.join(ROOT, 'pobierz.html'), 'utf8');
const BODY = HTML.slice(HTML.indexOf('<body>'), HTML.indexOf('<script>'));
const JS = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];

// Elementy z data-t razem z treścią (z uwzględnieniem zagnieżdżonych znaczników o tej samej nazwie).
function translated() {
  const out = [];
  for (const m of BODY.matchAll(/<(\w+)([^>]*?) data-t="([^"]+)"([^>]*)>/g)) {
    const start = m.index + m[0].length, re = new RegExp(`<(/?)${m[1]}\\b[^>]*>`, 'g');
    re.lastIndex = start;
    let depth = 1, x;
    while (depth && (x = re.exec(BODY))) depth += x[1] ? -1 : 1;
    out.push({ key: m[3], attrs: m[2] + m[4], html: BODY.slice(start, x.index), from: m.index, to: re.lastIndex });
  }
  return out;
}
const ATTR = [...BODY.matchAll(/(alt|aria-label)="([^"]*)" data-t-\1="([^"]+)"/g)].map(m => ({ attr: m[1], text: m[2], key: m[3] }));

function page({ search = '', ua = 'Mozilla/5.0 (X11; Linux)' } = {}) {
  const mk = attrs => { const a = { ...attrs }, on = {}; return { a, on, hidden: true, href: '', innerHTML: '', classList: { add() {} }, parentNode: { insertBefore() {}, firstChild: null },
    get textContent() { return this.innerHTML; }, set textContent(v) { this.innerHTML = v; }, getAttribute: k => a[k] ?? null, setAttribute: (k, v) => { a[k] = v; }, addEventListener: (t, f) => { on[t] = f; } }; };
  const ids = {}, byId = id => (ids[id] ||= mk({}));
  const els = translated().map(e => { const id = e.attrs.match(/ id="([^"]+)"/)?.[1]; const el = id ? byId(id) : mk({}); el.a['data-t'] = e.key; el.innerHTML = e.html; return el; });
  const attrs = ATTR.map(x => mk({ [x.attr]: x.text, [`data-t-${x.attr}`]: x.key }));
  const langs = ['pl', 'en'].map(l => mk({ 'data-lang': l }));
  const urls = [], copied = [];
  const location = { search, pathname: '/jakotako/pobierz.html', hash: '', host: 'test.local', href: `https://test.local/jakotako/pobierz.html${search}` };
  const document = { title: HTML.match(/<title>(.*?)<\/title>/)[1], documentElement: { lang: 'pl' }, getElementById: byId,
    querySelectorAll: s => (s === '[data-t]' ? els : s === '.lang' ? langs : attrs.filter(e => s.slice(1, -1) in e.a)) };
  vm.runInNewContext(JS, { document, location, URL, navigator: { userAgent: ua, clipboard: { writeText: async u => { copied.push(u); } } }, window: {}, setTimeout() {},
    history: { replaceState: (a, b, u) => { urls.push(u); location.search = u.includes('?') ? u.slice(u.indexOf('?')) : ''; location.href = `https://test.local${u}`; } } });
  return { document, byId, els, attrs, langs, urls, copied, text: () => els.map(e => e.innerHTML).join('\n') + attrs.map(e => e.a.alt || e.a['aria-label']).join('\n') };
}
const PL = /[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ„]/;

describe('pobierz.html', () => {
  test('każdy polski tekst na stronie ma data-t', () => {
    let rest = BODY;
    for (const e of translated().reverse()) rest = rest.slice(0, e.from) + rest.slice(e.to);
    rest = rest.replace(/<!--[\s\S]*?-->/g, '').replace(/(alt|aria-label)="[^"]*" data-t-\1="[^"]+"/g, '').replace('aria-label="Język / Language"', '');
    assert.doesNotMatch(rest, PL);
    const words = rest.replace(/<[^>]*>/g, ' ').split(/\s+/).filter(w => /\p{L}{2}/u.test(w));
    assert.deepEqual(words, ['Polski', 'English', 'JakoTako', 'Android', words.at(-1)]);
    assert.match(words.at(-1), /@/, 'ostatni jest adres e-mail');
  });

  test('domyślnie po polsku, z oryginalną treścią; link otwiera aplikację bez języka', () => {
    const p = page();
    assert.deepEqual(p.els.map(e => e.innerHTML), translated().map(e => e.html));
    assert.equal(p.document.documentElement.lang, 'pl');
    assert.equal(p.byId('open-app').href, './');
  });

  test('?lang=en: wszystko po angielsku, aplikacja otwiera się po angielsku', () => {
    const p = page({ search: '?lang=en' });
    assert.doesNotMatch(p.text(), PL); assert.doesNotMatch(p.text(), /undefined/);
    const pl = translated();
    assert.deepEqual(p.els.filter((e, i) => e.innerHTML === pl[i].html).map(e => e.a['data-t']), [], 'nieprzetłumaczone');
    assert.match(p.document.title, /get the app/); assert.equal(p.document.documentElement.lang, 'en');
    assert.equal(p.byId('open-app').href, './?lang=en-GB');
  });

  test('przyciski: zmiana w obie strony, zapis w adresie, kopiowany link zachowuje język', async () => {
    const p = page();
    p.langs[1].on.click();
    assert.match(p.text(), /What is it\?/); assert.equal(p.urls.at(-1), '/jakotako/pobierz.html?lang=en');
    assert.deepEqual(p.langs.map(b => b.a['aria-pressed']), ['false', 'true']);
    p.byId('copy-2').on.click.call(p.byId('copy-2')); await null; await null;
    assert.match(p.copied[0], /\?lang=en$/); assert.equal(p.byId('copy-2').innerHTML, 'Copied ✓');
    p.langs[0].on.click();
    assert.match(p.text(), /Co to jest\?/); assert.equal(p.urls.at(-1), '/jakotako/pobierz.html');
  });

  test('przeglądarka komunikatora: wskazówka i link do Chrome w wybranym języku', () => {
    const ios = page({ search: '?lang=en', ua: 'iPhone Instagram' });
    assert.match(ios.byId('inapp-text').innerHTML, /Open in Safari/); assert.equal(ios.byId('inapp').hidden, false);
    ios.langs[0].on.click(); assert.match(ios.byId('inapp-text').innerHTML, /Otwórz w Safari/);
    const and = page({ search: '?lang=en', ua: 'Android Instagram' });
    assert.match(and.byId('open-chrome').href, /pobierz\.html\?lang=en#Intent/); assert.equal(and.byId('open-chrome').hidden, false);
  });
});
