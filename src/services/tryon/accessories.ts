/**
 * Accessoires am Model (Davin 22.12.: ein Schal wurde wie eine Jacke dargestellt). Bisher stand im Auftrag an die
 * Bild-KI nur „accessory“ – jetzt steht dort, was es ist und wie man es trägt. Kein zusätzlicher Aufruf, kein Extrabild.
 */
interface Kind {
  /** Wörter im Produktnamen (deutsch/englisch), wichtiger als die grobe Art aus der App */
  words: RegExp;
  type?: string;
  /** steht in der Teile-Liste statt „accessory“ / „headwear“ */
  name: string;
  /** wie es getragen wird */
  worn: string;
}

const KINDS: Kind[] = [
  {
    words: /armbanduhr|\buhr\b|chronograph|wrist\s?watch|\bwatch\b(?!\s*(hat|cap|beanie))/i,
    type: 'watch',
    name: 'wristwatch',
    worn: 'The wristwatch sits on one wrist at its real, natural size, with the dial facing outwards and the sleeve just above it.',
  },
  {
    words: /gürtel|\bbelt\b/i,
    type: 'belt',
    name: 'belt',
    worn: 'The belt runs through the belt loops at the waistband of the trousers or skirt with its buckle in the middle – not over the jacket and not as a strap.',
  },
  {
    words: /handschuh|gloves?\b/i,
    name: 'gloves',
    worn: 'The gloves are a pair: worn on both hands or held together in one hand.',
  },
  {
    words: /sonnenbrille|sunglasses|\bbrille\b/i,
    type: 'sunglasses',
    name: 'glasses',
    worn: 'The glasses sit on the nose and ears.',
  },
  {
    words: /halskette|\bkette\b|necklace|collier|\bpendant\b|anhänger/i,
    name: 'necklace',
    worn: 'The necklace lies around the neck at its real length and thickness, visible above the neckline or on the top.',
  },
  {
    words: /armband\b|armreif|armkette|bracelet|\bbangle\b/i,
    name: 'bracelet',
    worn: 'The bracelet sits on one wrist at its real size.',
  },
  {
    words: /ohrring|creolen|ohrstecker|earrings?\b/i,
    name: 'earrings',
    worn: 'The earrings are worn as a pair, one on each ear, at their real size.',
  },
  {
    words: /\bring\b|siegelring|fingerring/i,
    name: 'ring',
    worn: 'The ring sits on one finger at its real size.',
  },
  {
    words: /schmuck|jewell?e?ry/i,
    type: 'jewelry',
    name: 'jewellery',
    worn: 'The piece of jewellery is worn the way it is made, at its real, small size.',
  },
  {
    words: /krawatte|\bfliege\b|bow\s?tie|\bneck\s?tie\b|\btie\b/i,
    name: 'tie',
    worn: 'The tie is knotted at the collar of the shirt and hangs down the middle of the chest, under the jacket.',
  },
  {
    words: /schal\b|halstuch|\bscarf\b|\bscarves\b/i,
    type: 'scarf',
    name: 'scarf',
    worn: 'The scarf is one separate long piece of fabric: loosely wrapped or draped once around the neck, both ends hanging down in front of the chest. It is NOT a jacket, coat, cape, vest, hood, collar or lining, it covers only the neck and a narrow strip of the chest, and its colour and pattern do not spread to any other garment.',
  },
  {
    words: /tasche|rucksack|\bbag\b|\btote\b|clutch|backpack|crossbody/i,
    type: 'bag',
    name: 'bag',
    worn: 'The bag is carried the way it is made: by its handles in one hand or on the forearm, or by its own strap over the shoulder, at its real size, without hiding the outfit.',
  },
  {
    words: /mütze|beanie/i,
    type: 'beanie',
    name: 'beanie',
    worn: 'The beanie sits on the head, face fully visible.',
  },
  {
    words: /\bcap\b|kappe|baseball/i,
    type: 'cap',
    name: 'cap',
    worn: 'The cap sits on the head with the visor to the front, face fully visible.',
  },
  {
    words: /\bhut\b|fischerhut|bucket|\bhat\b/i,
    type: 'bucket',
    name: 'hat',
    worn: 'The hat sits on the head, face fully visible.',
  },
];

interface Part {
  slot: string;
  type?: string;
  label?: string;
}

function kindOf(p: Part): Kind | undefined {
  if (p.slot !== 'accessory' && p.slot !== 'head') return undefined;
  const name = p.label ?? '';
  const byType = p.type ? KINDS.find((k) => k.type === p.type) : undefined;
  // Kopfbedeckungen heißen manchmal „Watch Hat“; dort zählt zuerst die Art aus der App
  if (p.slot === 'head') return byType ?? KINDS.slice(-3).find((k) => k.words.test(name));
  return KINDS.find((k) => k.words.test(name)) ?? byType;
}

/** „scarf“ statt „accessory“; unbekannt → undefined (dann bleibt das bisherige Wort) */
export function accessoryName(p: Part): string | undefined {
  return kindOf(p)?.name;
}

/** Trage-Regeln nur für die Accessoires, die wirklich dabei sind; ohne Accessoires leer (Auftrag bleibt unverändert) */
export function accessoryRules(parts: Part[]): string {
  const kinds = [...new Set(parts.map(kindOf).filter((k): k is Kind => !!k))];
  if (!kinds.length) return '';
  return `Accessories: ${kinds.map((k) => k.worn).join(' ')} Every accessory stays its own separate object with the real shape, size and purpose shown in its photo, is never merged into or turned into another garment, and does not change how the other products look.\n`;
}
