/**
 * Stil-Sammlung für Referenzfotos und eigene Style-Worte (Davin 24.12.: „auch ausgefallene Stile muss die kennen“).
 * Die KI bekommt davon nur die Stile, die zu DIESER Anfrage passen – die ganze Liste mitzuschicken wäre teurer.
 * Neuen Stil ergänzen: Name · Wörter, an denen man ihn erkennt (deutsch + englisch) · nächste Style-Chips ·
 * woran man ihn sieht – typische Teile – Marken – was nicht passt.
 */
import type { StyleId } from '@/services/types';

import { STYLE_GUIDE } from './styleGuide';
import { brandKey, traitsIn, type StyleHint } from './traits';

export interface StyleEntry {
  name: string;
  words: RegExp;
  chips: StyleId[];
  text: string;
}

/** Wörter und Chips für die Stile, die schon in STYLE_GUIDE stehen (Schlüssel = Anfang der Zeile dort) */
const KNOWN: Record<string, [RegExp, StyleId[]]> = {
  'German rap': [/german rap|deutsch.?rap|azzlack|straßenrap/, ['streetwear', 'sporty']],
  'Russian / post-Soviet': [
    // „Russian post-Soviet street style“ ist ein Name, nicht auch noch Streetwear
    /(?:(?:russian|russisch|post.?soviet|gopnik|slav|eastern.?european|osteurop)[ /]*)+(?:street.?style)?/,
    ['streetwear', 'sporty'],
  ],
  'Streetwear / hype': [/street.?wear|street.?style|\bhype(beast)?\b|sneakerhead|\burban\b/, ['streetwear']],
  'Old money': [/old.?money|country.?club|ivy/, ['oldmoney']],
  'Quiet luxury': [/quiet.?luxury|stealth.?wealth/, ['oldmoney', 'minimal']],
  'Casual luxury': [/casual.?luxury/, ['oldmoney', 'smartcasual']],
  Contemporary: [/contemporary/, ['minimal', 'smartcasual']],
  'Designer fashion': [/designer|runway|laufsteg/, ['avantgarde', 'classic']],
  'Formal / classic': [
    /\bformal|tailoring|black.?tie|business|anzug|\bsuit|abendlook|abendgarderobe|\bgala\b|cocktail|evening/,
    ['classic'],
  ],
  Vintage: [/vintage|retro|second.?hand|thrift|90s|90er|1990/, ['boho', 'classic']],
  'Clean minimal': [/minimal|scandi|skandi|copenhagen|kopenhagen/, ['minimal']],
  Gorpcore: [/gorpcore|outdoor|hiking|wander/, ['sporty', 'streetwear']],
  Techwear: [/tech.?wear|warcore/, ['streetwear', 'avantgarde']],
  Y2K: [/y2k|2000er|early.?2000|2000s/, ['streetwear']],
  'Vintage sportswear': [
    /blokecore|(?:vintage|retro).?sports?(?:.?wear)?|football.?(shirt|jersey)|trikot/,
    ['sporty', 'streetwear'],
  ],
  Workwear: [/work.?wear|arbeitskleidung|carhartt/, ['streetwear', 'classic']],
  Skater: [/skate/, ['streetwear']],
  Preppy: [/preppy|college|varsity|ralph.?lauren/, ['oldmoney', 'classic']],
  'Smart casual': [/(?:smart|business).?casual/, ['smartcasual']],
  'Dark academia': [/dark.?academia/, ['classic', 'oldmoney']],
  Boho: [/boho|bohemian|hippie|festival|coachella/, ['boho']],
  Coquette: [/coquette|soft.?girl|girly|schleifen/, ['boho', 'classic']],
  'Avant-garde': [/avant.?garde|deconstruct|dekonstruiert|yohji|comme.?des/, ['avantgarde']],
  Athleisure: [/athleisure|sporty|sportlich|\bgym\b|pilates/, ['sporty']],
};

const e = (name: string, words: RegExp, chips: StyleId[], text: string): StyleEntry => ({ name, words, chips, text });

/** besondere und ausgefallene Stile */
const SPECIAL: StyleEntry[] = [
  e(
    'Goth',
    /\bgoth|gothic|grufti|schwarze.?szene|trad.?goth|nu.?goth|mall.?goth/,
    ['avantgarde'],
    'dark and dramatic, black with silver; the scene pieces make it goth, plain black basics alone never do, so every outfit shows at least two of them – lace or mesh top, velvet or leather jacket, long black coat, black skinny or leather trousers, maxi skirt, platform boots, silver cross necklace – New Rock, Dr. Martens, Killstar – avoid: pastel, beige, white sneakers',
  ),
  e(
    'Metal',
    /heavy.?metal|metal.?head|\bmetal\b(?!.?(zip|button|detail|hardware|stud|eyelet|buckle|ring))|thrash|headbanger|\bmetaller/,
    ['avantgarde', 'streetwear'],
    'loud and black – band t-shirt with large print, denim battle vest or studded leather biker jacket, black slim jeans or leather trousers, bullet or studded belt, combat boots or white high-tops – Dr. Martens, EMP, Schott – avoid: preppy knits, pastel, tailoring',
  ),
  e(
    'Darkwear / street goth',
    /dark.?wear|street.?goth|goth.?street|goth.?ninja|health.?goth|all.?black.?street/,
    ['streetwear', 'avantgarde'],
    'all-black layers, matte against shiny – long oversized tee or hoodie, cropped technical or leather jacket, drop-crotch, cargo or wide trousers, chunky boots or black high-tops, silver chain – Rick Owens, Y-3, Julius, cheaper: Weekday – avoid: colour, preppy pieces',
  ),
  e(
    'McBling',
    /mc.?bling|bling.?era|velour.?track|juicy.?couture|paris.?hilton.?era/,
    ['streetwear', 'sporty'],
    'mid-2000s glitz – velour tracksuit, rhinestone logo top, low-rise flared jeans or mini skirt, fur-trimmed cropped jacket, metallic bag, platform sneakers or pointed heels – Juicy Couture, Ed Hardy, Von Dutch – avoid: muted basics, tailoring',
  ),
  e(
    'Basketball',
    /basket.?ball|\bnba\b|hoops.?(style|look)|streetball/,
    ['sporty', 'streetwear'],
    'court to street – basketball jersey over a tee, warm-up or varsity jacket, mesh shorts or loose track trousers, high-top basketball sneakers, cap – Nike, Jordan, Mitchell & Ness, Adidas – avoid: slim tailoring, loafers',
  ),
  e(
    'Running',
    /\brunning\b(?!.?(shoe|sneaker|trainer))|\brunner.?(style|look|core)|run.?core|marathon|laufsport|läufer/,
    ['sporty'],
    'light technical running kit worn as a look – thin windbreaker or running jacket, technical tee or half-zip, running shorts over tights or slim track trousers, running sneakers, cap, sport sunglasses – Nike, Salomon, On, Asics, Satisfy – avoid: denim, heavy wool, leather shoes',
  ),
  e(
    'Tracksuit / sportswear',
    /track.?suit|trainingsanzug|jogging.?anzug|sports?.?wear|sport.?look|sport.?style|matching.?set/,
    ['sporty', 'streetwear'],
    'matching sport set as the whole look – zip track jacket with the matching track trousers in one colour, plain or logo tee, retro or running sneakers, cap – Adidas, Nike, Puma, Lacoste, Sergio Tacchini – avoid: blazers, chinos, leather shoes',
  ),
  e(
    'Modern classic',
    /modern.?classic|\bclassic(?!.?(?:leather|rock|car|tailor|motor))|\bklassisch|zeitlos|timeless|capsule/,
    ['classic', 'smartcasual'],
    'timeless with a clean modern cut – navy or grey blazer, trench or wool coat, fine knit, white shirt, straight dark jeans or pleated trousers, loafers or clean leather sneakers – Massimo Dutti, Ralph Lauren, Boss – avoid: big logos, ripped denim',
  ),
  e(
    'Casual',
    /(?<!smart.?|business.?|football.?)\bcasual\b(?!.?lux)|\blässig|\bleger/,
    ['smartcasual', 'minimal'],
    'easy everyday – plain tee, sweatshirt or overshirt, straight jeans or chinos, denim or bomber jacket, clean sneakers – Levi’s, Arket, Carhartt WIP – avoid: tuxedo, sequins',
  ),
  e(
    'Japanese street',
    /japan\w*.?street|urahara|\bbape\b|tokyo.?street.?wear|ura.?hara/,
    ['streetwear', 'avantgarde'],
    'layered and playful with craft – boxy graphic tee or layered long sleeve, nylon or military jacket, wide or patched trousers, chunky or retro sneakers, crossbody bag – Bape, Neighborhood, WTAPS, Undercover, Uniqlo U – avoid: skinny fits, formal shoes',
  ),
  e(
    'Vamp romantic',
    /vamp|dark.?roman|femme.?fatale|succubus/,
    ['avantgarde', 'classic'],
    'after-dark glamour in black, burgundy, plum – satin or lace blouse, velvet blazer, slim leather trousers or satin midi skirt, pointed ankle boots or heels, ornate dark jewellery – avoid: sporty pieces, denim blue',
  ),
  e(
    'Punk',
    /\bpunk|pogo|sex.?pistols/,
    ['avantgarde'],
    'torn, pinned, tartan and studs – studded leather biker jacket, band tee, tartan trousers or skirt, ripped black jeans, lace-up combat boots, studded belt – Dr. Martens, Schott, Vivienne Westwood – avoid: neat basics, loafers',
  ),
  e(
    'Emo',
    /\bemo\b|my.?chemical|screamo/,
    ['avantgarde', 'streetwear'],
    '2000s alternative, dark and personal – band tee over striped long sleeve, black zip hoodie, black skinny or wide skate jeans, studded belt, Vans or Converse – Vans, Converse, EMP – avoid: beige, tailoring',
  ),
  e(
    'Scene',
    /^scene\b|, ?scene\b|scene.?(kid|queen|style|look|core)/,
    ['avantgarde', 'streetwear'],
    'mid-2000s internet kids, neon against black – cartoon or band graphic tee, coloured or black skinny jeans, zip hoodie with all-over print, checkerboard slip-ons or high-tops, studded belt, zebra or leopard accents, stacked bracelets – Vans, Converse, Tripp NYC – avoid: beige, tailoring, muted basics',
  ),
  e(
    'Grunge',
    /grunge|nirvana|seattle/,
    ['avantgarde', 'streetwear'],
    '90s, worn and layered – oversized flannel shirt, washed band tee, fuzzy cardigan, ripped straight jeans, combat boots or Converse, beanie – Levi’s, Dr. Martens – avoid: new-looking, polished pieces',
  ),
  e(
    'Opium',
    /opium|rick.?owens|vampire.?rap|dark.?avant/,
    ['avantgarde', 'streetwear'],
    'all-black avant-garde street, stretched silhouette – cropped boxy leather or zip jacket, long slim tee or tank, stacked flared or waxed jeans, leather trousers, huge black boots or high-tops, slim sunglasses, silver chain – Rick Owens, Balenciaga, cheaper: Jaded London – avoid: colours, logos, slim sneakers',
  ),
  e(
    'Indie sleaze / rockstar',
    /(?:indie.?)?sleaze|rock.?star|rock.?n.?roll|rockig|hedi.?slimane|\brocker/,
    ['avantgarde', 'streetwear'],
    'skinny night-out rock – leather jacket, skinny black jeans, striped or metallic top, long thin scarf, Chelsea or pointed boots, sunglasses – Saint Laurent, AllSaints, The Kooples – avoid: baggy sportswear',
  ),
  e(
    'Biker / moto',
    /\bbiker|\bmoto\b|motorcycle|motorrad/,
    ['streetwear', 'avantgarde'],
    'racing or classic motorcycle leather – striped racer jacket or biker jacket, plain tee, straight washed or black jeans, engineer boots – Belstaff, AllSaints, Alpinestars, Schott – avoid: preppy knits',
  ),
  e(
    'Motorsport / racing',
    /motorsport|rennsport|racing|\bracer|moto.?gp|formula.?1|formel.?1|\bf1\b|rennfahrer/,
    ['streetwear', 'sporty'],
    'team colours and patches – racing jacket, graphic racing tee, baggy or straight jeans, flat racing sneakers (Puma Speedcat), cap – Puma, Ferrari, BMW Motorsport – avoid: tailoring',
  ),
  e(
    'Cyberpunk',
    /cyber|futuristic|futuristisch|sci.?fi|matrix|\bchrome/,
    ['avantgarde', 'streetwear'],
    'dystopian tech, black with neon, silver or reflective – vinyl or coated jacket, mesh or graphic top, strap cargo trousers, chunky platform or futuristic sneakers, shield sunglasses – avoid: natural fabrics, brown',
  ),
  e(
    'Rave / techno',
    /\brave|techno|berghain|clubwear|berlin.?club/,
    ['avantgarde', 'streetwear'],
    'Berlin club, black and bodycon or utility – mesh or tank top, coated or parachute trousers, short leather jacket, chunky black boots, narrow sunglasses, chain – avoid: blazers, light colours',
  ),
  e(
    'Harajuku / decora',
    /harajuku|decora|fruits|kawaii|tokyo.?street/,
    ['avantgarde', 'streetwear'],
    'playful overload on purpose – neon or pastel knit, striped layers, printed skirt or wide printed trousers, colourful platform sneakers, many small accessories – mix clashing colours and prints – avoid: tonal minimalism',
  ),
  e(
    'Gothic Lolita',
    /lolita|jirai|ryousangata|visual.?kei/,
    ['avantgarde', 'boho'],
    'doll-like Victorian (women) – ruffled blouse with bow, full pleated or tiered skirt, lace, platform Mary Janes, black, white, pink or burgundy – avoid: denim, sportswear',
  ),
  e(
    'E-girl / e-boy',
    /\be.?(girl|boy)|\balt.?(girl|boy)|\balternative\b/,
    ['streetwear', 'avantgarde'],
    'internet alternative – striped long sleeve under a graphic tee, black wide jeans or cargo trousers, tartan mini skirt, chain necklace, platform boots or chunky black sneakers – avoid: beige, preppy',
  ),
  e(
    'Korean street / K-fashion',
    /\bk.?(fashion|pop|style)|korean|koreanisch|seoul/,
    ['minimal', 'streetwear'],
    'clean, oversized, layered in grey, cream, black, soft blue – boxy cropped jacket or long wool coat, shirt or knit layered, wide pleated trousers, chunky loafers or sneakers – Ader Error, Andersson Bell, Gentle Monster – avoid: tight fits, big logos',
  ),
  e(
    'Japanese Americana / city boy',
    /ami.?kaji|ametora|city.?boy|japanese|japanisch|popeye/,
    ['classic', 'streetwear'],
    'Japanese take on American classics – chore or fatigue jacket, Oxford or chambray shirt, raw selvedge jeans or wide chinos, loafers or moccasin boots, beanie – Beams Plus, orSlow, Engineered Garments, Kapital, Uniqlo – avoid: slim fits',
  ),
  e(
    'Western',
    /western|cow.?(boy|girl)(?:.?core)?|rodeo|country.?(style|look|core)|texas/,
    ['boho', 'classic'],
    'fringed or plain suede jacket, snap-button shirt, bootcut jeans, cowboy boots, big-buckle belt – Wrangler, Levi’s, Ariat – avoid: sneakers, sporty pieces',
  ),
  e(
    'Military / utility',
    /military|militär|army|bundeswehr|utility|khaki.?coded|safari|camo/,
    ['streetwear', 'classic'],
    'olive, khaki, sand, camouflage – M-65 field jacket, utility shirt, cargo or fatigue trousers, combat or desert boots – Alpha Industries, Carhartt WIP – avoid: shiny or delicate pieces',
  ),
  e(
    'Riviera / Italian summer',
    /riviera|(?:italian|italienisch\w*).?(?:summer|sommer)?|amalfi|mediterran|tomato.?girl|mamma.?mia|yacht|nautical|maritim|sailor|coastal|resort/,
    ['oldmoney', 'smartcasual'],
    'sun-washed and relaxed – linen or camp-collar shirt, knit polo or striped knit, white or sand linen trousers, suede loafers or espadrilles, sunglasses – avoid: heavy boots, black',
  ),
  e(
    'Dandy / Peaky Blinders',
    /dandy|peaky|gentlem[ae]n|1920|20er.?jahre|gatsby|art.?deco/,
    ['classic', 'oldmoney'],
    'dressed-up vintage tailoring – tweed or herringbone blazer, waistcoat, band-collar or white shirt, pleated wool trousers, wool coat, lace-up brogue boots, flat cap – avoid: sneakers, denim',
  ),
  e(
    'Poetcore / light academia',
    /poet|light.?academia|library|librarian|bookish|romantic.?academia/,
    ['classic', 'oldmoney'],
    'soft scholar in cream, brown, ink – blouse or shirt with big collar, turtleneck, worn vintage blazer, long cardigan, corduroy trousers or midi skirt, loafers, messenger bag – avoid: logos, neon, sportswear',
  ),
  e(
    'Cottagecore',
    /cottage|prairie|landhaus|farm.?girl|\bfolk/,
    ['boho'],
    'rural romance – floral or puff-sleeve blouse, hand-knit cardigan, long tiered or linen skirt (men: linen shirt, knit vest, corduroy), lace-up boots or Mary Janes, straw or basket bag – avoid: black leather, logos',
  ),
  e(
    'Fairycore',
    /fairy|\belfe|pixie|ethereal|mermaid|meerjungfrau|celestial|princess/,
    ['boho', 'avantgarde'],
    'light and dreamy, sage, lilac, pearl, iridescent – sheer or lace top, crochet knit, tulle or satin skirt, ballet flats or soft boots, delicate jewellery – avoid: heavy sportswear',
  ),
  e(
    'Whimsigoth',
    /whimsi|\bwitch|\bhexe|practical.?magic/,
    ['boho', 'avantgarde'],
    '90s witchy in plum, forest green, midnight, burgundy – velvet jacket, lace or bell-sleeve top, paisley or burnout maxi skirt, moon and star jewellery, lace-up boots, fringed scarf – avoid: clean minimalism, sneakers',
  ),
  e(
    'Castlecore / medieval',
    /castle|medieval|mittelalter|renaissance|knight|\britter|fantasy|viking|wikinger/,
    ['avantgarde', 'boho'],
    'medieval romance – lace-up or corset-look top, bell sleeves, velvet, brocade, metallic knit, long skirt or leather trousers, tall leather boots, wide belt, heavy silver – avoid: denim, logos',
  ),
  e(
    'Balletcore',
    /ballet|ballerina|\bdancer/,
    ['minimal', 'boho'],
    'dancer off duty, blush, grey, cream, black – wrap cardigan, fitted knit top, tulle or wrap skirt or slim knit trousers, ballet flats with ribbon – avoid: heavy boots, loud prints',
  ),
  e(
    'Mob wife',
    /mob.?wife|leopard|animal.?print/,
    ['classic', 'avantgarde'],
    'loud glamour – faux-fur or leopard coat, black fitted top, leather trousers or slim skirt, pointed boots or heels, big sunglasses, chunky gold jewellery – avoid: minimalism, sneakers',
  ),
  e(
    'Office siren',
    /office.?siren|corp.?core|secretary|bayonetta/,
    ['classic', 'minimal'],
    'sharp 90s office in grey, black, white, brown – fitted shirt, slim blazer or cardigan, pencil skirt or low flared trousers, pointed heels or slingbacks, narrow glasses – avoid: oversized, sporty',
  ),
  e(
    '80s power glam',
    /glamoratti|(?:80s|80er|1980)(?:.?(?:power|glam\w*))*|power.?(suit|dress|glam)|disco.?80|scarface/,
    ['classic', 'avantgarde'],
    'big shoulders and shine – strong-shoulder or double-breasted blazer, bold colour, satin or metallic shirt, wide pleated trousers, statement belt, gold jewellery, pointed heels or loafers – avoid: quiet basics',
  ),
  e(
    '70s / disco',
    /70s|70er|1970|disco|\bfunk|studio.?54|daisy.?jones/,
    ['boho', 'avantgarde'],
    'orange, brown, mustard, teal – flared trousers or jeans, printed shirt with wide collar, suede or leather blazer, fitted turtleneck, platform or heeled boots, tinted sunglasses – avoid: slim sportswear',
  ),
  e(
    'Rockabilly / 50s',
    /rockabilly|50s|50er|1950|greaser|pin.?up/,
    ['classic', 'avantgarde'],
    'bowling shirt or tight white tee, black leather jacket, dark cuffed jeans, creepers or biker boots; women: polka-dot or cherry-print blouse, swing skirt, red accents, Mary Janes – avoid: oversized, techwear',
  ),
  e(
    'Mod / Britpop',
    /\bmods?\b|brit.?pop|oasis|60s|60er|1960|quadrophenia|skinhead|\bska\b/,
    ['classic', 'streetwear'],
    'neat British youth – fishtail parka or Harrington jacket, buttoned polo or slim knit, straight or slim trousers, desert boots or loafers – Fred Perry, Ben Sherman, Baracuta – avoid: baggy, sporty logos',
  ),
  e(
    'Football casual / terrace',
    /terrace|football.?casual|hooligan|\bcasuals\b|ultras?\b/,
    ['streetwear', 'sporty'],
    'British terrace – technical or Harrington jacket, quarter-zip or crew knit, polo, straight jeans, suede retro trainers (Gazelle, Spezial) – Stone Island, C.P. Company, Fred Perry, Adidas – avoid: skinny, loafers',
  ),
  e(
    'UK drill / roadman',
    /drill|roadman|\bgrime|\btrap\b|top.?boy/,
    ['streetwear', 'sporty'],
    'all-black or grey sport tech – Tech Fleece set, glossy puffer, slim track trousers, Air Max 95 or TN, cap or balaclava-style beanie, cross-body bag – Nike, Trapstar, Corteiz, The North Face – avoid: denim preppy, tailoring',
  ),
  e(
    '90s hip-hop',
    /hip.?hop|old.?school.?rap|boom.?bap|wu.?tang|new.?york.?rap/,
    ['streetwear'],
    'huge and bold – oversized rugby, jersey or logo sweatshirt, big puffer, very baggy jeans or cargos, tan 6-inch boots or basketball sneakers, bucket hat or cap, gold chain – Karl Kani, Timberland, Tommy Jeans, Polo – avoid: slim fits',
  ),
  e(
    'Chicano / West Coast',
    /chicano|cholo|west.?coast|lowrider|\bl\.?a\.? (street|style)|pendleton/,
    ['streetwear'],
    'plaid wool shirt buttoned at the top, crisp white tee or tank, high-waisted wide work trousers with crease (Dickies 874), Nike Cortez or plain sneakers, cap or bandana – Dickies, Pendleton – avoid: slim, preppy',
  ),
  e(
    'Surf / beach',
    /\bsurf|beach|strand|hawaii|aloha|boardshort|tropical|tropisch|karibi|caribbean/,
    ['streetwear', 'boho'],
    'faded and sunny – camp-collar print shirt, washed graphic tee, corduroy or board shorts, loose light trousers, canvas slip-ons, bucket hat – avoid: formal shoes, black leather',
  ),
  e(
    'Tenniscore',
    /tennis|country.?club.?sport|golf|padel|wimbledon/,
    ['sporty', 'oldmoney'],
    'white with green or navy – polo, cable-knit vest or sweater, pleated skirt or tailored shorts or white trousers, clean white leather sneakers, cap – Lacoste, Ralph Lauren, Wilson – avoid: black, chunky streetwear',
  ),
  e(
    'Equestrian',
    /equestrian|horse|\breit(er|sport|look|stiefel)|jockey/,
    ['oldmoney', 'classic'],
    'country riding – quilted, waxed or tweed jacket, fine knit or striped shirt, slim cream or brown trousers, tall leather riding boots, silk scarf – Barbour, Hermès, Ralph Lauren – avoid: sneakers, neon',
  ),
  e(
    'Après-ski / alpine',
    /apr[eè]s.?ski|alpin(?!estars)|ski.?(look|chic|style|hütte)|hüttenlook|chalet|\bgorp.?luxe|winter.?sport/,
    ['sporty', 'oldmoney'],
    'chic mountain – Fair Isle or cable knit, glossy or fitted puffer, shearling jacket, slim or white trousers, lined boots, beanie – Moncler, Bogner, Fusalp – avoid: thin fabrics, loafers',
  ),
  e(
    'Trachten / Bavarian',
    /tracht|lederhose|dirndl|bavarian|bayer|bayrisch|oktoberfest|wiesn/,
    ['classic', 'boho'],
    'Alpine tradition – check or white Trachtenhemd or Trachtenbluse, leather shorts (Lederhose) or midi skirt, knit or loden jacket (Trachtenjanker), Haferl shoes – avoid: sporty logos',
  ),
  e(
    'Parisian chic',
    /\bparis|french|französisch/,
    ['classic', 'minimal'],
    'effortless French – trench or navy blazer, Breton stripe top, silk or white shirt, straight jeans, ballet flats or loafers, small scarf – Sézane, A.P.C., Rouje – avoid: loud logos, chunky sneakers',
  ),
  e(
    'Model off duty',
    /model.?off|off.?duty|it.?girl/,
    ['minimal', 'streetwear'],
    'simple but sharp – fitted tank or white tee, oversized blazer or leather jacket, baggy or straight jeans, slim retro sneakers or pointed boots, narrow sunglasses – avoid: many prints',
  ),
  e(
    'Baddie',
    /baddie|instagram.?(girl|look)/,
    ['streetwear'],
    'body-conscious glam street – fitted or cropped top, cropped jacket, cargo or flared trousers, chunky sneakers or pointed heels, big gold hoops, sunglasses – avoid: loose preppy',
  ),
  e(
    'Eclectic grandpa / granny',
    /grand.?(pa|ma)|granny|opa.?(style|look)|oma.?(style|look)|eclectic/,
    ['classic', 'boho'],
    'charming thrift mix – patterned or argyle cardigan, knit vest, striped shirt, pleated or corduroy trousers, loafers or retro sneakers, flat cap – mix patterns on purpose – avoid: technical sportswear',
  ),
  e(
    'Maximalist / dopamine',
    /maximal|dopamin|colou?r.?block|bunt|kid.?core|clown|circus|zirkus|crazy|schrill|verrückt/,
    ['avantgarde', 'boho'],
    'joy and overload on purpose – saturated colours against each other, large prints mixed with stripes or checks, statement coat or knit, coloured trousers, coloured shoes, big jewellery – avoid: beige, all-black, plain basics',
  ),
  e(
    'Barbiecore',
    /barbie|all.?pink|ganz.?in.?pink|pink.?(look|girl)/,
    ['avantgarde', 'classic'],
    'head-to-toe hot pink and rosé – pink blazer or jacket, fitted pink top, pink trousers or mini skirt, pink or metallic heels or sneakers – avoid: dark neutrals',
  ),
  e(
    'Steampunk / Victorian',
    /steam.?punk|victorian|viktorianisch|edwardian/,
    ['avantgarde', 'classic'],
    'brown leather, brass and lace – ruffled or band-collar shirt, brocade waistcoat, tailcoat or military-cut jacket, striped or leather trousers or bustled skirt, lace-up boots – avoid: modern sportswear',
  ),
  e(
    'Normcore / dadcore',
    /norm.?core|dad.?(core|style|look)/,
    ['minimal', 'smartcasual'],
    'deliberately ordinary – plain grey sweatshirt or fleece, simple tee or Oxford shirt, straight light-wash jeans, grey running shoes (New Balance), plain cap – avoid: statement pieces',
  ),
  e(
    'Luxury street',
    /luxury.?street|fear.?of.?god|off.?white|yeezy|hypebeast.?lux/,
    ['streetwear', 'minimal'],
    'tonal oversized in sand, stone, black – heavy hoodie or boxy knit, long wool coat or bomber, relaxed drawstring trousers, minimal chunky sneakers or suede boots – Fear of God, Essentials, Represent – avoid: bright colours, slim fits',
  ),
  e(
    'Modest fashion',
    /modest|hijab|abaya|verhüllt|bedeckt/,
    ['classic', 'minimal'],
    'elegant full coverage – long loose blouse or tunic, long coat or longline blazer, wide trousers or maxi skirt, scarf, closed shoes, tonal colours – avoid: tight, sheer or short pieces',
  ),
  e(
    'African print / Afrohemian',
    /afro|african|afrikanisch|ankara|dashiki|kente/,
    ['boho', 'avantgarde'],
    'bold wax prints and earth tones – printed shirt, jacket or skirt as the star, plain linen or cotton partner in one colour of the print, leather sandals or loafers, big jewellery – avoid: grey minimalism',
  ),
  // seit 26.12. (Davin: „viele, auch unbekannte und gemischte Stile“)
  e(
    'Romantic goth',
    /(?:romantic|victorian).?goth\w*|goth\w*.?romanti\w*/,
    ['avantgarde', 'boho'],
    'Victorian goth, soft and dramatic in black, wine and deep purple – lace or ruffled blouse, velvet blazer or long coat, tiered or maxi skirt (men: ruffled shirt, brocade waistcoat, slim black trousers), lace-up boots, cameo, cross or choker – Killstar, Dr. Martens – avoid: sporty pieces, graphic prints, denim blue',
  ),
  e(
    'Cyber goth',
    /cyber.?goth\w*|goth\w*.?cyber\w*|rivethead|industrial.?(?:goth|style|look|scene)/,
    ['avantgarde', 'streetwear'],
    'industrial club, black with neon green, pink or blue – mesh or vinyl top, reflective or coated jacket, strap and buckle trousers, huge platform boots, goggles, harness – Demonia, Cyberdog, Tripp NYC – avoid: natural fabrics, brown, vintage lace',
  ),
  e(
    'Pastel goth',
    /(?:pastel|soft|cute).?goth\w*/,
    ['avantgarde', 'streetwear'],
    'goth shapes in lilac, baby pink and mint against black – oversized print or lace top, pleated mini skirt or black jeans, platform boots, crosses, moons and bats – Killstar, Demonia – avoid: beige, tailoring',
  ),
  e(
    'Corporate goth',
    /(?:corp\w*|office|business).?goth\w*|goth\w*.?(?:office|business|büro)/,
    ['classic', 'avantgarde'],
    'sharp black office wear with a dark edge – black blazer or long coat, high-neck, satin or lace blouse, slim tailored trousers or pencil skirt, pointed ankle boots, silver jewellery – AllSaints, The Kooples – avoid: colour, sneakers, big prints',
  ),
  e(
    'Western goth',
    /(?:western|cowboy|southern|country).?goth\w*|goth\w*.?(?:western|cowboy|country)|dark.?western/,
    ['avantgarde', 'boho'],
    'cowboy shapes in black and bone – black western shirt with embroidery, long duster or fringed suede jacket, black bootcut jeans, black cowboy boots, silver buckle belt, turquoise or cross jewellery – avoid: sneakers, pastel, sporty pieces',
  ),
  e(
    'Dark coquette',
    /(?:dark|goth\w*|black).?coquette|black.?swan/,
    ['boho', 'avantgarde'],
    'bows and lace turned dark (women) – black or burgundy lace top or corset-look top, satin mini or midi skirt, sheer tights, ribbon details, Mary Janes or slim heels, pearls or a choker – avoid: sporty pieces, loud logos',
  ),
  e(
    'Post-punk / new wave',
    /post.?punk|(?:dark|new|cold).?wave|batcave/,
    ['avantgarde', 'classic'],
    'lean 80s monochrome – long black wool coat, buttoned shirt or thin turtleneck, slim dark trousers, pointed or lace-up boots, one silver piece – avoid: colour, sportswear, big logos',
  ),
  e(
    'Glam rock',
    /glam.?rock|new.?romantic|glitter.?rock/,
    ['avantgarde', 'boho'],
    'theatrical 70s stage – metallic or satin shirt, velvet or sequin jacket, flared or leather trousers, platform or heeled boots, long scarf – avoid: plain basics, sportswear',
  ),
  e(
    'Evening glam',
    /(?<!80s.?|80er.?|power.?|rock.?)\bglam(?:our\w*)?\b(?!.?rock)|red.?carpet|old.?hollywood/,
    ['classic', 'avantgarde'],
    'dressed up to shine – satin, velvet or sequin top or jacket, sleek midi skirt or tailored trousers (men: velvet or satin-lapel blazer, open dark shirt), pointed heels or polished boots, statement jewellery – avoid: sneakers, washed denim, hoodies',
  ),
  e(
    'Clean girl',
    /(?:clean|vanilla|that).?girl/,
    ['minimal', 'smartcasual'],
    'polished, fresh and minimal in white, cream and beige – fitted ribbed tank, white shirt or fine knit, straight or wide trousers or blue jeans, small gold hoops, clean sneakers or ballet flats – COS, Arket, Skims – avoid: loud prints, ripped or chunky pieces',
  ),
  e(
    'Italian chic',
    /(?:italian|italienisch\w*).?(?:chic|style|stil|look|elegan\w*|classic|tailor\w*)|sprezzatura|milan(?:o|ese)?.?(?:chic|style|look)|mailänder/,
    ['smartcasual', 'oldmoney'],
    'relaxed but perfectly cut in navy, cream, tobacco, olive – unlined blazer or soft suede jacket, fine knit polo or open-collar shirt, high-waisted pleated trousers, loafers, silk scarf, sunglasses – Boglioli, Max Mara, cheaper: Massimo Dutti, Suitsupply – avoid: big logos, sporty sneakers',
  ),
  e(
    'Coastal grandmother / Hamptons',
    /coastal.?grand\w*|hamptons|nantucket|cape.?cod/,
    ['oldmoney', 'minimal'],
    'relaxed seaside elegance in cream, white, sand, soft blue – linen shirt, cable knit over the shoulders, wide linen or white trousers, loafers or espadrilles, straw bag – Ralph Lauren, J.Crew, Gant – avoid: black, logos, tight pieces',
  ),
  e(
    'Blokette',
    /blokette/,
    ['sporty', 'boho'],
    'football shirt meets bows (women) – retro football jersey, satin or pleated mini skirt or track shorts, ribbon and lace details, slim retro sneakers or ballet flats, knee socks – Adidas Originals, Umbro – avoid: tailoring, heavy boots',
  ),
  e(
    'Heritage / Americana',
    /heritage|lumber\w*|holzfäller|(?<!japanese.?)americana|rugged/,
    ['classic', 'streetwear'],
    'rugged and made to last – flannel or chambray shirt, waxed, shearling or denim jacket, henley or heavy tee, raw straight jeans, leather work boots, beanie – Filson, Red Wing, Barbour, Levi’s – avoid: shiny fabrics, slim sporty pieces',
  ),
  e(
    'Double denim',
    /(?:double|all|full).?denim|denim.?on.?denim|canadian.?tuxedo|jeans.?(?:auf|zu|mit).?jeans/,
    ['streetwear', 'classic'],
    'denim head to toe on purpose – trucker or oversized denim jacket or denim shirt with straight or baggy jeans in the same or a clearly different wash, white tee, cowboy boots, loafers or plain sneakers, leather belt – Levi’s, Wrangler, Lee – avoid: a third denim piece, sporty logos',
  ),
  e(
    'Fisherman',
    /fisher(?:man|core|wom[ae]n)|fischer.?(?:look|stil|core)|sardine|seaside.?core/,
    ['classic', 'smartcasual'],
    'harbour in winter – chunky cable or striped knit, waxed or yellow rain jacket or pea coat, straight jeans or cotton trousers, lace-up or rubber boots, ribbed beanie – Barbour, Saint James, Armor Lux – avoid: shiny fabrics, logos',
  ),
  e(
    'Goblincore / forest',
    /goblin|forest.?core|waldlook|mori.?(?:kei|girl)|mushroom|swamp/,
    ['boho'],
    'forest floor in moss, mushroom, ochre and bark – chunky worn knit, corduroy or patched trousers, flannel or layered linen, long cardigan, lace-up boots, satchel – avoid: neon, logos, polished pieces',
  ),
  e(
    'Pirate',
    /pirat|buccaneer|korsar|corsair/,
    ['avantgarde', 'boho'],
    'billowing and worn – loose white or striped shirt, military-cut jacket with brass buttons or waistcoat, wide belt or sash, dark loose trousers, tall worn boots, gold hoops, headscarf – avoid: sportswear, logos',
  ),
  e(
    'Angelcore',
    /angel.?core|angelic|engelhaft|cherub/,
    ['boho', 'minimal'],
    'weightless white, ivory and pearl – sheer, lace or satin top, soft fuzzy cardigan, flowing maxi or tulle skirt or fluid white trousers, ballet flats, pearls – avoid: black, denim, sportswear',
  ),
  e(
    'Solarpunk',
    /solar.?punk|hope.?punk|eco.?futur\w*/,
    ['boho', 'avantgarde'],
    'green, hopeful future – loose linen or cotton layers, botanical print or patchwork shirt, utility vest or light wrap jacket, wide natural trousers, sandals or sturdy boots, handmade jewellery in greens, sun yellow, terracotta – avoid: black leather, logos',
  ),
  e(
    'Gyaru',
    /gyaru|kogal|agejo|\bgal.?kei/,
    ['avantgarde', 'streetwear'],
    'glittering Shibuya glam (women) – fitted glitter, leopard or logo top, denim mini skirt or low flared jeans, faux-fur trimmed jacket, chunky platform boots, lots of jewellery – avoid: muted basics, tailoring',
  ),
  e(
    'Acubi / subversive basics',
    /acubi|subversive.?basic/,
    ['minimal', 'streetwear'],
    'muted Korean 2000s – thin layered long sleeve or asymmetric top, cropped zip knit, low wide or cargo trousers in grey, black and washed blue, slim sneakers – avoid: bright colours, big logos, formal pieces',
  ),
  e(
    'Swag era',
    /\bswag\b|jerkin|2010s.?(?:hip.?hop|rap|street\w*)/,
    ['streetwear'],
    'early-2010s rap – snapback, bright graphic or all-over print tee, varsity or leather-sleeve jacket, slim or coloured jeans, high-top sneakers, big chain – Nike, Supra, Obey – avoid: neutral minimalism, loafers',
  ),
  e(
    'Reggae / dancehall',
    /reggae|rasta|jamai[ck]|dancehall/,
    ['streetwear', 'boho'],
    'relaxed Jamaican colour in red, gold, green with black – mesh or print shirt, track jacket, loose jeans or military trousers, desert boots or retro sneakers, knit cap – Clarks, Puma, Adidas – avoid: tight tailoring, pastel',
  ),
  e(
    'Reggaeton / Latin street',
    /reggaeton|latin.?(?:street|trap|style|look)|perreo/,
    ['streetwear', 'sporty'],
    'loud Caribbean street – camp-collar print shirt or oversized jersey, loose shorts or baggy jeans, colourful sneakers, tinted sunglasses, chain – avoid: muted tailoring, heavy wool',
  ),
  e(
    'South Asian fusion',
    /south.?asian|\bdesi\b|indisch\w*.?(?:stil|look|mode)?|\bindian.?(?:style|look|fashion)|bollywood|kurta/,
    ['boho', 'classic'],
    'rich colour and embroidery with calm partners – embroidered or block-print tunic shirt, band-collar jacket, flowing skirt or loose trousers in jewel tones, embroidered flats or sandals, gold jewellery – avoid: sporty logos, grey minimalism',
  ),
  e(
    'Twee / indie',
    /\btwee\b|hipster|tumblr|\bindie\b(?!.?sleaze)/,
    ['classic', 'boho'],
    'quirky, neat and retro – round-collar blouse or buttoned shirt, cardigan or striped tee, pleated or A-line skirt or slim corduroy trousers, Mary Janes or canvas sneakers, satchel – avoid: big logos, sportswear',
  ),
  e(
    'Geek chic',
    /geek|\bnerd/,
    ['smartcasual', 'classic'],
    'clever and a little awkward on purpose – knit vest or argyle sweater over a shirt, pleated or straight trousers or pleated skirt, loafers, thick glasses – Miu Miu, Uniqlo – avoid: sporty logos, ripped denim',
  ),
  e(
    'Soft boy',
    /soft.?bo[yi]/,
    ['minimal', 'streetwear'],
    'gentle and artsy – pastel or washed cardigan or knit vest, striped tee, loose corduroy trousers or light jeans, canvas sneakers, tote bag, small necklace – avoid: hard leather, big logos',
  ),
  e(
    'Androgynous',
    /androgyn|gender.?(?:fluid|neutral|less)|tomboy|genderlos/,
    ['minimal', 'classic'],
    'cut across menswear and womenswear – boxy blazer or shirt, plain tee or waistcoat, straight pleated trousers, loafers or lace-up shoes, calm colours – avoid: bodycon, frills, big logos',
  ),
  e(
    'Mob boss',
    /mob.?boss|mafia|gangster|casino.?look/,
    ['classic', 'avantgarde'],
    'loud Italian-American power – open-collar print shirt or knit polo, wide-lapel suit or leather blazer, pleated trousers, loafers, gold chain, tinted sunglasses – avoid: sneakers, minimal basics',
  ),
  e(
    'Archive fashion',
    /archive.?(?:fashion|look|style|designer|core)|margiela|helmut.?lang|raf.?simons/,
    ['avantgarde', 'minimal'],
    'late-90s and 2000s designer pieces, severe and clever – raw-edge or deconstructed knit or tee, slim or military jacket, waxed or washed straight jeans or technical trousers, plain leather boots or split-toe shoes, black, grey, bone – Maison Margiela, Helmut Lang, Raf Simons – avoid: loud logos, cheerful colour',
  ),
  e(
    'Monochrome',
    /monochrom\w*|ton.?in.?ton|tone.?(?:on|in).?tone|all.?black(?!.?street)|all.?white/,
    ['minimal', 'avantgarde'],
    'one colour from head to toe, alive through texture and cut – matte against shiny, knit against leather, smooth wool against ribbed cotton, shoes in the same colour – avoid: a second colour, big prints',
  ),
];

const LIBRARY = STYLE_GUIDE.indexOf('STYLE LIBRARY');
const STYLIST = STYLE_GUIDE.indexOf('HOW A PROFESSIONAL');
const TRENDS = STYLE_GUIDE.indexOf('TRENDS AUTUMN');

const GENERAL: StyleEntry[] = STYLE_GUIDE.slice(LIBRARY, STYLIST)
  .split('\n')
  .filter((l) => l.startsWith('- '))
  .map((l) => {
    // der längste Schlüssel gewinnt: „Vintage sportswear“ ist nicht „Vintage“
    const key = Object.keys(KNOWN)
      .filter((k) => l.startsWith(`- ${k}`))
      .sort((a, b) => b.length - a.length)[0];
    const [name, ...text] = l.slice(2).split(' – ');
    return e(name, KNOWN[key][0], KNOWN[key][1], text.join(' – '));
  });

export const STYLE_LIBRARY: StyleEntry[] = [...GENERAL, ...SPECIAL];

export const shortName = (s: StyleEntry) => s.name.replace(/ \(.*\)$/, '');
/** alle Stil-Namen in einer Zeile (die KI wählt daraus den, der zu den Fotos passt) */
export const STYLE_NAMES = STYLE_LIBRARY.map(shortName).join(', ');

/** höchstens so viele Stile bekommt die KI ausführlich (mehrere Fotos können verschiedene zeigen) */
const MAX_STYLES = 4;

/**
 * Welche Stile der Sammlung nennt dieser Text? Der zuerst genannte zuerst. „Retro“ oder „90s“ direkt vor einem Stil ist
 * nur ein Beiwort: „Retro Gorpcore“ ist Gorpcore mit Retro-Einschlag.
 */
export function stylesNamed(text: string): StyleEntry[] {
  const t = text.toLowerCase();
  const found = STYLE_LIBRARY.flatMap((s) => {
    const m = s.words.exec(t);
    return m ? { s, at: m.index, end: m.index + m[0].length } : [];
  });
  const before = (a: (typeof found)[0], all: typeof found) => shortName(a.s) === 'Vintage' && all.find((b) => b.at === a.end + 1);
  return (
    found
      // steckt ein Name in einem längeren, zählt nur der längere („vintage sportswear“ ist nicht auch „vintage“)
      .filter((a) => !found.some((b) => b.at <= a.at && b.end >= a.end && b.end - b.at > a.end - a.at))
      .map((a, _, all) => ({ s: a.s, at: before(a, all) ? a.end + 2 : a.at }))
      .sort((a, b) => a.at - b.at)
      .map(({ s }) => s)
      .slice(0, MAX_STYLES)
  );
}

/** Namen der Stile, die ein Text nennt (die ersten `max`) */
export const styleNamesIn = (text: string, max: number): string[] => stylesNamed(text).slice(0, max).map(shortName);

/** die nächsten Style-Chips zu einem Stil-Namen (höchstens 3), für alles, was ohne KI rechnet */
export const chipsNamed = (text: string): StyleId[] => [...new Set(stylesNamed(text).flatMap((s) => s.chips))].slice(0, 3);

/**
 * Ein Stil der Sammlung in Merkmalen: „typische Teile – Marken – avoid: …“. Damit zählt das Stil-Wissen auch beim
 * Aussuchen der Teile (s. styleReading.ts), kostenlos.
 */
export function hintOf({ text }: Pick<StyleEntry, 'text'>): StyleHint {
  const parts = text.replace(/\.$/, '').split(' – ');
  const avoid = parts.filter((p) => p.startsWith('avoid:'));
  // „no logo at all“ steht bei den typischen Teilen, heißt aber: passt nicht
  const never = text.match(/\bno \w+/g) ?? [];
  const names = (p: string) => p.split(/[,;]/).map((b) => b.replace(/^ ?cheaper:/, '').trim());
  // Marken: ein Abschnitt, in dem jedes Wort zwischen den Kommas groß anfängt
  const brands = parts.slice(1).filter((p) => !avoid.includes(p) && names(p).every((b) => /^[A-ZÉ]/.test(b)));
  const typical = parts
    .filter((p) => !avoid.includes(p) && !brands.includes(p))
    .join(', ')
    .replace(/\bno \w+/g, '');
  // „logos“ heißt hier: große, auffällige
  const wrong = [...avoid, ...never].join(', ').replace(/\blogos?\b/g, 'big logo');
  return { typical: traitsIn(typical), avoid: traitsIn(wrong), brands: brands.flatMap(names).map(brandKey) };
}

/** „STYLE: …“ aus der Stil-Recherche; fehlt die Zeile, steht der Name in den ersten Worten */
export const researchedStyle = (note = ''): string =>
  /^\W*STYLE(?: NAME)?\W*:\W*(.+)$/im.exec(note)?.[1].trim() ?? note.trim().slice(0, 80);

const READ_PHOTOS = `HOW TO READ THE STYLE (clothes only – never identify the person):
Look at silhouette and volume, key pieces, colours, logos, materials and era – and most of all shoes and accessories, the strongest scene signal.
Trust your own eyes: if the research note and the photos disagree, the photos win.
The style decides everything. Plan its typical, special pieces and name them in the search text the way a shop does; the unusual piece is the point, so never tone the style down to a safe everyday look. Where a style lives from loud colours, mixed prints, all-black or extreme volume, do that on purpose – the calm colour and volume rules below are only for styles that are calm themselves.
Only the listed garment types exist. Use the closest one: corset, mesh or tank top = tshirt or shirt; waistcoat, cape or kimono = jacket; leather, cargo or parachute trousers = trousers; clogs or creepers = loafers; for a dress look plan a top and skirt in the same colour or fabric.
If a jacket or coat is the key piece of the style, plan it (unless it is hot) and leave out headwear and accessory instead.`;

/** Die Person nennt einen Stil, den die Sammlung nicht kennt: nicht auf einen bekannten ausweichen (Davin 26.12.) */
const unknownStyle = (name: string) =>
  `THE STYLE OF THIS REQUEST is not in your notes: ${JSON.stringify(name.slice(0, 200))}. Never swap it for a better-known style and never soften it to everyday basics. Work out from what you know who wears it (scene, era, country, mood): silhouette, 3-5 key pieces, colours, materials, shoes, jewellery, and what never belongs to it. Is it no clothing style? Then translate its mood, colours and era into real clothes that someone would recognise.`;

const MIXED =
  'Several styles are named: that is one mixed style, not a choice. Every outfit shows all of them; the first leads (silhouette, trousers, shoes), the others add one or two typical pieces, colour and material tie them together.';

/**
 * Stil-Wissen für eine Anfrage mit Referenzfotos oder genanntem Stil: nur die passenden Stile, dafür mit den
 * ausgefallenen. Kürzer als STYLE_GUIDE (also nicht teurer). `own`: ausdrücklich genannter Stil, auch wenn ihn die
 * Sammlung nicht kennt. null = kein Stil genannt → es bleibt beim STYLE_GUIDE.
 */
export function styleGuideFor(words: string, photos: boolean, researched: boolean, own = ''): string | null {
  const found = stylesNamed(words);
  if (!found.length && !photos && !own) return null;
  const styles = found.length
    ? `THE STYLE OF THIS REQUEST (how to recognise – typical pieces – brands – avoid):\n${found
        .map((s) => `- ${s.name} – ${s.text}`)
        .join('\n')}${found.length > 1 && !photos ? `\n${MIXED}` : ''}`
    : photos
      ? `${STYLE_GUIDE.slice(LIBRARY, STYLIST).trim()}\nOther styles you know: ${SPECIAL.map((s) => s.name).join(', ')}.`
      : unknownStyle(own);
  // die Recherche hat schon nachgesehen, was gerade angesagt ist
  const craft = STYLE_GUIDE.slice(STYLIST, researched && found.length ? TRENDS : undefined).trim();
  return [READ_PHOTOS, styles, craft].join('\n\n');
}
