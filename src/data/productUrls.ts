/**
 * Direkte Links zur Produktseite (Schlüssel: "Marke|Modell").
 * Von Hand per Websuche herausgesucht (Shop der Marke, sonst ein bekannter Händler).
 * Ein paar Uniqlo/Massimo-Dutti-Teile führen auf die passende Kategorie-Seite des Shops.
 * Prüfen: node scripts/catalog/check-links.mjs
 */
export const PRODUCT_URLS: Record<string, string> = {
  'Acne Studios|Canada Scarf': 'https://www.acnestudios.com/scarves/canada',
  'AllSaints|Balfern Leather Biker Jacket': 'https://allsaints.com/eu/linking-lines/balfern-leather-biker-jacket/WL115E-5.html',
  'AllSaints|Cargo Leather Biker Jacket':
    'https://www.allsaints.com/eu/cargo-distressed-leather-biker-jacket/US5063108216990.html',
  'Aquascutum|Broadgate Trench Coat':
    'https://www.coggles.com/p/jackets-clothing-men-clothing/aquascutum-men-s-broadgate-single-breasted-trench-coat-navy/11043770',
  'Barbour|Beadnell Wax Jacket': 'https://www.barbour.com/gb/beadnell-waxed-jacket-LWX0667NY91.html',
  'Blundstone|500 Chelsea Boot': 'https://www.blundstone.com/stout-brown-premium-leather-v-cut-boots-mens-style-500',
  'Brunello Cucinelli|Cotton Jersey T-Shirt':
    'https://www.mytheresa.com/de/en/men/brunello-cucinelli-cotton-jersey-t-shirt-white-p01187247',
  'Brunello Cucinelli|Wool Blazer':
    'https://www.mytheresa.com/de/en/women/brunello-cucinelli-double-breasted-wool-blend-blazer-brown-p01186805',
  'Burberry|Kensington Heritage Trench Coat': 'https://uk.burberry.com/long-kensington-heritage-trench-coat-p80583351',
  'Carhartt WIP|Acrylic Watch Hat': 'https://us.carhartt-wip.com/en-us/products/acrylic-watch-hat-black-2134',
  'Champion|Reverse Weave Hoodie':
    'https://www.championstore.com/en-ie/products/reverse-weave-hooded-sweatshirt-man-green-c5a101-x560',
  'Champion|Reverse Weave Joggers': 'https://www.zappos.com/p/champion-reverse-weave-jogger/product/9895094',
  'Charvet|Cotton Poplin Shirt': 'https://www.mytheresa.com/us/en/men/charvet-cotton-poplin-shirt-white-p01032120',
  'Coach|Tabby Shoulder Bag 26': 'https://www.coach.com/products/tabby-shoulder-bag-26/CCX04-B4MPL.html',
  'Common Projects|Original Achilles Low':
    'https://www.mytheresa.com/en-us/common-projects-original-achilles-low-sneakers-1458135.html',
  'COS|Leather Slingback Pumps':
    'https://www.cos.com/en-au/women/accessories/shoes/product/pointed-patent-leather-slingback-pumps-burgundy-1230607002',
  'COS|Regular-Fit T-Shirt':
    'https://www.cos.com/en-gb/men/menswear/tshirts/regular-fit/product/regular-fit-cotton-t-shirt-white-1334757002',
  'COS|Relaxed Silk Shirt':
    'https://www.cos.com/en-eu/men/menswear/shirts/casualshirts/product/relaxed-silk-shirt-dove-grey-1360745001',
  'COS|Satin Midi Skirt':
    'https://www.cos.com/en-eu/women/womenswear/skirts/midlength/product/bias-cut-satin-midi-skirt-brown-1303395002',
  'COS|Tailored Wool Trousers':
    'https://www.cos.com/en-de/women/womenswear/trousers/slimfit/product/slim-tailored-wool-trousers-grey-1208582001',
  'Dr. Martens|2976 Smooth Leather Chelsea Boots':
    'https://www.drmartens.com/us/en/2976-smooth-leather-chelsea-boots-black/p/11853001',
  'Dr. Martens|Adrian Tassel Loafers': 'https://www.drmartens.com/us/en/adrian-smooth-leather-tassel-loafers-black/p/14573001',
  'G.H. Bass|Weejuns Larson Penny Loafer': 'https://www.abercrombie.com/shop/us/p/gh-bass-larson-weejuns-penny-loafer-63112977',
  'Ganni|Satin Midi Skirt': 'https://www.mytheresa.com/gb/en/women/ganni-smocked-satin-midi-skirt-green-p00749652',
  'J.M. Weston|180 Moccasin Loafer':
    'https://www.mrporter.com/en-de/mens/product/jm-weston/shoes/loafers/180-moccasin-leather-loafers/29012654081993866',
  'Jimmy Choo|Romy 85 Pumps': 'https://us.jimmychoo.com/en/women/shoes/romy-85/taupe-suede-pumps-ROMY85KDU020035.html',
  "Levi's|501 Original High Rise Shorts":
    'https://levi.com/US/en_US/clothing/women/shorts/501-original-high-rise-shorts/p/563270250',
  "Levi's|501 Original Shorts": 'https://www.levi.com/DE/en/clothing/men/shorts/501-original-shorts/p/365120292',
  'Longchamp|Le Pliage Original M Tote': 'https://www.longchamp.com/us/en/products/tote-bag-m-L2605089001.html',
  'Loro Piana|Cashmere Baseball Cap': 'https://www.mytheresa.com/us/en/men/loro-piana-cashmere-baseball-cap-black-p00670434',
  'Loro Piana|Cashmere Overcoat': 'https://www.harryrosen.com/en/product/loro-piana-cashmere-overcoat-20026775',
  'Loro Piana|Cashmere Sweatpants': 'https://www.mytheresa.com/en-us/loro-piana-cashmere-sweatpants-2591253.html',
  'Loro Piana|Traveller Jacket':
    'https://www.mrporter.com/en-gb/mens/product/loro-piana/clothing/lightweight-waterproof-jackets/traveller-shell-jacket/46376663162903840',
  'Mango|Pointed Toe Leather Heeled Shoes': 'https://www.johnlewis.com/mango-pointed-toe-leather-heeled-shoes-black/p115061317',
  'Manolo Blahnik|BB 105 Pumps': 'https://www.fwrd.com/product-manolo-blahnik-bb-105-suede-pumps-in-black-suede/MNIF-WZ5/',
  'Max Mara|101801 Icon Coat': 'https://bg.maxmara.com/p-1018015106001-madame-camel',
  'Max Mara|Silk Crêpe de Chine Shirt':
    'https://www.mytheresa.com/de/en/women/max-mara-silk-crepe-de-chine-shirt-white-p01182372',
  'Polène|Numéro Un': 'https://euro.polene-paris.com/products/numero-un-trio-sable',
  'Reigning Champ|Midweight Terry Sweatpant': 'https://reigningchamp.com/products/midweight-terry-slim-sweatpant-petrol',
  'Schott NYC|Perfecto 618 Leather Jacket':
    'https://www.schottnyc.com/products/618-classic-perfecto-steerhide-leather-motorcycle-jacket',
  'Sunspel|Classic Crew Neck T-Shirt': 'https://www.sunspel.com/products/short-sleeve-crew-neck-t-shirt-navy',
  'Sunspel|Oxford Button-Down Shirt': 'https://us.sunspel.com/products/mens-button-down-oxford-shirt-in-white-msht2107-whaa',
  'Uniqlo|Extra Fine Merino Crew Neck Sweater':
    'https://www.uniqlo.com/de/en/contents/feature/masterpiece/product/merino-crew-neck-sweater/',
  'Uniqlo|Linen Blend Easy Pants': 'https://www.uniqlo.com/nl/en/contents/feature/masterpiece/product/linen-blend-easy-pants/',
  'Uniqlo|Pocketable UV Protection Parka':
    'https://www.uniqlo.com/nl/en/contents/feature/masterpiece/product/pocketable-uv-protection-parka/',
  'Vans|Old Skool': 'https://www.vans.com/de-de/p/old-skool-schuhe-VN000D6WBMA',
  'Veja|Campo Sneaker': 'https://www.veja-store.com/en_us/p/campo-leather-white-california-CP0503121.html',
  'Acne Studios|1996 Regular Fit Jeans': 'https://www.acnestudios.com/de/en/acne-studios-1996-vintage-black-ss25/B00400-900.html',
  'Acne Studios|Face Wool Beanie': 'https://www.mytheresa.com/de/en/women/acne-studios-face-wool-beanie-brown-p00830241',
  'Acne Studios|Face Cotton Baseball Cap':
    'https://www.mytheresa.com/de/en/men/acne-studios-face-cotton-baseball-cap-black-p00711534',
  'Acne Studios|Logo Cotton-Blend Hoodie':
    'https://www.mytheresa.com/de/en/men/acne-studios-logo-cotton-blend-hoodie-black-p00830989',
  'BOSS|Coxtan Wool Coat': 'https://www.zalando.de/boss-black-coxtan-mantel-black-bb122g011-802.html',
  'Brunello Cucinelli|Cotton-Blend Hoodie':
    'https://www.mytheresa.com/de/en/men/brunello-cucinelli-cotton-blend-hoodie-grey-p00681097',
  'Brunello Cucinelli|Straight Leg Jeans':
    'https://www.mytheresa.com/de/en/men/brunello-cucinelli-straight-leg-jeans-blue-p00681108',
  'Brunello Cucinelli|Wool Trousers':
    'https://www.mrporter.com/en-de/mens/product/brunello-cucinelli/clothing/suit-trousers/straight-leg-pleated-virgin-wool-suit-trousers/46376663163000299',
  'Vince|Silk Shirt': 'https://www.mytheresa.com/de/en/women/vince-silk-shirt-silver-p00889311',
  'Johnstons of Elgin|Ribbed Cashmere Scarf':
    'https://www.mrporter.com/en-de/mens/product/johnstons-of-elgin/accessories/cashmere-scarves/ribbed-cashmere-scarf/1647597344485152',
  'Loro Piana|Ribbed-Knit Cashmere Sweater':
    'https://www.mytheresa.com/de/en/men/loro-piana-ribbed-knit-cashmere-sweater-beige-p00823583',
  'Loro Piana|Cable-Knit Cashmere Beanie':
    'https://www.mytheresa.com/de/en/women/loro-piana-cable-knit-cashmere-beanie-brown-p00744712',
  'Loro Piana|Extra Pocket L19 Bag':
    'https://www.mytheresa.com/de/en/women/loro-piana-extra-pocket-l19-leather-crossbody-bag-white-p00709983',
  'Loro Piana|Baby Cashmere Scarf': 'https://www.mytheresa.com/de/en/men/loro-piana-baby-cashmere-scarf-blue-p00585794',
  'Loro Piana|City Linen Pants': 'https://www.mytheresa.com/de/en/men/loro-piana-city-linen-pants-brown-p00522560',
  'Loro Piana|Open Walk Ankle Boots':
    'https://www.mytheresa.com/de/en/men/loro-piana-open-walk-suede-ankle-boots-beige-p00522549',
  'Loro Piana|Summer Walk Loafers': 'https://www.mytheresa.com/de/en/men/loro-piana-summer-walk-suede-loafers-beige-p00522546',
  'Max Mara|Carnet Silk Midi Skirt': 'https://www.mytheresa.com/de/en/women/max-mara-carnet-silk-midi-skirt-black-p01012366',
  "'S Max Mara|Messi Wool Coat": 'https://www.mytheresa.com/de/en/women/s-max-mara-messi-belted-virgin-wool-coat-black-p00479221',
  'Nike|Club Unstructured Cap': 'https://www.nike.com/de/t/club-unstrukturierte-cap-TKTwSV',
  'Polo Ralph Lauren|Cable-Knit Wool-Cashmere Sweater':
    'https://www.zalando.de/polo-ralph-lauren-long-sleeve-strickpullover-fawn-grey-heather-po222q0al-c12.html',
  'Polo Ralph Lauren|Cotton Chino Baseball Cap':
    'https://www.zalando.de/polo-ralph-lauren-cotton-chino-ball-cap-cap-parchment-cream-cr25-po252p011-a11.html',
  'Polo Ralph Lauren|Linen Suit Trouser':
    'https://www.zalando.de/polo-ralph-lauren-linen-suit-trouser-stoffhose-navy-po222a050-k11.html',
  'Polo Ralph Lauren|Slim Fit Oxford Shirt': 'https://www.zalando.de/polo-ralph-lauren-oxford-slim-fit-hemd-po222d0gb-a11.html',
  'Polo Ralph Lauren|Stretch Chino Shorts': 'https://www.zalando.de/polo-ralph-lauren-shorts-night-navy-po222f0c4-k11.html',
  'Polo Ralph Lauren|Single Breasted Sportcoat':
    'https://www.zalando.de/polo-ralph-lauren-single-breasted-sportcoat-sakko-aviator-navy-po222a04i-k11.html',
  'Polo Ralph Lauren|Wool-Blend Straight-Leg Pant':
    'https://www.zalando.de/polo-ralph-lauren-straight-pants-stoffhose-camel-po221a091-b11.html',
  'R.M. Williams|Comfort Craftsman Boot': 'https://www.careofcarl.com/en/rmwilliams-comfort-craftsman-g-boot-walnut-brown',
  'Saint Laurent|Leather Biker Jacket': 'https://www.mytheresa.com/de/en/men/saint-laurent-lamb-leather-jacket-black-p00441629',
  'Uniqlo|AirSense Jacket': 'https://www.uniqlo.com/de/de/products/E477704-000/00',
  'Uniqlo|Chino Shorts': 'https://www.uniqlo.com/de/de/products/E460616-000/00',
  'Uniqlo|HEATTECH Ribbed Beanie': 'https://www.uniqlo.com/de/de/products/E486191-000/00',
  'Uniqlo|HEATTECH Scarf': 'https://www.uniqlo.com/de/de/products/E459730-000/00',
  'Uniqlo|Oxford Slim Fit Shirt': 'https://www.uniqlo.com/de/de/products/E456630-000/00',
  'Uniqlo|Rayon Blouse': 'https://www.uniqlo.com/de/de/products/E479071-000/00',
  'Uniqlo|Smart Ankle Pants': 'https://www.uniqlo.com/de/de/products/E461594-000/00',
  'Uniqlo|Sweat Pullover Hoodie': 'https://www.uniqlo.com/de/de/products/E444967-000/00',
  'Uniqlo|Wide Fit Sweatpants': 'https://www.uniqlo.com/de/de/products/E473715-000/00',
  'Uniqlo|Trench Coat': 'https://www.uniqlo.com/de/de/products/E487420-000/00',
  'Uniqlo|U Crew Neck T-Shirt': 'https://www.uniqlo.com/de/de/products/E422992-000/01',
  'Uniqlo|Wool Blend Chesterfield Coat': 'https://www.uniqlo.com/de/de/products/E471723-000/00',
  'Uniqlo|Colour Jeans Straight Fit': 'https://www.uniqlo.com/de/de/products/E467042-000/00',
  "Levi's|501 Original Jeans": 'https://en.zalando.de/levis-501-straight-leg-jeans-blue-le222b007-951.html',
  "Levi's|Ribcage Straight Ankle Jeans":
    'https://en.zalando.de/levis-ribcage-straight-ankle-straight-leg-jeans-middle-road-le221n082-k13.html',
  'adidas|Stan Smith': 'https://www.zalando.de/adidas-originals-stan-smith-sneaker-ad114d01j-a11.html',
  "Levi's|The Trucker Jacket": 'https://www.zalando.de/levisr-the-trucker-jeansjacke-le222t00d-k12.html',
  "Levi's|Original Trucker Jacket":
    'https://en.zalando.de/levisr-original-trucker-denim-jacket-clean-dark-authentic-le221g02a-k11.html',
  'Barbour|Bedale Wax Jacket': 'https://www.zalando.de/barbour-bedale-wax-jacket-uebergangsjacke-olive-ba222t0av-n11.html',
  'Mango|Classic Wool Coat': 'https://www.zalando.de/mango-wollmantelklassischer-mantel-caramel-m9121u0id-b11.html',
  'Selected Homme|Rainar Wool Coat': 'https://www.zalando.de/selected-homme-klassischer-mantel-black-se622t0qn-q11.html',
  'Mango|Classic Trench Coat': 'https://en.zalando.de/mango-trenchcoat-beige-m9121u22d-b11.html',
  'Mango|Round Neck Knit Sweater': 'https://www.zalando.de/mango-strickpullover-off-white-m9121i3ed-a11.html',
  'Selected Homme|Crew Neck Sweater':
    'https://www.zalando.de/selected-homme-rundhalsausschnitt-langarm-strickpullover-sky-captain-se622q0p9-k11.html',
  'Selected Homme|Slim Tribe Blazer': 'https://www.zalando.de/selected-homme-slhslim-tribe-sakko-dark-blue-se622a0es-k11.html',
  'Mango|Tailored Blazer': 'https://en.zalando.de/mango-blazer-grey-m9121g1tw-c11.html',
  'Selected Homme|Slim Tapered Linen Blend Trousers':
    'https://www.zalando.de/selected-homme-slh172-tape-brody-noos-stoffhose-vetiver-se622e0lb-m12.html',
  'Vila|Viellette Midi Skirt': 'https://www.zalando.de/vila-viellette-maxirock-navy-blazer-v1021b0zm-k14.html',
};
