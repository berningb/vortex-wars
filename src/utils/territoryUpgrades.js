export const TERRITORY_UPGRADES = {
  depot: { name: 'Depot', cost: 3, description: '+1 army here at turn start while connected to HQ.' },
  watchtower: { name: 'Watchtower', cost: 2, description: 'Rerolls one defense die showing 1 between your turns.' }
};

export function upgradeBlock(territory, upgrade, builtThisTurn) {
  if (territory.isHeadquarters || territory.isCommandPost || territory.terrain === 'hills') {
    return 'Construction unavailable here';
  }
  if (territory.upgrade) return 'Already upgraded';
  if (builtThisTurn) return 'One build per turn';
  const shortfall = upgrade.cost + 1 - territory.units;
  return shortfall > 0 ? 'Need ' + shortfall + ' more armies' : null;
}

export function connectedDepots(player, territories, adjacency) {
  const owned = new Map(territories.filter(t => t.owner === player).map(t => [t.id, t]));
  const hq = [...owned.values()].find(t => t.isHeadquarters);
  if (!hq) return [];
  const reachable = new Set([hq.id]);
  for (const id of reachable) {
    for (const neighbor of adjacency[id] || []) {
      if (owned.has(neighbor)) reachable.add(neighbor);
    }
  }
  return [...reachable].filter(id => owned.get(id).upgrade === 'depot');
}
