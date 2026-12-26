// Strażnik polskiej wersji: każdy widok, formularz, arkusz, komunikat i eksport wygląda dokładnie tak jak w zapisie
// tests/fixtures/snapshot-pl.json. Dla każdej sceny zapis zawiera teksty (czytelny diff w PR) i skrót całego HTML.
// Zamierzona zmiana: AKTUALIZUJ=1 node --test tests/i18n-snapshot.test.mjs — i opisz różnicę w PR.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './harness.mjs';
import { scenes } from './scenes.mjs';
import { texts } from './teksty.mjs';

const FILE = path.join(ROOT, 'tests', 'fixtures', 'snapshot-pl.json');
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

test('polska wersja: teksty i HTML wszystkich scen bez zmian', async () => {
  const now = Object.fromEntries(Object.entries(await scenes()).map(([k, v]) => [k, { html: sha(v), text: texts(v) }]));
  if (process.env.AKTUALIZUJ) fs.writeFileSync(FILE, JSON.stringify(now, null, 1) + '\n');
  const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  assert.deepEqual(Object.keys(now), Object.keys(saved), 'lista scen się zmieniła');
  for (const [name, s] of Object.entries(saved)) {
    assert.deepEqual(now[name].text, s.text, `scena „${name}”: zmienił się tekst`);
    assert.equal(now[name].html, s.html, `scena „${name}”: teksty te same, ale zmienił się HTML`);
  }
});
