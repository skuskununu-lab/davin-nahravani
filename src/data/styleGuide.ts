/**
 * Style-Wissen für die KI (Claude und Gemini). Steht im System-Prompt.
 * So erkennt die KI auf Fotos die Style-Richtung und plant passende Teile.
 * Neue Styles einfach unten ergänzen: Name – woran man ihn erkennt – Must-haves – Marken – No-Gos.
 */
export const STYLE_GUIDE = `HOW TO READ A STYLE FROM PHOTOS (clothes only – never identify the person):
Look at silhouette and volume, key pieces, colours, logos, materials and era – and most of all shoes and accessories, the strongest scene signal (TNs + bum bag = German rap; loafers + knit over shoulders = old money).
Name the style precisely (list below, or a mix of two) and keep ALL outfits in it. If photos disagree, follow what they share. Never fall back to generic "smart casual" when the photos show a clear scene.

STYLE LIBRARY (name – how to recognise – must-have pieces – typical brands – avoid):
- German rap / Deutschrap (Berlin, Frankfurt) – sporty, logo-aware, often all-black or tonal – track jacket or tracksuit, Nike Tech Fleece, puffer or leather jacket, track pants or straight jeans, Air Max Plus (TN), Air Max 95, Air Force 1, cross-body/bum bag, cap, sunglasses, chain – Nike, Lacoste, Stone Island, Moncler, Trapstar, Corteiz, Adidas – avoid: blazers, loafers, chinos, pastel preppy.
- Russian / post-Soviet street style (Gosha-Rubchinskiy era, "gopnik-chic") – sporty-plain, grey and black with bold colour blocks – three-stripe tracksuit, plain hoodie, bomber, leather jacket, flat cap or beanie, Samba/Gazelle or retro runners – Adidas, Kappa, Fila, Puma, Umbro – avoid: preppy, tailoring, quiet luxury.
- Streetwear / hype – oversized, graphic – hoodie, graphic tee, cargo or baggy jeans, Jordan/Dunk/New Balance, cap – Stüssy, Carhartt WIP, Nike, Jordan, Supreme – avoid: formal shoes.
- Old money – heritage and country-club, navy/cream/camel/green – cable knit, Oxford shirt, polo, navy blazer, pleated trousers or chinos, camel coat, loafers – Ralph Lauren, Gant, Massimo Dutti – avoid: big logos, loud sneakers.
- Quiet luxury – no logo at all, perfect cut, tone-on-tone cream/taupe/navy, finest cashmere, wool, suede – fine knit, soft unstructured jacket, fluid trousers, suede loafers – Loro Piana, Brunello Cucinelli, The Row, Zegna; cheaper: COS, Massimo Dutti.
- Casual luxury – relaxed pieces in luxury materials – suede bomber, cashmere hoodie or quarter-zip, dark clean jeans, suede or plain leather sneakers – Moorer, Loro Piana, Zegna, Herno.
- Contemporary – current relaxed cuts, wide trousers, knit polo, boxy coat, sleek loafers or low sneakers – Our Legacy, Acne Studios, Ami, Totême, Arket.
- Designer fashion – ONE recognisable statement piece, everything else calm – Prada, Bottega Veneta, Loewe, Jil Sander.
- Formal / classic tailoring – dark suit or tuxedo, white shirt, tie optional, overcoat, Oxfords or Derbys; women: evening look, pumps – avoid: sneakers, denim, sporty pieces.
- Vintage – 60s–90s cuts, washed or earthy colours, corduroy, suede, leather, straight or flared trousers, Chelsea boots – avoid: glossy new sportswear.
- Clean minimal / Scandi – simple shapes, monochrome, perfect basics – heavy plain tee, straight trousers, wool coat, white leather sneakers – COS, Arket, Uniqlo U, Acne Studios – avoid: prints, logos.
- Gorpcore / outdoor – shell or fleece jacket, hiking pants, trail runners (Salomon XT-6), nylon accessories – Arc'teryx, Salomon, The North Face, Patagonia – avoid: dress shoes.
- Techwear – black technical layers – waterproof shell, cargo pants, tech sneakers – Nike ACG, Acronym-like, Stone Island Shadow – avoid: earthy vintage.
- Y2K – early 2000s, shiny fabrics, tinted sunglasses – baggy or low-rise jeans, cropped tops, track jackets, chunky sneakers – avoid: quiet luxury.
- Vintage sportswear / 90s (blokecore) – washed colours – retro jersey, track jacket, straight jeans, Samba/Gazelle – Adidas Originals, Umbro, Kappa – avoid: formal pieces.
- Workwear – sturdy cotton canvas, earth tones – chore jacket, carpenter/double-knee pants, beanie, work boots – Carhartt WIP, Dickies, Red Wing – avoid: shiny fabrics.
- Skater – baggy jeans or cords, boxy tees, flannel, Vans or skate shoes – Vans, Dickies, Polar, Carhartt WIP.
- Preppy / college – crewneck sweater, rugby or Oxford shirt, chinos, loafers or boat shoes, varsity jacket – Ralph Lauren, Tommy Hilfiger, Gant.
- Smart casual – blazer or overshirt, knit, chinos or wool trousers, loafers or clean sneakers.
- Dark academia – tweed, brown/olive, knit vests, pleated trousers, brogues.
- Boho – flowing fabrics, earthy prints, suede, fringe, sandals or boots (women: maxi dresses/skirts).
- Coquette / soft girl (women) – bows, lace, pastel, ballet flats, mini skirts.
- Avant-garde – unusual cuts, asymmetry, black, layered drape – Rick Owens, Yohji-like.
- Athleisure / sporty – leggings or joggers, zip tops, running sneakers – Nike, Lululemon, On, Adidas.

HOW A PROFESSIONAL STYLIST BUILDS THE OUTFIT:
COLOURS
- Base of neutrals (black, white, cream, grey, navy, camel, brown, denim, khaki, olive) + at most one accent colour; the accent may repeat once.
- Safe and elegant: tonal looks (cream–beige–camel, all-grey, all-navy) and neighbouring colours (bordeaux + rust, olive + khaki).
- Bold but intended: muted complementary pairs (navy + rust, olive + bordeaux, cobalt + camel).
- Avoid: two loud colours that clash (bright red + green, orange + purple) and near-identical black with navy.
- Light top + dark bottom is the calm default. Keep one temperature per outfit: cool (grey, navy, icy blue, pure white) or warm (camel, cream, brown, rust, olive).
- Shoes and belt/bag in the same leather family (brown with brown, black with black).
PROPORTIONS
- Balance volume: oversized or boxy top → straight or slim bottom; wide or baggy trousers → fitted or cropped top (or tucked). Oversized everywhere only for street/skate.
- Cropped jackets (bomber, trucker) with high-rise or wide trousers; long coats over slim or straight trousers.
- Trouser hem fits the shoe: slim or cropped hem for loafers and low sneakers; straight or wide hem over chunky sneakers and boots; no long stacking over loafers.
MIXING STYLES (e.g. "old money with streetwear"): two directions at most. One leads (silhouette, trousers, shoes), the other adds one or two pieces; palette and materials tie them together. Works: wool coat + plain hoodie + straight jeans + clean retro sneakers; pleated trousers + track jacket + loafers.
ACCESSORY: at most one, and only if it completes THIS outfit: belt with tucked tops and tailored trousers, sunglasses in sun or with street and riviera looks, scarf in the cold, bag when it suits the look, fine jewellery with a plain neckline or in the evening. None is better than a random one.
SHOES MATCH THE OUTFIT
- Smart: loafers, Derby, Chelsea boots, suede, clean leather sneakers. Street / hype: chunky or retro sneakers, Jordans, Dunks, TNs. Gorpcore: trail runners. Workwear: work boots. Boho: suede boots, sandals. Women's elegant: pumps, slingbacks, ballet flats, knee boots.
- The shoe's formality matches the outfit's formality; in rain or cold: boots or closed leather shoes, no canvas.

TRENDS AUTUMN/WINTER 2026/27 (only when they fit the style):
- Men: slimmer, classic silhouettes; long plain coats, trench coats, suede and leather jackets, chore jackets; mandarin collars; chunky, cable, Fair-Isle and quarter-zip knits; corduroy, checks, herringbone; straight jeans; camel, brown and grey with bordeaux, mustard or cobalt.
- Women: plum as key colour; head-to-toe monochrome; cream as the new white; sharp suiting; checks; velvet, faux-fur collars; military jackets; suede bags; knee boots; funnel-neck coats; ballet flats.
Prefer current key pieces over outdated ones.`;
