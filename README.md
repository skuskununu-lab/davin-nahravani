# Outfitbuilder (Prototyp)

Eine App für **iPhone und Android**: Eine KI stellt dir Outfits zusammen – aus Teilen, die man kaufen kann.

Gebaut mit **React Native + Expo** (eine Codebasis für iOS, Android und Web).

---

## Was der Prototyp schon kann

| Bereich | Was geht | Echt oder Demo? |
|---|---|---|
| **Login** | Mit Apple anmelden (iPhone), ohne Konto ausprobieren | Apple: **echt**. Google: vorbereitet, braucht noch eine eigene App-Version (siehe unten) |
| **Startseite** | Formular: Für (Damen/Herren/Unisex), Anlass, Style-Richtung, Budget, Wetter (Temperatur + Regen), Stoffe | echt |
| **Ideen-Feed** | Inspirationen antippen → gehen an die KI. Eine Karte zeigt, wie eine **bezahlte Marken-Platzierung** aussehen würde („Anzeige“) | Beispiel-Inhalte |
| **KI-Chat** (Knopf unten rechts) | Schreiben („wärmer“, „günstiger“, „für eine Hochzeit“ …), **bis zu 3 Referenzfotos** schicken, Outfits verfeinern | **Echte KI (Claude)**, sobald ein Schlüssel eingetragen ist. Sonst eine einfache Demo-KI |
| **Ergebnis** | 3 Outfits pro Anfrage. **Flat-Lay** (Teile übereinander), nach links wischen → **Figur**, die man drehen kann (vorne/Seite/hinten) | Figur: gezeichnet (v1). Später KI-Bilder, dann echtes 3D |
| **Teile tauschen** | Bei jedem Teil „Tauschen“ → passende Alternativen | echt |
| **Speichern & Teilen** | Outfits speichern (Tab „Gespeichert“), per Teilen-Menü verschicken | echt (Speicher: nur auf dem Gerät) |
| **Geschmack lernen** | Speichern/Tauschen/Inspirationen verändern dein Stil-Profil → beeinflusst die nächsten Vorschläge (siehe Tab „Profil“) | echt |
| **Produkte** | Preise, Marken, Stoffe, „Zum Shop“-Link | **Demo-Produkte** (erfundene Marken). Der Link sucht ähnliche **echte** Teile in der Google-Shopping-Suche |
| **Sprache** | Deutsch, Englisch umschaltbar im Profil | echt (weitere Sprachen leicht ergänzbar) |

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

## Echte KI einschalten (Claude)

Ohne Schlüssel läuft eine einfache **Demo-KI** (versteht Wörter wie „wärmer“, „günstiger“, „elegant“, Farben, Anlässe). Für die echte KI:

1. Konto anlegen auf <https://console.anthropic.com> und dort einen **API-Schlüssel** erstellen (kostet grob 5–10 Cent pro KI-Antwort).
2. Im Projektordner die Datei `.env.example` kopieren und `.env` nennen:
   ```bash
   cp .env.example .env
   ```
3. Die Datei `.env` öffnen (z. B. mit TextEdit) und den Schlüssel eintragen:
   ```
   ANTHROPIC_API_KEY=sk-ant-…
   ```
4. App neu starten (`Ctrl + C`, dann `npx expo start`).

Oben auf der Startseite steht dann **„KI: Claude aktiv“**.

**Wichtig:** Der Schlüssel bleibt auf deinem Mac (im Server-Teil der App) und kommt **nie aufs Handy**. Die Datei `.env` wird nicht zu GitHub hochgeladen.

Die KI wählt nur Teile aus der Produktliste aus – sie kann also keine Produkte erfinden.

---

## Welche Konten & Schlüssel du brauchst

| Wofür | Konto / Schlüssel | Kosten (ca.) | Wann nötig |
|---|---|---|---|
| Echte KI im Chat | **Anthropic API** (console.anthropic.com) | nach Verbrauch, grob 5–10 Cent pro KI-Antwort | jetzt schon nutzbar |
| App in den **App Store**, Apple-Login in der eigenen App | **Apple Developer Program** | 99 $ pro Jahr | vor dem Release / für TestFlight |
| App in **Google Play** | **Google Play Console** | einmalig ca. 25 $ | vor dem Android-Release |
| **Google-Login** | **Google Cloud Console** (OAuth-Client-IDs für iOS + Android) | kostenlos | mit dem Development Build |
| Builds in der Cloud, Server-Hosting | **Expo-Konto** (EAS Build / EAS Hosting) | Start kostenlos | wenn wir eine eigene App-Version bauen |
| Konten & gespeicherte Outfits in der Cloud | **Supabase** oder **Firebase** | Start kostenlos | wenn Outfits auf allen Geräten da sein sollen |
| Echte Produkte (auch Luxus) | **Affiliate-Netzwerke**, z. B. **CJ**, **Rakuten Advertising**, **Awin**, **Impact** (Mytheresa z. B. über CJ und Rakuten) | Anmeldung kostenlos, Shops müssen dich **freigeben** | für echte Produktdaten + Provision |
| Shopping-Suche als Ergänzung | eine **offizielle Shopping-Such-API** (Anbieter + Nutzungsbedingungen prüfen) | meist kostenpflichtig | wenn ein Shop in keinem Netzwerk ist |
| KI-Bilder der Figur (vorne/Seite/hinten) | ein **Bild-KI-Dienst** | pro Bild | nächste Ausbaustufe |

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
    (tabs)/index.tsx      Startseite: Formular + Ideen-Feed + Chat-Knopf
    (tabs)/saved.tsx      Gespeicherte Outfits
    (tabs)/profile.tsx    Profil, Stil-Profil, Sprache
    chat.tsx              KI-Chat mit Fotos
    results.tsx           Die 3 Outfits
    outfit/[id].tsx       Ein einzelnes Outfit
    api/stylist+api.ts    SERVER: hier spricht die App mit Claude
    api/health+api.ts     SERVER: ist die echte KI eingerichtet?
  components/             Bausteine (Flat-Lay, Figur, Produktzeile, Buttons …)
  services/
    ai/engine.ts          Demo-KI: Regeln für Wetter, Anlass, Budget, Farben
    ai/claude-stylist.server.ts   Anbindung an Claude (nur Server)
    products/             Produkt-Quellen (heute: Demo-Katalog)
    auth/                 Apple / Google / Demo-Login
    taste.ts              "Die App lernt deinen Geschmack"
  data/catalog.ts         Demo-Produkte
  data/inspiration.ts     Ideen-Feed (inkl. Beispiel-Anzeige)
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
```

---

## Nächste Schritte (Vorschlag)

1. Auf dem iPhone ausprobieren, Feedback sammeln.
2. Anthropic-Schlüssel eintragen → echte KI testen, auch mit Referenzfotos.
3. Konten in der Cloud (Supabase/Firebase) + Google-Login im Development Build.
4. Bei Affiliate-Netzwerken bewerben → echte Produkte statt Demo-Katalog.
5. KI-generierte Bilder für die Figur (vorne/Seite/hinten), später 3D.
6. „Eigene Kleidung hochladen“.
7. Marken-Platzierungen auf der Startseite (immer als „Anzeige“ markiert).
8. TestFlight → App Store / Google Play.
