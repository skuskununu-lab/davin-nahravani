#!/usr/bin/env node
/**
 * Erzeugt saubere Produktfotos ("Packshots") für die Demo-Teile – flach ausgelegt,
 * von oben, auf hellgrauem Hintergrund. Kostenlos über die Pollinations Classic API
 * (ohne Konto, max. 1 Bild alle 45 Sekunden → ca. 50 Minuten für alle).
 *
 *   node scripts/packshots/generate.mjs [Zielordner] [--only=jeans-denim,...] [--seed=7]
 *
 * Schon vorhandene Dateien werden übersprungen. Danach freistellen mit cutout.py.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Buffer } from 'node:buffer';

const args = process.argv.slice(2);
const outDir = path.resolve(args.find((a) => !a.startsWith('--')) ?? 'packshots-raw');
const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const seedArg = Number(args.find((a) => a.startsWith('--seed='))?.slice(7) ?? 0);
fs.mkdirSync(outDir, { recursive: true });

const FLAT =
  'laid perfectly flat and neatly arranged, symmetrical, photographed from directly above, the whole item fully visible with wide empty margin on all sides';
const SIDE = 'photographed from the side at a slight angle, the whole item fully visible with wide empty margin on all sides';
const STYLE =
  'isolated on a plain uniform light grey background, soft even studio lighting, very soft shadow, professional e-commerce packshot, sharp, high detail, no person, no hands, no hanger, no mannequin, no props, no text, no logo, no brand label';

// [Datei, Beschreibung, Ansicht, Format]
const TALL = [576, 1024];
const SQUARE = [768, 768];
const WIDE = [1024, 576];
const JOBS = [
  ['cap-white', 'white cotton baseball cap with curved brim', SIDE, SQUARE],
  ['cap-grey', 'heather grey cotton baseball cap with curved brim', SIDE, SQUARE],
  ['cap-black', 'black cotton baseball cap with curved brim', SIDE, SQUARE],
  ['beanie-black', 'black ribbed knit beanie hat with folded cuff', FLAT, SQUARE],
  ['beanie-cream', 'cream white ribbed knit beanie hat with folded cuff', FLAT, SQUARE],
  ['tshirt-white', 'plain white crew neck short-sleeve cotton t-shirt', FLAT, SQUARE],
  ['tshirt-black', 'plain black crew neck short-sleeve cotton t-shirt', FLAT, SQUARE],
  ['shirt-white', 'white long-sleeve button-down oxford shirt, buttoned, sleeves laid straight along the sides', FLAT, TALL],
  ['shirt-sky', 'light sky blue long-sleeve button-down oxford shirt, buttoned, sleeves laid straight along the sides', FLAT, TALL],
  ['blouse-cream', 'cream silk long-sleeve blouse, sleeves laid straight along the sides', FLAT, TALL],
  ['sweater-brown', 'brown crew neck knit wool sweater, sleeves laid straight along the sides', FLAT, SQUARE],
  ['sweater-grey', 'grey crew neck knit wool sweater, sleeves laid straight along the sides', FLAT, SQUARE],
  ['sweater-cream', 'cream crew neck cable knit sweater, sleeves laid straight along the sides', FLAT, SQUARE],
  ['sweater-black', 'black crew neck fine knit merino sweater, sleeves laid straight along the sides', FLAT, SQUARE],
  ['hoodie-grey', 'heather grey pullover hoodie with kangaroo pocket, sleeves laid straight along the sides', FLAT, SQUARE],
  ['hoodie-black', 'black pullover hoodie with kangaroo pocket, sleeves laid straight along the sides', FLAT, SQUARE],
  ['blazer-black', 'black single-breasted tailored wool blazer, buttoned, sleeves laid straight along the sides', FLAT, TALL],
  ['blazer-navy', 'navy single-breasted tailored wool blazer, buttoned, sleeves laid straight along the sides', FLAT, TALL],
  ['lightjacket-brown', 'brown suede zip jacket, closed, sleeves laid straight along the sides', FLAT, SQUARE],
  ['lightjacket-denim', 'classic blue denim trucker jacket, buttoned, sleeves laid straight along the sides', FLAT, SQUARE],
  ['lightjacket-olive', 'olive green cotton field jacket, closed, sleeves laid straight along the sides', FLAT, SQUARE],
  ['leatherjacket-black', 'black leather biker jacket, zipped, sleeves laid straight along the sides', FLAT, SQUARE],
  ['leatherjacket-brown', 'brown leather jacket, zipped, sleeves laid straight along the sides', FLAT, SQUARE],
  ['woolcoat-camel', 'camel wool long overcoat, buttoned, sleeves laid straight along the sides', FLAT, TALL],
  ['woolcoat-grey', 'grey wool long overcoat, buttoned, sleeves laid straight along the sides', FLAT, TALL],
  ['woolcoat-cream', 'cream white wool long overcoat, buttoned, sleeves laid straight along the sides', FLAT, TALL],
  ['trench-khaki', 'beige khaki classic trench coat with belt, buttoned, sleeves laid straight along the sides', FLAT, TALL],
  ['tailored-black', 'pair of black tailored wool trousers, both legs straight and parallel, full length', FLAT, TALL],
  ['tailored-cream', 'pair of cream tailored trousers, both legs straight and parallel, full length', FLAT, TALL],
  ['linen-khaki', 'pair of beige linen trousers, both legs straight and parallel, full length', FLAT, TALL],
  ['linen-sage', 'pair of sage green linen trousers, both legs straight and parallel, full length', FLAT, TALL],
  ['sweatpants-grey', 'pair of heather grey jogger sweatpants with drawstring, both legs straight and parallel, full length', FLAT, TALL],
  ['jeans-denim', 'pair of classic mid blue straight leg denim jeans, both legs straight and parallel, full length', FLAT, TALL],
  ['jeans-black', 'pair of black straight leg denim jeans, both legs straight and parallel, full length', FLAT, TALL],
  ['jeans-sky', 'pair of light wash pale blue straight leg denim jeans, both legs straight and parallel, full length', FLAT, TALL],
  ['shorts-denim', 'pair of mid blue denim shorts', FLAT, SQUARE],
  ['shorts-khaki', 'pair of beige khaki chino shorts', FLAT, SQUARE],
  ['skirt-black', 'black satin midi skirt', FLAT, TALL],
  ['skirt-cream', 'cream satin midi skirt', FLAT, TALL],
  ['skirt-brown', 'chocolate brown satin midi skirt', FLAT, TALL],
  ['sneakers-white', 'pair of plain white leather low-top minimalist sneakers, side by side', SIDE, WIDE],
  ['sneakers-black', 'pair of black low-top canvas skate sneakers with white soles, side by side', SIDE, WIDE],
  ['boots-black', 'pair of black leather chelsea ankle boots, side by side', SIDE, WIDE],
  ['boots-brown', 'pair of dark brown leather chelsea ankle boots, side by side', SIDE, WIDE],
  ['boots-camel', 'pair of camel suede chelsea ankle boots, side by side', SIDE, WIDE],
  ['loafers-brown', 'pair of brown leather penny loafers, side by side', SIDE, WIDE],
  ['loafers-black', 'pair of black leather penny loafers, side by side', SIDE, WIDE],
  ['loafers-camel', 'pair of camel suede loafers, side by side', SIDE, WIDE],
  ['heels-black', 'pair of black leather pointed-toe high heel pumps, side by side', SIDE, WIDE],
  ['heels-cream', 'pair of cream leather pointed-toe high heel pumps, side by side', SIDE, WIDE],
  ['heels-rose', 'pair of dusty pink pointed-toe high heel pumps, side by side', SIDE, WIDE],
  ['bag-brown', 'brown leather shoulder bag, front view', SIDE, SQUARE],
  ['bag-camel', 'camel leather tote bag, front view', SIDE, SQUARE],
  ['bag-grey', 'grey leather handbag, front view', SIDE, SQUARE],
  ['bag-black', 'black leather tote bag, front view', SIDE, SQUARE],
  ['scarf-grey', 'grey wool scarf with fringes, laid flat in a long straight line', FLAT, TALL],
  ['scarf-sage', 'sage green wool scarf with fringes, laid flat in a long straight line', FLAT, TALL],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const todo = JOBS.filter(([file]) => (!only || only.includes(file)) && !fs.existsSync(path.join(outDir, `${file}.jpg`)));
console.log(`${todo.length} Bilder zu erzeugen → ${outDir}`);

for (let i = 0; i < todo.length; i++) {
  const [file, what, view, [w, h]] = todo[i];
  const prompt = `Product photo of a ${what}, ${view}, ${STYLE}`;
  const seed = 1000 + JOBS.findIndex((j) => j[0] === file) + seedArg;
  const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${w}&height=${h}&seed=${seed}`;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const started = Date.now();
    try {
      const res = await fetch(url);
      const type = res.headers.get('content-type') ?? '';
      if (res.ok && type.startsWith('image/')) {
        fs.writeFileSync(path.join(outDir, `${file}.jpg`), Buffer.from(await res.arrayBuffer()));
        console.log(`[${i + 1}/${todo.length}] ✓ ${file}`);
        break;
      }
      const wait = Number(res.headers.get('retry-after') ?? 50);
      console.log(`[${i + 1}/${todo.length}] ${file}: HTTP ${res.status} → warte ${wait}s`);
      await sleep(wait * 1000 + 2000);
    } catch (e) {
      console.log(`[${i + 1}/${todo.length}] ${file}: ${e.message} → neuer Versuch`);
      await sleep(50_000);
    }
    if (attempt === 6) console.log(`✗ ${file} übersprungen`);
    // Mindestabstand zwischen zwei Anfragen
    await sleep(Math.max(0, 47_000 - (Date.now() - started)));
  }
  if (i < todo.length - 1) await sleep(47_000);
}
console.log('Fertig.');
