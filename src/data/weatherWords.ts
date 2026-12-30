/**
 * Woran man am Namen eines Teils sieht, für welches Wetter es taugt. Die Shops schreiben auf Englisch, Deutsch, Italienisch,
 * Französisch, Spanisch, Niederländisch und Skandinavisch (27.12.: bei 5 °C kam „Giacca in pile“ durch, Italienisch für Fleece).
 */

/** ohne Ärmel: zählt nie als Jacke */
export const VEST =
  /\b(?:gilets?|vests?|waistcoat|body.?warmer|sleeveless|smanicat[oa]|chaleco|bodywarmer)\b|westen?\b|ärmellos|sans manches/i;

/** hält im Winter nicht warm … */
export const THIN_OUTER = new RegExp(
  [
    /blazer|sakko|\bsuit jacket|anzugjacke|trench|overshirt|shacket|shirt.?jacket|hemdjacke|überhemd|surchemise|denim|jeans|jersey|trucker|varsity|college|letterman|harrington|track.?(?:jacket|top)|trainingsjacke|wind.?breaker|windjacke|coach.?jac?k|chore|fleece|cardigan|strickjacke|hoodie|sweat.?jac?k|mid.?layer|soft.?shell|\brain(?!bow)|\bregen(?!er)|light.?weight|\bleicht|\blinen|\bleinen/,
    // Fleece, Sweat und Strick
    /\bin pile\b|(?:giacca|giubb\w+|jacket|felpa|zip) (?:in )?pile\b(?!.?lin)|\bpolaire\b|\bpolar(?:e|jacke)?\b(?! ?(?:bear|skate|parka|down))|\bfelpa|sudadera|\bfliis/,
    // Jeans, Hemdjacke, Sakko
    /en jean\b|vaquer[oa]|spijkerjas|sovracamicia|sobrecamisa|skjort|americana\b|\bcolbert\b/,
    // Regen und Wind
    /imperm[eé]ab|antipioggia|chubasquero|coupe.?vent|cortavientos|antivento|regnja|regnjakk|vindja|skaljack|skaljakk/,
    // leicht, Leinen
    /\blegger[oa]\b|\bl[eé]g[eè]re?\b|\bliger[oa]\b|\blino\b|\ben lin\b|zomerjas/,
  ]
    .map((r) => r.source)
    .join('|'),
  'i',
);
/** … außer, der Name sagt etwas anderes */
export const WARM_OUTER = new RegExp(
  [
    /\b(?<!button.)down\b|daune|\bpuff(?!.?(?:sleeve|ärmel))|\bpadded(?!.?shoulder)|wattiert|gepolstert|rembourr|quilt|stepp|(?<!un)gefüttert|(?:fleece|wool|warm|pile).?lin(?:ed|ing)|insulated|shearling|lammfell|sherpa|\bborg\b|teddy|\bfur\b|pelz|fell\b|\bparka|winter(?!.?white)|thermo|primaloft|doudoune|piumin|(?:wool|woll|cashmere|kaschmir).*(?:coat|mantel)/,
    /imbottit|trapuntat|montone|matelass|fourr[eé]|mouton|peau lain|acolchad|plum[ií]fero|\bplumas\b|borreg|gewatteerd|donsja|\bdun(?:ja|jakk)|vadder|vatter|foderad|(?:cappotto|manteau|abrigo).*(?:lana|laine)/,
  ]
    .map((r) => r.source)
    .join('|'),
  'i',
);
/** nur für den Winter: an einem milden Tag viel zu warm … */
export const THICK_OUTER =
  /\b(?<!button.)down\b|daune|\bpuffer|\bpuffa|shearling|lammfell|sherpa|\bborg\b|teddy|\bfur\b|pelz|\bparka|winter(?!.?white)|piumin|doudoune|montone|plum[ií]fero|\bplumas\b|donsja|\bdun(?:ja|jakk)/i;
/** … außer, sie ist ausdrücklich leicht */
export const LIGHT_OUTER = /light|leicht|legger|l[eé]g[eè]re?|liger|übergang|spring|summer|sommer/i;

/** Wildleder, Leinwand und Offenes vertragen keinen Regen */
export const RAIN_BAD =
  /wildleder|suede|nubu[ck]k|velours|scamosciat|ante\b|canvas|leinen|espadrille|sandal|ballerina|ballet|slipper/i;
/** hält Regen ab */
export const RAINPROOF =
  /waterproof|water.?(?:repellent|resistant)|wasser(?:dicht|abweisend)|gore.?tex|\brain(?!bow)|\bregen(?!er)|imperm[eé]ab|antipioggia|chubasquero|regnja|waxed|gewachst|\bparka|trench|\bmac\b|hard.?shell|rubber|gummi/i;
