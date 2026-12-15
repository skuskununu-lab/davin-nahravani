#!/usr/bin/env python3
"""
Stellt die Packshots frei (hellgrauer Hintergrund -> transparent), schneidet sie
knapp zu und schreibt sie als WebP nach assets/packshots/. Erzeugt dazu
src/data/packshots.ts (Bild + Seitenverhältnis pro Teil).

    python3 scripts/packshots/cutout.py <Ordner mit den JPGs>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets' / 'packshots'
TS = ROOT / 'src' / 'data' / 'packshots.ts'
MAX_SIDE = 640


def cut(path: Path) -> Image.Image:
    rgb = np.asarray(Image.open(path).convert('RGB')).astype(np.float32)
    h, w, _ = rgb.shape
    # Hintergrund mit leichtem Verlauf: Fläche 2. Grades durch die Randpixel legen
    yy, xx = np.mgrid[0:h, 0:w]
    edge = np.zeros((h, w), bool)
    edge[:8], edge[-8:], edge[:, :8], edge[:, -8:] = True, True, True, True
    # Logo-Ecke unten rechts nicht als Hintergrund-Probe nehmen
    edge[int(h * 0.88):, int(w * 0.7):] = False
    X = np.stack([np.ones(h * w), xx.ravel() / w, yy.ravel() / h, (xx.ravel() / w) ** 2, (yy.ravel() / h) ** 2, xx.ravel() * yy.ravel() / (w * h)], 1)
    sel = edge.ravel()
    bg = np.zeros_like(rgb)
    for c in range(3):
        coef, *_ = np.linalg.lstsq(X[sel], rgb[..., c].ravel()[sel], rcond=None)
        bg[..., c] = (X @ coef).reshape(h, w)
    dist = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    near = dist < 14
    labels, _ = ndimage.label(near)
    edge_labels = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
    background = np.isin(labels, edge_labels[edge_labels > 0])
    fg = ~background
    fg = ndimage.binary_opening(fg, iterations=2)
    fg = ndimage.binary_fill_holes(fg)
    # Nur große Teile behalten (zwei Schuhe = zwei Teile; Logo in der Ecke fliegt raus)
    lab, n = ndimage.label(fg)
    if n == 0:
        raise ValueError('nichts gefunden')
    sizes = ndimage.sum(fg, lab, range(1, n + 1))
    keep = [i + 1 for i, s in enumerate(sizes) if s >= sizes.max() * 0.08]
    fg = np.isin(lab, keep)
    alpha = Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1))
    img = Image.open(path).convert('RGB')
    img.putalpha(alpha)
    ys, xs = np.where(fg)
    pad = 6
    box = (max(0, xs.min() - pad), max(0, ys.min() - pad), min(w, xs.max() + pad + 1), min(h, ys.max() + pad + 1))
    img = img.crop(box)
    scale = MAX_SIDE / max(img.size)
    if scale < 1:
        img = img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)
    return img


def main() -> None:
    src = Path(sys.argv[1])
    OUT.mkdir(parents=True, exist_ok=True)
    entries = []
    for jpg in sorted(src.glob('*.jpg')):
        try:
            img = cut(jpg)
        except Exception as e:  # noqa: BLE001
            print(f'✗ {jpg.name}: {e}')
            continue
        img.save(OUT / f'{jpg.stem}.webp', 'WEBP', quality=86, method=6)
        entries.append((jpg.stem, round(img.height / img.width, 3)))
        print(f'✓ {jpg.stem} {img.width}x{img.height}')
    lines = [
        '/**',
        ' * Freigestellte Produktfotos (KI-Beispielbilder, flach ausgelegt) – fest in der App,',
        ' * damit sie auch ohne Server sofort da sind. Erzeugt mit scripts/packshots/cutout.py.',
        ' * aspect = Höhe / Breite',
        ' */',
        '/* eslint-disable @typescript-eslint/no-require-imports */',
        'export const PACKSHOTS: Record<string, { source: number; aspect: number }> = {',
    ]
    for slug, aspect in entries:
        lines.append(f"  '{slug}': {{ source: require('../../assets/packshots/{slug}.webp'), aspect: {aspect} }},")
    lines.append('};')
    TS.write_text('\n'.join(lines) + '\n')
    print(f'{len(entries)} Bilder → {OUT}')


if __name__ == '__main__':
    main()
