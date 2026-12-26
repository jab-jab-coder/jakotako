# JakoTako — dziennik samopoczucia i energii (PWA)

Aplikacja do oceny samopoczucia i energii 3× dziennie (rano, popołudnie, wieczór) w skali 1–10, z kontem energii
(*energy accounting*), lekami i wykresami tygodniowymi i miesięcznymi. Działa offline, instaluje się na telefonie
jak zwykła aplikacja. Bez backendu i bez zależności — czysty HTML/CSS/JS.

## In English

JakoTako (Polish for “so-so”) is a free phone app for rating your mood and energy three times a day, with energy accounting,
a meds diary and weekly and monthly charts. No account, no server: your data stays on your phone, and the app works offline.

- **Install:** open https://jab-jab-coder.github.io/jakotako/pobierz.html?lang=en on your phone and follow the steps.
- **Language:** choose English (UK) or English (US) on the first tutorial screen, or later in Settings → Language
  (in Polish: *Ustawienia → Język*).
- **Backups** work across languages. The rest of this README is in Polish.

## Struktura

| Plik | Rola |
|---|---|
| `index.html` | szkielet, nawigacja dolna, kolejność skryptów |
| `styles.css` | motyw, suwak, karty, wykresy |
| `app.js` | rdzeń: oceny, wykresy SVG, statystyki, ustawienia, przypomnienia, eksport/import |
| `compliments.js`, `compliments.en.js` | słowniki komplementów po polsku i angielsku (emotka + tekst) — tu dopisujesz nowe |
| `energy.js` | moduł „Energia”: konto energii, saldo, plan, rankingi, badania, wyciąg |
| `meds.js` | moduł „Leki”: lista leków, pakiety, odhaczanie, dzienniczek punktualności |
| `tutorial.js` | samouczek „Pierwsze kroki” |
| `sw.js` | service worker: cache offline, powiadomienia (periodic background sync) |
| `manifest.webmanifest` | metadane instalacji (nazwa, kolory, ikony) |
| `pobierz.html` | strona instalacji do wysyłania znajomym |
| `icons/` | ośmiornica Tako (`tako.svg`), ikona aplikacji (`icon.svg` i PNG 192/512), maskable, badge powiadomień, jednorożec (przycisk samouczka) |

## Funkcje

- **Dziś** — trzy karty z suwakiem 1–10, emotka i opis nastroju, zapis/aktualizacja/usunięcie; nawigacja po poprzednich dniach (uzupełnianie zaległych wpisów), wspólna z Energią; guzik » wraca do dziś (widoczny od przedwczoraj wstecz). Obok kart pionowa oś doby: kropka rozwija i zwija kartę pory, 💊 oznacza godzinę leków, a dotknięcie przerywanej kreski „teraz” pokazuje obok niej dzień tygodnia, datę i godzinę.
- **Tydzień** — punkty dla każdej pory + linia średniej dnia, średnia tygodnia vs poprzedni, liczba wpisów, najlepszy dzień, średnie wg pory; dotknięcie dnia pokazuje szczegóły.
- **Miesiąc** — słupki średniej dziennej + trend (średnia krocząca 7 dni), te same statystyki.
- **Ustawienia** — język i region — Polski, English (UK), English (US); wybór także na początku samouczka (lista w `LOCALES` w `i18n/i18n.js`), godziny trzech pór, powiadomienia, plik `.ics` z codziennymi alarmami do kalendarza, eksport/import kopii JSON, usuwanie danych, samouczek.
- **Energia** — konto energii wg metody *Energy Accounting* (M. Toudal, T. Attwood): własna lista wypłat i wpłat (1–100), zapis jednym dotknięciem, saldo dnia z przeniesieniem (domyślnie 50%), status zielony/żółty/czerwony, budżet na jutro z prognozą, rankingi z 30 dni i „słabnące wpłaty”, własne strategie, tryb regeneracji, cotygodniowa skala CBI (wypalenie osobiste), opcjonalna comiesięczna samoocena wypalenia autystycznego, wyciąg miesięczny (druk/PDF, CSV).
- **Energia — poprzednie dni** — strzałki ‹ › w nagłówku przełączają dzień; › nie wychodzi poza dziś. Dziś i Energia mają **wspólny oglądany dzień**. Od przedwczoraj wstecz obok › pojawia się guzik » „Wróć do dziś”. Dzień z przeszłości pokazuje saldo tego dnia (bez statusu), „Dodaj jednym dotknięciem” (bez „＋ Moja wypłata / wpłata”), „Operacje tego dnia” z edycją wartości, godziny i usuwaniem oraz wykres „Saldo z 4 tygodni” kończący się tym dniem. Dotknięcie czynności zapisuje ją pod oglądanym dniem z bieżącą godziną; godzinę zmienia się przeciągnięciem znacznika na osi.
- **Skróty wpłat i wypłat** (karta „Dodaj jednym dotknięciem”) — dwie kolumny: wypłaty i wpłaty, w każdej 6 najczęstszych kafelków. Częstość = liczba zapisów czynności w ostatnich 30 dniach, bez dzisiejszego dnia (układ nie zmienia się w ciągu dnia). Kolejność: przypięte (📌) i nowe (pierwsze 14 dni), potem od najczęstszej. „Pokaż wszystkie (N · M)” rozwija obie kolumny naraz (stan zapamiętany). Pod każdą kolumną „＋ Moja wypłata / wpłata” z opcją „Zapisz i dodaj teraz”. W Ustawieniach: tryb „Stała kolejność”.
- Suwak **energii 1–10** przy każdej ocenie nastroju; tryb **niskiej stymulacji** w ustawieniach.
- **Leki** — karta „Leki” na ekranie Dziś i widok zarządzania (Ustawienia → Moje leki i pakiety). Lek ma jednostkę, 3 sugerowane dawki lub dawkę wpisaną ręcznie, godziny i dni tygodnia albo tryb *ad hoc*, własne progi punktualności i kolor na wykresie. Odhaczenie jednym dotknięciem zapisuje bieżącą godzinę (z „Cofnij”); godzinę i dawkę można poprawić lub oznaczyć dawkę jako pominiętą świadomie. Pakiety odhacza się razem, a edytuje pojedynczo. Zmiany planu są wersjonowane (historia się nie zmienia); lek można zakończyć i wznowić. Tydzień/Miesiąc: wykres odchylenia od planowej godziny, % wziętych, % na czas, mediana różnicy. W wyciągu i podsumowaniu leki są tylko po zaznaczeniu opcji.
- **Komplementy** — ośmiornica Tako w rogu ekranu pokazuje losowy komplement (bez powtórzeń z 5 ostatnich), częściej dopasowany do dzisiejszych czynności.

## Dane

Wszystko w `localStorage` przeglądarki, tylko na urządzeniu. Wszystkie klucze mają prefiks `jt.` — na tej samej domenie
mogą działać inne aplikacje i nie wchodzą sobie w drogę (cache service workera: `jt-vNN`, `jt-state`; tagi powiadomień `jt-mood-*`).

- Oceny `jt.entries.v1`: `{ "YYYY-MM-DD": { "morning": { "v": 7, "t": <timestamp>, "e": 4 }, ... } }` (`v` i `e` opcjonalne, co najmniej jedno).
- Ustawienia `jt.settings.v1` (m.in. `times`, `windows`, `dayStart`, `notify`, `carry`, `cbiModule`, `autModule`, `lowSensory`, `defaults`,
  `energyModule`, `energyList: { mode: 'freq'|'fixed', open: { w, d } }`, `meds`, `medsModule`, `collapsed`, `onboarded`, `lang: 'pl'` — brak pola albo nieznana wartość → `pl`).
- Energia: `jt.activities.v1` (czynności; opcjonalnie `tpl`, `pinned: true`, `addedAt: 'YYYY-MM-DD'`), `jt.energy.v1` (operacje per dzień),
  `jt.plan.v1`, `jt.surveys.v1`, `jt.strategies.v1`. Częstość nie jest zapisywana — liczy się ją z `jt.energy.v1`.
- Leki: `jt.meds.v1`, `jt.medpacks.v1`, `jt.medlog.v1` (opis formatu na początku `meds.js`).
- Techniczne: `jt.notified.v1` (wysłane przypomnienia), `jt.compliment.v2` (ostatnio pokazane komplementy).

Kopia JSON: `{ app: 'jakotako', version: 2, exportedAt, settings, entries, activities, energy, plans, surveys, strategies, meds, medpacks, medlog }`.
Import tylko dopisuje dane i przyjmuje też kopie z aplikacji Nastrój (format 1 i 2; pole `records` jest pomijane).
Ustawienia z pliku nie są przywracane.

## Strona do wysyłania znajomym

`pobierz.html` (https://jab-jab-coder.github.io/jakotako/pobierz.html) — krótki opis aplikacji, przycisk „Otwórz aplikację” i instrukcja instalacji dla Androida i iPhone'a (wykrywa telefon i pokazuje jego instrukcję pierwszą). Wykrywa też przeglądarki komunikatorów (Messenger, Instagram…) i prosi o otwarcie w Chrome/Safari. Ma przełącznik Polski / English; link `pobierz.html?lang=en` otwiera ją po angielsku, a „Open the app” uruchamia aplikację po angielsku. Strona nie należy do powłoki aplikacji w `sw.js`.

## Testy

Testy automatyczne wszystkich operacji na danych (localStorage), bez npm: `node tests/pokrycie.mjs`. Uruchamiają się też same przy każdym pushu (GitHub Actions). Szczegóły: [tests/README.md](tests/README.md).

## Uruchomienie lokalne

```bash
python3 -m http.server 8080
```

Otwórz `http://localhost:8080`. Service worker działa na `localhost` bez HTTPS.

## Instalacja

PWA wymaga HTTPS. Hosting: GitHub Pages (Settings → Pages → branch `main`, folder `/`). Na telefonie: otwórz adres w Chrome →
menu ⋮ → **Zainstaluj aplikację**. Uruchom aplikację z ikony; w Ustawieniach włącz powiadomienia i/lub dodaj przypomnienia do kalendarza.

## Przypomnienia — ograniczenia

- **Powiadomienia w aplikacji**: wysyłane, gdy aplikacja działa (także w tle, dopóki system jej nie uśpi) oraz przez *Periodic Background Sync* w zainstalowanej PWA. Chrome sam decyduje o częstotliwości tego mechanizmu, więc godziny nie są gwarantowane.
- **Kalendarz (.ics)** — najbardziej niezawodne: 3 cykliczne wydarzenia z alarmem i linkiem do aplikacji. Po zmianie godzin pobierz plik ponownie (i usuń stare wydarzenia).

## Wersja service workera

Po zmianie plików serwowanych telefonowi (lista `SHELL` w `sw.js`) podbij `VERSION` (`jt-vNN`), żeby telefony pobrały nową wersję.
