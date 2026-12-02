import React from 'react';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { INK } from '../../constants/themes';

/**
 * Piko's shop items, drawn on Piko's own 120×120 grid (top spike tip ≈ (60, 14), eyes at y 64,
 * body centered at (60, 66)). Hats sit on the top spike, accessories on the face or body.
 */
export function PetItemShape({ id }: { id: string }) {
  switch (id) {
    case 'hat-party':
      return (
        <G>
          <Path d="M46 30 L60 0 L74 30 Z" fill="#FF6FB5" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Path d="M52 18 L68 22 M49 25 L71 28" stroke="#FFE066" strokeWidth={3} strokeLinecap="round" />
          <Circle cx={60} cy={1} r={5} fill="#FFE066" stroke={INK} strokeWidth={2.5} />
        </G>
      );
    case 'hat-beanie':
      return (
        <G>
          <Path d="M40 32 Q40 8 60 8 Q80 8 80 32 Z" fill="#4FA3FF" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Rect x={37} y={27} width={46} height={9} rx={4} fill="#2F7FE0" stroke={INK} strokeWidth={3} />
          <Circle cx={60} cy={6} r={6} fill="#FFFFFF" stroke={INK} strokeWidth={2.5} />
        </G>
      );
    case 'hat-cap':
      return (
        <G>
          <Path d="M42 31 Q42 10 60 10 Q78 10 78 31 Z" fill="#FF4D5E" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Path d="M74 29 Q92 27 98 33 Q86 37 74 34 Z" fill="#CC2C3D" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Circle cx={60} cy={10} r={3} fill={INK} />
        </G>
      );
    case 'hat-flowers':
      return (
        <G>
          {[
            [40, 30, '#FF8FC8'],
            [50, 24, '#FFE066'],
            [60, 22, '#8FD3FF'],
            [70, 24, '#FF8FC8'],
            [80, 30, '#B8F28F'],
          ].map(([x, y, c], i) => (
            <G key={i}>
              <Circle cx={x as number} cy={y as number} r={6} fill={c as string} stroke={INK} strokeWidth={2.2} />
              <Circle cx={x as number} cy={y as number} r={2.2} fill="#FFB020" />
            </G>
          ))}
        </G>
      );
    case 'hat-wizard':
      return (
        <G>
          <Ellipse cx={60} cy={30} rx={26} ry={6} fill="#5B2BD8" stroke={INK} strokeWidth={3} />
          <Path d="M44 30 L64 -6 L76 30 Z" fill="#7B4DFF" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Path d="M58 14 l2 -4 l2 4 l4 1 l-4 2 l-2 4 l-2 -4 l-4 -2 Z" fill="#FFE066" />
          <Circle cx={67} cy={22} r={1.8} fill="#FFE066" />
        </G>
      );
    case 'hat-pirate':
      return (
        <G>
          <Path d="M34 30 Q40 8 60 10 Q80 8 86 30 Q60 22 34 30 Z" fill="#2B2340" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Circle cx={60} cy={19} r={5} fill="#FFFFFF" stroke={INK} strokeWidth={1.5} />
          <Circle cx={58.2} cy={18.4} r={1.1} fill={INK} />
          <Circle cx={61.8} cy={18.4} r={1.1} fill={INK} />
          <Path d="M55 26 L65 26" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
        </G>
      );
    case 'acc-glasses':
      return (
        <G>
          <Rect x={39} y={57} width={20} height={14} rx={6} fill="#241547" stroke={INK} strokeWidth={2.5} />
          <Rect x={61} y={57} width={20} height={14} rx={6} fill="#241547" stroke={INK} strokeWidth={2.5} />
          <Path d="M59 62 L61 62" stroke={INK} strokeWidth={3} />
          <Path d="M43 60 l5 -1" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
          <Path d="M65 60 l5 -1" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.7} />
        </G>
      );
    case 'acc-bow':
      return (
        <G>
          <Path d="M60 92 L46 84 L46 100 Z" fill="#FF4D5E" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          <Path d="M60 92 L74 84 L74 100 Z" fill="#FF4D5E" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          <Circle cx={60} cy={92} r={4.5} fill="#CC2C3D" stroke={INK} strokeWidth={2.5} />
        </G>
      );
    case 'acc-scarf':
      return (
        <G>
          <Path d="M38 86 Q60 96 82 86 L82 94 Q60 104 38 94 Z" fill="#1DBF7F" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          <Path d="M70 96 L76 114 L66 114 L63 98 Z" fill="#11915D" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          <Path d="M46 90 L46 96 M56 92 L56 99" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.6} />
        </G>
      );
    case 'acc-headphones':
      return (
        <G>
          <Path d="M28 66 Q28 18 60 18 Q92 18 92 66" fill="none" stroke={INK} strokeWidth={6} strokeLinecap="round" />
          <Path d="M28 66 Q28 18 60 18 Q92 18 92 66" fill="none" stroke="#FF8A3D" strokeWidth={3} strokeLinecap="round" />
          <Rect x={20} y={58} width={14} height={22} rx={6} fill="#FF8A3D" stroke={INK} strokeWidth={3} />
          <Rect x={86} y={58} width={14} height={22} rx={6} fill="#FF8A3D" stroke={INK} strokeWidth={3} />
        </G>
      );
    default:
      return null;
  }
}

/** An item on its own (shop tiles): the same drawing, framed to its area of Piko's grid. */
export function PetItemArt({ id, size = 48 }: { id: string; size?: number }) {
  const box = id.startsWith('hat-') ? '28 -8 64 44' : id === 'acc-headphones' ? '16 12 88 72' : id === 'acc-glasses' ? '34 50 52 26' : '32 78 56 40';
  return (
    <Svg width={size} height={size} viewBox={box}>
      <PetItemShape id={id} />
    </Svg>
  );
}
