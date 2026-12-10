import { generateBoundedMap, generateHexGrid } from './mapGenerator';
import { addTerrain } from './terrain';

const STEPS = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];
const AXES = [['r', 'q'], ['q', 'r'], ['s', 'q']];
const pick = choices => choices[Math.floor(Math.random() * choices.length)];
const neighbors = ({ q, r }) => STEPS.map(([dq, dr]) => [q + dq, r + dr, -q - dq - r - dr].join(','));

function connectedBank(cells) {
  if (cells.length < 3) return null;
  const ids = new Set(cells.map(cell => cell.id));
  const reached = new Set([cells[0].id]);
  const byId = new Map(cells.map(cell => [cell.id, cell]));
  for (const id of reached) {
    for (const neighbor of neighbors(byId.get(id))) {
      if (ids.has(neighbor)) reached.add(neighbor);
    }
  }
  return reached.size === ids.size ? ids : null;
}

function findWall(grid, gateCount, protectedIds = new Set()) {
  const candidates = [];
  for (const [axis, along] of AXES) {
    const lines = [...new Set(grid.map(cell => cell[axis]))].sort((a, b) => a - b);
    for (const line of lines.slice(Math.floor(lines.length * .3), Math.ceil(lines.length * .7))) {
      const lower = grid.filter(cell => cell[axis] < line);
      const upper = grid.filter(cell => cell[axis] > line);
      const wall = grid.filter(cell => cell[axis] === line);
      if (wall.some(cell => protectedIds.has(cell.id))) continue;
      const lowerIds = connectedBank(lower);
      const upperIds = connectedBank(upper);
      if (!lowerIds || !upperIds) continue;
      const openings = wall.filter(cell => {
        const adjacent = neighbors(cell);
        return adjacent.some(id => lowerIds.has(id)) && adjacent.some(id => upperIds.has(id));
      }).sort((a, b) => a[along] - b[along]);
      const gates = [];
      for (const center of gateCount === 3 ? openings.slice(1, -1) : []) {
        const left = openings.filter(cell => cell[along] <= center[along] - 2);
        const right = openings.filter(cell => cell[along] >= center[along] + 2);
        if (left.length && right.length) gates.push([pick(left), center, pick(right)]);
      }
      if (gateCount === 2) {
        for (const first of openings) {
          const others = openings.filter(cell => cell[along] >= first[along] + 2);
          if (others.length) gates.push([first, pick(others)]);
        }
      }
      if (gates.length) candidates.push({ lower, upper, wall, gates: pick(gates), axis, along, line });
    }
  }
  return candidates.length ? pick(candidates) : null;
}

function widen(cut, widths, protectedIds = new Set()) {
  const { axis, along, line, gates } = cut;
  const [before, after] = widths;
  const lower = cut.lower.filter(cell => cell[axis] < line - before);
  const upper = cut.upper.filter(cell => cell[axis] > line + after);
  const lowerIds = connectedBank(lower);
  const upperIds = connectedBank(upper);
  if (!lowerIds || !upperIds) return cut;
  const wall = [...cut.lower, ...cut.wall, ...cut.upper].filter(cell => Math.abs(cell[axis] - line) <= (cell[axis] < line ? before : after));
  if (wall.some(cell => protectedIds.has(cell.id))) return cut;
  const crossings = gates.map(gate => wall.filter(cell => cell[along] === gate[along]));
  if (crossings.some(cells => cells.length !== before + after + 1 || !connectedCrossing(cells, lowerIds, upperIds))) return cut;
  return { ...cut, lower, upper, wall, crossings };
}

function connectedCrossing(cells, lower, upper) {
  const sorted = [...cells].sort((a, b) => a.q - b.q || a.r - b.r);
  return sorted.every((cell, index) => index === 0 || neighbors(sorted[index - 1]).includes(cell.id))
    && sorted.some(cell => neighbors(cell).some(id => lower.has(id)))
    && sorted.some(cell => neighbors(cell).some(id => upper.has(id)));
}

function lakeIn(bank, protectedIds, preferredArea) {
  const byId = new Map(bank.map(cell => [cell.id, cell]));
  const centers = bank.filter(cell => neighbors(cell).every(id => byId.has(id)));
  const start = Math.floor(Math.random() * centers.length);
  const order = [...centers.slice(start), ...centers.slice(0, start)];
  const areas = [preferredArea, 7, 3, 1].filter(area => area <= preferredArea);
  for (const area of new Set(areas)) {
    for (const center of order) {
      const removed = new Set([center.id]);
      for (const id of removed) {
        if (removed.size === area) break;
        for (const next of neighbors(byId.get(id))) {
          const cell = byId.get(next);
          if (!cell || protectedIds.has(next) || !neighbors(cell).every(key => byId.has(key))) continue;
          removed.add(next);
          if (removed.size === area) break;
        }
      }
      if (removed.size !== area || [...removed].some(id => protectedIds.has(id))) continue;
      if (connectedBank(bank.filter(cell => !removed.has(cell.id)))) return removed;
    }
  }
  return new Set();
}

const crossingsOf = cut => cut.crossings || cut.gates.map(cell => [cell]);
const approachesOf = cut => new Set(crossingsOf(cut).flatMap(cells => cells.flatMap(neighbors)));

export function generatePassMap(grid, size, territorySize, highPass = false, waterStyle = null) {
  // A ragged footprint can lack a connected cut with separated openings.
  let first = findWall(grid, 3)
    || (!highPass && findWall(grid, 2))
    || findWall(generateHexGrid(size, 'HEXAGON'), 3);

  if (waterStyle === 'wide') {
    const broad = widen(first, size >= 10 ? [1, 2] : [1, 1]);
    first = broad.crossings ? broad : widen(first, [1, 0]);
  }
  let banks = [first.lower, first.upper].sort((a, b) => b.length - a.length);
  const cuts = [first];
  const protectedIds = approachesOf(first);

  if (waterStyle === 'rivers') {
    for (const [index, bank] of banks.entries()) {
      const second = findWall(bank, 2, protectedIds);
      if (!second) continue;
      const tributary = size >= 9 && Math.random() < .6 ? widen(second, [0, 1], protectedIds) : second;
      cuts.push(tributary);
      banks.splice(index, 1, tributary.lower, tributary.upper);
      for (const id of approachesOf(tributary)) protectedIds.add(id);
      break;
    }
  }

  const territories = [];
  const visualHexes = [];
  const largest = [...banks].sort((a, b) => b.length - a.length)[0];
  for (const bank of banks) {
    let land = bank;
    const lakeSizes = !waterStyle ? [] : waterStyle === 'lakes'
      ? (bank === largest ? [size >= 9 ? 19 : 7, 4] : [size >= 8 ? 9 : 3])
      : (bank === largest ? [size >= 9 ? 9 : 3] : waterStyle === 'mixed' ? [3] : []);
    for (const area of lakeSizes) {
      const lake = lakeIn(land, protectedIds, area);
      visualHexes.push(...land.filter(cell => lake.has(cell.id)).map(cell => ({
        ...cell, territoryId: null, blocked: true, water: 'lake'
      })));
      land = land.filter(cell => !lake.has(cell.id));
    }
    const grown = generateBoundedMap(land, null, territorySize);
    const offset = territories.length;
    territories.push(...grown.territories.map(t => ({ ...t, id: t.id + offset })));
    visualHexes.push(...grown.visualHexes.map(cell => ({ ...cell, territoryId: cell.territoryId + offset })));
  }

  const terrainOverrides = new Map();
  const names = ['Side Pass', 'The High Pass', 'Outer Pass'];
  let bridge = 1;
  for (const cut of cuts) {
    const crossingIds = new Set();
    crossingsOf(cut).forEach((cells, index) => {
      const id = territories.length;
      const hexIds = cells.map(cell => cell.id);
      hexIds.forEach(hexId => crossingIds.add(hexId));
      territories.push({ id, hexIds, owner: 0, units: 0,
        ...(highPass ? { name: names[index], isCommandPost: true } : waterStyle ? { name: 'Bridge ' + bridge++ } : {}) });
      visualHexes.push(...cells.map(cell => ({ ...cell, territoryId: id })));
      terrainOverrides.set(id, waterStyle ? 'bridge' : highPass ? 'hills' : index === 1 ? 'plains' : 'badlands');
    });
    visualHexes.push(...cut.wall.filter(cell => !crossingIds.has(cell.id)).map(cell => ({
      ...cell, territoryId: null, blocked: true, water: 'river'
    })));
  }

  const map = addTerrain({ territories, visualHexes });
  return {
    territories: map.territories.map(t => terrainOverrides.has(t.id) ? { ...t, terrain: terrainOverrides.get(t.id) } : t),
    visualHexes: map.visualHexes.map(h => terrainOverrides.has(h.territoryId)
      ? { ...h, terrain: terrainOverrides.get(h.territoryId) } : h)
  };
}
