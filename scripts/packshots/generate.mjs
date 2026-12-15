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
const only = args
  .find((a) => a.startsWith('--only='))
  ?.slice(7)
  .split(',');
const seedArg = Number(args.find((a) => a.startsWith('--seed='))?.slice(7) ?? 0);
fs.mkdirSync(outDir, { recursive: true });

// Kurze, klare Beschreibungen – lange Listen mit "no …" verwirren das Modell
// (es malt dann genau das: Bügel, Puppe …).
const FLAT = 'laid flat, flat lay product photo from directly above, centered with lots of empty space around it';
const SIDE = 'product photo, side view, centered with lots of empty space around it';
const STYLE = 'plain light grey background, soft studio light, e-commerce catalog';

// [Datei, Beschreibung, Ansicht, Format]
const TALL = [576, 1024];
const SQUARE = [768, 768];
const WIDE = [1024, 576];
const JOBS = [
  ['cap-white', 'a white cotton baseball cap with curved brim', SIDE, SQUARE],
  ['cap-grey', 'a heather grey cotton baseball cap with curved brim', SIDE, SQUARE],
  ['cap-black', 'a black cotton baseball cap with curved brim', SIDE, SQUARE],
  ['beanie-black', 'a black ribbed knit beanie hat with folded cuff', FLAT, SQUARE],
  ['beanie-cream', 'a cream white ribbed knit beanie hat with folded cuff', FLAT, SQUARE],
  ['tshirt-white', 'a plain white crew neck t-shirt', FLAT, SQUARE],
  ['tshirt-black', 'a plain black crew neck t-shirt', FLAT, SQUARE],
  ['shirt-white', 'a white long-sleeve button-down oxford shirt, buttoned, sleeves at the sides', FLAT, TALL],
  ['shirt-sky', 'a light sky blue long-sleeve button-down oxford shirt, buttoned, sleeves at the sides', FLAT, TALL],
  ['blouse-cream', 'a cream silk long-sleeve blouse, sleeves at the sides', FLAT, TALL],
  ['sweater-brown', 'a brown crew neck knit wool sweater, sleeves at the sides', FLAT, SQUARE],
  ['sweater-grey', 'a grey crew neck knit wool sweater, sleeves at the sides', FLAT, SQUARE],
  ['sweater-cream', 'a cream crew neck cable knit sweater, sleeves at the sides', FLAT, SQUARE],
  ['sweater-black', 'a black crew neck fine knit merino sweater, sleeves at the sides', FLAT, SQUARE],
  ['hoodie-grey', 'a heather grey pullover hoodie with kangaroo pocket, sleeves at the sides', FLAT, SQUARE],
  ['hoodie-black', 'a black pullover hoodie with kangaroo pocket, sleeves at the sides', FLAT, SQUARE],
  ['blazer-black', 'a black single-breasted tailored wool blazer, buttoned, sleeves at the sides', FLAT, TALL],
  ['blazer-navy', 'a navy single-breasted tailored wool blazer, buttoned, sleeves at the sides', FLAT, TALL],
  ['lightjacket-brown', 'a brown suede zip jacket, closed, sleeves at the sides', FLAT, SQUARE],
  ['lightjacket-denim', 'a classic blue denim trucker jacket, buttoned, sleeves at the sides', FLAT, SQUARE],
  ['lightjacket-olive', 'an olive green cotton field jacket, closed, sleeves at the sides', FLAT, SQUARE],
  ['leatherjacket-black', 'a black leather biker jacket, zipped, sleeves at the sides', FLAT, SQUARE],
  ['leatherjacket-brown', 'a brown leather jacket, zipped, sleeves at the sides', FLAT, SQUARE],
  ['woolcoat-camel', 'a camel wool long overcoat, buttoned, sleeves at the sides', FLAT, TALL],
  ['woolcoat-grey', 'a grey wool long overcoat, buttoned, sleeves at the sides', FLAT, TALL],
  ['woolcoat-cream', 'a cream white wool long overcoat, buttoned, sleeves at the sides', FLAT, TALL],
  ['trench-khaki', 'a beige khaki classic trench coat with belt, buttoned, sleeves at the sides', FLAT, TALL],
  ['tailored-black', 'a pair of black tailored wool trousers, full length', FLAT, TALL],
  ['tailored-cream', 'a pair of cream tailored trousers, full length', FLAT, TALL],
  ['linen-khaki', 'a pair of beige linen trousers, full length', FLAT, TALL],
  ['linen-sage', 'a pair of sage green linen trousers, full length', FLAT, TALL],
  ['sweatpants-grey', 'a pair of heather grey jogger sweatpants with drawstring, full length', FLAT, TALL],
  ['jeans-denim', 'a pair of classic mid blue straight leg denim jeans, full length', FLAT, TALL],
  ['jeans-black', 'a pair of black straight leg denim jeans, full length', FLAT, TALL],
  ['jeans-sky', 'a pair of light wash pale blue straight leg denim jeans, full length', FLAT, TALL],
  ['shorts-denim', 'a pair of mid blue denim shorts', FLAT, SQUARE],
  ['shorts-khaki', 'a pair of beige khaki chino shorts', FLAT, SQUARE],
  ['skirt-black', 'a black satin midi skirt', FLAT, TALL],
  ['skirt-cream', 'a cream satin midi skirt', FLAT, TALL],
  ['skirt-brown', 'a chocolate brown satin midi skirt', FLAT, TALL],
  ['sneakers-white', 'a pair of plain white leather low-top minimalist sneakers, side by side', SIDE, WIDE],
  ['sneakers-black', 'a pair of black low-top canvas skate sneakers with white soles, side by side', SIDE, WIDE],
  ['boots-black', 'a pair of black leather chelsea ankle boots, side by side', SIDE, WIDE],
  ['boots-brown', 'a pair of dark brown leather chelsea ankle boots, side by side', SIDE, WIDE],
  ['boots-camel', 'a pair of camel suede chelsea ankle boots, side by side', SIDE, WIDE],
  ['loafers-brown', 'a pair of brown leather penny loafers, side by side', SIDE, WIDE],
  ['loafers-black', 'a pair of black leather penny loafers, side by side', SIDE, WIDE],
  ['loafers-camel', 'a pair of camel suede loafers, side by side', SIDE, WIDE],
  ['heels-black', 'a pair of black leather pointed-toe high heel pumps, side by side', SIDE, WIDE],
  ['heels-cream', 'a pair of cream leather pointed-toe high heel pumps, side by side', SIDE, WIDE],
  ['heels-rose', 'a pair of dusty pink pointed-toe high heel pumps, side by side', SIDE, WIDE],
  ['bag-brown', 'a brown leather shoulder bag, front view', SIDE, SQUARE],
  ['bag-camel', 'a camel leather tote bag, front view', SIDE, SQUARE],
  ['bag-grey', 'a grey leather handbag, front view', SIDE, SQUARE],
  ['bag-black', 'a black leather tote bag, front view', SIDE, SQUARE],
  ['scarf-grey', 'a grey wool scarf with fringes, laid flat in a long straight line', FLAT, TALL],
  ['scarf-sage', 'a sage green wool scarf with fringes, laid flat in a long straight line', FLAT, TALL],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const todo = JOBS.filter(([file]) => (!only || only.includes(file)) && !fs.existsSync(path.join(outDir, `${file}.jpg`)));
console.log(`${todo.length} Bilder zu erzeugen → ${outDir}`);

for (let i = 0; i < todo.length; i++) {
  const [file, what, view, [w, h]] = todo[i];
  const prompt = `${what}, ${view}, ${STYLE}`;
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
