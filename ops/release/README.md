# Wydanie E5 — baza Supabase

Kolejność dla produkcyjnego projektu Supabase, który nie obsługuje jeszcze `main`.
Każdy krok zatrzymuje się na pierwszym błędzie. Adres bazy (session pooler, rola
`postgres`) trzymaj w pliku env poza repozytorium jako `DB_URL`.

```sh
docker run --rm --env-file <plik z DB_URL> -v "$PWD":/repo:ro -v <katalog planu>:/plan:ro \
  postgres:17-bookworm sh /repo/ops/release/apply.sh <krok>
```

1. **Kopia:** `pg_dump --schema=public -Fc` przed jakąkolwiek zmianą.
2. **Stary writer:** workflow „Firebase Insert” nie działa (jednorazowe ręczne uruchomienie
   ok. 3 miesiące temu). Nie uruchamiać go ponownie: kasuje i wstawia `events`.
3. `check` — liczba wydarzeń, brak kolumn źródła, 0 dopisków i tagów, rola `service_role`.
4. `identity` — `20261014_wieik_import`, `20261015_unlinked_bootstrap`.
5. Plan czystego przeładowania z aktualnego źródła:
   `node integrations/schedule-import/cli.cjs transform stac.json block.json > normalized.json`,
   `node integrations/schedule-import/cli.cjs fresh normalized.json > fresh-plan.json`,
   zapisać `rpc.p_changes` jako `<katalog planu>/changes.json`.
6. `reload` — [fresh-load.sql](fresh-load.sql): w jednej transakcji sprawdza brak danych
   prywatnych, usuwa wszystkie `events` i wstawia plan z nowymi UUID.
7. `private` — `20261015_personal_overrides`, `20261021_calendar_links`,
   `20261022_calendar_writes`, `20261023_plan_versions_and_hygiene`, `20261024_release_hardening`.
8. `verify` — liczności, brak wierszy bez źródła, największy plan (limit 1000 wierszy API),
   `anon` czyta tylko `events`/`faculties`/`timetable_versions`, FK do `events` = RESTRICT.
9. Nocny import działa na osobnym, produkcyjnym n8n ([compose](../production/n8n/compose.yml),
   kontener `wieikschedule-production-n8n-n8n-1`, panel w tailnecie na porcie 8446).
   `ALERT_EMAIL=<adres> ops/release/n8n-import.sh <kontener n8n>` importuje import
   i workflow alertu (adres podstawiany w locie, nie trafia do repozytorium). W n8n wybrać
   credentiale „wieikschedule Supabase (session pooler)” i „wieikschedule alerts (SMTP)”, potem
   aktywować **oba** workflow — w n8n 2.x nieaktywny workflow alertu nie zostanie wywołany.
   Na koniec deploy aplikacji.

Próba 22.10.2026 na kopii schematu produkcji z 06.09 z ustawieniami Supabase (domyślne
uprawnienia, `rls_auto_enable`, CASCADE): wszystkie kroki w 2,5 s, 7027 wierszy z migawki
15.10, testy SQL `database-test`, `calendar-links-test`, `plan-versions-test` zaliczone.

Wycofanie przed deployem aplikacji: odtworzyć kopię z kroku 1. Po deployu nie usuwać
danych użytkowników; wyłączyć flagi `REACT_APP_PERSONAL_SCHEDULE` i `REACT_APP_CALENDAR_SYNC`.

# E6.1 — wpisy w planie i role

Migracja `20261025_plan_items_and_roles` tylko dodaje obiekty (tabele wpisów, historii, stanu
i ról, funkcje zapisu, wyzwalacze), bez zmian w istniejących danych. Aplikacja jeszcze z nich
nie korzysta, więc deploy nie jest potrzebny.

1. **Kopia:** `pg_dump --schema=public -Fc`.
2. `plan-items` — migracja.
3. `ADMIN_FIREBASE_UID=<UID> … apply.sh grant-admin` — pierwszy admin. UID jest w konsoli
   Firebase → Authentication → Users; konto musi być raz zalogowane w aplikacji. Krok można
   powtórzyć. Pozostałe role nadaje się kodami zaproszeń z aplikacji (E6.2/E6.5).
4. `verify` — `anon` nadal czyta tylko `events`/`faculties`/`timetable_versions`, FK
   `plan_items` do `events` = RESTRICT.
5. **Dopiero po migracji** ponownie zaimportować nocny workflow
   (`ALERT_EMAIL=<adres> ops/release/n8n-import.sh <kontener n8n>`): jego zapytanie czyta
   `plan_items`, więc przed migracją każdy przebieg kończyłby się alertem.

Próba 23.10.2026 na kopii produkcji z 22.10 z otoczeniem Supabase (jak wyżej): pełne E5,
potem E6.1 w 80 ms, `grant-admin` dwukrotnie (bez duplikatu) i z nieznanym UID (odmowa),
`plan-items-test` zaliczony, `verify` bez zmian w dostępie `anon`, RLS na wszystkich tabelach.

Wycofanie: [rollback-plan-items.sql](rollback-plan-items.sql) usuwa wyłącznie obiekty E6.1
i odmawia, dopóki istnieje jakikolwiek wpis albo rola inna niż admin (dane użytkowników nigdy
nie są kasowane po cichu). Najpierw nocny workflow z poprzedniej wersji repozytorium, potem
skrypt. Sprawdzone na tej samej kopii: odmowa przy danych, schemat identyczny jak przed migracją,
ponowne nałożenie migracji działa.

# Konflikty bez pętli PostgREST (20261026)

PostgREST ponawia transakcję bez limitu, gdy funkcja kończy się SQLSTATE `40001`. Zatwierdzenie
wygasłego lub nieaktualnego podglądu (`confirm_schedule_change`) i zapis nieaktualnego wpisu
(`save_plan_items`, `remove_plan_items`) zawieszały więc żądanie, a funkcja wykonywała się tysiące
razy na sekundę (na stagingu 7662 próby w 4 s). Migracja zmienia tylko kod tych błędów na `PT409`:
PostgREST odpowiada wtedy od razu HTTP 409.

```sh
docker run --rm --env-file <plik z DB_URL> -v "$PWD":/repo:ro postgres:17-bookworm \
  sh /repo/ops/release/apply.sh migration 20261026_conflicts_without_retry
```

Bez deployu aplikacji: API rozpoznaje oba kody. Sprawdzone na kopii produkcji (testy SQL, `verify`)
i na stagingu przez prawdziwy PostgREST (`conflict-status-staging-test.cjs`: 409 w 11–28 ms).
Wycofanie: ponownie nałożyć definicje funkcji z migracji 20261015 i 20261025.

# E6.2/E6.3 — API i widok wpisów

API (`api/plan-items/*`) nie wymaga migracji. Widok wpisów jest za flagą `REACT_APP_PLAN_ITEMS`;
weekend w siatce i w przenoszeniu zajęć działa bez flagi.

1. **Kopia**, potem `apply.sh migration 20261027_weekend_changes` (prywatne przeniesienie zajęć
   może trafić na sobotę lub niedzielę) i `apply.sh migration 20261028_series_of_one_kind` (kilka
   wpisów zapisanych razem tworzy serię tylko przy tym samym rodzaju i przedmiocie).
2. Flaga w Vercelu (Production i Preview gałęzi): dopisać `REACT_APP_PLAN_ITEMS=true` do pliku
   źródłowego i wgrać tylko ją, `ONLY=REACT_APP_PLAN_ITEMS` w `vercel-env-upload.cjs`.
3. Deploy (merge do `main`). Flaga wbudowuje się przy buildzie, więc zmiana wymaga nowego deployu.

Wycofanie: flaga `false` i nowy deploy chowa wpisy. Weekend zostaje; 20261027 wycofuje się, nakładając
`validate_schedule_patch` z 20261015, a 20261028 — `save_plan_items` z 20261026.

# E6.6 — serie prywatnych zmian (20261029)

Prywatna zmiana „te i następne” albo „wszystkie w serii” zapisuje osobną zmianę każdego wystąpienia,
w jednej transakcji: wszystkie albo żadna. Nowa funkcja `apply_schedule_changes` wywołuje dla każdego
wystąpienia te same `propose_schedule_change` i `confirm_schedule_change` co pojedyncza zmiana, więc
obowiązują te same sprawdzenia. Do 40 zajęć naraz.

```sh
cd /home/cedwukropek/wieikschedule-release && ENV=~/.config/wieikschedule/ops.env
docker run --rm --user "$(id -u):$(id -g)" --env-file "$ENV" \
  -v /home/cedwukropek/wieikschedule-staging/.staging/backups/production:/out postgres:17-bookworm \
  sh -c 'pg_dump "$SUPABASE_DB_URL" --schema=public -Fc -f /out/prod-before-20261029-$(date -u +%Y%m%dT%H%M%SZ).dump'
docker run --rm --env-file "$ENV" -v "$PWD":/repo:ro postgres:17-bookworm \
  sh -c 'DB_URL="$SUPABASE_DB_URL" sh /repo/ops/release/apply.sh migration 20261029_schedule_change_batches'
```

Migrację nakłada się **przed** deployem aplikacji z E6.6. Bez niej pojedyncze zmiany działają dalej,
a zapis serii kończy się błędem.

Przeglądarka pobiera teraz `source_key` zajęć: z niego bierze identyfikator serii uczelni. Plany
zapisane w przeglądarce w starszym formacie są pobierane na nowo.

Wycofanie: `DROP FUNCTION public.apply_schedule_changes(uuid,jsonb,text);`. Zapisane zmiany zostają.
# E6.7 — agent dodaje kolokwia i terminy

Bez migracji. Podgląd agenta jest podpisany tym samym `SCHEDULE_TOOL_SECRET`, którego używają narzędzia planu
(jest już w Vercelu). Kolejność:

1. Deploy aplikacji (merge do `main`). Tryb „Dodać kolokwium lub termin” pokazuje się każdemu zalogowanemu, ale
   Odysseus bez tego trybu odpowiada komunikatem „nie obsługuje jeszcze tego trybu”, a pozostałe tryby działają.
2. Odysseus: gałąź `feat/plan-items-agent` (od `release/main-instance`) w forku, potem obraz głównej instancji
   tak jak przy E4 (kopia `app.db`, oznaczenie starego obrazu, `up -d --no-build --no-deps odysseus`).

# E6.8 — przypomnienia (20261030)

Nowa tabela `plan_item_preferences` (własne przypomnienia według rodzaju wpisu). Bez wiersza obowiązują
domyślne. Migrację nakłada się **przed** deployem aplikacji z E6.8:

```sh
cd /home/cedwukropek/wieikschedule-release && ENV=~/.config/wieikschedule/ops.env
docker run --rm --user "$(id -u):$(id -g)" --env-file "$ENV" \
  -v /home/cedwukropek/wieikschedule-staging/.staging/backups/production:/out postgres:17-bookworm \
  sh -c 'pg_dump "$SUPABASE_DB_URL" --schema=public -Fc -f /out/prod-before-20261030-$(date -u +%Y%m%dT%H%M%SZ).dump'
docker run --rm --env-file "$ENV" -v "$PWD":/repo:ro postgres:17-bookworm \
  sh -c 'DB_URL="$SUPABASE_DB_URL" sh /repo/ops/release/apply.sh migration 20261030_plan_item_reminders'
```

Feed kalendarza ma format 3 (wpisy z chwilami przypomnień), więc każdy sparowany Odysseus pobierze plan
raz w całości. Wpisy i przypomnienia pokaże Odysseus z gałęzi `feat/plan-items-agent` (E6.7 + E6.8);
starszy Odysseus pomija `entries` i działa jak dotąd.

Wycofanie: `DROP TABLE public.plan_item_preferences;` (po deployu bez E6.8).

# E7 — zmiany zajęć dla grupy (20261031)

Starosta może przenieść, zmienić (sala, prowadzący) albo odwołać zajęcia dla całej grupy. Migracja tylko dodaje
obiekty: tabele `group_schedule_overrides` i `group_schedule_override_history`, wyzwalacz sprawdzający zmianę tak
samo jak prywatną (`validate_schedule_patch`) oraz funkcję `apply_group_schedule_changes` (rola przez
`plan_can_write`, jak przy wpisach grupowych; kontrola wersji; wszystko albo nic). Istniejące dane się nie
zmieniają. Migrację nakłada się **przed** włączeniem flagi:

```sh
cd /home/cedwukropek/wieikschedule-release && ENV=~/.config/wieikschedule/ops.env
docker run --rm --user "$(id -u):$(id -g)" --env-file "$ENV" \
  -v /home/cedwukropek/wieikschedule-staging/.staging/backups/production:/out postgres:17-bookworm \
  sh -c 'pg_dump "$SUPABASE_DB_URL" --schema=public -Fc -f /out/prod-before-20261031-$(date -u +%Y%m%dT%H%M%SZ).dump'
docker run --rm --env-file "$ENV" -v "$PWD":/repo:ro postgres:17-bookworm \
  sh -c 'DB_URL="$SUPABASE_DB_URL" sh /repo/ops/release/apply.sh migration 20261031_group_schedule_changes'
```

Potem w Vercelu (Production) `REACT_APP_GROUP_CHANGES=true` i redeploy. Bez flagi aplikacja nie pyta o zmiany
grupy i działa jak dotąd, więc kod można wdrożyć przed migracją. Plan i eksport ICS w aplikacji pokazują zmiany
grupy. Od 2026-12-29 także kalendarz w Odysseusie (feed, FEED_FORMAT 4) i asystent (narzędzia planu po stronie
serwera, `api/_lib/groupEffective.js`) czytają `group_schedule_overrides` niezależnie od flagi, więc API wymaga
tej migracji.

Wycofanie: flaga na `false` (zmiany znikają z planu, zostają w bazie). Pełne:
`DROP FUNCTION public.apply_group_schedule_changes(uuid,jsonb); DROP TABLE public.group_schedule_override_history,
public.group_schedule_overrides; DROP FUNCTION public.guard_group_schedule_override();`

# Audyt 2026-12 — utwardzenie i szybkość (20261228)

Migracja `20261228_audit_hardening` tylko dodaje obiekty i zmienia domyślne uprawnienia:

- `ALTER DEFAULT PRIVILEGES … REVOKE … FROM anon, authenticated`: nowe tabele, sekwencje i funkcje tworzone
  przez `postgres` nie są już domyślnie dostępne dla klucza anon. Istniejące obiekty się nie zmieniają.
- indeks `events_active_date_idx (date, start_time)` dla tygodnia wszystkich planów (przeglądanie),
- widok `event_directory` (prowadzący, sale, przedmioty z liczbą zajęć) z prawem odczytu dla anon. Aplikacja
  czyta go zamiast całego semestru; bez migracji wraca do starego zapytania, więc kod można wdrożyć wcześniej.

```sh
cd /home/cedwukropek/wieikschedule-release && ENV=~/.config/wieikschedule/ops.env
docker run --rm --user "$(id -u):$(id -g)" --env-file "$ENV" \
  -v /home/cedwukropek/wieikschedule-staging/.staging/backups/production:/out postgres:17-bookworm \
  sh -c 'pg_dump "$SUPABASE_DB_URL" --schema=public -Fc -f /out/prod-before-20261228-$(date -u +%Y%m%dT%H%M%SZ).dump'
docker run --rm --env-file "$ENV" -v "$PWD":/repo:ro postgres:17-bookworm \
  sh -c 'DB_URL="$SUPABASE_DB_URL" sh /repo/ops/release/apply.sh migration 20261228_audit_hardening'
```

Wycofanie: `DROP VIEW public.event_directory; DROP INDEX public.events_active_date_idx;` oraz
`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;` (analogicznie
sekwencje i funkcje), jeśli coś zależało od domyślnych uprawnień.

**Sekrety w Preview.** `vercel-env-upload.cjs` nie wysyła już do Preview klucza service role, klucza Firebase
Admin ani `SCHEDULE_TOOL_SECRET`. Preview dostaje je tylko z osobnego pliku `/secrets/.env.preview` (projekt
stagingowy), a skrypt odmawia, gdy wartości są takie jak produkcyjne. Wpisy produkcyjnych sekretów, które już
są w Preview na Vercelu, trzeba usunąć ręcznie (Settings → Environment Variables, filtr Preview).

# Redesign, etap 3 — nieobecności (20261229)

Nowe tabele, nic istniejącego się nie zmienia: `attendance` (własne „Byłem / Nie byłem” dla wystąpienia zajęć),
`absence_limits` (własny limit na przedmiot) i `group_absence_limits` (limit proponowany grupie przez starostę;
tylko wypełnia pole, każdy zapisuje swój). Zapisuje wyłącznie API (service_role), jak inne prywatne tabele.
Zakładka „Nieobecności” i przyciski obecności pokazują się dopiero z flagą `REACT_APP_ABSENCES=true`, więc kolejność:

1. Migracja (po kopii jak wyżej):
   ```sh
   docker run --rm --env-file "$ENV" -v "$PWD":/repo:ro postgres:17-bookworm \
     sh -c 'DB_URL="$SUPABASE_DB_URL" sh /repo/ops/release/apply.sh migration 20261229_absences'
   ```
2. `REACT_APP_ABSENCES=true` w Vercelu (Production) i ponowny deploy.

Wycofanie: wyłączyć flagę, potem `DROP TABLE public.attendance, public.absence_limits, public.group_absence_limits;`.

# Powiadomienia na telefon (20261230)

Web Push bez zewnętrznej usługi: serwer szyfruje i podpisuje wiadomości sam (`api/_lib/webPush.js`), a wysyła je
`POST /api/plan-items/push-dispatch` co 5 minut, wywoływany przez n8n (crony Vercel Hobby są raz dziennie, a liczba
funkcji się nie zmienia). Nowe tabele `push_subscriptions` i `push_deliveries`, nic istniejącego się nie zmienia.
Wymaga trybu offline (service worker, PR #154). Kolejność:

1. Migracja (po kopii jak wyżej):
   ```sh
   docker run --rm --env-file "$ENV" -v "$PWD":/repo:ro postgres:17-bookworm \
     sh -c 'DB_URL="$SUPABASE_DB_URL" sh /repo/ops/release/apply.sh migration 20261230_push_notifications'
   ```
2. Klucze VAPID, raz na zawsze (nowa para unieważnia wszystkie włączone powiadomienia): `node scripts/vapid-keys.cjs`.
   W Vercelu (tylko Production): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT=mailto:<adres kontaktowy>`,
   `PUSH_DISPATCH_SECRET` (losowe, ≥32 znaki, np. `openssl rand -base64 36`) i `REACT_APP_PUSH_NOTIFICATIONS=true`; redeploy.
3. n8n: import `integrations/push/n8n-push-dispatch.json`, w środowisku n8n `WIEIK_PUSH_DISPATCH_SECRET` (to samo co
   `PUSH_DISPATCH_SECRET`) i opcjonalnie `WIEIK_APP_URL`; aktywować. Ręczne wywołanie zwraca
   `{"ok":true,"subscriptions":…,"messages":…,"sent":…}`.

Wycofanie: wyłączyć workflow i flagę; `DROP TABLE public.push_deliveries, public.push_subscriptions;`.

# Ustawienia z Firestore do Supabase (20261230)

Nowe tabele `user_settings` (ustawienia konta: zestawy grup, widok, kolory) i `ai_credentials` (wybór asystenta
i klucz API, nadal zaszyfrowany przez API, związany z Firebase uid). Logowanie zostaje w Firebase. Aplikacja nie
pobiera już Firestore (ok. 70 KB gzip mniej dla zalogowanych); ustawienia czyta i zapisuje `/api/schedule/settings`.

Okres przejściowy: stare wersje aplikacji otwarte na telefonach nadal czytają i zapisują Firestore. Dlatego API
przy odczycie bierze nowszą z dwóch kopii (nowszą z Firestore przepisuje do Supabase), a każdy zapis wysyła też
do Firestore z tym samym czasem. Dane w Firestore zostają; nic ich nie usuwa.

1. Migracja (po kopii jak wyżej). Kolejność względem wdrożenia nie jest krytyczna: bez tabel API zostaje przy
   Firestore, ale lepiej najpierw migracja:
   ```sh
   docker run --rm --env-file "$ENV" -v "$PWD":/repo:ro postgres:17-bookworm \
     sh -c 'DB_URL="$SUPABASE_DB_URL" sh /repo/ops/release/apply.sh migration 20261230_user_settings'
   ```
2. Wdrożenie aplikacji (merge). Każde konto kopiuje się samo przy pierwszym otwarciu.
3. Kopia wszystkich kont naraz (dla kalendarza i kont, które długo nie otworzą aplikacji), z env zawierającym
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`:
   ```sh
   docker run --rm --env-file <env> -v "$PWD":/repo -w /repo node:22 sh -c \
     'npm ci --omit=dev --ignore-scripts >/dev/null && node ops/release/copy-firestore-settings.cjs'          # liczy
   ... node ops/release/copy-firestore-settings.cjs --write                                                     # kopiuje
   ```
   Można uruchamiać wielokrotnie; nowsza kopia w Supabase nie jest nadpisywana.
4. Po kilku tygodniach (gdy starych kart już nie ma): `LEGACY_FIRESTORE_SETTINGS=off` w Vercelu (Production)
   wyłącza odczyty i zapisy Firestore w API. Dopiero potem można usunąć kolekcje `userSettings` i
   `scheduleAiCredentials` w Firebase (decyzja ręczna).

Wycofanie: revert PR (dane w Firestore są aktualne dzięki podwójnemu zapisowi), potem ewentualnie
`DROP TABLE public.user_settings, public.ai_credentials;`. Uwaga: klucze API zapisane po wdrożeniu są tylko w
Supabase; po wycofaniu trzeba je wpisać ponownie.
