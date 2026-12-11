import { generateMap } from '../utils/mapGenerator';
import { generateHighPass } from './highPass';
import { generatePassMap } from '../utils/passMap';
import { generateIslandMap } from '../utils/islandMap';
import { addTerrain } from '../utils/terrain';
import { placeCommandPosts } from '../utils/commandPosts';

function battlefield({ region, size, index }) {
  const territorySize = [4, 5, 3, 6][index % 4];
  if (region === 'High Pass') return generateHighPass(size, territorySize);
  if (region === 'Islands') return addTerrain(generateIslandMap(size, territorySize));
  const base = generateMap(size, region === 'Highlands' ? 'HEXAGON' : ['IRREGULAR', 'HEXAGON', 'RECTANGLE'][index % 3], null, territorySize);
  if (region === 'Plains') return base;
  if (['Rivers', 'Lakes', 'Crossings'].includes(region)) {
    const water = region === 'Crossings' ? null : region.toLowerCase();
    return generatePassMap(base.visualHexes, size, territorySize, false, water);
  }
  return addTerrain(base);
}

export function campaignMatch(stage, playerRace) {
  const commandPosts = stage.index >= 2;
  const map = battlefield(stage);
  return {
    campaignIndex: stage.index, campaignRank: stage.chapter, botCount: stage.bots, mapSize: stage.size,
    playerRace, playerColor: 1, raisedBoard: true, terrain: stage.region !== 'Plains',
    claimMode: 'select', hiddenOpening: false, expansion: 'connected',
    headquarters: true, commandPosts, supplyDrops: stage.index >= 4,
    initialMapData: commandPosts ? placeCommandPosts(map) : map
  };
}
