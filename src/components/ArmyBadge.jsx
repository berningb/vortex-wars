import React from 'react';

const SHAPES = {
  'shape-square': 'M11 11H89V89H11Z',
  'shape-hex': 'M50 3 91 26V74L50 97 9 74V26Z',
  'shape-diamond': 'M50 3 97 50 50 97 3 50Z',
  'shape-octagon': 'M30 6H70L94 30V70L70 94H30L6 70V30Z',
  'shape-keystone': 'M8 14H92L78 90H22Z',
  'shape-shield': 'M11 8H89V52Q89 77 50 96 11 77 11 52Z'
};

// Inner-ring centers measured in the original square emblem artwork.
const EMBLEM_CENTERS = {
  human: [51.5, 51.5],
  celestial: [55.7, 52],
  cyborg: [50, 52],
  swarm: [43, 55],
  ancient: [49, 54],
  infernal: [52.5, 55],
  specter: [58, 51.5],
  titan: [50, 54.5],
  nomad: [43.5, 51.5],
  mycelian: [46, 57]
};

export default function ArmyBadge({ emblem, raceId, count, shape, color = '#4186cf', size, x, y }) {
  const plate = SHAPES[shape];
  const inset = plate ? 19 : 0;
  const iconSize = 100 - 2 * inset;
  const [centerX, centerY] = EMBLEM_CENTERS[raceId] || [50, 50];
  const numberSize = Math.min(33, 79 / String(count).length) * iconSize / 100;
  return (
    <svg x={x} y={y} width={size} height={size} viewBox="0 0 100 100"
      className="army-badge-art pointer-events-none" role="img" aria-label={`${count} armies`}>
      {plate && (
        <>
          <path d={plate} fill="#11191f" stroke="#080d11" strokeWidth="9" strokeLinejoin="round" />
          <path d={plate} fill={color} fillOpacity=".42" stroke={color} strokeWidth="3" strokeLinejoin="round" />
        </>
      )}
      <image href={emblem} x={inset} y={inset} width={iconSize} height={iconSize}
        className="race-emblem" style={{ clipPath: 'circle(48%)' }} />
      <text x={inset + centerX * iconSize / 100} y={inset + centerY * iconSize / 100}
        textAnchor="middle" dominantBaseline="central" fill="#fff" stroke="#05090e"
        strokeWidth={numberSize * .17} strokeLinejoin="round" paintOrder="stroke"
        fontFamily="ui-monospace, monospace" fontSize={numberSize} fontWeight="900">
        {count}
      </text>
    </svg>
  );
}
