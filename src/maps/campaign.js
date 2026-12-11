import { hexes } from './campaignWorld.js';

// Last level of each original region, also used to migrate ten-stage saves.
export const HEX_POINTS = [[0,-23],[20,-11.5],[20,11.5],[0,23],[-20,11.5],[-20,-11.5]];
const ends = [35, 66, 104, 168, 203, 233, 275, 313, 354, 399];
const regions = [
  ['Greenhaven', 'windmill', 5, 'Plains'],
  ['Oakwatch', 'watchtower', 6, 'Woodlands'],
  ['Twin Shores', 'reedCamp', 7, 'Islands'],
  ['Rivergate', 'stiltTower', 7, 'Rivers'],
  ['Amber Rise', 'sunShrine', 8, 'Highlands'],
  ['Split Mesa', 'redoubt', 8, 'Crossings'],
  ['Westfall', 'highCamp', 9, 'Lakes'],
  ['Frostpeak', 'observatory', 9, 'High Pass'],
  ['Crownlands', 'pyramid', 10, 'Crossings'],
  ['Ember Crown', 'monolith', 11, 'High Pass']
];

export const STAGES = hexes.map(({ x, y }, index) => {
  const chapter = ends.findIndex(end => index < end);
  const [name, art, size, region] = regions[chapter];
  const tier = Math.floor(chapter / 2);
  return {
    index, x, y, chapter, name, art, size, region,
    bots: 1 + tier,
    difficulty: ['Recruit', 'Scout', 'Tactician', 'Veteran', 'Elite'][tier]
  };
});

// Keep the chapter boundaries visible without making them a second click target.
export const AREAS = regions.map(([name], chapter) => {
  const start = ends[chapter - 1] ?? 0;
  const end = ends[chapter];
  const levels = STAGES.slice(start, end);
  const edges = new Map();
  const center = { x: 0, y: 0 };
  for (const { x, y } of levels) {
    center.x += x / levels.length;
    center.y += y / levels.length;
    const points = HEX_POINTS.map(([dx, dy]) => [x + dx, y + dy].join(','));
    points.forEach((a, i) => {
      const b = points[(i + 1) % 6];
      const key = [a, b].sort().join(' ');
      if (!edges.delete(key)) edges.set(key, 'M' + a + 'L' + b);
    });
  }
  return { name, start, end, ...center, outline: [...edges.values()].join('') };
});

export function savedProgress(profile) {
  if (profile.campaignHexes != null) return campaignProgress(profile.campaignHexes);
  return ends[campaignProgress(profile.campaignCleared) - 1] ?? 0;
}

export function campaignProgress(count) {
  return Number.isInteger(count) && count >= 0 ? Math.min(count, STAGES.length) : 0;
}

export function canLaunch(count, index) {
  return Number.isInteger(index) && index >= 0 && index < STAGES.length && index <= campaignProgress(count);
}

// Called only for a human victory. Replays and unrelated matches never skip stages.
export function afterVictory(count, index) {
  const cleared = campaignProgress(count);
  return index === cleared && cleared < STAGES.length ? cleared + 1 : cleared;
}
