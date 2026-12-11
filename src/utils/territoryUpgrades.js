const depot = (name, cost, income = 1) => ({
  name, cost, income, art: 'depot', label: '+' + income + '/turn',
  description: '+' + income + ' ' + (income === 1 ? 'army' : 'armies') + ' here at turn start while connected to HQ.'
});
const guard = (name, cost, reroll = 1) => ({
  name, cost, reroll, art: 'watchtower', label: reroll === 1 ? 'Reroll 1' : 'Reroll 1–' + reroll,
  description: 'Rerolls one defense die showing ' + (reroll === 1 ? '1' : '1 through ' + reroll) + ' between your turns.'
});
const supply = (name, cost, amount) => ({
  name, cost, supply: amount, art: 'depot', label: '+' + amount + ' supply',
  description: '+' + amount + ' supply for this connected group when calculating reinforcements.'
});
const assault = (name, cost) => ({
  name, cost, attack: 1, art: 'watchtower', label: '+1 attack',
  description: '+1 to the highest attack die when attacking from this territory.'
});

export const TERRITORY_UPGRADES = {
  depot: { ...depot('Depot', 3), art: 'depot-woodland' },
  watchtower: { ...guard('Watchtower', 2), art: 'watchtower-woodland' },
  drillYard: { ...assault('Drill Yard', 4), art: 'drillYard' },
  timberRoad: { ...supply('Timber Road', 3, 2), art: 'timberRoad' },
  signalTower: { ...guard('Signal Tower', 3), art: 'signalTower' },
  muleTrail: { ...supply('Mule Trail', 4, 1), art: 'muleTrail' },
  highCamp: { ...depot('High Camp', 4), art: 'highCamp' },
  grainSilo: { ...depot('Grain Silo', 4), art: 'grainSilo' },
  farm: { ...depot('Farm', 6, 2), path: 'Economy', art: 'farm' },
  stable: {
    ...depot('Stable', 12, 5), path: 'Military', art: 'stable', frontlineOnly: true,
    description: '+5 armies here at turn start while connected to HQ and bordering an enemy. One Stable per commander.'
  },
  storehouse: { ...supply('Storehouse', 3, 3), path: 'Logistics', art: 'storehouse' },
  farmRoad: { ...supply('Farm Road', 2, 1), art: 'farmRoad' },
  stockade: { ...guard('Stockade', 3, 2), art: 'stockade' },
  gatehouse: { ...guard('Gatehouse', 4, 2), art: 'gatehouse' },
  tollPost: { ...depot('Toll Post', 4), art: 'tollPost' },
  stagingRamp: { ...assault('Staging Ramp', 4), art: 'stagingRamp' },
  cistern: { ...depot('Cistern', 4), art: 'cistern' },
  caravanPost: { ...supply('Caravan Post', 3, 2), art: 'caravanPost' },
  raiderCamp: { ...assault('Raider Camp', 3), art: 'raiderCamp' },
  causeway: { ...supply('Causeway', 3, 2), art: 'causeway' },
  stiltTower: { ...guard('Stilt Tower', 3), art: 'stiltTower' },
  reedCamp: { ...assault('Reed Camp', 4), art: 'reedCamp' },
  barracks: { ...depot('Barracks', 6, 2), art: 'barracks' },
  waystation: { ...supply('Waystation', 2, 1), art: 'waystation' },
  workshop: { ...supply('Workshop', 5, 4), art: 'workshop' },
  musterHall: { ...depot('Muster Hall', 8, 3), art: 'musterHall' },
  trapperLodge: { ...assault('Trapper Lodge', 5), art: 'trapperLodge' },
  sawmill: { ...depot('Sawmill', 6, 2), art: 'sawmill' },
  hiddenCache: { ...guard('Hidden Cache', 4, 2), art: 'hiddenCache' },
  redoubt: { ...guard('Stone Redoubt', 5, 2), art: 'redoubt' },
  market: { ...depot('Market', 9, 3), art: 'market' },
  windmill: { ...supply('Windmill', 6, 5), art: 'windmill' },
  guardBarracks: { ...depot('Guard Barracks', 7, 2), art: 'guardBarracks' },
  salvageYard: { ...supply('Salvage Yard', 6, 4), art: 'salvageYard' },
  oasis: { ...depot('Oasis Outpost', 7, 2), art: 'oasis' },
  ferry: { ...depot('Ferry Landing', 4), art: 'ferry' },
  reedBlind: { ...guard('Reed Blind', 5, 2), art: 'reedBlind' },
  guildhall: { ...depot('Guildhall', 7, 3), art: 'guildhall', race: 'human', terrains: ['plains', 'farmland'] },
  sunShrine: { ...supply('Sun Shrine', 5, 5), art: 'sunShrine', race: 'celestial', terrains: ['hills', 'plains'] },
  foundry: { ...guard('Armor Foundry', 5, 3), art: 'foundry', race: 'cyborg', terrains: ['bridge', 'badlands'] },
  hive: { ...depot('Brood Hive', 5, 2), art: 'hive', race: 'swarm', terrains: ['marsh', 'plains'] },
  pyramid: { ...supply('Dominion Pyramid', 6, 6), art: 'pyramid', race: 'ancient', terrains: ['badlands', 'hills'] },
  firePit: { ...assault('Ember Pit', 3), art: 'firePit', race: 'infernal', terrains: ['hills', 'forest'] },
  crypt: { ...guard('Veiled Crypt', 4, 3), art: 'crypt', race: 'specter', terrains: ['marsh', 'forest'] },
  monolith: { ...assault('Monolith', 4), art: 'monolith', race: 'titan', terrains: ['hills', 'bridge'] },
  relay: {
    name: 'Relay Camp', cost: 4, art: 'relay', race: 'nomad', terrains: ['plains', 'badlands'],
    label: '+1 range', description: 'Fortify one extra step through this camp. Camps do not stack.'
  },
  grove: {
    ...supply('Spore Grove', 4, 4), art: 'grove', race: 'mycelian', terrains: ['forest', 'marsh'],
    description: '+4 supply beside friendly Woods or Marsh.'
  },
  beachDepot: {
    ...depot('Beachhead Depot', 3), art: 'beachDepot', race: 'vanguard', terrains: ['plains', 'bridge'],
    description: 'Build on newly captured land. +1 army next turn, then +1 each turn connected to HQ.'
  },
  bastion: {
    name: 'Bastion', cost: 6, art: 'bastion', race: 'warden', terrains: ['hills', 'bridge'],
    label: 'Militia', description: 'Absorbs one army loss on an enemy border between your turns.'
  },
  observatory: { ...guard('Observatory', 5, 3), art: 'observatory', race: 'seer', terrains: ['hills', 'farmland'] },
  treasury: { ...supply('Counting House', 4, 4), art: 'treasury', race: 'steward', terrains: ['farmland', 'bridge'] }
};

const TERRAIN_BUILDS = {
  plains: ['depot', 'watchtower', 'drillYard', 'barracks', 'stockade', 'waystation', 'workshop', 'musterHall'],
  forest: ['depot', 'watchtower', 'timberRoad', 'trapperLodge', 'sawmill', 'hiddenCache'],
  hills: ['signalTower', 'muleTrail', 'highCamp', 'redoubt'],
  farmland: ['farm', 'stable', 'storehouse', 'grainSilo', 'farmRoad', 'market', 'windmill'],
  bridge: ['gatehouse', 'tollPost', 'stagingRamp', 'guardBarracks'],
  badlands: ['cistern', 'caravanPost', 'raiderCamp', 'salvageYard', 'oasis'],
  marsh: ['causeway', 'stiltTower', 'reedCamp', 'ferry', 'reedBlind']
};

export function territoryBuilds(terrain = 'plains', race, includeAllRaces = false) {
  const standard = TERRAIN_BUILDS[terrain] || TERRAIN_BUILDS.plains;
  const signature = Object.keys(TERRITORY_UPGRADES).filter(kind => {
    const upgrade = TERRITORY_UPGRADES[kind];
    return upgrade.race && (includeAllRaces || upgrade.race === race) && upgrade.terrains.includes(terrain);
  });
  return standard.concat(signature);
}

export function buildingFamilies(terrain = 'plains', race, includeAllRaces = false) {
  const families = new Map();
  for (const kind of territoryBuilds(terrain, race, includeAllRaces)) {
    const piece = TERRITORY_UPGRADES[kind];
    const purpose = piece.race ? kind : ['income', 'supply', 'reroll', 'attack'].find(key => piece[key]);
    if (!families.has(purpose)) families.set(purpose, []);
    families.get(purpose).push(kind);
  }
  return [...families.values()].map(tiers => tiers.sort((a, b) =>
    TERRITORY_UPGRADES[a].cost - TERRITORY_UPGRADES[b].cost));
}

export function nextTerritoryBuilds(territory, race) {
  const families = buildingFamilies(territory.terrain, race);
  if (!territory.upgrade) return families.map(tiers => tiers[0]);
  const tiers = families.find(family => family.includes(territory.upgrade));
  const next = tiers?.[tiers.indexOf(territory.upgrade) + 1];
  return next ? [next] : [];
}

export function buildingSupply(territory, territories, adjacency) {
  if (territory.upgrade === 'grove' && !adjacency[territory.id]?.some(id =>
    territories.some(t => t.id === id && t.owner === territory.owner && ['forest', 'marsh'].includes(t.terrain))
  )) return 0;
  return TERRITORY_UPGRADES[territory.upgrade]?.supply ?? 0;
}

export function upgradeBlock(territory, kind, builtThisTurn, territories = [], race) {
  if (territory.isHeadquarters || territory.isCommandPost) {
    return 'Construction unavailable here';
  }
  if (!territoryBuilds(territory.terrain, race).includes(kind)) return 'Unavailable on this terrain';
  if (kind === 'beachDepot' && !territory.newFront) return 'Requires a recent capture';
  if (!nextTerritoryBuilds(territory, race).includes(kind)) return 'Requires the previous tier';
  if (builtThisTurn) return 'One build per turn';
  if (kind === 'stable' && territories.some(t => t.owner === territory.owner && t.upgrade === 'stable')) {
    return 'Stable already built';
  }
  const shortfall = TERRITORY_UPGRADES[kind].cost + 1 - territory.units;
  return shortfall > 0 ? 'Need ' + shortfall + ' more armies' : null;
}

export function connectedDepots(player, territories, adjacency) {
  const owned = new Map(territories.filter(t => t.owner === player).map(t => [t.id, t]));
  const hq = [...owned.values()].find(t => t.isHeadquarters);
  const reachable = new Set(hq ? [hq.id] : []);
  for (const id of reachable) {
    for (const neighbor of adjacency[id] || []) {
      if (owned.has(neighbor)) reachable.add(neighbor);
    }
  }
  const owners = new Map(territories.map(t => [t.id, t.owner]));
  return [...owned.keys()].filter(id => {
    if (owned.get(id).upgrade === 'beachDepot' && owned.get(id).firstDelivery) return true;
    if (!reachable.has(id)) return false;
    const upgrade = TERRITORY_UPGRADES[owned.get(id).upgrade];
    if (!upgrade?.income) return false;
    return !upgrade.frontlineOnly || (adjacency[id] || []).some(neighbor => {
      const owner = owners.get(neighbor);
      return owner > 0 && owner !== player;
    });
  });
}
