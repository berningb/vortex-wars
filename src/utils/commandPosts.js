export const COMMAND_POST_GOAL = 5;

function centerOf(territory) {
  const hexes = territory.hexIds.map(id => id.split(',').map(Number));
  const q = hexes.reduce((sum, hex) => sum + hex[0], 0) / hexes.length;
  const r = hexes.reduce((sum, hex) => sum + hex[1], 0) / hexes.length;
  return { id: territory.id, q, r };
}

function cubeDistance(a, b) {
  const as = -a.q - a.r;
  const bs = -b.q - b.r;
  return Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(as - bs));
}

export function placeCommandPosts(map) {
  if (!map?.territories?.length || map.territories.some(territory => territory.isCommandPost)) return map;
  if (map.territories.length < 3) return map;
  const centers = map.territories.map(centerOf);
  const midpoint = {
    q: centers.reduce((sum, center) => sum + center.q, 0) / centers.length,
    r: centers.reduce((sum, center) => sum + center.r, 0) / centers.length
  };
  const central = centers.reduce((best, center) => (
    cubeDistance(center, midpoint) < cubeDistance(best, midpoint) ? center : best
  ));
  const others = centers.filter(center => center.id !== central.id);
  const first = others.reduce((best, center) => (
    cubeDistance(center, central) > cubeDistance(best, central) ? center : best
  ));
  const second = others.filter(center => center.id !== first.id).reduce((best, center) => {
    const score = cubeDistance(center, central) + cubeDistance(center, first);
    const bestScore = cubeDistance(best, central) + cubeDistance(best, first);
    return score > bestScore ? center : best;
  });
  const marked = new Set([central.id, first.id, second.id]);
  return {
    ...map,
    territories: map.territories.map(territory => (
      marked.has(territory.id) ? { ...territory, isCommandPost: true } : territory
    ))
  };
}

export function advanceLimits(survivors) {
  if (survivors < 2) return { minAdvance: 1, maxAdvance: 1, hasChoice: false };
  const maxAdvance = survivors - 1;
  return { minAdvance: 1, maxAdvance, hasChoice: maxAdvance > 1 };
}

export function isExposed(territoryId, player, territories, adjacency, ignoreId) {
  return (adjacency[territoryId] || []).some(id => {
    if (String(id) === String(ignoreId)) return false;
    const neighbor = territories.find(territory => String(territory.id) === String(id));
    return neighbor && neighbor.owner !== player;
  });
}

export function chooseAdvance(survivors, { sourceExposed = false, sourcePost = false, targetExposed = false } = {}) {
  const { maxAdvance } = advanceLimits(survivors);
  if (!advanceLimits(survivors).hasChoice) return 1;
  if (sourcePost || sourceExposed) return Math.max(1, Math.floor(maxAdvance / 2));
  if (targetExposed) return maxAdvance;
  return maxAdvance;
}

export function advanceAllocation(outcome, advance) {
  const limits = advanceLimits(outcome.survivors);
  const movedArmies = limits.hasChoice ? advance : 1;
  const beachhead = outcome.beachhead && movedArmies > 1 ? 1 : 0;
  const garrison = Math.max(1, outcome.survivors - movedArmies) + beachhead;
  const targetUnits = movedArmies - beachhead + (outcome.mycelianBonus || 0);
  return { garrison, targetUnits };
}

export function territoriesAfterAdvance(origin, outcome, advance) {
  const { garrison, targetUnits } = advanceAllocation(outcome, advance);
  return origin.map(territory => {
    if (territory.id === outcome.sourceId) return { ...territory, units: garrison };
    if (territory.id === outcome.targetId) {
      return { ...territory, owner: outcome.attacker, units: targetUnits, isHeadquarters: false, upgrade: undefined, justCaptured: true, newFront: false, militiaReady: false, guardActivated: false, firstDelivery: false, upgradeAttack: undefined, watchtowerReady: false };
    }
    if (outcome.recoverId != null && territory.id === outcome.recoverId) {
      return { ...territory, units: territory.units + 1 };
    }
    return territory;
  });
}
