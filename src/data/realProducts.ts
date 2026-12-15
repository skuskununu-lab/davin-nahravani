/**
 * Echte Produkte (echte Marke + echter Modellname) für den Demo-Katalog.
 * Pro Kleidungsart und Preisklasse ein oder mehrere bekannte Modelle, die es seit Jahren gibt.
 * Preise sind ungefähre Listenpreise in Euro – im Shop kann es anders sein.
 * Der Link führt direkt auf die Produktseite (src/data/productUrls.ts),
 * am liebsten in einem deutschen Shop (Marke selbst, Zalando, Mytheresa, Mr Porter).
 */
import type { PriceTier } from '@/services/types';

type Variant = { model: string; price?: number; brand?: string; site?: string };

export interface RealModel {
  brand: string;
  model: string;
  /** ungefährer Preis in Euro */
  price: number;
  /** Seite der Marke (oder des Händlers), auf der gesucht wird */
  site: string;
  /** anderer Name/Preis für Damen bzw. Herren */
  women?: Variant;
  men?: Variant;
}

/** pro Preisklasse ein Modell oder mehrere (z. B. viele Sneaker) */
type Table = Record<string, Partial<Record<PriceTier, RealModel | RealModel[]>>>;

/** Schlüssel = englischer Name der Vorlage im Katalog */
export const REAL_PRODUCTS: Table = {
  'Baseball cap': {
    budget: { brand: 'Nike', model: 'Club Unstructured Cap', price: 22, site: 'nike.com' },
    mid: { brand: 'Polo Ralph Lauren', model: 'Cotton Chino Baseball Cap', price: 69, site: 'ralphlauren.de' },
    premium: { brand: 'Acne Studios', model: 'Face Cotton Baseball Cap', price: 130, site: 'acnestudios.com' },
    luxury: { brand: 'Loro Piana', model: 'Cashmere Baseball Cap', price: 590, site: 'loropiana.com' },
  },
  'Knit beanie': {
    budget: { brand: 'Uniqlo', model: 'HEATTECH Ribbed Beanie', price: 15, site: 'uniqlo.com' },
    mid: { brand: 'Carhartt WIP', model: 'Acrylic Watch Hat', price: 25, site: 'carhartt-wip.com' },
    premium: { brand: 'Acne Studios', model: 'Face Wool Beanie', price: 130, site: 'acnestudios.com' },
    luxury: { brand: 'Loro Piana', model: 'Cable-Knit Cashmere Beanie', price: 650, site: 'loropiana.com' },
  },
  'Bucket hat': {
    budget: { brand: 'Uniqlo', model: 'UV Protection Bucket Hat', price: 20, site: 'uniqlo.com' },
    mid: { brand: 'Carhartt WIP', model: 'Script Bucket Hat', price: 45, site: 'carhartt-wip.com' },
    premium: { brand: 'Stüssy', model: 'Stock Bucket Hat', price: 60, site: 'stussy.com' },
  },
  'T-shirt': {
    budget: { brand: 'Uniqlo', model: 'U Crew Neck T-Shirt', price: 15, site: 'uniqlo.com' },
    mid: { brand: 'COS', model: 'Regular-Fit T-Shirt', price: 25, site: 'cos.com' },
    premium: { brand: 'Sunspel', model: 'Classic Crew Neck T-Shirt', price: 85, site: 'sunspel.com' },
    luxury: { brand: 'Brunello Cucinelli', model: 'Cotton Jersey T-Shirt', price: 390, site: 'brunellocucinelli.com' },
  },
  Shirt: {
    budget: { brand: 'Uniqlo', model: 'Oxford Slim Fit Shirt', price: 30, site: 'uniqlo.com' },
    mid: { brand: 'Polo Ralph Lauren', model: 'Slim Fit Oxford Shirt', price: 129, site: 'ralphlauren.de' },
    premium: { brand: 'Sunspel', model: 'Oxford Button-Down Shirt', price: 160, site: 'sunspel.com' },
    luxury: { brand: 'Charvet', model: 'Cotton Poplin Shirt', price: 450, site: 'mrporter.com' },
  },
  Blouse: {
    budget: { brand: 'Uniqlo', model: 'Rayon Blouse', price: 30, site: 'uniqlo.com' },
    mid: { brand: 'COS', model: 'Relaxed Silk Shirt', price: 115, site: 'cos.com' },
    premium: { brand: 'Vince', model: 'Silk Shirt', price: 290, site: 'mytheresa.com' },
    luxury: { brand: 'Max Mara', model: 'Silk Crêpe de Chine Shirt', price: 550, site: 'maxmara.com' },
  },
  'Knit sweater': {
    budget: {
      brand: 'Uniqlo',
      model: 'Extra Fine Merino Crew Neck Sweater',
      price: 40,
      site: 'uniqlo.com',
      women: { brand: 'Mango', model: 'Round Neck Knit Sweater', price: 40, site: 'zalando.de' },
    },
    mid: { brand: 'Selected Homme', model: 'Crew Neck Sweater', price: 60, site: 'zalando.de' },
    premium: { brand: 'Polo Ralph Lauren', model: 'Cable-Knit Wool-Cashmere Sweater', price: 399, site: 'ralphlauren.de' },
    luxury: { brand: 'Loro Piana', model: 'Ribbed-Knit Cashmere Sweater', price: 1350, site: 'loropiana.com' },
  },
  Hoodie: {
    budget: { brand: 'Uniqlo', model: 'Sweat Pullover Hoodie', price: 35, site: 'uniqlo.com' },
    mid: { brand: 'Champion', model: 'Reverse Weave Hoodie', price: 90, site: 'championstore.com' },
    premium: { brand: 'Acne Studios', model: 'Logo Cotton-Blend Hoodie', price: 280, site: 'acnestudios.com' },
    luxury: { brand: 'Brunello Cucinelli', model: 'Cotton-Blend Hoodie', price: 890, site: 'brunellocucinelli.com' },
  },
  Blazer: {
    budget: { brand: 'Uniqlo', model: 'AirSense Jacket', price: 80, site: 'uniqlo.com' },
    mid: {
      brand: 'Selected Homme',
      model: 'Slim Tribe Blazer',
      price: 180,
      site: 'zalando.de',
      women: { brand: 'Mango', model: 'Tailored Blazer', price: 100 },
    },
    premium: { brand: 'Polo Ralph Lauren', model: 'Single Breasted Sportcoat', price: 599, site: 'ralphlauren.de' },
    luxury: { brand: 'Brunello Cucinelli', model: 'Wool Blazer', price: 3200, site: 'brunellocucinelli.com' },
  },
  'Light jacket': {
    budget: { brand: 'Uniqlo', model: 'Pocketable UV Protection Parka', price: 50, site: 'uniqlo.com' },
    mid: {
      brand: "Levi's",
      model: 'The Trucker Jacket',
      price: 100,
      site: 'levi.com',
      women: { model: 'Original Trucker Jacket' },
    },
    premium: {
      brand: 'Barbour',
      model: 'Bedale Wax Jacket',
      price: 390,
      site: 'barbour.com',
      women: { model: 'Beadnell Wax Jacket', price: 350 },
    },
    luxury: { brand: 'Loro Piana', model: 'Traveller Jacket', price: 3900, site: 'loropiana.com' },
  },
  'Leather jacket': {
    mid: {
      brand: 'AllSaints',
      model: 'Balfern Leather Biker Jacket',
      price: 449,
      site: 'allsaints.com',
      women: { model: 'Cargo Leather Biker Jacket' },
    },
    premium: { brand: 'Schott NYC', model: 'Perfecto 618 Leather Jacket', price: 750, site: 'schottnyc.com' },
    luxury: { brand: 'Saint Laurent', model: 'Leather Biker Jacket', price: 5500, site: 'ysl.com' },
  },
  'Wool coat': {
    budget: { brand: 'Uniqlo', model: 'Wool Blend Chesterfield Coat', price: 130, site: 'uniqlo.com' },
    mid: {
      brand: 'Mango',
      model: 'Classic Wool Coat',
      price: 199,
      site: 'zalando.de',
      men: { brand: 'Selected Homme', model: 'Rainar Wool Coat', price: 230 },
    },
    premium: {
      brand: "'S Max Mara",
      model: 'Messi Wool Coat',
      price: 690,
      site: 'maxmara.com',
      men: { brand: 'BOSS', model: 'Coxtan Wool Coat', price: 599, site: 'hugoboss.com' },
    },
    luxury: {
      brand: 'Max Mara',
      model: '101801 Icon Coat',
      price: 2900,
      site: 'maxmara.com',
      men: { brand: 'Loro Piana', model: 'Cashmere Overcoat', price: 4500, site: 'loropiana.com' },
    },
  },
  'Trench coat': {
    budget: { brand: 'Uniqlo', model: 'Trench Coat', price: 120, site: 'uniqlo.com' },
    mid: { brand: 'Mango', model: 'Classic Trench Coat', price: 150, site: 'zalando.de' },
    premium: { brand: 'Aquascutum', model: 'Broadgate Trench Coat', price: 990, site: 'aquascutum.com' },
    luxury: { brand: 'Burberry', model: 'Kensington Heritage Trench Coat', price: 2190, site: 'burberry.com' },
  },
  'Tailored trousers': {
    budget: { brand: 'Uniqlo', model: 'Smart Ankle Pants', price: 40, site: 'uniqlo.com' },
    mid: { brand: 'COS', model: 'Tailored Wool Trousers', price: 99, site: 'cos.com' },
    premium: { brand: 'Polo Ralph Lauren', model: 'Wool-Blend Straight-Leg Pant', price: 299, site: 'ralphlauren.de' },
    luxury: { brand: 'Brunello Cucinelli', model: 'Wool Trousers', price: 990, site: 'brunellocucinelli.com' },
  },
  'Linen trousers': {
    budget: { brand: 'Uniqlo', model: 'Linen Blend Easy Pants', price: 35, site: 'uniqlo.com' },
    mid: { brand: 'Selected Homme', model: 'Slim Tapered Linen Blend Trousers', price: 70, site: 'zalando.de' },
    premium: { brand: 'Polo Ralph Lauren', model: 'Linen Suit Trouser', price: 229, site: 'ralphlauren.de' },
    luxury: { brand: 'Loro Piana', model: 'City Linen Pants', price: 900, site: 'loropiana.com' },
  },
  Sweatpants: {
    budget: { brand: 'Uniqlo', model: 'Wide Fit Sweatpants', price: 30, site: 'uniqlo.com' },
    mid: { brand: 'Champion', model: 'Reverse Weave Joggers', price: 70, site: 'championstore.com' },
    premium: { brand: 'Reigning Champ', model: 'Midweight Terry Sweatpant', price: 150, site: 'reigningchamp.com' },
    luxury: { brand: 'Loro Piana', model: 'Cashmere Sweatpants', price: 1500, site: 'loropiana.com' },
  },
  Jeans: {
    budget: { brand: 'Uniqlo', model: 'Colour Jeans Straight Fit', price: 40, site: 'uniqlo.com' },
    mid: {
      brand: "Levi's",
      model: '501 Original Jeans',
      price: 110,
      site: 'levi.com',
      women: { model: 'Ribcage Straight Ankle Jeans', price: 120 },
    },
    premium: { brand: 'Acne Studios', model: '1996 Regular Fit Jeans', price: 300, site: 'acnestudios.com' },
    luxury: { brand: 'Brunello Cucinelli', model: 'Straight Leg Jeans', price: 790, site: 'brunellocucinelli.com' },
  },
  Shorts: {
    budget: { brand: 'Uniqlo', model: 'Chino Shorts', price: 30, site: 'uniqlo.com' },
    mid: {
      brand: "Levi's",
      model: '501 Original Shorts',
      price: 60,
      site: 'levi.com',
      women: { model: '501 Original High Rise Shorts' },
    },
    premium: { brand: 'Polo Ralph Lauren', model: 'Stretch Chino Shorts', price: 119, site: 'ralphlauren.de' },
  },
  'Midi skirt': {
    budget: { brand: 'Vila', model: 'Viellette Midi Skirt', price: 40, site: 'zalando.de' },
    mid: { brand: 'COS', model: 'Satin Midi Skirt', price: 79, site: 'cos.com' },
    premium: { brand: 'Ganni', model: 'Satin Midi Skirt', price: 195, site: 'ganni.com' },
    luxury: { brand: 'Max Mara', model: 'Carnet Silk Midi Skirt', price: 590, site: 'maxmara.com' },
  },
  Sneakers: {
    budget: [
      { brand: 'Vans', model: 'Old Skool', price: 80, site: 'vans.de' },
      { brand: 'Puma', model: 'Suede Classic', price: 85, site: 'zalando.de' },
      { brand: 'Converse', model: 'Chuck Taylor All Star Hi', price: 85, site: 'zalando.de' },
      { brand: 'Reebok', model: 'Club C 85', price: 90, site: 'zalando.de' },
    ],
    mid: [
      { brand: 'adidas', model: 'Stan Smith', price: 110, site: 'adidas.de' },
      { brand: 'Nike', model: "Air Force 1 '07", price: 120, site: 'zalando.de' },
      { brand: 'adidas Originals', model: 'Samba OG', price: 120, site: 'zalando.de' },
      { brand: 'adidas Originals', model: 'Gazelle', price: 110, site: 'zalando.de' },
      { brand: 'New Balance', model: '530', price: 110, site: 'zalando.de' },
      { brand: 'New Balance', model: '550', price: 130, site: 'zalando.de' },
      { brand: 'Onitsuka Tiger', model: 'Mexico 66', price: 120, site: 'zalando.de' },
      { brand: 'ASICS SportStyle', model: 'GEL-1130', price: 120, site: 'zalando.de' },
    ],
    premium: [
      { brand: 'Veja', model: 'Campo Sneaker', price: 150, site: 'veja-store.com' },
      { brand: 'Axel Arigato', model: 'Clean 90', price: 250, site: 'mrporter.com' },
    ],
    luxury: { brand: 'Common Projects', model: 'Original Achilles Low', price: 430, site: 'commonprojects.com' },
  },
  'Ankle boots': {
    budget: [
      { brand: 'Blundstone', model: '500 Chelsea Boot', price: 190, site: 'blundstone.de' },
      { brand: 'Clarks Originals', model: 'Desert Boot', price: 150, site: 'zalando.de' },
      { brand: 'UGG', model: 'Classic Mini II', price: 190, site: 'zalando.de' },
    ],
    mid: [
      { brand: 'Dr. Martens', model: '2976 Smooth Leather Chelsea Boots', price: 190, site: 'drmartens.com' },
      { brand: 'Dr. Martens', model: '1460 Smooth Leather Boots', price: 200, site: 'zalando.de' },
      { brand: 'Timberland', model: 'Premium 6 Inch Boot', price: 220, site: 'zalando.de' },
    ],
    premium: { brand: 'R.M. Williams', model: 'Comfort Craftsman Boot', price: 560, site: 'rmwilliams.com' },
    luxury: { brand: 'Loro Piana', model: 'Open Walk Ankle Boots', price: 1350, site: 'loropiana.com' },
  },
  Loafers: {
    budget: [
      { brand: 'Dr. Martens', model: 'Adrian Tassel Loafers', price: 170, site: 'drmartens.com' },
      { brand: 'Clarks Originals', model: 'Wallabee', price: 170, site: 'zalando.de' },
    ],
    mid: [
      {
        brand: 'G.H. Bass',
        model: 'Weejuns Larson Penny Loafer',
        price: 180,
        site: 'ghbass-eu.com',
        women: { model: 'Weejuns Whitney Penny Loafer' },
      },
      {
        brand: 'Sebago',
        model: 'Dan Suede Penny Loafers',
        price: 180,
        site: 'mrporter.com',
        women: { model: 'Classic Dan Wide', price: 150, site: 'zalando.de' },
      },
    ],
    premium: { brand: 'J.M. Weston', model: '180 Moccasin Loafer', price: 690, site: 'jmweston.com' },
    luxury: { brand: 'Loro Piana', model: 'Summer Walk Loafers', price: 890, site: 'loropiana.com' },
  },
  Heels: {
    budget: [
      { brand: 'Mango', model: 'Pointed Toe Leather Heeled Shoes', price: 50, site: 'mango.com' },
      { brand: 'Anna Field', model: 'Leather Pumps', price: 50, site: 'zalando.de' },
    ],
    mid: { brand: 'COS', model: 'Leather Slingback Pumps', price: 135, site: 'cos.com' },
    premium: { brand: 'Jimmy Choo', model: 'Romy 85 Pumps', price: 650, site: 'jimmychoo.com' },
    luxury: { brand: 'Manolo Blahnik', model: 'BB 105 Pumps', price: 725, site: 'manoloblahnik.com' },
  },
  'Leather bag': {
    budget: { brand: 'Longchamp', model: 'Le Pliage Original M Tote', price: 125, site: 'longchamp.com' },
    mid: { brand: 'Polène', model: 'Numéro Un', price: 390, site: 'polene-paris.com' },
    premium: { brand: 'Coach', model: 'Tabby Shoulder Bag 26', price: 450, site: 'coach.com' },
    luxury: { brand: 'Loro Piana', model: 'Extra Pocket L19 Bag', price: 3500, site: 'loropiana.com' },
  },
  Scarf: {
    budget: { brand: 'Uniqlo', model: 'HEATTECH Scarf', price: 20, site: 'uniqlo.com' },
    mid: { brand: 'Johnstons of Elgin', model: 'Ribbed Cashmere Scarf', price: 230, site: 'johnstonsofelgin.com' },
    premium: { brand: 'Acne Studios', model: 'Canada Scarf', price: 190, site: 'acnestudios.com' },
    luxury: { brand: 'Loro Piana', model: 'Baby Cashmere Scarf', price: 1100, site: 'loropiana.com' },
  },
};
