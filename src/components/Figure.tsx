/**
 * Figur/Schaufensterpuppe, die das Outfit trägt.
 * Ansichten: vorne, Seite, hinten (zum Drehen ziehen).
 *
 * v1 (dieser Prototyp): gezeichnete Figur.
 * Später: KI-generierte Bilder von vorne/Seite/hinten, danach echtes 3D (360°).
 * Die Ansicht bleibt gleich, nur die Bildquelle wird ausgetauscht.
 */
import React from 'react';
import Svg, { Circle, Ellipse, G, Line, Path, Rect } from 'react-native-svg';

import type { Product } from '@/services/types';
import { detailColor, shade } from '@/utils/color';

export type FigureView = 'front' | 'side' | 'back';

const SKIN = '#E7DED2';
const SKIN_LINE = '#CFC3B4';

interface Props {
  items: Product[];
  view: FigureView;
  /** Seitenansicht gespiegelt (links statt rechts) */
  mirrored?: boolean;
  height?: number;
}

const LONG_SLEEVES = new Set(['shirt', 'sweater', 'hoodie']);

function FrontBack({ items, back }: { items: Product[]; back: boolean }) {
  const get = (slot: Product['slot']) => items.find((p) => p.slot === slot);
  const head = get('head');
  const outer = get('outer');
  const top = get('top');
  const bottom = get('bottom');
  const shoes = get('shoes');
  const acc = get('accessory');

  const topLong = top ? LONG_SLEEVES.has(top.type) : false;
  const outerBottom = outer ? (outer.type === 'coat' ? 196 : outer.type === 'blazer' ? 150 : 138) : 0;

  return (
    <>
      {/* Puppe */}
      <Circle cx={60} cy={26} r={15} fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Rect x={54} y={39} width={12} height={14} fill={SKIN} />
      <Path d="M36 54 Q60 60 84 54 L82 134 L38 134 Z" fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Path d="M36 55 L26 61 L22 131 L32 132 L38 77 Z M84 55 L94 61 L98 131 L88 132 L82 77 Z" fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Circle cx={27} cy={136} r={5} fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Circle cx={93} cy={136} r={5} fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Path d="M41 130 L59 130 L58 232 L44 232 Z M61 130 L79 130 L76 232 L62 232 Z" fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />

      {/* Unterteil */}
      {bottom && (bottom.type === 'skirt' ? (
        <Path d="M41 126 L79 126 L90 200 Q60 208 30 200 Z" fill={bottom.colorHex} stroke={detailColor(bottom.colorHex)} strokeWidth={1.2} />
      ) : bottom.type === 'shorts' ? (
        <Path d="M39 126 L81 126 L82 172 L62 174 L60 146 L58 174 L38 172 Z" fill={bottom.colorHex} stroke={detailColor(bottom.colorHex)} strokeWidth={1.2} />
      ) : (
        <>
          <Path d="M39 126 L81 126 L80 232 L62 232 L60 150 L58 232 L40 232 Z" fill={bottom.colorHex} stroke={detailColor(bottom.colorHex)} strokeWidth={1.2} />
          <Line x1={39} y1={132} x2={81} y2={132} stroke={detailColor(bottom.colorHex)} strokeWidth={1} />
        </>
      ))}

      {/* Schuhe */}
      {shoes && (
        <G>
          <Path d={`M40 ${shoes.type === 'boots' ? 216 : 228} L58 ${shoes.type === 'boots' ? 216 : 228} L60 244 L35 244 Q35 236 40 230 Z`} fill={shoes.colorHex} stroke={detailColor(shoes.colorHex)} strokeWidth={1.2} />
          <Path d={`M62 ${shoes.type === 'boots' ? 216 : 228} L80 ${shoes.type === 'boots' ? 216 : 228} Q85 236 85 244 L60 244 Z`} fill={shoes.colorHex} stroke={detailColor(shoes.colorHex)} strokeWidth={1.2} />
          {shoes.type === 'sneakers' && (
            <>
              <Rect x={34} y={241} width={27} height={4} rx={2} fill="#F4F1EA" />
              <Rect x={59} y={241} width={27} height={4} rx={2} fill="#F4F1EA" />
            </>
          )}
        </G>
      )}

      {/* Oberteil */}
      {top && (
        <G>
          {!back && top.type === 'hoodie' ? null : back && top.type === 'hoodie' ? (
            <Path d="M44 40 Q60 30 76 40 L74 60 L46 60 Z" fill={shade(top.colorHex, -0.08)} stroke={detailColor(top.colorHex)} strokeWidth={1} />
          ) : null}
          <Path d="M35 53 Q60 60 85 53 L83 136 L37 136 Z" fill={top.colorHex} stroke={detailColor(top.colorHex)} strokeWidth={1.2} />
          {topLong ? (
            <Path d="M35 54 L25 60 L21 130 L32 131 L38 77 Z M85 54 L95 60 L99 130 L88 131 L82 77 Z" fill={top.colorHex} stroke={detailColor(top.colorHex)} strokeWidth={1.2} />
          ) : (
            <Path d="M35 54 L25 60 L24 84 L35 84 L38 74 Z M85 54 L95 60 L96 84 L85 84 L82 74 Z" fill={top.colorHex} stroke={detailColor(top.colorHex)} strokeWidth={1.2} />
          )}
          {!back && top.type === 'shirt' && (
            <>
              <Path d="M52 53 L60 64 L68 53" fill="none" stroke={detailColor(top.colorHex)} strokeWidth={1.2} />
              <Line x1={60} y1={64} x2={60} y2={134} stroke={detailColor(top.colorHex)} strokeWidth={0.8} />
            </>
          )}
          {!back && top.type !== 'shirt' && (
            <Path d="M52 54 Q60 60 68 54" fill="none" stroke={detailColor(top.colorHex)} strokeWidth={1.2} />
          )}
          {!back && top.type === 'hoodie' && (
            <Path d="M46 104 L74 104 L77 124 L43 124 Z" fill="none" stroke={detailColor(top.colorHex)} strokeWidth={1} />
          )}
        </G>
      )}

      {/* Jacke / Mantel */}
      {outer && (
        <G>
          <Path
            d={`M33 51 Q60 58 87 51 L86 ${outerBottom} L34 ${outerBottom} Z`}
            fill={outer.colorHex}
            stroke={detailColor(outer.colorHex)}
            strokeWidth={1.2}
          />
          <Path
            d="M33 52 L23 59 L19 132 L31 133 L37 78 Z M87 52 L97 59 L101 132 L89 133 L83 78 Z"
            fill={outer.colorHex}
            stroke={detailColor(outer.colorHex)}
            strokeWidth={1.2}
          />
          {!back && (
            <>
              <Path
                d={outer.type === 'jacket' ? 'M54 55 L66 55 L60 70 Z' : 'M52 55 L68 55 L60 108 Z'}
                fill={top?.colorHex ?? SKIN}
                stroke={detailColor(outer.colorHex)}
                strokeWidth={1}
              />
              {outer.type !== 'jacket' && (
                <Path d="M52 55 L46 78 L56 86 M68 55 L74 78 L64 86" fill="none" stroke={detailColor(outer.colorHex)} strokeWidth={1.2} />
              )}
              <Line x1={60} y1={outer.type === 'jacket' ? 70 : 108} x2={60} y2={outerBottom} stroke={detailColor(outer.colorHex)} strokeWidth={1} />
              {outer.type !== 'jacket' &&
                [116, 132, ...(outer.type === 'coat' ? [150, 168] : [])].map((y) => (
                  <Circle key={y} cx={63} cy={y} r={1.6} fill={detailColor(outer.colorHex)} />
                ))}
            </>
          )}
          {back && <Line x1={60} y1={100} x2={60} y2={outerBottom} stroke={detailColor(outer.colorHex)} strokeWidth={1} />}
        </G>
      )}

      {/* Schal */}
      {acc?.type === 'scarf' && (
        <G>
          <Path d="M46 46 Q60 56 74 46 L76 56 Q60 66 44 56 Z" fill={acc.colorHex} stroke={detailColor(acc.colorHex)} strokeWidth={1.2} />
          {!back && <Rect x={62} y={56} width={10} height={44} rx={2} fill={shade(acc.colorHex, -0.06)} stroke={detailColor(acc.colorHex)} strokeWidth={1} />}
        </G>
      )}

      {/* Tasche */}
      {acc?.type === 'bag' && (
        <G>
          <Line x1={back ? 42 : 78} y1={54} x2={back ? 22 : 98} y2={118} stroke={detailColor(acc.colorHex)} strokeWidth={2} />
          <Rect x={back ? 6 : 92} y={114} width={22} height={24} rx={4} fill={acc.colorHex} stroke={detailColor(acc.colorHex)} strokeWidth={1.2} />
        </G>
      )}

      {/* Kopfbedeckung */}
      {head && head.type === 'cap' && (
        <G>
          <Path d="M44 24 Q44 8 60 8 Q76 8 76 24 Z" fill={head.colorHex} stroke={detailColor(head.colorHex)} strokeWidth={1.2} />
          {!back && <Ellipse cx={60} cy={25} rx={20} ry={4} fill={shade(head.colorHex, -0.1)} stroke={detailColor(head.colorHex)} strokeWidth={1} />}
        </G>
      )}
      {head && head.type === 'beanie' && (
        <G>
          <Path d="M44 26 Q44 6 60 6 Q76 6 76 26 Z" fill={head.colorHex} stroke={detailColor(head.colorHex)} strokeWidth={1.2} />
          <Rect x={43} y={20} width={34} height={8} rx={3} fill={shade(head.colorHex, -0.08)} stroke={detailColor(head.colorHex)} strokeWidth={1} />
        </G>
      )}
      {head && head.type === 'bucket' && (
        <G>
          <Path d="M47 22 L49 8 Q60 4 71 8 L73 22 Z" fill={head.colorHex} stroke={detailColor(head.colorHex)} strokeWidth={1.2} />
          <Path d="M36 28 Q40 20 48 20 L72 20 Q80 20 84 28 Q60 32 36 28 Z" fill={shade(head.colorHex, -0.08)} stroke={detailColor(head.colorHex)} strokeWidth={1.2} />
        </G>
      )}
    </>
  );
}

function Side({ items }: { items: Product[] }) {
  const get = (slot: Product['slot']) => items.find((p) => p.slot === slot);
  const head = get('head');
  const outer = get('outer');
  const top = get('top');
  const bottom = get('bottom');
  const shoes = get('shoes');
  const acc = get('accessory');
  const topLong = top ? LONG_SLEEVES.has(top.type) : false;
  const outerBottom = outer ? (outer.type === 'coat' ? 196 : outer.type === 'blazer' ? 150 : 138) : 0;

  return (
    <>
      <Circle cx={60} cy={26} r={15} fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Path d="M71 26 L76 30 L71 32" fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Rect x={55} y={39} width={10} height={14} fill={SKIN} />
      <Path d="M46 54 Q60 50 74 56 L72 134 L48 134 Z" fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Path d="M49 130 L71 130 L68 232 L52 232 Z" fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />

      {bottom && (bottom.type === 'skirt' ? (
        <Path d="M47 126 L73 126 L84 200 Q60 206 38 200 Z" fill={bottom.colorHex} stroke={detailColor(bottom.colorHex)} strokeWidth={1.2} />
      ) : bottom.type === 'shorts' ? (
        <Path d="M46 126 L74 126 L74 172 L48 172 Z" fill={bottom.colorHex} stroke={detailColor(bottom.colorHex)} strokeWidth={1.2} />
      ) : (
        <Path d="M46 126 L74 126 L70 232 L50 232 Z" fill={bottom.colorHex} stroke={detailColor(bottom.colorHex)} strokeWidth={1.2} />
      ))}

      {shoes && (
        <G>
          <Path d={`M50 ${shoes.type === 'boots' ? 214 : 228} L70 ${shoes.type === 'boots' ? 214 : 228} L72 234 Q88 236 90 244 L48 244 Z`} fill={shoes.colorHex} stroke={detailColor(shoes.colorHex)} strokeWidth={1.2} />
          {shoes.type === 'sneakers' && <Rect x={47} y={241} width={44} height={4} rx={2} fill="#F4F1EA" />}
          {shoes.type === 'heels' && <Rect x={48} y={240} width={4} height={10} fill={shade(shoes.colorHex, -0.3)} />}
        </G>
      )}

      {top && (
        <Path d="M45 53 Q60 49 75 55 L73 136 L47 136 Z" fill={top.colorHex} stroke={detailColor(top.colorHex)} strokeWidth={1.2} />
      )}
      {top?.type === 'hoodie' && (
        <Path d="M44 44 Q48 34 58 38 L52 60 L44 58 Z" fill={shade(top.colorHex, -0.08)} stroke={detailColor(top.colorHex)} strokeWidth={1} />
      )}

      {outer && (
        <Path d={`M43 52 Q60 47 77 54 L78 ${outerBottom} L42 ${outerBottom} Z`} fill={outer.colorHex} stroke={detailColor(outer.colorHex)} strokeWidth={1.2} />
      )}

      {/* Arm (vorne) */}
      <Path d="M54 58 L66 58 L68 130 L58 132 Z" fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      <Circle cx={63} cy={135} r={5} fill={SKIN} stroke={SKIN_LINE} strokeWidth={1} />
      {(outer || top) && (
        <Path
          d={outer || topLong ? 'M53 56 L67 56 L69 130 L57 132 Z' : 'M53 56 L67 56 L67 84 L55 84 Z'}
          fill={(outer ?? top)!.colorHex}
          stroke={detailColor((outer ?? top)!.colorHex)}
          strokeWidth={1.2}
        />
      )}

      {acc?.type === 'scarf' && (
        <Path d="M50 46 Q60 54 72 46 L74 56 Q60 62 48 56 Z" fill={acc.colorHex} stroke={detailColor(acc.colorHex)} strokeWidth={1.2} />
      )}
      {acc?.type === 'bag' && (
        <Rect x={64} y={112} width={14} height={24} rx={4} fill={acc.colorHex} stroke={detailColor(acc.colorHex)} strokeWidth={1.2} />
      )}

      {head?.type === 'cap' && (
        <G>
          <Path d="M45 24 Q45 8 60 8 Q75 8 75 24 Z" fill={head.colorHex} stroke={detailColor(head.colorHex)} strokeWidth={1.2} />
          <Path d="M72 22 Q86 22 90 26 L74 26 Z" fill={shade(head.colorHex, -0.1)} stroke={detailColor(head.colorHex)} strokeWidth={1} />
        </G>
      )}
      {head?.type === 'beanie' && (
        <G>
          <Path d="M45 26 Q45 6 60 6 Q75 6 75 26 Z" fill={head.colorHex} stroke={detailColor(head.colorHex)} strokeWidth={1.2} />
          <Rect x={44} y={20} width={32} height={8} rx={3} fill={shade(head.colorHex, -0.08)} />
        </G>
      )}
      {head?.type === 'bucket' && (
        <G>
          <Path d="M48 22 L50 8 Q60 4 70 8 L72 22 Z" fill={head.colorHex} stroke={detailColor(head.colorHex)} strokeWidth={1.2} />
          <Path d="M38 27 Q42 20 50 20 L70 20 Q78 20 82 27 Q60 31 38 27 Z" fill={shade(head.colorHex, -0.08)} stroke={detailColor(head.colorHex)} strokeWidth={1.2} />
        </G>
      )}
    </>
  );
}

export function Figure({ items, view, mirrored, height = 360 }: Props) {
  const width = (height * 120) / 260;
  return (
    <Svg width={width} height={height} viewBox="0 0 120 260">
      <Ellipse cx={60} cy={248} rx={36} ry={5} fill="rgba(22,21,26,0.08)" />
      <G transform={mirrored && view === 'side' ? 'translate(120 0) scale(-1 1)' : undefined}>
        {view === 'side' ? <Side items={items} /> : <FrontBack items={items} back={view === 'back'} />}
      </G>
    </Svg>
  );
}
