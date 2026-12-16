// TEMPORÄR, nicht committen: zeigt die Ausgelegt-Ansicht für Test-Outfits aus /dev-data/live.json
import React, { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { OutfitBoard } from '@/components/OutfitBoard';
import type { Outfit } from '@/services/types';

export default function DevBoard() {
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  useEffect(() => {
    fetch('/dev-data/live.json')
      .then((r) => r.json())
      .then((d) =>
        setOutfits(
          d.outfits.map((o: Outfit) => ({
            ...o,
            items: o.items.map((p) => ({ ...p, imageUrl: `/dev-data/img/${p.id}.webp` })),
          })),
        ),
      );
  }, []);
  return (
    <ScrollView contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, padding: 16, backgroundColor: '#fff' }}>
      {outfits.map((o) => (
        <View key={o.id} testID="board">
          <Text>{o.title}</Text>
          <OutfitBoard items={o.items} width={360} />
          {o.items.map((p) => (
            <Text key={p.id} style={{ fontSize: 10 }}>
              {p.slot} {p.type} {p.brand} {p.photoOk ? '✓foto' : ''} {p.flatShot ? 'flat' : ''}
            </Text>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}
