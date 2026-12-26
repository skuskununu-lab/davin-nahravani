/**
 * Stilwissen für die Suche nach echten Produkten (ohne Bezahl-KI).
 *
 * Pro Stil steht hier, welche Teile gerade typisch sind – als Suchbegriffe
 * („Art|Suchtext“). Die App stellt daraus Outfits zusammen und sucht dann im
 * Internet (Produktsuche) echte Teile mit Foto, Preis und Link. So gibt es keine
 * feste Liste: jede Suche liefert andere, aktuelle Produkte.
 *
 * Grundlage: typische Teile der Stile laut Mode-Magazinen und Shops (Stand Dez. 2026),
 * z. B. Old Money = Strick, Bundfaltenhose, Loafer; Streetwear = Hoodie, Baggy Jeans, Retro-Sneaker.
 * Mit echter KI (Claude) plant stattdessen die KI selbst.
 */
import type { Audience, GarmentType, OccasionId, Slot, StyleId } from '@/services/types';

type Pool = Partial<Record<Slot, string[]>>;

export const TRENDS: Record<StyleId, { both: Pool; women?: Pool; men?: Pool }> = {
  oldmoney: {
    both: {
      head: ['cap|Baseball Cap Baumwolle beige'],
      outer: ['coat|Wollmantel camel', 'jacket|Gesteppte Jacke dunkelgrün', 'jacket|Wachsjacke oliv', 'blazer|Blazer Wolle navy'],
      top: [
        'sweater|Kaschmir Pullover Rundhals creme',
        'sweater|Zopfstrick Pullover beige',
        'shirt|Oxford Hemd hellblau',
        'sweater|Strick Polo navy',
        'sweater|Pullover V-Ausschnitt Merino grau',
      ],
      bottom: ['trousers|Bundfaltenhose beige', 'trousers|Chino navy', 'trousers|Stoffhose Wolle grau'],
      shoes: ['loafers|Penny Loafer Leder braun', 'loafers|Loafer Wildleder braun', 'boots|Chelsea Boots Wildleder braun'],
      accessory: ['scarf|Kaschmir Schal camel', 'bag|Ledertasche braun'],
    },
    women: {
      top: ['shirt|Seidenbluse creme', 'sweater|Strickjacke Kaschmir creme'],
      bottom: ['skirt|Midirock Plissee camel', 'trousers|Weite Hose Wolle creme'],
      shoes: ['loafers|Horsebit Loafer schwarz', 'heels|Slingback Pumps beige'],
      accessory: ['bag|Handtasche Leder schwarz'],
    },
  },
  minimal: {
    both: {
      head: ['beanie|Feinstrick Mütze schwarz'],
      outer: ['coat|Wollmantel schwarz lang', 'coat|Trenchcoat beige', 'jacket|Overshirt Wolle grau'],
      top: [
        'tshirt|T-Shirt schwer Baumwolle weiß',
        'sweater|Merino Pullover schwarz',
        'shirt|Hemd weiß Popeline',
        'tshirt|T-Shirt schwarz',
      ],
      bottom: ['trousers|Gerade Hose schwarz', 'jeans|Straight Jeans schwarz', 'trousers|Weite Hose grau'],
      shoes: ['sneakers|Leder Sneaker weiß minimalistisch', 'boots|Chelsea Boots Leder schwarz', 'loafers|Loafer Leder schwarz'],
      accessory: ['bag|Tote Bag Leder schwarz', 'scarf|Schal Wolle grau'],
    },
    women: {
      top: ['tshirt|Rippshirt weiß', 'sweater|Rollkragenpullover creme'],
      bottom: ['skirt|Midirock Satin schwarz'],
      shoes: ['heels|Pumps spitz schwarz'],
    },
  },
  streetwear: {
    both: {
      head: ['cap|Baseball Cap schwarz', 'beanie|Beanie grau', 'bucket|Bucket Hat schwarz'],
      outer: ['jacket|Puffer Jacke schwarz', 'jacket|Varsity Jacke', 'jacket|Denim Jacke oversized', 'jacket|Bomberjacke oliv'],
      top: [
        'hoodie|Hoodie oversized grau',
        'tshirt|Oversized T-Shirt Print',
        'hoodie|Hoodie schwarz',
        'sweater|Sweatshirt Rundhals braun',
      ],
      bottom: ['jeans|Baggy Jeans blau', 'trousers|Cargohose oliv', 'trousers|Jogginghose grau', 'jeans|Loose Fit Jeans schwarz'],
      shoes: [
        'sneakers|New Balance 550 weiß',
        'sneakers|Nike Air Force 1 weiß',
        'sneakers|adidas Samba schwarz',
        'sneakers|Chunky Sneaker grau',
        'boots|Dr. Martens 1460 schwarz',
      ],
      accessory: ['bag|Crossbody Bag schwarz'],
    },
  },
  smartcasual: {
    both: {
      outer: [
        'jacket|Overshirt Wolle beige',
        'blazer|Blazer unstrukturiert navy',
        'jacket|Harrington Jacke',
        'coat|Wollmantel grau',
        'jacket|Steppjacke navy',
      ],
      top: [
        'shirt|Oxford Hemd weiß',
        'sweater|Strickpullover Merino navy',
        'tshirt|Polo Shirt Piqué navy',
        'shirt|Leinenhemd hellblau',
      ],
      bottom: ['trousers|Chino beige', 'jeans|Slim Jeans dunkelblau', 'trousers|Bundfaltenhose grau'],
      shoes: ['sneakers|Leder Sneaker weiß', 'loafers|Loafer Wildleder braun', 'boots|Desert Boots beige'],
      accessory: ['bag|Leder Rucksack braun'],
    },
    women: {
      top: ['shirt|Bluse weiß oversized'],
      bottom: ['trousers|Weite Hose beige'],
      shoes: ['loafers|Loafer Leder schwarz'],
    },
  },
  sporty: {
    both: {
      head: ['cap|Sport Cap schwarz'],
      outer: ['jacket|Trainingsjacke retro', 'jacket|Windbreaker', 'jacket|Fleecejacke', 'jacket|Winterjacke mit Kapuze schwarz'],
      top: ['tshirt|Funktionsshirt', 'hoodie|Hoodie Zip grau', 'sweater|Sweatshirt Rundhals grau'],
      bottom: ['trousers|Jogginghose schwarz', 'shorts|Sportshorts schwarz', 'trousers|Trackpants'],
      shoes: ['sneakers|ASICS GEL-1130', 'sneakers|Laufschuh', 'sneakers|New Balance 530', 'sneakers|Onitsuka Tiger Mexico 66'],
      accessory: ['bag|Sporttasche'],
    },
  },
  classic: {
    both: {
      outer: ['coat|Mantel Wolle navy', 'coat|Trenchcoat beige', 'blazer|Blazer schwarz'],
      top: ['shirt|Hemd weiß', 'sweater|Feinstrick Pullover navy', 'shirt|Hemd hellblau'],
      bottom: ['trousers|Anzughose grau', 'trousers|Stoffhose schwarz', 'jeans|Gerade Jeans dunkelblau'],
      shoes: ['loafers|Loafer Leder schwarz', 'boots|Chelsea Boots Leder braun', 'loafers|Derby Schuhe Leder braun'],
      accessory: ['bag|Ledertasche schwarz', 'scarf|Schal Wolle navy'],
    },
    women: {
      top: ['shirt|Bluse Seide weiß'],
      bottom: ['skirt|Bleistiftrock schwarz'],
      shoes: ['heels|Pumps Leder schwarz'],
      accessory: ['bag|Handtasche Leder camel'],
    },
  },
  boho: {
    both: {
      head: ['bucket|Hut Stroh'],
      outer: ['jacket|Wildlederjacke braun', 'jacket|Strickjacke grob', 'jacket|Lammfelljacke braun', 'coat|Wollmantel camel'],
      top: ['shirt|Leinenhemd creme', 'sweater|Häkel Pullover', 'shirt|Bluse bestickt'],
      bottom: ['trousers|Leinenhose weit creme', 'jeans|Flared Jeans'],
      shoes: ['boots|Cowboy Boots braun', 'boots|Wildleder Stiefeletten', 'sneakers|Sneaker Wildleder beige'],
      accessory: ['bag|Fransen Tasche Wildleder', 'bag|Korbtasche'],
    },
    women: {
      top: ['shirt|Bluse Rüschen weiß'],
      bottom: ['skirt|Maxirock geblümt', 'skirt|Midirock Wildleder braun'],
    },
  },
  avantgarde: {
    both: {
      head: ['beanie|Beanie Mohair'],
      outer: ['coat|Oversized Mantel schwarz', 'jacket|Lederjacke schwarz', 'jacket|Asymmetrische Jacke'],
      top: ['tshirt|Oversized Shirt drapiert schwarz', 'sweater|Strick Pullover grob grau', 'shirt|Hemd asymmetrisch'],
      bottom: ['trousers|Ballonhose schwarz', 'jeans|Wide Leg Jeans', 'trousers|Hose Plissee schwarz'],
      shoes: ['boots|Plateau Stiefel schwarz', 'sneakers|Chunky Sneaker schwarz', 'boots|Derby Plateau Leder'],
      accessory: ['bag|Tasche skulptural'],
    },
    women: {
      bottom: ['skirt|Asymmetrischer Rock schwarz'],
      shoes: ['heels|Pumps skulptural'],
    },
  },
};

/** Ohne gewählten Stil: passende Stile zum Anlass (für Abwechslung zwischen den 3 Outfits). */
export const OCCASION_STYLES: Record<OccasionId | 'none', StyleId[]> = {
  none: ['minimal', 'streetwear', 'smartcasual', 'oldmoney'],
  everyday: ['minimal', 'streetwear', 'smartcasual'],
  office: ['smartcasual', 'classic', 'oldmoney'],
  date: ['minimal', 'smartcasual', 'oldmoney'],
  party: ['avantgarde', 'minimal', 'streetwear'],
  wedding: ['classic', 'oldmoney', 'minimal'],
  sport: ['sporty', 'streetwear'],
  travel: ['smartcasual', 'minimal', 'sporty'],
  interview: ['classic', 'smartcasual', 'minimal'],
};

/** Alle Suchbegriffe eines Stils für einen Bereich (für Damen oder Herren). */
export function trendPieces(style: StyleId, gender: Audience, slot: Slot): { type: GarmentType; text: string }[] {
  const t = TRENDS[style];
  return [...(t.both[slot] ?? []), ...(t[gender]?.[slot] ?? [])].map((entry) => {
    const [type, text] = entry.split('|');
    return { type: type as GarmentType, text };
  });
}
