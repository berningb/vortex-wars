import { generateHexGrid } from '../utils/mapGenerator';
import { generatePassMap } from '../utils/passMap';

export const HIGH_PASS_NAME = 'The High Pass';

export function generateHighPass(size, territorySize) {
  return generatePassMap(generateHexGrid(size, 'HEXAGON'), size, territorySize, true);
}
