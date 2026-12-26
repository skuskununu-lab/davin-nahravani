/**
 * Häuser, deren Kleidung, Schuhe und Taschen wirklich über 2.500 € kosten. Im Katalog stehen auch falsche Preise
 * (25.12. gefunden: Odlo-Weste 12.595 €, InWear-Mantel 12.498 €, Pullover 16.072.025 €, das ist ein Datum). Ohne diese
 * Liste landen gerade solche Teile in teuren Outfits, weil sie so gut ins Budget passen.
 */
const HOUSES = `acne_studios agnona akris alaia alexandre_birman alexandre_vauthier amina_muaddi amina_rubinacci amiri
ann_demeulemeester aquazzura armani asprey attico attolini balenciaga balmain belstaff berluti blaze_milano blumarine
bode boglioli bogner bontoni bottega_veneta brioni burberry canada_goose canali carolina_herrera caruso casablanca
casadei cavalli celine cesare_attolini chanel chloe chrome_hearts comme_des_garcons connolly corneliani courreges
crockett_jones cucinelli delvaux dior dolce dolce_gabbana doriani dries_van_noten dsquared2 dunhill edward_green
elder_statesman elie_saab elisabetta_franchi erdem ermanno_scervino escada etro fedeli fendi ferragamo ferrari fusalp
gabriela_hearst gaultier gaziano_girling giambattista_valli gianvito_rossi giuseppe_zanotti givenchy golden_goose
goyard gucci haider_ackermann hermes herno iris_von_arnim isabel_marant isaia issey_miyake jacquemus jil_sander
jimmy_choo jitrois john_galliano john_lobb johnstons joseph junya_watanabe khaite kiton lanificio_colombo lanvin
lardini lemaire libertine liska loewe loro_piana louboutin louis_vuitton luca_faloni magda_butrym malo manolo_blahnik
manzoni_24 marchesa margiela marni max_mara mcqueen meindl missoni miu_miu moncler monse moorer moschino moynat mugler
mulberry nina_ricci oscar_de_la_renta palm_angels paris_texas philipp_plein phoebe_philo piacenza prada
proenza_schouler pucci purdey rabanne raf_simons ralph_lauren rene_caovilla rhude rick_owens rochas roger_vivier sacai
saint_laurent salvatore_santoro santoni schiaparelli sergio_rossi simone_rocha simonetta_ravizza sportmax
stefano_bemer stefano_ricci stella_mccartney tagliatore the_row thom_browne tods tom_ford toteme undercover valentino
valextra versace victoria_beckham visvim vivienne_westwood wales_bonner yohji_yamamoto yves_salomon zegna zilli
zimmermann zuhair_murad`;

const NAMES = new RegExp(`\\b(?:${HOUSES.split(/\s+/).join('|').replace(/_/g, ' ?')})\\b`);

/** so viel kostet das auch von kleinen Marken und Vintage-Läden (Davin 25.12.: „Mink oder Vicuña“) */
const RARE = /\b(?:mink|nerz|vicuna|sable|zobel|chinchilla|python|crocodile|krokodil|alligator|shearling)/;
const NOT_REAL = /\b(?:faux|fake|vegan|kunst|print|embossed|effect|look)/;

/** „ALAÏA PARIS“ → „alaia paris“, „Dolce & Gabbana“ → „dolce gabbana“, „Tod's“ → „tods“ */
const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’.]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');

/** Marke und Name des Teils: ein Laden wie „Vestiaire Collective“ nennt das Haus nur im Namen */
export function isLuxury(brand: string, name: string): boolean {
  const text = plain(`${brand} ${name}`);
  return NAMES.test(text) || (RARE.test(text) && !NOT_REAL.test(text));
}
