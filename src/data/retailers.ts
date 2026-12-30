/**
 * Händler mit vielen Marken im Shopify-Katalog. Der Katalog nennt nur den Shop, darum stand bis 27.12. „Slam Jam“ als Marke
 * bei einem Nike-Schuh, und beim Tauschen ließen sich Marken nicht unterscheiden. Die echte Marke nennt der Händler selbst:
 * im Namen („NEW GIVENCHY YARD SNEAKERS“), im Link („man-loewe-shoes-sneakers-…“) oder in der Beschreibung („con logo Tod's“).
 * Steht sie nirgends, bleibt der Shop: eine Marke zu raten wäre falsch.
 */
const RETAILERS = new Set(
  `AFEW STORE|Al Duca d'Aosta|Antonioli|Asphaltgold|BACKYARD|BASE BLU|Biffi Boutiques|British Attire|Caliroots|Campomoda|Carmenboutique|CULTIZM
Divo Boutique|Dover Street Market London|Eleganza|ERALDO|Extra Butter|Fantasia Moda|Feature|FOOTDISTRICT|Footpatrol|Franzkraler
Galvin for Men|Get the Label|Goodhood|Hollands Country Clothing|Il Bussetto|IsuiT|Italist|Jeanstore|Julian Fashion|Kith|L'Exception
Louis Copeland|Michele Franzese|Mohawk General Store|Mojo Independent|No Man Walks Alone|Nugnes 1920|Oi Polloi|OVERKILL
Pedrinionline|REYER|Robert Old & Co|Rose & Born|size?|Skoaktiebolaget|Slam Jam|SNS|SON OF A STAG|Sorrentino Calzature|Sotto Sotto
Spinnaker|Stadium Goods|Stuarts London|Suit Negozi|Galleria Graffiti|Ginevra calzature|Beige Habilleur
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
Emporio Armani|Giorgio Armani|Max Mara|Herno|Kiton|Brioni|Canali|Boglioli|Lardini|Tagliatore|Ted Baker|Musto|Schöffel
G.H. Bass|Sebago|Tricker's|Loake|Grenson|Sanders|Solovair|Blundstone|Fracap|Astorflex|Buttero|Guidi|Marsell|Officine Creative
Doucal's|Fratelli Rossetti|Magnanni|Hender Scheme|Eytys|Filling Pieces|ETQ|KOIO|P448|Voile Blanche|Pantofola d'Oro|Candice Cooper
Inuikii|Sorel|Teva|Geox|Vagabond|Steve Madden|Sam Edelman|Stuart Weitzman|Sergio Rossi|Le Silla|Vic Matie|Pollini|Castaner
Repetto|Malone Souliers|Wandler|Neous|ATP Atelier|Miista|Alohas|Jamie Haller|Matthew M. Williams|Supplier Earth
JW Anderson|Paul Smith|Boss|Mugler|Balmain|Courreges|Rabanne|Coperni|Chloe|Stella McCartney|Phoebe Philo|Zimmermann|Pucci
Roberto Cavalli|Kenzo|Marine Serre|Alyx|Heron Preston|Rhude|Ksubi|Stussy|Daily Paper|Patta|Aime Leon Dore|Brain Dead|BAPE
Kiko Kostadinov|Craig Green|Martine Rose|Wales Bonner|Simone Rocha|Erdem|Magda Butrym|The Attico|Proenza Schouler|Altuzarra
Gabriela Hearst|Nanushka|Rejina Pyo|Loulou Studio|Anine Bing|Filippa K|Tiger of Sweden|Agolde|Citizens of Humanity|Dunst
Namacheko|Aaron Esh|Salvatore Santoro|PT Torino|PT01|Bugatti|Berner Kuhl|about:blank|Vilebrequin|Isaia|Bazar Deluxe|Filson
Jacob Cohen|Seinse|NN.07|SUN 68|Malo|Wrangler|Norse Projects|Wood Wood|Universal Works|Gramicci|Snow Peak|Fjallraven|Napapijri
Gant|Lacoste|Fred Perry|Baracuta|Lavenham|Mackintosh|Sunspel|John Smedley|Drake's|Drumohr|Zanone|Incotex|Aspesi|Parajumpers
Peuterey|Colmar|Blauer|Duvetica|Paul & Shark|Harmont & Blaine|Dondup|Briglia 1949|Berwich|Santaniello|Xacus|Corneliani|Caruso
Eleventy|Altea|Circolo 1901|Roberto Collina|Fedeli|Gran Sasso|L.B.M. 1911|Pinko|Liu Jo|Twinset|Elisabetta Franchi|Blumarine|MSGM
Seiko|Citizen|Casio|Tissot|Hamilton|Longines|Omega|Tudor|TAG Heuer|Bering|Skagen|Fossil`.split(/[|\n]/);

const plain = (text: string) =>
  ` ${text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’.]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
const KNOWN = BRANDS.map((name) => ({ name, key: plain(name) }));

const firstIn = (text: string, counts = (_before: string, _after: string) => true): string | undefined => {
  const t = plain(text);
  return KNOWN.map(({ name, key }) => ({ name, key, at: t.indexOf(key) }))
    .filter(({ key, at }) => at >= 0 && counts(t.slice(0, at), t.slice(at + key.length)))
    .sort((a, b) => a.at - b.at)[0]?.name;
};
/** In der Beschreibung stehen auch andere Marken („Stoff von Loro Piana“): nur am Anfang oder beim Logo ist es die des Teils */
const isMaker = (before: string, after: string) => /^( the)?$|\b(logo|monogramma?)$/.test(before) || /^logo\b/.test(after);

/** Marke eines Teils: bei Händlern die, die sie im Namen, im Link oder in der Beschreibung nennen, sonst der Shop selbst */
export function brandOf(shop: string, title: string, url: string, description = ''): string {
  if (!RETAILERS.has(shop)) return shop;
  return firstIn(title) ?? firstIn(/\/products\/([^?#]*)/.exec(url)?.[1] ?? '') ?? firstIn(description, isMaker) ?? shop;
}
