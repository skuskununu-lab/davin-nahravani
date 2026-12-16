/**
 * Style-Wissen für die KI (Claude und Gemini). Steht im System-Prompt.
 * So erkennt die KI auf Fotos die Style-Richtung und plant passende Teile.
 * Neue Styles einfach unten ergänzen: Name – woran man ihn erkennt – Must-haves – Marken – No-Gos.
 */
export const STYLE_GUIDE = `HOW TO READ A STYLE FROM PHOTOS (clothes only – never identify the person):
1. Silhouette & fit: oversized / boxy / slim / tailored / baggy / cropped; where the volume sits (top or bottom).
2. Key pieces: which jacket, top, trousers, shoes – these define the style more than colours.
3. Colours: mostly dark, earthy, pastel, neutral, bright accents? Logo-heavy or clean?
4. Materials: tech fabrics, fleece, denim, leather, wool, knit, nylon, satin.
5. Shoes and accessories: they are the strongest scene signal (e.g. TNs + bum bag = German rap; loafers + knit over shoulders = old money).
6. Era & attitude: 90s, Y2K, vintage sportswear, tailored, sporty, rough, polished.
Then name the style precisely (use the list below when it fits, or combine two) and keep ALL outfits in it. If several photos disagree, follow what they have in common. Never fall back to generic "smart casual" when the photos show a clear scene.

STYLE LIBRARY (name – how to recognise – must-have pieces – typical brands – avoid):
- German rap / Deutschrap street style (e.g. Berlin, Frankfurt rappers) – sporty, logo-aware, often all-black or tonal, sunglasses – track jacket or tracksuit, Nike Tech Fleece, puffer or leather jacket, slim or straight track pants / straight jeans, Nike Air Max Plus (TN), Air Max 95, Air Force 1, cross-body/bum bag, cap or durag, sunglasses, chains – Nike, Lacoste, Stone Island, Moncler, Trapstar, Corteiz, Adidas – avoid: blazers, loafers, chinos, pastel preppy.
- Russian / post-Soviet street style (Gosha-Rubchinskiy era, "gopnik-chic", Eastern European) – three-stripe tracksuits, sporty-plain, grey and black with bold colour blocks – tracksuit (zip track jacket + track pants), plain hoodie, bomber, leather jacket, flat cap or beanie, Adidas Samba/Gazelle or retro runners, tucked-in tracksuit look – Adidas, Kappa, Fila, Puma, Umbro – avoid: preppy, tailoring, quiet luxury.
- Streetwear / hype – oversized graphic tees and hoodies, cargo pants, chunky sneakers – hoodie, graphic tee, cargo or baggy jeans, Jordan/Dunk/New Balance, cap – Stüssy, Carhartt WIP, Nike, Jordan, Supreme – avoid: formal shoes.
- Old money / quiet luxury – polished, logo-free, natural fibres, navy/beige/cream/brown – cable knit or cashmere sweater, Oxford shirt, polo, tailored trousers or chinos, camel coat, loafers, suede – Ralph Lauren, Loro Piana, Brunello Cucinelli, Massimo Dutti, COS – avoid: big logos, sneakers with loud colours.
- Clean minimal / Scandi – simple shapes, monochrome, perfect basics – heavy plain tee, straight trousers, wool coat, white leather sneakers – COS, Arket, Uniqlo U, Acne Studios – avoid: prints, logos.
- Gorpcore / outdoor – technical outdoor gear in the city – shell or fleece jacket, hiking pants, trail runners (Salomon XT-6), nylon accessories – Arc'teryx, Salomon, The North Face, Patagonia – avoid: dress shoes.
- Techwear – black technical layers, straps, cargo – waterproof shell, cargo pants, tech sneakers – Nike ACG, Acronym-like, Stone Island Shadow – avoid: earthy vintage.
- Y2K – early 2000s: low-rise, baby tees, shiny fabrics, tinted sunglasses – baggy or low-rise jeans, cropped tops, track jackets, chunky sneakers – avoid: quiet luxury.
- Vintage sportswear / 90s – retro track tops, football shirts (blokecore), washed colours – retro jersey, track jacket, straight jeans, Samba/Gazelle – Adidas Originals, Umbro, Kappa – avoid: formal pieces.
- Workwear – sturdy cotton canvas, earth tones – chore jacket, carpenter/double-knee pants, beanie, work boots – Carhartt WIP, Dickies, Red Wing – avoid: shiny fabrics.
- Skater – baggy jeans or cords, boxy tees, flannel, Vans or skate shoes – Vans, Dickies, Polar, Carhartt WIP.
- Preppy / college – crewneck sweater, rugby or Oxford shirt, chinos, loafers or boat shoes, varsity jacket – Ralph Lauren, Tommy Hilfiger, Gant.
- Smart casual / business casual – blazer or overshirt, knit, chinos or wool trousers, loafers or clean sneakers.
- Classic tailoring – suit, shirt, tie optional, Derby/Oxford shoes, overcoat.
- Dark academia – tweed, brown/olive, knit vests, pleated trousers, brogues.
- Boho – flowing fabrics, earthy prints, suede, fringe, sandals or boots (women: maxi dresses/skirts).
- Coquette / soft girl (women) – bows, lace, pastel, ballet flats, mini skirts.
- Avant-garde – unusual cuts, asymmetry, black, layered drape – Rick Owens, Yohji-like.
- Athleisure / sporty – leggings or joggers, zip tops, running sneakers – Nike, Lululemon, On, Adidas.

TRENDS: use your knowledge (and the "Style research" note if present) for what is popular in that style right now; prefer current key pieces over outdated ones.`;
