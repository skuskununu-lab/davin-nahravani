/**
 * Händler mit vielen Marken im Shopify-Katalog. Der Katalog nennt nur den Shop, darum stand bis 27.12. „Slam Jam“ als Marke
 * bei einem Nike-Schuh, und beim Tauschen ließen sich Marken nicht unterscheiden. Die echte Marke nennt der Händler selbst:
 * im Namen („NEW GIVENCHY YARD SNEAKERS“) oder im Link („man-loewe-shoes-sneakers-…“). Steht sie dort nicht, bleibt der Shop.
 */
const RETAILERS = new Set(
  `AFEW STORE|Al Duca d'Aosta|Antonioli|Asphaltgold|BACKYARD|BASE BLU|Biffi Boutiques|Caliroots|Campomoda|Carmenboutique|CULTIZM
Divo Boutique|Dover Street Market London|Eleganza|ERALDO|Extra Butter|Fantasia Moda|Feature|FOOTDISTRICT|Footpatrol|Franzkraler
Galvin for Men|Get the Label|Goodhood|Hollands Country Clothing|Il Bussetto|IsuiT|Italist|Jeanstore|Julian Fashion|Kith|L'Exception
Louis Copeland|Michele Franzese|Mohawk General Store|Mojo Independent|No Man Walks Alone|Nugnes 1920|Oi Polloi|OVERKILL
Pedrinionline|REYER|Rose & Born|size?|Skoaktiebolaget|Slam Jam|SNS|SON OF A STAG|Sotto Sotto|Stadium Goods|Stuarts London
The Outnet|TheDoubleF|Tower-London|Undefeated|UP THERE|Urban Industry|Voo Store|WARDOW|WatchNation|Wise Boutique Shop`.split(
    /[|\n]/,
  ),
);

/** Marken, die diese Händler führen. Namen, die auch etwas anderes heißen („On“, „Joseph“), fehlen mit Absicht. */
const BRANDS =
  `Nike|Jordan|adidas|New Balance|Reebok|Vans|Converse|Puma|ASICS|Salomon|HOKA|Birkenstock|Clarks|Timberland|Dr. Martens|UGG
Moon Boot|Keen|Kickers|Saucony|Mizuno|Onitsuka Tiger|Diadora|Karhu|Fila|Crocs|Merrell|Suicoke|Camper|Novesta|Superga|Veja
Maison Margiela|MM6|Rick Owens|Loewe|Prada|Miu Miu|Tom Ford|Valentino|Saint Laurent|Alexander McQueen|Givenchy|Gucci|Balenciaga
Bottega Veneta|Burberry|Celine|Fendi|Dolce & Gabbana|Versace|Ferragamo|Tod's|Hogan|Golden Goose|Jimmy Choo|Manolo Blahnik
Christian Louboutin|Gianvito Rossi|Giuseppe Zanotti|Amina Muaddi|Aquazzura|Casadei|Roger Vivier|Marni|Jil Sander|Lemaire|Lanvin
Dries Van Noten|Ann Demeulemeester|Acne Studios|Our Legacy|Isabel Marant|Jacquemus|Off-White|Palm Angels|Amiri|Fear of God
Toteme|The Row|Khaite|Loro Piana|Brunello Cucinelli|Zegna|Santoni|Church's|Crockett & Jones|Edward Green|Alden|Red Wing|Paraboot
Diemme|ROA|Common Projects|Axel Arigato|Autry|Premiata|Philippe Model|Moncler|Stone Island|C.P. Company|Canada Goose|Barbour
Belstaff|Woolrich|Ralph Lauren|Tommy Hilfiger|Hugo Boss|Calvin Klein|Levi's|Carhartt|Dickies|The North Face|Patagonia|Arc'teryx
Comme des Garçons|Issey Miyake|Yohji Yamamoto|Undercover|Sacai|Junya Watanabe|Needles|Engineered Garments|Kapital|Visvim|orSlow
Ganni|Stine Goya|Paloma Wool|LOQ|Femme LA|Aeyde|By Far|A.P.C.|AMI Paris|Maison Kitsuné|Dsquared2|Diesel|Moschino|Missoni|Etro
Emporio Armani|Giorgio Armani|Max Mara|Herno|Kiton|Brioni|Canali|Boglioli|Lardini|Tagliatore|Ted Baker|Musto|Schöffel|Aran
Seiko|Citizen|Casio|Tissot|Hamilton|Longines|Omega|Tudor|TAG Heuer|Bering|Skagen|Fossil`.split(/[|\n]/);

const plain = (text: string) =>
  ` ${text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’.]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
const KNOWN = BRANDS.map((name) => ({ name, key: plain(name) }));

const firstIn = (text: string): string | undefined => {
  const t = plain(text);
  return KNOWN.map(({ name, key }) => ({ name, at: t.indexOf(key) }))
    .filter(({ at }) => at >= 0)
    .sort((a, b) => a.at - b.at)[0]?.name;
};

/** Marke eines Teils: bei Händlern die, die sie im Namen oder Link nennen, sonst der Shop selbst */
export function brandOf(shop: string, title: string, url: string): string {
  if (!RETAILERS.has(shop)) return shop;
  return firstIn(title) ?? firstIn(/\/products\/([^?#]*)/.exec(url)?.[1] ?? '') ?? shop;
}
