# Testy automatyczne — JakoTako

Testy sprawdzają **wszystkie operacje na danych w localStorage**: każdy zapis, odczyt, usunięcie, eksport i import. Działają w Node, bez npm, bez `package.json` i bez żadnych zależności. Kod aplikacji nie jest zmieniany na potrzeby testów: testowane są dokładnie te pliki, które trafiają na telefon.

Testy **nie dotykają prawdziwych danych**. Każdy test dostaje własny, pusty „telefon” w pamięci. Nic nie działa w przeglądarce ani na GitHub Pages, a kopia testowa aplikacji (artefakt) pozostaje bez zmian.

## Uruchomienie

Wymagany Node 22 LTS (działa też na 20+). Z katalogu głównego repozytorium:

```bash
node --test                    # wszystkie testy, ok. 2 s
node tests/pokrycie.mjs        # testy + sprawdzenie, że każda operacja na storze jest przetestowana
```

Przydatne warianty:

```bash
node --test tests/meds.test.mjs                      # jeden plik
node --test --test-name-pattern="pakiet"             # testy, których nazwa zawiera „pakiet”
node --test --experimental-test-coverage \
     --test-coverage-exclude="tests/**"              # pełny raport pokrycia linii i funkcji
```

Wynik `# fail 0` oznacza, że wszystko przechodzi. Przy błędzie Node pokazuje nazwę testu, oczekiwaną i faktyczną wartość oraz miejsce w pliku.

## Automat w GitHub

Plik `.github/workflows/testy.yml` uruchamia testy **przy każdym pushu na dowolną gałąź**. Status jest widoczny:

- jako ✓ albo ✗ przy commicie i na liście commitów,
- w PR, w sekcji checków („Testy”),
- w zakładce **Actions** z podsumowaniem: liczba testów i liczba pokrytych operacji na storze.

Przebieg trwa poniżej minuty. Ręcznie można go uruchomić w Actions → Testy → *Run workflow*.

Opcjonalnie: Settings → Branches → reguła dla `main` → *Require status checks to pass* → zaznacz „testy”. Wtedy PR z czerwonymi testami nie da się zmergować.

## Co jest testowane

| Plik | Zakres |
|---|---|
| `core.test.mjs` | `load`/`store` (uszkodzony JSON, pełna pamięć, zablokowany storage), scalanie ustawień z domyślnymi, oceny nastroju i energii (sam nastrój, sama energia, oba), „Zapisz” ze szkicem, usuwanie, godziny i okna pór, początek doby („Rano od”), pasek doby (przeciąganie, cofanie zmian), tryb niskiej stymulacji, zwijanie sekcji, powiadomienia, komplementy, znaczniki przypomnień, stan dla service workera, samouczek, „Usuń wszystkie dane” (tylko klucze `jt.*`) |
| `energy.test.mjs` | start, dopasowanie `tpl`, założenie konta, czynności (dodaj, edytuj, zmiana typu, przypnij, archiwum, szybkie dodanie), dziennik wpłat i wypłat, plan na jutro, ankiety CBI i wypalenia autystycznego, strategie, ustawienia energii, liczniki |
| `meds.test.mjs` | `medPut`/`medDel`, odhaczanie pojedyncze, pakietem i doraźne, „Cofnij”, ręczny wpis, pominięcie, dawka po północy, formularz leku z walidacją, wersjonowanie planu (od dziś, od jutra, cała historia), zakończenie, wznowienie, usunięcie z kaskadą, pakiety, ustawienia leków |
| `export-import.test.mjs` | kompletność eksportu, import kopii JSON (format 1 i 2, także z aplikacji Nastrój — pole `records` pomijane), round-trip (eksport → usunięcie → import = te same dane), brak duplikatów przy ponownym imporcie, walidacja każdej sekcji pliku, odrzucanie złych plików |
| `frequency.test.mjs` | kolejność w karcie Energia: skróty i ranking wg liczby dotknięć z 30 dni (kilka dziennie liczy się osobno, wartość bez znaczenia), granice okien, remisy, limit 5 pozycji |
| `contract.test.mjs` | strażnik zasad danych (opis niżej) |
| `i18n.test.mjs` | słowniki (komplet, parametry, liczba mnoga, nieużywane klucze), daty/godziny/liczby w regionach, przełączanie regionu, te same zapisane dane w każdym regionie (godziny, północ, zmiana czasu), kod bez polskich tekstów poza słownikiem, stałe id sekcji Ustawień, kolejność skryptów i `SHELL` |
| `sw.test.mjs` | service worker: powiadomienia w wybranym języku, stary stan bez `texts`, brak powtórek, pliki offline, kasowanie tylko własnych cache |
| `lifecycle.test.mjs` | cały cykl życia w trzech językach: pierwszy start, dzień użycia, zmiana języka, kopia, usunięcie danych, nowy telefon w innym języku, aktualizacja ze starszej polskiej wersji |
| `pobierz.test.mjs` | strona instalacji: komplet angielskich tekstów, przełącznik, link `?lang=en` |
| `i18n-snapshot.test.mjs` | strażnik polskiej wersji: teksty i HTML wszystkich scen identyczne z zapisem w `fixtures/snapshot-pl.json` |

Liczbę testów i pokrytych operacji pokazuje każdy przebieg `node tests/pokrycie.mjs` (i podsumowanie w GitHub Actions).

Testy nie obejmują wyglądu ani układu ekranów, wykresów SVG, trybu offline service workera ani działania na prawdziwym telefonie. Do tego służy kopia testowa w artefakcie.

## Strażnik polskiej wersji (`i18n-snapshot.test.mjs`)

`scenes.mjs` przechodzi przez wszystkie widoki, formularze, arkusze, komunikaty, pytania i eksporty (stały zegar, stałe dane i „losowość”), a test porównuje wynik z zapisem: teksty każdej sceny (czytelny diff) i skrót całego HTML. Nowy ekran albo komunikat dopisz do `scenes.mjs`.

Zamierzona zmiana tekstu lub wyglądu: `AKTUALIZUJ=1 node --test tests/i18n-snapshot.test.mjs`, a różnicę w `snapshot-pl.json` opisz w PR.

## Strażnik zasad danych (`contract.test.mjs`)

Pilnuje zasad z instrukcji projektu, żeby nie trzeba było pamiętać o nich przy każdej zmianie.

**Nowy klucz localStorage.** Test skanuje kod w poszukiwaniu `'jt.…'` i nie przejdzie, dopóki nowy klucz nie zostanie dodany w jednym z dwóch miejsc:

- **klucz danych:** dodaj go do `energyExport()`/`energyImport()` (albo `medsExport()`/`medsImport()`), do `EXPORT_FIELDS` w `harness.mjs` i z przykładowymi danymi do `fixtures/export-v2.json`;
- **klucz techniczny:** dopisz go do `TECHNICAL` w `contract.test.mjs`, z uzasadnieniem, dlaczego nie trafia do kopii.

**Nowe pole w zapisywanym obiekcie.** Lista `FIELDS` w `contract.test.mjs` zawiera dozwolone pola każdego typu obiektu (ocena, czynność, wpis energii, lek, wpis dawki…). Nowe pole trzeba tam dopisać świadomie, razem z opisem w głównym README. Pola, które już są na liście, nie mogą zmieniać znaczenia.

**Prefiks `jt.`.** Kod nie może używać kluczy bez prefiksu `jt.` ani `localStorage.clear()` — na tej samej domenie działają inne aplikacje.

**Zgodność danych.** Kopie w formacie 1 i 2 (`fixtures/export-v1.json`, `fixtures/export-v2.json` — w formacie kopii z aplikacji Nastrój) muszą się importować, a start aplikacji nie może przepisywać istniejących kluczy danych. Klucz raz dodany nie znika z kodu.

## Jak to działa

`harness.mjs` to atrapa przeglądarki. Ładuje prawdziwe pliki aplikacji do izolowanego kontekstu `node:vm`, w kolejności z `index.html`. Każde `boot()` daje:

- **localStorage w pamięci**, z opcjonalnym limitem miejsca (`quota`) albo blokadą dostępu (`broken`);
- **stały zegar**: piątek 23.10.2026, 12:00 czasu polskiego (`TODAY`, `YESTERDAY`, `TOMORROW`);
- **uproszczony DOM**, który przyjmuje renderowanie, oraz pola formularzy ustawiane przez test;
- **prawdziwe listenery** `click`/`change`/`input` z `app.js`, więc test „dotyka” przycisków tak jak użytkownik.

Zasada: test sprawdza, **co zostało zapisane w localStorage**, a nie zmienne w pamięci. To jest kontrakt z telefonem użytkownika. `reload()` symuluje ponowne uruchomienie aplikacji na tych samych danych.

## Jak dopisać test

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boot, TODAY } from './harness.mjs';

test('dodanie strategii zapisuje ją w jt.strategies.v1', async () => {
  const app = boot({ storage: { 'jt.settings.v1': { onboarded: true } } });   // telefon z danymi startowymi
  app.dom({ '#strat-input': 'Cisza po pracy' });                                   // pole formularza
  await app.click('strat-add');                                                     // przycisk data-act="strat-add"
  assert.deepEqual(app.stored('jt.strategies.v1'), ['Cisza po pracy']);
});
```

Najważniejsze metody `app`:

| Metoda | Do czego |
|---|---|
| `boot({ storage, now, quota, broken, confirm, notification, caches })` | nowy telefon; `storage` = początkowa zawartość localStorage |
| `app.click(act, dataset, { card, box })` | dotknięcie elementu z `data-act` (`card` = dane karty pory `.slot`) |
| `app.change({ id, name, value, checked, dataset, files })` | zmiana pola (select, checkbox, input) |
| `app.input({ value, dataset }, card)` | ruch suwaka na karcie pory |
| `app.dom({ selektor: wartość })`, `app.domAll(selektor, [...])` | pola formularza widziane przez `querySelector` / `querySelectorAll` |
| `app.stored(klucz)`, `app.raw(klucz)`, `app.keys()` | odczyt localStorage (JSON, surowy tekst, lista kluczy) |
| `app.call('funkcja', ...args)`, `app.g('zmienna')`, `app.run('kod')` | bezpośrednie wywołanie funkcji lub odczyt zmiennej aplikacji |
| `app.importJson(dane)`, `app.downloads` | import pliku kopii; pobrane pliki (eksport, kopia) |
| `app.toasts`, `app.setConfirm(bool)`, `app.tick(ms)`, `app.reload()` | komunikaty, odpowiedź na `confirm()`, upływ czasu, restart |

Formularze w atrapie DOM się nie przerysowują. Jeśli przycisk zmienia formularz (np. „dodaj godzinę”), ustaw pola ponownie tak, jak wyglądałyby po przerysowaniu.

## Zachowania do decyzji autora

Testy w sekcji **„OBECNE ZACHOWANIE (do decyzji)”** w `export-import.test.mjs` opisują, jak aplikacja działa dziś, choć nie zgadza się to z zasadą „import tylko dopisuje”:

- ocena z pliku **zastępuje** istniejącą ocenę z tej samej pory i dnia;
- czynność i lek o tym samym `id` są **zastępowane** wersją z pliku;
- ustawienia są w eksporcie, ale **import ich nie przywraca**.

Drobne obserwacje, opisane w samych testach:

- wpis energii z wartością 0 jest importowany jako 1, a nie pomijany (warunek „!v” w `energyImport` nigdy nie zachodzi);
- wpis bez pola `a` dostaje tekst `'undefined'`.

Po decyzji wystarczy zmienić kod i odpowiedni test.

## Pliki

```
tests/
├── README.md               ten plik
├── harness.mjs             atrapa przeglądarki i helpery
├── pokrycie.mjs            sprawdzenie pokrycia operacji na storze
├── core.test.mjs           rdzeń: oceny, ustawienia, przypomnienia, samouczek
├── energy.test.mjs         moduł Energia
├── meds.test.mjs           moduł Leki
├── frequency.test.mjs      kolejność skrótów i rankingu w Energii
├── export-import.test.mjs  kopia JSON
├── contract.test.mjs       strażnik zasad danych
└── fixtures/
    ├── export-v1.json      przykładowa kopia w formacie 1 (same oceny)
    └── export-v2.json      przykładowa kopia w formacie 2 z danymi w każdej sekcji
```
