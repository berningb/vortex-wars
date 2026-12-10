import React, { memo, useId, useMemo } from 'react';
import { paintClump, paintMarsh, paintMountain, paintPasture, paintTuft } from '../utils/usacivTerrainArt';

const PAINTERS = {
  conifers: [paintClump, 'conif'],
  mixed: [paintClump, 'mixed'],
  rock: [paintMountain, 'rock'],
  snow: [paintMountain, 'peak'],
  badlands: [paintMountain, 'desert'],
  grass: [paintTuft, 'grass'],
  farmland: [paintPasture],
  marsh: [paintMarsh]
};
const VERSIONS = 8;
const UNITS_PER_SPRITE = 3;
const PIXELS_PER_UNIT = 80;
const sprites = new Map();

function spriteFor(kind, variant) {
  const key = kind + '-' + variant;
  if (sprites.has(key)) return sprites.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = UNITS_PER_SPRITE * PIXELS_PER_UNIT;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.setTransform(PIXELS_PER_UNIT, 0, 0, PIXELS_PER_UNIT, canvas.width / 2, canvas.height / 2);
  const [paint, style] = PAINTERS[kind];
  paint(context, PIXELS_PER_UNIT, variant, style);
  const url = canvas.toDataURL();
  sprites.set(key, url);
  return url;
}

// Coordinates anchor the art to the board. Sorting by the base of each sprite
// keeps nearer trees and peaks in front even when their artwork overlaps.
function placements(hexes) {
  const placed = [];
  for (const hex of hexes) {
    const hash = (Math.imul(hex.q, 73856093) ^ Math.imul(hex.r, 19349663) ^ Math.imul(hex.s, 83492791)) >>> 0;
    const offset = (shift) => ((hash >>> shift) & 15) / 15 - .5;
    const x = Math.sqrt(3) * (hex.q + hex.r / 2);
    const y = hex.r * 1.5;
    const add = (kind, dx, dy, scale, variant = hash % VERSIONS) => {
      placed.push({ id: hex.id + '-' + placed.length, kind, variant, x: x + dx, y: y + dy, scale });
    };

    if (hex.terrain === 'hills') {
      add((hex.shade ?? 0) > .19 ? 'snow' : 'rock', offset(5) * .38, .27 + offset(11) * .34, .84 + offset(17) * .32);
      if (hash % 3 === 0) add('rock', -.41, .43, .52, (hash + 3) % VERSIONS);
    } else if (hex.terrain === 'forest') {
      const kind = hash % 4 < 2 ? 'conifers' : 'mixed';
      add(kind, offset(5) * .64, .15 + offset(12) * .42, .94 + offset(18) * .24);
      if (hash % 3 !== 0) add(kind, .42, .45, .73, (hash + 3) % VERSIONS);
    } else if (hex.terrain === 'farmland' || hex.terrain === 'marsh') {
      add(hex.terrain, 0, 0, 1);
    } else if (hex.terrain === 'badlands') {
      add('badlands', offset(5) * .56, .32 + offset(11) * .54, .42 + offset(17) * .26);
    } else if (hex.terrain === 'plains' && hash % 3 === 0) {
      add('grass', offset(5) * 1.08, offset(12) * .95, .65);
    }
  }
  return placed.sort((a, b) => a.y - b.y);
}

export default memo(function TerrainArtwork({ visualHexes, hexSize }) {
  const id = useId();
  const stamps = useMemo(() => placements(visualHexes), [visualHexes]);
  const definitions = useMemo(() => {
    const assets = new Map();
    for (const { kind, variant } of stamps) {
      const key = kind + '-' + variant;
      if (!assets.has(key)) assets.set(key, spriteFor(kind, variant));
    }
    return assets;
  }, [stamps]);

  return (
    <g className="terrain-artwork pointer-events-none" aria-hidden="true">
      <defs>
        {[...definitions].map(([key, href]) => href && (
          <image key={key} id={id + key} href={href} x={-UNITS_PER_SPRITE / 2}
            y={-UNITS_PER_SPRITE / 2} width={UNITS_PER_SPRITE} height={UNITS_PER_SPRITE} />
        ))}
      </defs>
      {stamps.map(stamp => (
        <use key={stamp.id} href={'#' + id + stamp.kind + '-' + stamp.variant}
          transform={`translate(${stamp.x * hexSize} ${stamp.y * hexSize}) scale(${stamp.scale * hexSize})`} />
      ))}
    </g>
  );
});
