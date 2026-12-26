/* =========================================================
   Teksty aplikacji — Polski (źródło prawdy; brak klucza w innym języku → tekst stąd).
   'obszar.klucz': 'tekst'. {n}, {name}… to wstawiane wartości — muszą zostać w każdym języku.
   Liczba mnoga: { one: '{n} lek', few: '{n} leki', many: '{n} leków' }.
   Tekst może zawierać proste znaczniki (<b>, <small>), jeśli trafia do HTML.
   ========================================================= */
const I18N = {};
I18N.pl = {
  /* ---------- wspólne ---------- */
  'common.sec.open': 'Rozwiń sekcję {name}',
  'common.sec.close': 'Zwiń sekcję {name}',

  /* ---------- Ustawienia: język ---------- */
  'settings.lang.title': 'Język',
  'settings.lang.label': 'Język i region',

  'common.today': 'Dziś',
  'common.week': 'Tydzień',
  'common.month': 'Miesiąc',
  'common.backToday': 'Wróć do dziś',
  'common.prevMonth': 'Poprzedni miesiąc',
  'common.nextMonth': 'Następny miesiąc',
  'common.mood': 'Samopoczucie',
  'common.energy': 'Energia',
  'common.now': 'Teraz',
  'common.collapse': 'Zwiń',
  'common.save': 'Zapisz',
  'common.saved': 'Zapisano',
  'common.savedTick': 'Zapisano ✓',
  'common.update': 'Zaktualizuj',
  'common.del': 'Usuń',
  'common.storeFail': 'Nie udało się zapisać danych',

  /* ---------- pory dnia (slot.in.* — w środku zdania) ---------- */
  'slot.morning': 'Rano',
  'slot.afternoon': 'Popołudnie',
  'slot.evening': 'Wieczór',
  'slot.in.morning': 'rano',
  'slot.in.afternoon': 'popołudnie',
  'slot.in.evening': 'wieczór',

  /* ---------- podpisy pod suwakami ---------- */
  'scale.mood.min': '1 · myśli i próby sb',
  'scale.mood.max': '10 · euforycznie',
  'scale.energy.min': '1 · shutdown',
  'scale.energy.max': '10 · mogę góry przenosić',

  /* ---------- Dziś ---------- */
  'today.now': '{dow}, {date}, {time}. Miłego dnia!',
  'today.nowLabel': 'Teraz: pokaż datę i godzinę',
  'today.axis': 'Oś doby od {from} do {to}',
  'today.prev': 'Poprzedni dzień',
  'today.next': 'Następny dzień',
  'today.dot.entry': '{slot}: wpis',
  'today.dot.entryAt': '{slot}: wpis o {time}',
  'today.dot.plan': '{slot}: planowo {time}, brak wpisu',
  'today.dot.open': '{what}. Pokaż kartę',
  'today.dot.close': '{what}. Zwiń kartę',
  'today.pill': 'Leki {time}',
  'today.pill.done': 'Leki {time} — zapisane',
  'today.noEntry': 'brak wpisu',
  'today.none': 'brak',
  'today.compact': '{slot}: nastrój {mood}, energia {energy}. Rozwiń',
  'today.compact.empty': '{slot}: brak wpisu. Rozwiń',
  'today.at': 'o {time}',
  'today.about': 'około {time}',
  'today.savedAt': 'Zapisano o {time}',
  'today.slider.mood': 'Samopoczucie: {slot}, skala 1–10',
  'today.slider.energy': 'Energia: {slot}, skala 1–10',
  'today.toast.saved': 'Zapisano: {slot} — {what}',
  'today.toast.energy': 'energia {n}/10',
  'today.confirmDel': 'Usunąć tę ocenę?',

  /* ---------- Tydzień, Miesiąc, wykresy ---------- */
  'week.this': 'Ten tydzień',
  'week.prev': 'Poprzedni tydzień',
  'week.next': 'Następny tydzień',
  'week.empty': 'Brak wpisów w tym tygodniu',
  'month.this': 'Ten miesiąc',
  'month.empty': 'Brak wpisów w tym miesiącu',
  'chart.week.mood': 'Wykres samopoczucia w tygodniu',
  'chart.week.energy': 'Wykres energii w tygodniu',
  'chart.month.mood': 'Wykres średniego poziomu samopoczucia w miesiącu',
  'chart.month.energy': 'Wykres średniego poziomu energii w miesiącu',
  'chart.tapDay': 'Dotknij dnia na wykresie, aby zobaczyć szczegóły.',
  'chart.avg': 'średnia',
  'chart.entries': 'wpisy',
  'chart.best': 'najlepszy dzień',
  'chart.vsPrev': 'względem poprzedniego okresu',
  'chart.same': '= jak poprz.',
  'chart.dayAvg': 'średnia dnia',
  'chart.trend7': 'trend (7 dni)',
  'chart.felt': 'odczuwana, 1–10',
  'chart.bySlot': 'Średnio o porach dnia',
};
