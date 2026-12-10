const STEPS = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];
const hexKey = (q, r) => [q, r, -q - r].join(',');
export const routeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;
export const isBarrier = kind => kind === 'river' || kind === 'ridge';
export const seaRoutes = routes => routes?.seaLinks ?? (routes?.sea ? [routes.sea] : []);

export function territoryAdjacency(territories, visualHexes, routes) {
  const cells = new Map(visualHexes.map(hex => [hex.id, hex.territoryId]));
  const adjacency = Object.fromEntries(territories.map(t => [t.id, new Set()]));
  const blocked = new Set((routes?.borders || []).filter(edge => isBarrier(edge.kind)).map(edge => routeKey(...edge.ids)));
  for (const { q, r, territoryId } of visualHexes) {
    if (!adjacency[territoryId]) continue;
    for (const [dq, dr] of STEPS) {
      const neighbor = cells.get(hexKey(q + dq, r + dr));
      if (neighbor === territoryId || !adjacency[neighbor] || blocked.has(routeKey(territoryId, neighbor))) continue;
      adjacency[territoryId].add(neighbor);
    }
  }
  for (const { ids: [a, b] } of seaRoutes(routes)) {
    if (adjacency[a] && adjacency[b]) {
      adjacency[a].add(b);
      adjacency[b].add(a);
    }
  }
  return Object.fromEntries(Object.entries(adjacency).map(([id, neighbors]) => [id, [...neighbors]]));
}
