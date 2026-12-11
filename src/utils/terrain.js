export const TERRAIN = {
  plains: { label: 'Plains', color: '#626448', description: 'Standard combat and reinforcement rules.' },
  forest: {
    label: 'Woods', color: '#324d42', attackBonus: 1,
    description: 'Attacks from woods add +1 to the highest die. A rolled 6 counts as 7.'
  },
  hills: {
    label: 'Mountains', color: '#56576a', defenseThreshold: 2, supply: 0,
    description: 'Even one defender rolls two dice. The attacker must win both comparisons to defeat a lone defender. Adds zero reinforcement supply.'
  },
  farmland: {
    label: 'Farmland', color: '#8b754c', supply: 2,
    description: 'Counts as two territories toward connected reinforcements.'
  },
  bridge: {
    label: 'Bridge', color: '#a17e58', supply: 2,
    description: 'Counts as two territories toward connected reinforcements.'
  },
  badlands: {
    label: 'Badlands', color: '#88634c', supply: 0,
    description: 'Can be claimed and used to connect your land. Adds zero to reinforcement totals.'
  },
  marsh: {
    label: 'Marsh', color: '#3d6570', incomingDiceLimit: 2,
    description: 'Enemies attacking into this territory roll at most two dice.'
  }
};

function sampleNoise(x, y, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const smooth = t => t * t * (3 - 2 * t);
  const u = smooth(x - ix);
  const v = smooth(y - iy);
  const lattice = (a, b) => {
    const hash = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ seed;
    return (Math.imul(hash ^ (hash >>> 13), 1274126177) >>> 0) / 4294967296;
  };
  const top = lattice(ix, iy) * (1 - u) + lattice(ix + 1, iy) * u;
  const bottom = lattice(ix, iy + 1) * (1 - u) + lattice(ix + 1, iy + 1) * u;
  return top * (1 - v) + bottom * v;
}

export function addTerrain(map, seed = Math.floor(Math.random() * 4294967296)) {
  const span = Math.max(6, Math.sqrt(map.visualHexes.length) / 3);
  const cells = new Map();
  const visualHexes = map.visualHexes.map(hex => {
    const x = (hex.q + hex.r / 2) / span;
    const y = hex.r / span;
    const elevation = sampleNoise(x, y, seed);
    const moisture = sampleNoise(x, y, seed ^ 0x4b1d5a77);
    const relief = elevation * .7 + sampleNoise(x * 3, y * 3, seed) * .3;
    cells.set(hex.id, { elevation, moisture });
    return { ...hex, shade: relief - .5 };
  });
  const territories = map.territories.map(territory => {
    const samples = territory.hexIds.map(id => cells.get(id));
    const mean = field => samples.reduce((sum, sample) => sum + sample[field], 0) / samples.length;
    const elevation = mean('elevation');
    const moisture = mean('moisture');
    let terrain = 'plains';
    if (elevation > .67) terrain = 'hills';
    else if (elevation < .42 && moisture > .57) terrain = 'marsh';
    else if (moisture > .58) terrain = 'forest';
    else if (moisture > .36 && elevation < .55) terrain = 'farmland';
    return { ...territory, terrain };
  });
  const terrainByTerritory = new Map(territories.map(t => [t.id, t.terrain]));
  return {
    ...map,
    territories,
    visualHexes: visualHexes.map(hex => ({ ...hex, terrain: terrainByTerritory.get(hex.territoryId) }))
  };
}
