/**
 * Direkte Links zur Produktseite (Schlüssel: "Marke|Modell").
 * Von Hand per Websuche herausgesucht (Shop der Marke, sonst ein bekannter Händler).
 * Ein paar Uniqlo/Massimo-Dutti-Teile führen auf die passende Kategorie-Seite des Shops.
 * Prüfen: node scripts/catalog/check-links.mjs
 */
export const PRODUCT_URLS: Record<string, string> = {
  'Acne Studios|1996 Loose Fit Jeans': 'https://www.libertylondon.com/us/1996-vintage-black-jeans-000777432.html',
  'Acne Studios|Canada Scarf': 'https://www.acnestudios.com/scarves/canada',
  'Acne Studios|Face Logo Beanie':
    'https://www.highsnobiety.com/en-gb/shop/product/acne-studios-face-logo-beanie-oatmeal-melange',
  'Acne Studios|Face Logo Cap': 'https://libertylondon.com/uk/face-logo-patch-cap-000815462.html',
  'Acne Studios|Ferris Face Hoodie': 'https://www.endclothing.com/gb/acne-studios-ferris-face-hoody-2hk173-d98.html',
  'adidas|Stan Smith': 'https://www.adidas.de/stan-smith-schuh/M20325.html',
  'AllSaints|Balfern Leather Biker Jacket': 'https://allsaints.com/eu/linking-lines/balfern-leather-biker-jacket/WL115E-5.html',
  'AllSaints|Cargo Leather Biker Jacket':
    'https://www.allsaints.com/eu/cargo-distressed-leather-biker-jacket/US5063108216990.html',
  'Aquascutum|Broadgate Trench Coat':
    'https://www.coggles.com/p/jackets-clothing-men-clothing/aquascutum-men-s-broadgate-single-breasted-trench-coat-navy/11043770',
  'Barbour|Beadnell Wax Jacket': 'https://www.barbour.com/gb/beadnell-waxed-jacket-LWX0667NY91.html',
  'Barbour|Bedale Wax Jacket': 'https://www.barbour.com/row/bedale%C2%AE-waxed-jacket-MWX0018BE51.html',
  'Blundstone|500 Chelsea Boot': 'https://www.blundstone.com/stout-brown-premium-leather-v-cut-boots-mens-style-500',
  'BOSS|Wool-Cashmere Coat': 'https://www.hugoboss.com/us/wool-cashmere-coat-in-a-slim-fit/604553529980.html',
  'Brunello Cucinelli|Cotton Hooded Sweatshirt':
    'https://shop.brunellocucinelli.com/en-ch/sweatshirt-with-hood-242M0T359069G.html',
  'Brunello Cucinelli|Cotton Jersey T-Shirt':
    'https://www.mytheresa.com/de/en/men/brunello-cucinelli-cotton-jersey-t-shirt-white-p01187247',
  'Brunello Cucinelli|Denim Trousers':
    'https://shop.brunellocucinelli.com/en-gb/men/ready-to-wear/denim/dyed-denim-trousers-242M277PD3210C7193.html',
  'Brunello Cucinelli|Wool Blazer':
    'https://www.mytheresa.com/de/en/women/brunello-cucinelli-double-breasted-wool-blend-blazer-brown-p01186805',
  'Brunello Cucinelli|Wool Trousers':
    'https://www.mrporter.com/en-us/mens/product/brunello-cucinelli/clothing/suit-trousers/straight-leg-pleated-virgin-wool-suit-trousers/46376663163000299',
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
  'COS|Merino Wool Crew-Neck Jumper':
    'https://www.cos.com/en-de/women/womenswear/knitwear/jumpers/merino/product/merino-wool-crew-neck-jumper-beige-mlange-1317212001',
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
  'Equipment|Slim Signature Silk Shirt': 'https://bloomingdales.com/shop/product/equipment-slim-signature-silk-shirt?ID=516198',
  'G.H. Bass|Weejuns Larson Penny Loafer': 'https://www.abercrombie.com/shop/us/p/gh-bass-larson-weejuns-penny-loafer-63112977',
  'Ganni|Satin Midi Skirt': 'https://www.mytheresa.com/gb/en/women/ganni-smocked-satin-midi-skirt-green-p00749652',
  'J.M. Weston|180 Moccasin Loafer':
    'https://www.mrporter.com/en-de/mens/product/jm-weston/shoes/loafers/180-moccasin-leather-loafers/29012654081993866',
  'Jimmy Choo|Romy 85 Pumps': 'https://us.jimmychoo.com/en/women/shoes/romy-85/taupe-suede-pumps-ROMY85KDU020035.html',
  'Johnstons of Elgin|Cashmere Scarf':
    'https://www.net-a-porter.com/en-us/shop/product/johnstons-of-elgin/cashmere-scarf/46376663162952946',
  "Levi's|501 Original High Rise Shorts":
    'https://levi.com/US/en_US/clothing/women/shorts/501-original-high-rise-shorts/p/563270250',
  "Levi's|501 Original Jeans": 'https://www.levi.com/US/en_US/clothing/men/jeans/straight/501-original-mens-jeans/p/005013605',
  "Levi's|501 Original Shorts": 'https://www.levi.com/DE/en/clothing/men/shorts/501-original-shorts/p/365120292',
  "Levi's|Original Trucker Jacket":
    'https://www.levi.com/US/en_US/clothing/women/outerwear/jean-jackets/original-trucker-jacket/p/299450031',
  "Levi's|Ribcage Straight Ankle Jeans": 'https://www.levi.com/FR/en/clothing/women/ribcage-straight-ankle-jeans/p/726930130',
  "Levi's|The Trucker Jacket": 'https://www.levi.com/US/en_US/clothing/men/outerwear/jean-jackets/trucker-jacket/p/723340321',
  'Longchamp|Le Pliage Original M Tote': 'https://www.longchamp.com/us/en/products/tote-bag-m-L2605089001.html',
  'Loro Piana|Baby Cashmere Crewneck Sweater': 'https://us.loropiana.com/en/man/knitwear/classic-crewneck-FAN1201_A001.html',
  'Loro Piana|Cashmere Baseball Cap': 'https://www.mytheresa.com/us/en/men/loro-piana-cashmere-baseball-cap-black-p00670434',
  'Loro Piana|Cashmere Beanie': 'https://de.loropiana.com/en/loro-beanie-FAN3416_106O_S.html',
  'Loro Piana|Cashmere Overcoat': 'https://www.harryrosen.com/en/product/loro-piana-cashmere-overcoat-20026775',
  'Loro Piana|Cashmere Sweatpants': 'https://www.mytheresa.com/en-us/loro-piana-cashmere-sweatpants-2591253.html',
  'Loro Piana|Extra Pocket L19 Bag':
    'https://us.loropiana.com/en/woman/leather-goods/extra-pocket/extra-pocket-l19-FAQ8721_B5UR.html',
  'Loro Piana|Grande Unita Cashmere Scarf':
    'https://uk.loropiana.com/en/man/accessories/scarves/grande-unita-scarf-FAO5467_8000.html',
  'Loro Piana|Linen Trousers':
    'https://www.mrporter.com/en-us/mens/product/loro-piana/clothing/casual-trousers/tapered-linen-trousers/1647597329312761',
  'Loro Piana|Open Walk Ankle Boots': 'https://us.loropiana.com/en/shoes/man/white-sole/open-walk-ankle-boot-FAB4368_W000.html',
  'Loro Piana|Summer Walk Loafers': 'https://us.loropiana.com/en/shoes/man/white-sole/summer-walk-loafer-FAE8124_8000.html',
  'Loro Piana|Traveller Jacket':
    'https://www.mrporter.com/en-gb/mens/product/loro-piana/clothing/lightweight-waterproof-jackets/traveller-shell-jacket/46376663162903840',
  'Mango|Pointed Toe Leather Heeled Shoes': 'https://www.johnlewis.com/mango-pointed-toe-leather-heeled-shoes-black/p115061317',
  'Manolo Blahnik|BB 105 Pumps': 'https://www.fwrd.com/product-manolo-blahnik-bb-105-suede-pumps-in-black-suede/MNIF-WZ5/',
  'Massimo Dutti|Linen Trousers': 'https://www.massimodutti.com/us/men/trousers/linen-n2059',
  'Massimo Dutti|Trench Coat': 'https://www.massimodutti.com/us/women/trench-coats-n1462',
  'Massimo Dutti|Wool Blend Coat': 'https://www.massimodutti.com/gb/women/coats-n1426',
  'Massimo Dutti|Wool Blend Suit Blazer': 'https://www.massimodutti.com/us/wool-blend-suit-blazer-l02041641',
  'Max Mara|101801 Icon Coat': 'https://bg.maxmara.com/p-1018015106001-madame-camel',
  'Max Mara|Silk Crêpe de Chine Shirt':
    'https://www.mytheresa.com/de/en/women/max-mara-silk-crepe-de-chine-shirt-white-p01182372',
  'Max Mara|Silk Midi Skirt': 'https://www.harrods.com/en-gb/p/max-mara-silk-midi-skirt-000000000007804985',
  'Max Mara|Weekend Wool Coat':
    'https://www.harrods.com/en-gb/p/weekend-max-mara-wool-blend-double-breasted-coat-000000000007919286',
  'Nike|Heritage86 Cap': 'https://www.nike.com/my/t/sportswear-heritage-86-adjustable-cap-7g0hKX',
  'Polo Ralph Lauren|Cable-Knit Cashmere Sweater':
    'https://www.ralphlauren.com/men-clothing-sweaters/the-iconic-cable-knit-cashmere-sweater/625238.html',
  'Polo Ralph Lauren|Cotton Chino Baseball Cap': 'https://www.ralphlauren.fr/en/cotton-chino-baseball-cap-495983.html',
  'Polo Ralph Lauren|Linen Suit Trouser': 'https://www.ralphlauren.com/men-clothing-pants/linen-suit-trouser/566363.html',
  'Polo Ralph Lauren|Slim Fit Oxford Shirt':
    'https://www.ralphlauren.com/hidden-men-button-down-shirts/slim-fit-oxford-shirt/506992.html',
  'Polo Ralph Lauren|Stretch Chino Shorts':
    'https://www.ralphlauren.com/men-clothing-shorts/6-inch-polo-prepster-stretch-chino-short/379399.html',
  'Polo Ralph Lauren|Wool Twill Blazer': 'https://www.ralphlauren.co.uk/en/polo-wool-twill-blazer-319250.html',
  'Polo Ralph Lauren|Wool Twill Trousers': 'https://www.ralphlauren.eu/at/en/slim-fit-wool-twill-trouser-265359v1.html',
  'Polène|Numéro Un': 'https://euro.polene-paris.com/products/numero-un-trio-sable',
  'R.M. Williams|Comfort Craftsman Boot': 'https://www.rmwilliams.com.au/comfort-craftsman/B543Y_41FFCP01.html?lang=en_AU',
  'Reigning Champ|Midweight Terry Sweatpant': 'https://reigningchamp.com/products/midweight-terry-slim-sweatpant-petrol',
  'Saint Laurent|Classic Motorcycle Jacket':
    'https://endclothing.com/eu/saint-laurent-classic-motorcycle-leather-jacket-484284y5ya2-1000.html',
  'Schott NYC|Perfecto 618 Leather Jacket':
    'https://www.schottnyc.com/products/618-classic-perfecto-steerhide-leather-motorcycle-jacket',
  'Sunspel|Classic Crew Neck T-Shirt': 'https://www.sunspel.com/products/short-sleeve-crew-neck-t-shirt-navy',
  'Sunspel|Oxford Button-Down Shirt': 'https://us.sunspel.com/products/mens-button-down-oxford-shirt-in-white-msht2107-whaa',
  'Uniqlo|AirSense Jacket': 'https://www.uniqlo.com/au/en/special-feature/airsense/men',
  'Uniqlo|Chino Shorts': 'https://www.uniqlo.com/uk/en/men/bottoms/shorts',
  'Uniqlo|Extra Fine Merino Crew Neck Sweater':
    'https://www.uniqlo.com/de/en/contents/feature/masterpiece/product/merino-crew-neck-sweater/',
  'Uniqlo|HEATTECH Knitted Beanie': 'https://www.uniqlo.com/uk/en/men/heattech/accessories',
  'Uniqlo|HEATTECH Knitted Scarf': 'https://www.uniqlo.com/nl/en/women/heattech/accessories',
  'Uniqlo|Linen Blend Easy Pants': 'https://www.uniqlo.com/nl/en/contents/feature/masterpiece/product/linen-blend-easy-pants/',
  'Uniqlo|Oxford Slim Fit Shirt': 'https://www.uniqlo.com/ca/en/contents/feature/masterpiece/product/oxford-shirt',
  'Uniqlo|Pocketable UV Protection Parka':
    'https://www.uniqlo.com/nl/en/contents/feature/masterpiece/product/pocketable-uv-protection-parka/',
  'Uniqlo|Rayon Blouse': 'https://www.uniqlo.com/sg/en/contents/feature/masterpiece/product/rayon-blouse',
  'Uniqlo|Regular Fit Jeans': 'https://www.uniqlo.com/us/en/products/E467042-000',
  'Uniqlo|Satin Narrow Skirt': 'https://www.uniqlo.com/us/en/products/E446398-000/00',
  'Uniqlo|Smart Ankle Pants': 'https://www.uniqlo.com/de/en/contents/feature/masterpiece/product/smart-ankle-pants',
  'Uniqlo|Sweat Pullover Hoodie': 'https://www.uniqlo.com/ca/en/contents/feature/masterpiece/product/sweat-pullover-hoodie',
  'Uniqlo|Sweatpants': 'https://www.uniqlo.com/sg/en/women/bottoms/sweatpants',
  'Uniqlo|Trench Coat': 'https://www.uniqlo.com/nl/en/women/outerwear/coats/trench',
  'Uniqlo|U Crew Neck T-Shirt': 'https://www.uniqlo.com/es/en/contents/feature/masterpiece/product/u-crew-neck-t-shirt',
  'Uniqlo|Wool Blend Chester Coat': 'https://www.uniqlo.com/uk/en/men/outerwear/coats',
  'Vans|Old Skool': 'https://www.vans.com/de-de/p/old-skool-schuhe-VN000D6WBMA',
  'Veja|Campo Sneaker': 'https://www.veja-store.com/en_us/p/campo-leather-white-california-CP0503121.html',
};
