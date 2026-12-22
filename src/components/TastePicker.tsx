/**
 * Persönliche Vorlieben antippen: welche Schuhe du magst, was du nie trägst, Lieblingsmarken.
 * Wird im Stil-Quiz und in den Einstellungen benutzt.
 */
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Chip, ChipRow, T } from '@/components/ui';
import { CATALOG } from '@/data/catalog';
import { GARMENTS } from '@/data/garments';
import type { Audience, GarmentType, Preferences } from '@/services/types';
import { spacing } from '@/theme';

type Picks = Pick<Preferences, 'likeTypes' | 'avoidTypes' | 'likeBrands'>;

const SHOES: GarmentType[] = ['sneakers', 'boots', 'loafers', 'heels'];
const NEVER: GarmentType[] = ['heels', 'skirt', 'shorts', 'hoodie', 'blazer', 'cap', 'beanie', 'bucket', 'bag', 'scarf', 'watch', 'belt', 'sunglasses', 'jewelry'];

export function TastePicker({ gender, value, onChange }: { gender: Audience; value: Picks; onChange: (v: Picks) => void }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language === 'en' ? 'en' : 'de';
  const like = value.likeTypes ?? [];
  const avoid = value.avoidTypes ?? [];
  const brands = value.likeBrands ?? [];
  const fits = (type: GarmentType) => GARMENTS[type].audiences.includes(gender);
  const allBrands = useMemo(
    () =>
      Array.from(new Set(CATALOG.filter((p) => p.gender === gender || p.gender === 'unisex').map((p) => p.brand))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [gender],
  );
  const toggle = <V,>(list: V[], v: V) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <View style={{ gap: spacing.sm }}>
      <T variant="label">{t('taste.likeShoes')}</T>
      <ChipRow>
        {SHOES.filter(fits).map((type) => (
          <Chip
            key={type}
            label={GARMENTS[type].name[locale]}
            selected={like.includes(type)}
            onPress={() => onChange({ ...value, likeTypes: toggle(like, type), avoidTypes: avoid.filter((x) => x !== type) })}
          />
        ))}
      </ChipRow>

      <T variant="label" style={{ marginTop: spacing.md }}>
        {t('taste.never')}
      </T>
      <ChipRow>
        {[...SHOES, ...NEVER]
          .filter((type, i, all) => all.indexOf(type) === i && fits(type))
          .map((type) => (
            <Chip
              key={type}
              label={GARMENTS[type].name[locale]}
              selected={avoid.includes(type)}
              onPress={() => onChange({ ...value, avoidTypes: toggle(avoid, type), likeTypes: like.filter((x) => x !== type) })}
            />
          ))}
      </ChipRow>

      <T variant="label" style={{ marginTop: spacing.md }}>
        {t('taste.brands')}
      </T>
      <ChipRow>
        {allBrands.map((b) => (
          <Chip
            key={b}
            label={b}
            selected={brands.includes(b)}
            onPress={() => onChange({ ...value, likeBrands: toggle(brands, b) })}
          />
        ))}
      </ChipRow>
      <T variant="small">{t('taste.hint')}</T>
    </View>
  );
}
