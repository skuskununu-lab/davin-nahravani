/** Wetter unter „Weitere Optionen“ (Davin 26.12.): automatisch, selbst eingestellt oder für eine Reise. */
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { lookUpTrip } from '@/services/tripWeather';
import type { OutfitRequest } from '@/services/types';
import { makeStyles, spacing, useColors } from '@/theme';

import { Stepper } from './Stepper';
import { Button, Chip, ChipRow, Field, T } from './ui';

type Mode = 'auto' | 'manual' | 'trip';
type Weather = Pick<OutfitRequest, 'temperature' | 'rain' | 'trip'>;

export const weatherMode = ({ temperature, trip }: Weather): Mode => (temperature !== null ? 'manual' : trip ? 'trip' : 'auto');

interface Props {
  value: Weather;
  onChange(value: Partial<Weather>): void;
  /** was „automatisch“ gerade ergibt */
  autoText: string;
}

export function WeatherPicker({ value, onChange, autoText }: Props) {
  const styles = useStyles();
  const colors = useColors();
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(weatherMode(value));
  const [place, setPlace] = useState(value.trip?.place ?? '');
  const [month, setMonth] = useState<number | null>(value.trip?.month ?? null);
  const [state, setState] = useState<'idle' | 'searching' | 'none'>('idle');
  // außerhalb geändert (z. B. „Zurücksetzen“)
  const outside = weatherMode(value);
  const [last, setLast] = useState(outside);
  if (last !== outside) {
    setLast(outside);
    if (outside !== 'auto' || mode !== 'trip') setMode(outside);
  }

  const choose = (next: Mode) => {
    setMode(next);
    setState('idle');
    onChange({ temperature: next === 'manual' ? 15 : null, rain: false, trip: null });
  };
  const search = async (when: number | null) => {
    if (!place.trim()) return;
    setState('searching');
    const trip = await lookUpTrip(place, when);
    setState(trip ? 'idle' : 'none');
    onChange({ temperature: null, rain: false, trip });
    if (trip) setPlace(trip.place);
  };
  const monthsFrom = new Date().getMonth();
  const months = Array.from({ length: 12 }, (_, i) => ((monthsFrom + i) % 12) + 1);

  return (
    <View style={{ gap: spacing.md }}>
      <ChipRow>
        {(['auto', 'manual', 'trip'] as Mode[]).map((m) => (
          <Chip key={m} label={t(`weather.${m}`)} selected={mode === m} onPress={() => mode !== m && choose(m)} />
        ))}
      </ChipRow>
      {mode === 'auto' && <T variant="small">{autoText}</T>}
      {mode === 'manual' && (
        <View style={styles.row}>
          <Stepper
            value={value.temperature}
            onChange={(v) => v !== null && onChange({ temperature: v })}
            step={() => 1}
            min={-30}
            max={45}
            start={15}
            unit="°C"
            allowNegative
            accessibilityLabel={t('home.temperature')}
            decreaseLabel={t('home.colder')}
            increaseLabel={t('home.warmer')}
            inputWidth={44}
          />
          <Chip
            label={t('home.rain')}
            selected={value.rain}
            onPress={() => onChange({ rain: !value.rain })}
            leading={<Ionicons name="rainy-outline" size={15} color={value.rain ? colors.onInk : colors.inkSoft} />}
          />
        </View>
      )}
      {mode === 'trip' && (
        <View style={{ gap: spacing.md }}>
          <Field
            value={place}
            onChangeText={(text) => {
              setPlace(text);
              if (value.trip) onChange({ trip: null });
            }}
            placeholder={t('weather.place')}
            accessibilityLabel={t('weather.place')}
            returnKeyType="search"
            onSubmitEditing={() => search(month)}
            maxLength={60}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.months}>
            {[null, ...months].map((m) => (
              <Chip
                key={m ?? 0}
                label={m ? t(`weather.month_${m}`) : t('weather.soon')}
                selected={month === m}
                onPress={() => {
                  setMonth(m);
                  if (value.trip) void search(m);
                }}
              />
            ))}
          </ScrollView>
          {value.trip ? (
            <T variant="small">{t('weather.source')}</T>
          ) : (
            <Button
              title={t('weather.search')}
              variant="secondary"
              small
              loading={state === 'searching'}
              disabled={!place.trim()}
              onPress={() => search(month)}
            />
          )}
          {state === 'none' && <T variant="small">{t('weather.none')}</T>}
        </View>
      )}
    </View>
  );
}

const useStyles = makeStyles(() =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flexWrap: 'wrap' },
    months: { gap: spacing.sm },
  }),
);
