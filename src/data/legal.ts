/**
 * Datenschutz und Impressum (Davin 20.12.). Nichts erfunden: die Kontaktangaben kommen von Davin.
 * Solange ein Feld leer ist, zeigt die App „Angabe folgt“. Bei jeder neuen Funktion, die Daten nutzt,
 * hier den passenden Abschnitt ergänzen (und STAND anpassen).
 */
import type { Localized } from '@/services/types';

export const LEGAL_CONTACT = {
  /** Vor- und Nachname (oder Firma) – von Davin */
  name: '',
  /** ladungsfähige Anschrift, Zeilen mit \n – von Davin */
  address: '',
  /** E-Mail für Kontakt, Datenschutz und Meldungen – von Davin */
  email: '',
};

export const LEGAL_UPDATED: Localized = { de: 'Dezember 2026', en: 'December 2026' };

export interface LegalSection {
  title: Localized;
  body: Localized;
}

export const PRIVACY: LegalSection[] = [
  {
    title: { de: 'Kurz gesagt', en: 'In short' },
    body: {
      de: 'Outfitbuilder funktioniert ohne Konto. Dein Profil, gespeicherte Outfits, deine Merkliste und Fotos deiner Kleidung liegen auf deinem Gerät. An unseren Server geht nur, was für eine Funktion nötig ist. Name und E-Mail-Adresse speichern wir dort nie.',
      en: 'Outfitbuilder works without an account. Your profile, saved outfits, wishlist and photos of your clothes stay on your device. Our server only receives what a feature needs. We never store your name or email address there.',
    },
  },
  {
    title: { de: 'Outfits erstellen', en: 'Creating outfits' },
    body: {
      de: 'Wenn du Outfits erstellst oder mit dem Berater chattest, schickt die App deine Wünsche (z. B. Anlass, Stil, Budget, Wetter, Größe, Altersgruppe, Chat-Text) an unseren Server. Er läuft bei Expo (EAS Hosting). Der Server fragt die KI Google Gemini und die Produktsuchen Shopify und Channel3 nach passenden, kaufbaren Teilen. Preis und Größen eines Teils fragt er zum Teil direkt beim Shop ab, ohne Angaben zu dir. Diese Anbieter können Daten auch außerhalb der EU verarbeiten, z. B. in den USA. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (die Funktion, die du nutzt).',
      en: 'When you create outfits or chat with the stylist, the app sends your wishes (e.g. occasion, style, budget, weather, size, age group, chat text) to our server, hosted by Expo (EAS Hosting). The server asks the AI Google Gemini and the product searches Shopify and Channel3 for matching, buyable pieces. For some pieces it asks the shop directly for price and sizes, without any details about you. These providers may process data outside the EU, e.g. in the USA. Legal basis: Art. 6(1)(b) GDPR (the feature you use).',
    },
  },
  {
    title: { de: 'Fotos', en: 'Photos' },
    body: {
      de: 'Look-Fotos und Fotos deiner Kleidung schickt die App erst, nachdem du zugestimmt hast, an Google Gemini, damit die KI Stil und Teile erkennt. Die Fotos werden auf unserem Server nicht gespeichert. Rechtsgrundlage: deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), du kannst sie jederzeit widerrufen, indem du keine Fotos mehr nutzt und unter Einstellungen alle Daten löschst.',
      en: 'The app only sends look photos and photos of your clothes to Google Gemini after you agree, so the AI can recognise style and pieces. Our server does not store the photos. Legal basis: your consent (Art. 6(1)(a) GDPR), which you can withdraw at any time by not using photos and deleting all data in Settings.',
    },
  },
  {
    title: { de: '„Am Model“ (KI-Bilder)', en: '“On model” (AI images)' },
    body: {
      de: 'Auf Wunsch erzeugt Google Gemini ein Bild, auf dem ein von der KI erfundenes Model dein Outfit trägt. Dafür werden nur die Fotos der Kleidungsstücke verwendet (Shop-Fotos oder Fotos deiner eigenen Kleidung), kein Foto von dir. Das Bild wird auf deinem Gerät gespeichert.',
      en: 'On request, Google Gemini creates an image of an AI-generated model wearing your outfit. Only the photos of the clothes are used (shop photos or photos of your own clothes), never a photo of you. The image is stored on your device.',
    },
  },
  {
    title: { de: 'Wetter und Standort', en: 'Weather and location' },
    body: {
      de: 'Nur wenn du es erlaubst, nutzt die App deinen ungefähren Ort, auf etwa 10 km gerundet, um das Wetter für dein Outfit des Tages zu finden. Dafür fragt die App direkt bei Bright Sky an (offene Wetterdaten des Deutschen Wetterdienstes). Den Namen des Ortes nennt Apple bzw. Google, dafür schickt dein Handy ihnen den Ort auf etwa 1 km genau. Gibst du unter „Reise“ einen Ort ein, sucht ihn dein Handy ebenfalls über Apple bzw. Google, und die App fragt das Wetter dort bei Bright Sky oder bei NASA POWER (USA) ab, auch das nur auf etwa 10 km gerundet. Dein Standort wird nicht an unseren Server geschickt. Temperatur, Regen und das Reiseziel gehören zu deinen Wünschen (siehe „Outfits erstellen“). Das Wetter merkt sich die App 3 Stunden auf deinem Gerät. Rechtsgrundlage: deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), widerrufbar in den Einstellungen deines Geräts.',
      en: 'Only if you allow it, the app uses your approximate location, rounded to about 10 km, to find the weather for your outfit of the day. It asks Bright Sky directly (open weather data of the German Weather Service). Apple or Google provides the name of the place; for this your phone sends them the location to within about 1 km. If you enter a place under “Trip”, your phone also looks it up through Apple or Google, and the app asks Bright Sky or NASA POWER (USA) for the weather there, again only rounded to about 10 km. Your location is not sent to our server. Temperature, rain and the trip destination are part of your wishes (see “Creating outfits”). The app keeps the weather on your device for 3 hours. Legal basis: your consent (Art. 6(1)(a) GDPR), which you can withdraw in your device settings.',
    },
  },
  {
    title: { de: 'Schutz vor Missbrauch', en: 'Abuse protection' },
    body: {
      de: 'Damit niemand unseren Server überlastet und die Limits für alle gleich gelten, schickt die App bei jeder Anfrage eine zufällige Geräte-Nummer mit. Zusammen mit der IP-Adresse und, wenn du angemeldet bist, deiner Konto-Nummer zählt der Server die Anfragen pro Tag und pro Monat und was sie an KI-Kosten verursachen. Zähler mit IP-Adresse werden nach zwei Tagen automatisch gelöscht, alle anderen 35 Tage nach der letzten Nutzung. Auf dem iPhone liegt die Geräte-Nummer im Schlüsselbund und bleibt dort auch, wenn du die App löschst, damit niemand die Limits durch Neuinstallieren umgeht. Rechtsgrundlage: berechtigtes Interesse an einem sicheren Betrieb (Art. 6 Abs. 1 lit. f DSGVO).',
      en: 'To keep our server from being overloaded and the limits fair for everyone, the app sends a random device number with each request. Together with the IP address and, if you are signed in, your account number, the server counts requests per day and per month and the AI costs they cause. Counters with an IP address are deleted automatically after two days, all others 35 days after the last use. On the iPhone the device number is kept in the keychain and stays there even if you delete the app, so that nobody gets around the limits by reinstalling. Legal basis: legitimate interest in secure operation (Art. 6(1)(f) GDPR).',
    },
  },
  {
    title: { de: 'Konto (Apple oder Google)', en: 'Account (Apple or Google)' },
    body: {
      de: 'Ein Konto ist freiwillig, als Gast bleibt alles auf deinem Gerät. Wenn du dich mit Apple oder Google anmeldest, bekommen wir von dort eine Konto-Nummer und, falls du zustimmst, deinen Vornamen und deine E-Mail-Adresse. Name und E-Mail bleiben auf deinem Gerät. Auf unserem Server (Speicher bei Upstash) liegen unter der Konto-Nummer deine gespeicherten Outfits, deine Merkliste, deine Vorlieben und dein Stil-Profil, damit sie gesichert sind. Fotos aus deinem Schrank bleiben auf dem Gerät. In den Einstellungen kannst du dein Konto jederzeit löschen, dann löschen wir diese Daten sofort. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO (Konto bereitstellen).',
      en: 'An account is optional; as a guest everything stays on your device. When you sign in with Apple or Google we receive an account number from them and, if you agree, your first name and email address. Name and email stay on your device. On our server (storage at Upstash) we keep your saved outfits, wishlist, preferences and style profile under the account number so they are backed up. Photos from your wardrobe stay on the device. You can delete your account at any time in Settings; we then delete this data immediately. Legal basis: Art. 6(1)(b) GDPR (providing the account).',
    },
  },
  {
    title: { de: 'Anonyme Nutzungsstatistik', en: 'Anonymous usage statistics' },
    body: {
      de: 'Damit wir sehen, welche Funktionen genutzt werden, zählen wir einzelne Aktionen (z. B. „Outfits erstellt“, „Outfit gespeichert“) als reine Tages-Summen, dazu bei „App geöffnet“ das System (iOS, Android, Web). Dabei speichern wir keine Geräte-Nummer, keine IP-Adresse, keinen Namen und nichts, womit man dich erkennen könnte, und auf deinem Gerät wird dafür nichts gespeichert. Die Summen liegen bei Upstash und werden nach 400 Tagen gelöscht. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (App verbessern).',
      en: 'To see which features are used, we count individual actions (e.g. “outfits created”, “outfit saved”) as plain daily totals, plus the system (iOS, Android, web) for “app opened”. We store no device number, no IP address, no name and nothing that could identify you, and nothing is stored on your device for this. The totals are kept at Upstash and deleted after 400 days. Legal basis: Art. 6(1)(f) GDPR (improving the app).',
    },
  },
  {
    title: { de: 'Bild melden und Feedback', en: 'Reporting images and feedback' },
    body: {
      de: 'Wenn du ein KI-Bild meldest, speichern wir das Bild, deinen Grund, deine Notiz und die Teile des Outfits, um die Meldung zu prüfen. Wenn du Feedback schickst, speichern wir deine Nachricht mit App-Version, System und Gerätemodell. Gespeichert wird ohne Namen und ohne E-Mail bei Upstash, wir behalten jeweils höchstens die letzten 500 Einträge. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO (Meldungen bearbeiten, App verbessern).',
      en: 'When you report an AI image, we store the image, your reason, your note and the outfit pieces to review it. When you send feedback, we store your message with app version, system and device model. Stored without name or email at Upstash, keeping at most the latest 500 entries each. Legal basis: Art. 6(1)(f) GDPR (handling reports, improving the app).',
    },
  },
  {
    title: { de: 'Shops, Bilder und Links', en: 'Shops, images and links' },
    body: {
      de: 'Produktbilder und Stimmungsfotos lädt die App direkt von den Servern der Shops und von Unsplash, dabei sehen diese deine IP-Adresse. Wenn du auf einen Shop-Link oder „Vinted“ tippst, verlässt du die App. Manche Links sind Partner-Links: Kaufst du etwas, bekommen wir eventuell eine Provision, für dich ändert sich der Preis nicht. Dort gelten die Datenschutzregeln des Shops.',
      en: 'The app loads product images and mood photos directly from shop servers and Unsplash, which see your IP address. Tapping a shop link or “Vinted” leaves the app. Some links are partner links: if you buy something we may earn a commission, the price stays the same for you. The shop’s privacy rules apply there.',
    },
  },
  {
    title: { de: 'Deine Rechte', en: 'Your rights' },
    body: {
      de: 'Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren. Alles, was auf deinem Gerät liegt, löschst du unter Einstellungen → „Alle Daten löschen“. Für alles andere schreib uns an die E-Mail-Adresse oben.',
      en: 'You have the right to access, rectification, erasure, restriction of processing, data portability and objection, and you may complain to a data protection authority. Delete everything on your device in Settings → “Delete all data”. For anything else, email us at the address above.',
    },
  },
];
