import { generateBoundedMap, generateHexGrid } from './mapGenerator';

const DIRECTIONS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const key = (q, r) => [q, r, -q - r].join(',');
const range = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

function waterPath(from, to, length) {
  const points = [from];
  for (let step = 1; step < length; step++) {
    const share = step / length;
    const q = from.q + (to.q - from.q) * share + 1e-6;
    const r = from.r + (to.r - from.r) * share + 1e-6;
    const s = -q - r;
    const rounded = [Math.round(q), Math.round(r), Math.round(s)];
    const errors = [Math.abs(rounded[0] - q), Math.abs(rounded[1] - r), Math.abs(rounded[2] - s)];
    const largest = errors.indexOf(Math.max(...errors));
    rounded[largest] -= rounded[0] + rounded[1] + rounded[2];
    points.push({ q: rounded[0], r: rounded[1] });
  }
  return [...points, to];
}

export function generateIslandMap(size, territorySize) {
  const count = size < 8 ? 3 : 4 + Number(size > 10 && Math.random() < .5);
  const radius = Math.max(2, Math.round(size / Math.sqrt(count + 1)));
  const hubRadius = Math.max(2, radius - 1);
  const spacing = radius * 2 + 5;
  const rotation = Math.floor(Math.random() * 6);
  const slots = count === 3 ? [0, 2, 4] : count === 4 ? [0, 1, 3, 4] : [0, 1, 2, 3, 4];
  const centers = [[0, 0], ...slots.map(slot => {
    const [q, r] = DIRECTIONS[(slot + rotation) % DIRECTIONS.length];
    return [q * spacing, r * spacing];
  })];

  const territories = [];
  const islands = centers.map(([centerQ, centerR], index) => {
    const islandRadius = index === 0 ? hubRadius : radius;
    const coast = .12 + Math.random() * .45;
    const grid = generateHexGrid(islandRadius, 'HEXAGON')
      .filter(({ q, r }) => range(q, r) < islandRadius || Math.random() > coast)
      .map(({ q, r }) => {
        q += centerQ;
        r += centerR;
        return { q, r, s: -q - r, id: key(q, r) };
      });
    const grown = generateBoundedMap(grid, null, territorySize);
    const offset = territories.length;
    territories.push(...grown.territories.map(t => ({ ...t, id: t.id + offset })));
    return grown.visualHexes.map(h => ({ ...h, territoryId: h.territoryId + offset }));
  });

  const visualHexes = islands.flat();
  const land = new Set(visualHexes.map(h => h.id));
  const shores = islands.map(cells => cells.filter(h => DIRECTIONS.some(([dq, dr]) => !land.has(key(h.q + dq, h.r + dr)))));
  const used = new Set();
  const seaLinks = [];
  const connect = (a, b) => {
    const pairs = [];
    for (const from of shores[a]) {
      for (const to of shores[b]) {
        const length = range(to.q - from.q, to.r - from.r);
        const reuse = Number(used.has(from.territoryId)) + Number(used.has(to.territoryId));
        pairs.push({ from, to, length, score: length + reuse * 2 });
      }
    }
    pairs.sort((left, right) => left.score - right.score);
    for (const { from, to, length } of pairs) {
      const points = waterPath(from, to, length);
      if (points.slice(1, -1).some(point => land.has(key(point.q, point.r)))) continue;
      seaLinks.push({ ids: [from.territoryId, to.territoryId], points });
      used.add(from.territoryId);
      used.add(to.territoryId);
      return;
    }
  };

  // A ring gives each outer island two ways out. Spokes make the center worth contesting.
  for (let index = 1; index <= count; index++) connect(index, index % count + 1);
  const firstSpoke = 1 + Math.floor(Math.random() * count);
  connect(0, firstSpoke);
  connect(0, (firstSpoke - 1 + Math.floor(count / 2)) % count + 1);
  if (count >= 4 && Math.random() < .5) connect(0, firstSpoke % count + 1);
  return { territories, visualHexes, routes: { seaLinks }, islandCount: islands.length };
}
