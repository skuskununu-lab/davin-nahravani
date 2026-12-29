# Outfitbuilder (Prototyp)

Eine App für **iPhone und Android**: Eine KI stellt dir Outfits zusammen – aus Teilen, die man kaufen kann.

Gebaut mit **React Native + Expo** (eine Codebasis für iOS, Android und Web).

---

## Was der Prototyp schon kann

| Bereich | Was geht | Echt oder Demo? |
|---|---|---|
| **Login** | Mit Apple anmelden (iPhone), ohne Konto ausprobieren | Apple: **echt**. Google: vorbereitet, braucht noch eine eigene App-Version (siehe unten) |
| **Startseite** | Großes Foto oben, **Schnellstart** (ein Tipp auf „Büro“, „Date“ … = sofort 3 Outfits), **Outfit des Tages**, Formular: **Damen/Herren**, **Alter** (in 1-Jahres-Schritten) und **Größe** (Regler), Anlass, Style-Richtung, **Budget-Regler** fürs ganze Outfit (wischen, mit −/+ auf den Euro genau), Wetter, Stoffe, „Mit meiner Kleidung“. Der Knopf „Outfits erstellen“ bleibt unten immer sichtbar | echt |
| **Budget** | Ist eine **harte Grenze**: kein Outfit kostet mehr als eingestellt. Jedes Outfit zeigt „Im Budget“ | echt |
| **Alter & Größe** | Das Alter ändert den Stil: Jüngere bekommen lockerere Teile (Streetwear, sportlich), ab ca. 40 wird es klassischer, ab ca. 50 keine Caps/Hoodies/Fischerhüte. Die Größe wird beim Shop-Link angezeigt („Größe M wählen“). Im Chat geht auch „ich bin 45“ oder „Größe L“ | echt (Regeln nach Umfragen/Studien, siehe `src/data/age.ts`) |
| **Anzeigen** | Auf Start- und Ergebnisseite zeigen Karten, wie **bezahlte Marken-Platzierungen** aussehen würden (immer „Anzeige“) | Beispiel-Inhalte |
| **KI-Chat** (eigener Tab) | Schreiben („Herren-Outfit bis 300 €“, „wärmer“, „für eine Hochzeit“ …), **bis zu 5 Referenzfotos** schicken. Der Chat kennt das Formular, aber **was du im Chat schreibst, gewinnt** (z. B. Herren statt Damen, 300 € statt Luxus). Das Formular bleibt dabei unverändert. Eingabefeld bleibt über der Tastatur sichtbar | **Echte KI (Claude)**, sobald ein Schlüssel eingetragen ist (sieht dann auch die Fotos). Sonst eine einfache Demo-KI |
| **Schrank** (eigener Tab) | Eigene Kleidung **scannen**: Die App prüft das Foto und erkennt Art, Farbe, Muster und Stoff selbst, du korrigierst nur. Bei jedem Produkt steht, wie viele Outfits es mit deinem Schrank ergibt. Mit „Outfit damit bauen“ → die KI stellt ein paar Fragen und baut das Outfit um dein Teil herum | echt (Fotos bleiben auf dem Gerät) |
| **Ergebnis** | 3 Outfits pro Anfrage. Oben **eine Übersicht**: alle Teile **freigestellt** (Hintergrund weg) an einem **unsichtbaren Körper**: jedes Teil in echter Größe an seinem Platz (Oberteil an den Schultern, Hose am Bund, Schuhe darunter, Tasche daneben), offene Jacke über dem Oberteil. Jedes Teil mit Nummer, darunter die **Liste mit denselben Nummern**: Foto, Preis, „Zum Shop“, „Tauschen“. „Neu mischen“ für neue Vorschläge | echt. Das Freistellen macht eine KI auf deinem Mac (siehe unten). Mit Channel3 sind die Shop-Fotos schon freigestellt |
| **Am Model** | Umschalter „Ausgelegt / Am Model“: ein echtes Foto, auf dem ein Model genau dieses Outfit trägt | braucht einen **FASHN-Schlüssel** (ein paar Cent pro Bild). Ohne Schlüssel erklärt die App, was fehlt |
| **Budget zu klein** | Gibt es für das Budget kein ganzes Outfit (z. B. 50 €), sagt die App das klar und bietet „Mit X € neu suchen“ an | echt |
| **Erster Start** | Kurzes Quiz: Damen/Herren, Alter, Größe, Styles, Lieblingsfarben und **optional 1–3 Referenzbilder**. Kann man überspringen | echt |
| **Einstellungen** | **Hell / Dunkel / Wie Handy**, **eigene Vorlieben** als Text („keine Röcke, weite Hosen“), Lieblingsfarben und Farben, die man vermeiden will, Sprache, Vibration, Daten löschen | echt (Vorlieben gelten für jedes Outfit) |
| **Damen / Herren** | Streng getrennt: keine Damen-Teile (z. B. Pumps, Röcke) in Herren-Outfits und umgekehrt | echt |
| **Teile tauschen** | Bei jedem Teil „Tauschen“ → passende Alternativen, die ins Budget passen | echt |
| **Speichern & Teilen** | Outfits speichern (Tab „Gespeichert“), per Teilen-Menü verschicken | echt (Speicher: nur auf dem Gerät) |
| **Geschmack lernen** | Speichern/Tauschen verändern dein Stil-Profil → beeinflusst die nächsten Vorschläge | echt |
| **Produkte** | Echte Teile mit **Shop-Foto**, Preis, Shop-Name und **Direkt-Link zur Produktseite** (Größe wählen, kaufen) | **Echt mit Channel3-Schlüssel** (siehe unten). Ohne Schlüssel: **echte Marken und Modelle** (z. B. Levi's 501, adidas Stan Smith, Loro Piana; `src/data/realProducts.ts`), Preise ungefähr. Der Link führt **direkt auf die Produktseite** (am liebsten deutscher Shop, `src/data/productUrls.ts`). Bild: das flach ausgelegte Foto von der Shopseite (nur Prototyp, `src/data/packshots.ts`), sonst ein Beispielfoto von Unsplash |
| **Sprache** | Deutsch, Englisch umschaltbar in den Einstellungen | echt |

---

## Auf dem iPhone ausprobieren (Schritt für Schritt)

Du brauchst: deinen **MacBook**, dein **iPhone**, beide im **gleichen WLAN**.

### 1. Einmalig vorbereiten (MacBook)

1. **Node.js** installieren: <https://nodejs.org> → Version „LTS“ herunterladen und installieren.
2. Das Programm **Terminal** öffnen (Spotlight: `Cmd + Leertaste`, „Terminal“ tippen).
3. Projekt herunterladen – diese Zeilen nacheinander ins Terminal kopieren und jeweils Enter drücken:

   ```bash
   git clone https://github.com/skuskununu-lab/davin-nahravani.git
   cd davin-nahravani
   npm install
   ```

   > Falls der Mac fragt, ob er „Entwicklertools“ (für `git`) installieren soll: **Ja**.
   >
   > Solange der Pull Request noch nicht übernommen ist, zusätzlich: `git checkout claude/project-thread-gmdxw4`

### 2. Einmalig vorbereiten (iPhone)

Im App Store die App **„Expo Go“** installieren (kostenlos).

### 3. App starten

Im Terminal (im Ordner `davin-nahravani`):

```bash
npx expo start
```

Es erscheint ein **QR-Code**. Öffne auf dem iPhone die **Kamera**, halte sie auf den QR-Code und tippe auf den Hinweis „In Expo Go öffnen“. Fertig – die App läuft auf deinem iPhone. 🎉

- Änderst du etwas am Code, aktualisiert sich die App automatisch.
- Beenden: im Terminal `Ctrl + C`.
- **Klappt die Verbindung nicht?** Dann so starten: `npx expo start --tunnel`
- Im Browser ansehen: im Terminal die Taste `w` drücken.

---

## Echte Produkte einschalten (Channel3, kostenlos)

Damit die App **echte Teile mit Shop-Fotos und Direkt-Links** zeigt, braucht sie eine Produkt-Datenquelle. Wir nutzen **Channel3**: Die kennen Millionen Produkte aus vielen Shops (inkl. Foto, Preis, Verfügbarkeit, Link zur Produktseite) – ganz offiziell.

> **Warum nicht einfach die Fotos direkt von Zalando, Galeria & Co. nehmen?** Die App darf Shop-Seiten nicht einfach auslesen („Scraping“): Das verbieten die Nutzungsbedingungen der Shops, Fotos sind urheberrechtlich geschützt, und Shops blockieren so etwas oft – dann wäre die App im App Store angreifbar und würde ständig kaputtgehen. Channel3 liefert genau diese Shop-Fotos und Links, aber erlaubt und zuverlässig.

1. Kostenloses Konto anlegen auf <https://trychannel3.com> und dort einen **API-Schlüssel** erstellen.
2. Im Projektordner (falls noch nicht da) die Datei `.env` anlegen:
   ```bash
   cp .env.example .env
   ```
3. `.env` öffnen (z. B. mit TextEdit) und eintragen:
   ```
   CHANNEL3_API_KEY=dein-schlüssel
   ```
4. App neu starten (`Ctrl + C`, dann `npx expo start`).

Auf der Startseite steht dann **„Produkte: echt (Channel3)“**.

- Kostenlos sind **1.000 Suchen pro Monat**. Eine Outfit-Anfrage braucht ca. 12–15 Suchen → reicht für ca. **70 Anfragen im Monat**. Gleiche Suchen werden 24 Stunden wiederverwendet (auch zwischen Nutzern, Budgets in Preisstufen), dadurch werden es spürbar mehr. Danach kostet jede Suche ca. 0,7 Cent.
- Ist das Guthaben leer oder Channel3 nicht erreichbar, nimmt die App automatisch wieder die Demo-Produkte und sagt das im Chat.
- Channel3 bekommt einen Teil der Provision, wenn jemand über einen Link kauft. Deshalb steht unter den Outfits ein kurzer **Hinweis auf Provisions-Links** (gesetzlich nötig).
- **So sucht die App:** Für jedes Outfit wählt sie einen Stil (deine Auswahl oder passend zum Anlass) und sucht dazu **live** passende Teile nach aktuellen Trends (`src/data/trends.ts`), z. B. „Herren Penny Loafer Leder braun“. Es gibt keine feste Produktliste mehr – die Auswahl ist so groß wie das Angebot der Shops. Pro Suche kommen bis zu 30 Treffer (kostet gleich viel) → viele Tausch-Optionen. Fotos: flach liegende Teile ohne Model werden bevorzugt.

### Gratis-Suche über Shopify (kommt vor Channel3)

Sind die zwei Shopify-Schlüssel eingetragen, sucht die App zuerst im **Shopify-Katalog**: kostenlos je Suche (Stand 26.12.2026), nur in den ausgesuchten Shops aus `src/services/products/shopifyShops.server.ts`. Findet Shopify nichts oder antwortet nicht, kommt Channel3 dran.

1. Kostenloses Konto auf <https://dev.shopify.com/dashboard> anlegen → **Agents** → **New identity**.
2. **Client ID** und **Client Secret** auf <https://expo.dev> eintragen (Namen `SHOPIFY_CLIENT_ID` und `SHOPIFY_CLIENT_SECRET`, Umgebung **production**, Sichtbarkeit **Sensitive**, nicht Secret), auf dem Mac in `.env`.

- **Testen ohne Konto:** `SHOPIFY_KEYLESS` auf `1` setzen statt der zwei Schlüssel. Laut Shopify ist das nicht für den echten Betrieb gedacht (keine zugesicherte Geschwindigkeit, höchstens 20 Treffer je Suche). **Vor dem Release** durch die Schlüssel ersetzen.
- Preis und Größen fragt die App bei gut der Hälfte der Shops direkt beim Shop (`host` in der Shop-Liste), sonst beim Katalog.
- Grenze des Katalogs: 5 Abfragen pro Sekunde für alle Nutzer zusammen. **Vor dem Release** bei Shopify mehr beantragen.
- Regeln von Shopify: Preis und Bestand höchstens 10 Minuten merken, keine eigene Produkt-Datenbank.
- Weitere Quelle anschließen: ein Eintrag in `src/services/products/sources.server.ts`.

### Live-Suche auch auf dem iPhone (Server ins Internet stellen)

Die App in Expo Go hat keinen eigenen Server. Damit die Live-Suche auch auf dem Handy läuft, kommt der Server zu **EAS Hosting** (Expo, Start kostenlos):

1. Schlüssel **nicht** in den Chat schreiben. Stattdessen auf <https://expo.dev> → Projekt **outfitbuilder** → **Environment variables** → **Add variable**: Name `CHANNEL3_API_KEY`, Wert = dein Schlüssel, Sichtbarkeit **Sensitive**, Umgebung **production**.
2. Auf dem Mac im Projektordner:
   ```bash
   npm run deploy:server
   ```
   Beim ersten Mal fragt EAS nach einer Adresse (z. B. `outfitbuilder`). Am Ende steht die Adresse, z. B. `https://outfitbuilder.expo.app`.
3. Diese Adresse in `app.json` beim Plugin `expo-router` als `origin` eintragen: `["expo-router", { "origin": "https://outfitbuilder.expo.app" }]`, dann ein neues EAS-Update veröffentlichen.
4. Schlüssel geändert? Einfach Schritt 2 noch mal (jede Veröffentlichung nimmt die Schlüssel von dem Moment mit).
5. **Vor dem Release:** In `src/services/limits.ts` bei `LIMITS` den Wert `on` auf `true` stellen und Schritt 2 noch mal machen. Bis dahin gibt es in der Handy-App keine Limits. Dort auch die Notbremse `AI_DAY_CENTS` an die Zahl der Nutzer anpassen.

Das Freistellen von Demo-Fotos (`/api/cutout`) läuft dort nicht – braucht es mit Channel3 auch nicht, die Shop-Fotos sind schon freigestellt.

---

## Echte KI einschalten (Claude)

Ohne Schlüssel läuft eine einfache **Demo-KI**: Sie versteht z. B. „Herren“, „Damen“, „bis 300 €“, „200 € pro Teil“, „15 °C“, „wärmer“, „günstiger“, „elegant“, Farben und Anlässe. Die ganze App funktioniert damit.

Wenn du später die echte KI willst:

1. Konto anlegen auf <https://console.anthropic.com> und dort einen **API-Schlüssel** erstellen (kostet grob 5–10 Cent pro KI-Antwort).
2. In `.env` eintragen:
   ```
   ANTHROPIC_API_KEY=sk-ant-…
   ```
3. App neu starten.

Oben auf der Startseite steht dann **„KI: Claude aktiv“**. Die KI sieht dann auch deine Referenzfotos und Schrank-Fotos und erkennt Kleidungsstücke auf Fotos automatisch.

**Wichtig:** Beide Schlüssel bleiben auf deinem Mac (im Server-Teil der App) und kommen **nie aufs Handy**. Die Datei `.env` wird nicht zu GitHub hochgeladen.

Die KI erfindet keine Produkte: Sie plant das Outfit, die Teile kommen immer aus der Produktquelle. Budget und Damen/Herren werden danach noch einmal **fest geprüft**.

---

## Freisteller (Teile ausschneiden)

Damit die Teile in der Übersicht realistisch übereinanderliegen, schneidet eine kleine KI (Modell „ISNet“, frei nutzbar, Apache-2.0) auf deinem Mac den Hintergrund weg. Das passiert automatisch:

- Beim ersten Mal lädt der Mac das Modell einmal herunter (ca. 170 MB, nach `.cache/models`).
- Jedes ausgeschnittene Bild wird in `.cache/cutouts` gespeichert und danach sofort angezeigt.
- Alles vorab ausschneiden (schneller beim ersten Öffnen): `node scripts/cutout/prepare.mjs`
- Fotos, auf denen das Teil **getragen** wird, eignen sich nicht – die stehen in `NO_CUTOUT` (`src/data/photos.ts`) und werden als normales Foto gezeigt.

Wirklich realistisch für **jedes** Teil wird es mit echten Shop-Fotos (Channel3), weil Shops ihre Ware freigestellt fotografieren.

---

## Welche Konten & Schlüssel du brauchst

| Wofür | Konto / Schlüssel | Kosten (ca.) | Wann nötig |
|---|---|---|---|
| Echte Produkte, Fotos, Direkt-Links | **Channel3** (trychannel3.com) | kostenlos bis 1.000 Suchen/Monat | **jetzt** (als Nächstes) |
| Echte KI im Chat | **Anthropic API** (console.anthropic.com) | nach Verbrauch, grob 5–10 Cent pro KI-Antwort | wenn du willst, App läuft auch ohne |
| App in den **App Store**, Apple-Login in der eigenen App | **Apple Developer Program** | 99 $ pro Jahr | vor dem Release / für TestFlight |
| App in **Google Play** | **Google Play Console** | einmalig ca. 25 $ | vor dem Android-Release |
| **Google-Login** | **Google Cloud Console** (OAuth-Client-IDs für iOS + Android) | kostenlos | mit dem Development Build |
| Builds in der Cloud, Server-Hosting | **Expo-Konto** (EAS Build / EAS Hosting) | Start kostenlos | wenn wir eine eigene App-Version bauen |
| Konten & gespeicherte Outfits in der Cloud | **Supabase** oder **Firebase** | Start kostenlos | wenn Outfits auf allen Geräten da sein sollen |
| Mehr Produkte + eigene Provision (auch Luxus) | **Affiliate-Netzwerke**, z. B. **CJ**, **Rakuten Advertising**, **Awin**, **Impact** (Mytheresa z. B. über CJ und Rakuten) | Anmeldung kostenlos, Shops müssen dich **freigeben** | für echte Produktdaten + Provision |
| Foto „Outfit am Model“ | **FASHN** (fashn.ai), Schlüssel `FASHN_API_KEY` in `.env` | ein paar Cent pro Bild | wenn du die Model-Ansicht willst |

> Hinweis: Viele Affiliate-Programme wollen vor der Freigabe eine Website oder App sehen. Ein guter erster Schritt ist eine einfache Landingpage für Outfitbuilder.

---

## Google-Login einrichten (später)

Google-Login funktioniert **nicht in Expo Go**, sondern nur in einer eigenen App-Version („Development Build“). Die Schritte:

1. Expo-Konto anlegen, dann `npx eas-cli@latest login`.
2. In der Google Cloud Console OAuth-Client-IDs für iOS und Android anlegen.
3. Eine Google-Login-Bibliothek einbauen (z. B. `@react-native-google-signin/google-signin`) und die Funktion `signInWithGoogle` in `src/services/auth/index.ts` ausfüllen.
4. `npx eas-cli@latest build --profile development --platform ios` → auf dem iPhone installieren.

Am besten verbinden wir das gleich mit Supabase oder Firebase, damit Konten und Outfits in der Cloud gespeichert werden.

---

## So ist das Projekt aufgebaut

```
src/
  app/                    Alle Bildschirme (jede Datei = ein Screen)
    login.tsx             Anmeldung
    (tabs)/index.tsx      Startseite: Formular + Ideen-Feed
    (tabs)/chat.tsx       KI-Chat mit Fotos (eigener Tab)
    (tabs)/wardrobe.tsx   Schrank: eigene Kleidung
    (tabs)/saved.tsx      Gespeicherte Outfits
    (tabs)/profile.tsx    Profil, Stil-Profil, Sprache
    wardrobe-add.tsx      Kleidungs-Scan: Kamera, Fotoprüfung, Ergebnis
    results.tsx           Die 3 Outfits
    outfit/[id].tsx       Ein einzelnes Outfit
    api/stylist+api.ts    SERVER: KI (Claude oder Demo) + Produkte (Channel3 oder Demo)
    api/health+api.ts     SERVER: was ist eingerichtet?
    api/wardrobe-detect+api.ts  SERVER: erkennt Kleidung auf Fotos (nur mit Claude)
  components/             Bausteine (OutfitBoard = Übersicht, PieceList = Teile-Liste, AdSlot = Anzeige, Regler …)
  services/
    ai/plan.ts            Outfit-Plan (welche Teile gesucht werden)
    ai/intent.ts          Versteht Budget und Damen/Herren im Chat, prüft Teile
    ai/engine.ts          Demo-KI: Regeln für Wetter, Anlass, Budget, Farben
    ai/demo-stylist.ts    Demo-Antworten im Chat
    ai/claude-stylist.server.ts   Anbindung an Claude (nur Server)
    products/sources.server.ts    Alle Produktquellen, beste zuerst (nur Server)
    products/shopify.server.ts    Echte Produkte über den Shopify-Katalog (nur Server)
    products/channel3.server.ts   Echte Produkte über Channel3 (nur Server)
    products/fulfill.ts   Macht aus dem Plan echte Outfits (mit Regeln)
    products/budget.ts    Hält das Budget ein
    products/index.ts     Demo-Produktquelle
    auth/                 Apple / Google / Demo-Login
    taste.ts              "Die App lernt deinen Geschmack"
  data/catalog.ts         Demo-Produkte
  data/age.ts             Stil nach Alter (mit Quellen)
  data/photos.ts          Echte Beispielfotos (Unsplash) für die Demo-Teile
  data/garments.ts        Kleidungsarten (welche für Damen/Herren)
  i18n/de.ts, en.ts       Alle Texte (Deutsch / Englisch)
  state/AppState.tsx      Zentraler Zustand + Speichern auf dem Gerät
  theme/                  Farben, Abstände, Schriften
```

Texte ändern: `src/i18n/de.ts` (und `en.ts`). Farben ändern: `src/theme/index.ts`.

---

## Befehle für Entwickler

```bash
npm start          # App starten (Expo)
npm test           # automatische Tests
npm run lint       # Code-Prüfung
npm run typecheck  # TypeScript-Prüfung
npm run format     # Code einheitlich formatieren (Prettier)
```

---

## Nächste Schritte (Vorschlag)

1. Neue Version auf dem iPhone testen (vor allem: Chat-Eingabe über der Tastatur, Budget-Regler, Schrank).
2. **Channel3-Konto anlegen** und Schlüssel eintragen → echte Teile mit Shop-Fotos und Direkt-Links.
3. Später: Anthropic-Schlüssel → echte KI, die auch Fotos versteht.
4. Konten in der Cloud (Supabase/Firebase) + Google-Login im Development Build.
5. Affiliate-Netzwerke (Awin, CJ, Rakuten …) für mehr Shops, Luxus-Marken und eigene Provision.
6. FASHN-Schlüssel → „Am Model“-Fotos; später 3D.
7. Marken-Platzierungen auf der Startseite (immer als „Anzeige“ markiert).
8. TestFlight → App Store / Google Play.
