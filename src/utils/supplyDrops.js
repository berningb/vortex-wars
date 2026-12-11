import { getHQAbility } from './hqAbilities.js';

export function newSupplyState() {
  return { round: 1, drops: [], hqReady: {} };
}

export function supplyTargets(supply, territories, adjacency) {
  const occupied = new Set(supply.drops.map(drop => drop.territoryId));
  const owners = new Map(territories.map(t => [t.id, t.owner]));
  return territories.filter(t =>
    t.owner > 0 && !t.isHeadquarters && !occupied.has(t.id)
      && adjacency[t.id]?.some(id => owners.get(id) > 0 && owners.get(id) !== t.owner)
  );
}

export function createDrop(supply, territories, adjacency, commander = null, preferredId) {
  const targets = supplyTargets(supply, territories, adjacency);
  if (!targets.length) return null;
  const target = targets.find(t => t.id === preferredId) || targets[Math.floor(Math.random() * targets.length)];
  return {
    territoryId: target.id,
    dueRound: supply.round + Number(commander !== null),
    armies: commander === null ? 3 : getHQAbility().armies,
    commander
  };
}

export function resolveSupplyDrops(supply, territories) {
  const due = new Map(supply.drops.filter(drop => drop.dueRound <= supply.round).map(drop => [drop.territoryId, drop]));
  const deliveries = [];
  const nextTerritories = territories.map(t => {
    const drop = due.get(t.id);
    if (!drop || t.owner <= 0) return t;
    deliveries.push({ owner: t.owner, armies: drop.armies, name: t.name || 'Territory ' + (t.id + 1) });
    return { ...t, units: t.units + drop.armies };
  });
  return {
    territories: deliveries.length ? nextTerritories : territories,
    deliveries,
    drops: supply.drops.filter(drop => drop.dueRound > supply.round)
  };
}
