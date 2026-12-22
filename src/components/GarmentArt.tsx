/**
 * Gezeichnete Kleidungsstücke (SVG) für das Flat-Lay.
 * Später werden hier echte Produktfotos aus den Shops angezeigt;
 * die Zeichnungen bleiben als Ersatz, falls ein Foto fehlt.
 */
import React from 'react';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import type { GarmentType } from '@/services/types';
import { detailColor, shade } from '@/utils/color';

interface Props {
  type: GarmentType;
  color: string;
  size?: number;
}

function Shoe({ type, fill, detail, x, y }: { type: GarmentType; fill: string; detail: string; x: number; y: number }) {
  const sole = type === 'sneakers' ? '#F4F1EA' : shade(fill, -0.35);
  return (
    <G transform={`translate(${x} ${y})`}>
      {type === 'sneakers' && (
        <>
          <Path
            d="M4 28 Q4 12 16 10 L26 10 Q33 18 45 20 Q58 22 60 30 L60 33 L4 33 Z"
            fill={fill}
            stroke={detail}
            strokeWidth={1.2}
          />
          <Rect x={3} y={31} width={58} height={6} rx={3} fill={sole} stroke={detail} strokeWidth={1} />
          <Line x1={24} y1={14} x2={30} y2={20} stroke={detail} strokeWidth={1.2} />
          <Line x1={30} y1={14} x2={36} y2={21} stroke={detail} strokeWidth={1.2} />
        </>
      )}
      {type === 'boots' && (
        <>
          <Path d="M8 0 L28 0 L30 18 Q46 20 55 27 L57 34 L8 34 Z" fill={fill} stroke={detail} strokeWidth={1.2} />
          <Rect x={7} y={32} width={51} height={5} rx={2} fill={sole} />
          <Line x1={28} y1={4} x2={28} y2={16} stroke={detail} strokeWidth={1.2} />
        </>
      )}
      {type === 'loafers' && (
        <>
          <Path d="M4 30 Q6 16 18 16 Q34 16 50 22 Q58 25 58 32 L58 34 L4 34 Z" fill={fill} stroke={detail} strokeWidth={1.2} />
          <Rect x={3} y={32} width={56} height={5} rx={2} fill={sole} />
          <Path d="M30 18 Q38 24 46 21" stroke={detail} strokeWidth={1.4} fill="none" />
        </>
      )}
      {type === 'heels' && (
        <>
          <Path d="M6 22 Q14 14 22 20 Q34 28 56 30 L56 34 L22 30 L14 26 Z" fill={fill} stroke={detail} strokeWidth={1.2} />
          <Path d="M10 24 L14 26 L12 42 L9 42 Z" fill={sole} />
          <Rect x={30} y={31} width={27} height={4} rx={2} fill={sole} />
        </>
      )}
    </G>
  );
}

export function GarmentArt({ type, color, size = 96 }: Props) {
  const fill = color;
  const detail = detailColor(color);
  const sw = 1.4;
  let body: React.ReactNode = null;

  switch (type) {
    case 'tshirt':
      body = (
        <>
          <Path
            d="M30 16 L42 12 Q50 19 58 12 L70 16 L88 31 L78 42 L70 36 L70 88 L30 88 L30 36 L22 42 L12 31 Z"
            fill={fill}
            stroke={detail}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <Path d="M42 12 Q50 22 58 12" stroke={detail} strokeWidth={sw} fill="none" />
        </>
      );
      break;
    case 'shirt':
      body = (
        <>
          <Path
            d="M32 15 L44 11 L50 18 L56 11 L68 15 L82 29 L90 78 L80 80 L72 40 L72 89 L28 89 L28 40 L20 80 L10 78 L18 29 Z"
            fill={fill}
            stroke={detail}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <Path d="M44 11 L50 24 L42 22 Z M56 11 L50 24 L58 22 Z" fill={shade(fill, -0.06)} stroke={detail} strokeWidth={1} />
          <Line x1={50} y1={24} x2={50} y2={89} stroke={detail} strokeWidth={1} />
          {[34, 46, 58, 70, 82].map((y) => (
            <Circle key={y} cx={52.5} cy={y} r={1.3} fill={detail} />
          ))}
        </>
      );
      break;
    case 'sweater':
    case 'hoodie':
      body = (
        <>
          {type === 'hoodie' && (
            <Path d="M36 18 Q36 2 50 2 Q64 2 64 18 Z" fill={shade(fill, -0.08)} stroke={detail} strokeWidth={sw} />
          )}
          <Path
            d="M30 15 Q50 23 70 15 L84 27 L91 79 L80 81 L72 41 L72 88 L28 88 L28 41 L20 81 L9 79 L16 27 Z"
            fill={fill}
            stroke={detail}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <Path d="M40 16 Q50 24 60 16" stroke={detail} strokeWidth={sw} fill="none" />
          <Line x1={28} y1={83} x2={72} y2={83} stroke={detail} strokeWidth={1} />
          <Line x1={10} y1={75} x2={20} y2={77} stroke={detail} strokeWidth={1} />
          <Line x1={80} y1={77} x2={90} y2={75} stroke={detail} strokeWidth={1} />
          {type === 'hoodie' && (
            <>
              <Path d="M38 62 L62 62 L66 80 L34 80 Z" fill="none" stroke={detail} strokeWidth={1.2} />
              <Line x1={46} y1={22} x2={45} y2={38} stroke={detail} strokeWidth={1.2} />
              <Line x1={54} y1={22} x2={55} y2={38} stroke={detail} strokeWidth={1.2} />
            </>
          )}
          {type === 'sweater' &&
            [36, 44, 52, 60, 68].map((x) => <Line key={x} x1={x} y1={84} x2={x} y2={88} stroke={detail} strokeWidth={0.8} />)}
        </>
      );
      break;
    case 'blazer':
    case 'jacket':
    case 'coat': {
      const bottom = type === 'coat' ? 97 : type === 'blazer' ? 90 : 84;
      body = (
        <>
          <Path
            d={`M31 13 L44 9 L50 14 L56 9 L69 13 L84 25 L91 ${bottom - 10} L81 ${bottom - 8} L73 40 L73 ${bottom} L27 ${bottom} L27 40 L19 ${bottom - 8} L9 ${bottom - 10} L16 25 Z`}
            fill={fill}
            stroke={detail}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          {type === 'jacket' ? (
            <>
              <Line x1={50} y1={14} x2={50} y2={bottom} stroke={detail} strokeWidth={1.4} />
              <Path d="M44 9 L40 18 L50 14 L60 18 L56 9" fill={shade(fill, -0.08)} stroke={detail} strokeWidth={1} />
              <Rect x={33} y={58} width={10} height={7} rx={1} fill="none" stroke={detail} strokeWidth={1} />
              <Rect x={57} y={58} width={10} height={7} rx={1} fill="none" stroke={detail} strokeWidth={1} />
            </>
          ) : (
            <>
              <Path d="M44 9 L50 46 L56 9" fill={shade(fill, -0.12)} stroke={detail} strokeWidth={1} />
              <Path d="M44 9 L38 26 L46 30 Z M56 9 L62 26 L54 30 Z" fill={shade(fill, 0.06)} stroke={detail} strokeWidth={1} />
              <Line x1={50} y1={46} x2={50} y2={bottom} stroke={detail} strokeWidth={1} />
              {(type === 'coat' ? [52, 64, 76] : [56, 68]).map((y) => (
                <Circle key={y} cx={53} cy={y} r={1.6} fill={detail} />
              ))}
              <Line x1={31} y1={64} x2={42} y2={64} stroke={detail} strokeWidth={1} />
              <Line x1={58} y1={64} x2={69} y2={64} stroke={detail} strokeWidth={1} />
            </>
          )}
        </>
      );
      break;
    }
    case 'trousers':
    case 'jeans':
      body = (
        <>
          <Path
            d="M31 8 L69 8 L74 94 L56 94 L50 32 L44 94 L26 94 Z"
            fill={fill}
            stroke={detail}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <Line x1={31} y1={14} x2={69} y2={14} stroke={detail} strokeWidth={1} />
          <Line x1={50} y1={14} x2={50} y2={32} stroke={detail} strokeWidth={1} />
          {type === 'jeans' ? (
            <>
              <Path d="M33 15 Q37 26 46 24" stroke="#D9B26A" strokeWidth={1} fill="none" />
              <Path d="M67 15 Q63 26 54 24" stroke="#D9B26A" strokeWidth={1} fill="none" />
              <Line x1={36} y1={90} x2={44} y2={90} stroke="#D9B26A" strokeWidth={0.9} />
              <Line x1={56} y1={90} x2={64} y2={90} stroke="#D9B26A" strokeWidth={0.9} />
            </>
          ) : (
            <>
              <Line x1={37} y1={16} x2={36} y2={93} stroke={detail} strokeWidth={0.8} />
              <Line x1={63} y1={16} x2={64} y2={93} stroke={detail} strokeWidth={0.8} />
            </>
          )}
        </>
      );
      break;
    case 'shorts':
      body = (
        <>
          <Path
            d="M28 22 L72 22 L77 66 L55 68 L50 42 L45 68 L23 66 Z"
            fill={fill}
            stroke={detail}
            strokeWidth={sw}
            strokeLinejoin="round"
          />
          <Line x1={28} y1={28} x2={72} y2={28} stroke={detail} strokeWidth={1} />
        </>
      );
      break;
    case 'skirt':
      body = (
        <>
          <Path d="M36 12 L64 12 L80 86 Q50 93 20 86 Z" fill={fill} stroke={detail} strokeWidth={sw} strokeLinejoin="round" />
          <Line x1={36} y1={18} x2={64} y2={18} stroke={detail} strokeWidth={1} />
          <Path d="M44 20 L38 88 M56 20 L62 88 M50 20 L50 90" stroke={detail} strokeWidth={0.8} />
        </>
      );
      break;
    case 'sneakers':
    case 'boots':
    case 'loafers':
    case 'heels':
      body = (
        <>
          <Shoe type={type} fill={fill} detail={detail} x={6} y={42} />
          <Shoe type={type} fill={fill} detail={detail} x={34} y={22} />
        </>
      );
      break;
    case 'cap':
      body = (
        <>
          <Path d="M22 62 Q22 28 52 28 Q80 28 80 60 Z" fill={fill} stroke={detail} strokeWidth={sw} />
          <Path d="M70 58 Q94 56 96 66 Q84 70 66 64 Z" fill={shade(fill, -0.1)} stroke={detail} strokeWidth={sw} />
          <Line x1={51} y1={29} x2={51} y2={60} stroke={detail} strokeWidth={1} />
          <Circle cx={51} cy={29} r={2} fill={detail} />
        </>
      );
      break;
    case 'beanie':
      body = (
        <>
          <Path d="M24 66 Q24 22 50 22 Q76 22 76 66 Z" fill={fill} stroke={detail} strokeWidth={sw} />
          <Rect x={21} y={60} width={58} height={16} rx={4} fill={shade(fill, -0.08)} stroke={detail} strokeWidth={sw} />
          {[28, 36, 44, 52, 60, 68].map((x) => (
            <Line key={x} x1={x} y1={62} x2={x} y2={74} stroke={detail} strokeWidth={0.9} />
          ))}
        </>
      );
      break;
    case 'bucket':
      body = (
        <>
          <Path d="M32 58 L36 30 Q50 24 64 30 L68 58 Z" fill={fill} stroke={detail} strokeWidth={sw} />
          <Path
            d="M14 68 Q20 56 32 56 L68 56 Q80 56 86 68 Q50 76 14 68 Z"
            fill={shade(fill, -0.08)}
            stroke={detail}
            strokeWidth={sw}
          />
          <Line x1={34} y1={50} x2={66} y2={50} stroke={detail} strokeWidth={1} />
        </>
      );
      break;
    case 'bag':
      body = (
        <>
          <Path d="M34 36 Q34 16 50 16 Q66 16 66 36" fill="none" stroke={detail} strokeWidth={3} />
          <Rect x={20} y={34} width={60} height={46} rx={8} fill={fill} stroke={detail} strokeWidth={sw} />
          <Path d="M20 48 L80 48" stroke={detail} strokeWidth={1} />
          <Rect x={46} y={45} width={8} height={7} rx={1.5} fill="#D9B26A" />
        </>
      );
      break;
    case 'scarf':
      body = (
        <>
          <Path d="M30 14 L48 14 L48 86 L30 86 Z" fill={fill} stroke={detail} strokeWidth={sw} />
          <Path d="M52 24 L70 24 L70 90 L52 90 Z" fill={shade(fill, -0.08)} stroke={detail} strokeWidth={sw} />
          {[32, 36, 40, 44].map((x) => (
            <Line key={x} x1={x} y1={86} x2={x} y2={93} stroke={detail} strokeWidth={1.2} />
          ))}
          {[54, 58, 62, 66].map((x) => (
            <Line key={x} x1={x} y1={90} x2={x} y2={96} stroke={detail} strokeWidth={1.2} />
          ))}
        </>
      );
      break;
    case 'watch':
      body = (
        <>
          <Path d="M41 8 L59 8 L62 34 L38 34 Z" fill={fill} stroke={detail} strokeWidth={sw} />
          <Path d="M38 66 L62 66 L59 92 L41 92 Z" fill={fill} stroke={detail} strokeWidth={sw} />
          <Rect x={69} y={47} width={5} height={6} rx={1.5} fill={detail} />
          <Circle cx={50} cy={50} r={20} fill={shade(fill, -0.08)} stroke={detail} strokeWidth={sw} />
          <Circle cx={50} cy={50} r={15} fill="#FBF8F2" stroke={detail} strokeWidth={0.8} />
          <Line x1={50} y1={50} x2={50} y2={39} stroke={detail} strokeWidth={1.4} />
          <Line x1={50} y1={50} x2={57} y2={54} stroke={detail} strokeWidth={1.4} />
        </>
      );
      break;
    case 'belt':
      body = (
        <>
          <Path
            d="M14 44 C14 30 86 30 86 44 L86 58 C86 72 14 72 14 58 Z M22 48 C30 40 70 40 78 48 L78 54 C70 62 30 62 22 54 Z"
            fill={fill}
            fillRule="evenodd"
            stroke={detail}
            strokeWidth={sw}
          />
          <Rect x={41} y={56} width={18} height={16} rx={2} fill="none" stroke={detail} strokeWidth={3} />
          <Line x1={50} y1={58} x2={50} y2={70} stroke={detail} strokeWidth={2} />
        </>
      );
      break;
    case 'sunglasses':
      body = (
        <>
          <Path d="M10 40 L46 40 C46 58 38 64 28 64 C17 64 11 56 10 40 Z" fill={fill} stroke={detail} strokeWidth={sw} />
          <Path d="M90 40 L54 40 C54 58 62 64 72 64 C83 64 89 56 90 40 Z" fill={fill} stroke={detail} strokeWidth={sw} />
          <Path d="M46 43 C48 40 52 40 54 43" fill="none" stroke={detail} strokeWidth={3} />
        </>
      );
      break;
    case 'jewelry':
      body = (
        <>
          <Path d="M24 16 C20 52 36 68 50 70 C64 68 80 52 76 16" fill="none" stroke={fill} strokeWidth={4} />
          <Path d="M24 16 C20 52 36 68 50 70 C64 68 80 52 76 16" fill="none" stroke={detail} strokeWidth={1} />
          <Circle cx={50} cy={78} r={8} fill={fill} stroke={detail} strokeWidth={sw} />
        </>
      );
      break;
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {body}
    </Svg>
  );
}
