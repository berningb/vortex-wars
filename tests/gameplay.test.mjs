import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { RACES } from '../src/constants/races.js';
import { getClaimOptions, resolveOpeningPicks } from '../src/utils/openingSetup.js';
import { TERRITORY_UPGRADES, buildingSupply, connectedDepots, territoryBuilds, nextTerritoryBuilds, buildingFamilies, upgradeBlock } from '../src/utils/territoryUpgrades.js';
import { TERRAIN } from '../src/utils/terrain.js';
import { roundSpoils } from '../src/utils/roundSpoils.js';
import { comebackPercent, mountainAttackMinimum, resolveCombatRoll } from '../src/utils/combatDice.js';

// Use Vite's bundler so this test needs no additional renderer dependency.
// The hook runs against a deterministic state/effect harness and a fake clock.
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite'))('esbuild');
const out = await build({
  entryPoints: ['src/hooks/useGameLogic.js'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  plugins: [{ name: 'hook-harness', setup(build) {
    build.onResolve({ filter: /mapGenerator$/ }, () => ({ path: 'map', namespace: 'hooks' }));
    build.onLoad({ filter: /^map$/, namespace: 'hooks' }, () => ({ contents: 'export function generateMap() { throw new Error("Unexpected map generation"); }' }));
    build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'hooks' }));
    build.onLoad({ filter: /^react$/, namespace: 'hooks' }, () => ({
      contents: 'export const { useState, useEffect, useRef } = globalThis.testHooks;'
    }));
  } }]
});
const realNow = Date.now;
const realRandom = Math.random;
let now = 1000;
let nextTimer = 1;
const timers = new Map();
const schedule = (fn, delay, repeat) => {
  const id = nextTimer++;
  timers.set(id, { fn, delay, at: now + delay, repeat });
  return id;
};
Date.now = () => now;
Math.random = () => 0.99;
globalThis.setTimeout = (fn, delay) => schedule(fn, delay, false);
globalThis.setInterval = (fn, delay) => schedule(fn, delay, true);
globalThis.clearTimeout = globalThis.clearInterval = id => timers.delete(id);

let slots, index, pending, dirty;
globalThis.testHooks = {
  useState(initial) {
    const cell = slots[index++] ??= { value: typeof initial === 'function' ? initial() : initial };
    return [cell.value, update => {
      const value = typeof update === 'function' ? update(cell.value) : update;
      if (!Object.is(value, cell.value)) { cell.value = value; dirty = true; }
    }];
  },
  useRef(value) { return slots[index++] ??= { current: value }; },
  useEffect(fn, deps) {
    const cell = slots[index++] ??= {};
    if (!cell.deps || deps.some((item, i) => !Object.is(item, cell.deps[i]))) {
      pending.push(() => {
        cell.cleanup?.();
        cell.deps = deps;
        cell.cleanup = fn();
      });
    }
  }
};
const mapped = out.outputFiles[0].text;
const { useGameLogic, defendingDiceCount } = await import('data:text/javascript;base64,' + Buffer.from(mapped).toString('base64'));

const initialMapData = {
  territories: [0, 1, 2, 3].map(id => ({ id })),
  visualHexes: [0, 1, 2, 3].map(id => ({ id: id + ',0,' + -id, q: id, r: 0, s: -id, territoryId: id }))
};
let result, config, options;
function render() {
  let guard = 0;
  do {
    assert.ok(guard++ < 30, 'render loop');
    index = 0;
    dirty = false;
    pending = [];
    result = useGameLogic(config, options);
    pending.forEach(effect => effect());
  } while (dirty);
}
function reset(overrides, hookOptions) {
  options = hookOptions;
  timers.clear();
  slots = [];
  config = { initialMapData, botCount: 1, playerRace: 'human', commandPosts: false, ...overrides };
  render();
}
function advance(ms) {
  const until = now + ms;
  while (true) {
    const entry = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
    if (!entry || entry[1].at > until) break;
    const [id, timer] = entry;
    now = timer.at;
    if (timer.repeat) timer.at += timer.delay;
    else timers.delete(id);
    timer.fn();
    if (dirty) render();
  }
  now = until;
}
function act(name, ...args) { result.actions[name](...args); render(); }
const state = () => result.gameState;


function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function line(count, props = () => ({})) {
  const ids = Array.from({ length: count }, (_, id) => id);
  return {
    territories: ids.map(id => ({ id, ...props(id) })),
    visualHexes: ids.map(id => ({ id: [id, 0, -id].join(','), q: id, r: 0, s: -id, territoryId: id }))
  };
}

function advanceUntil(condition, deadline = 30000) {
  let elapsed = 0;
  while (!condition() && elapsed < deadline) {
    advance(200);
    elapsed += 200;
  }
  assert.ok(condition(), 'Match did not reach the expected state');
}

function deployAt(territoryId) {
  let steps = 0;
  while (state().gamePhase === 'SETUP_DISTRIBUTION' || state().turnSubPhase === 'REINFORCE') {
    assert.ok(steps++ < 200, 'Deployment or reinforcement did not finish');
    if (state().currentPlayer === 1) act('handleTerritoryClick', territoryId);
    else advance(280);
  }
}

function checkState(previous) {
  const s = state();
  const living = new Set();
  for (const territory of s.territories) {
    assert.ok(Number.isInteger(territory.units) && territory.units >= 0);
    if (territory.owner > 0) {
      assert.ok(territory.units >= 1, 'Owned territory has no garrison');
      assert.ok(s.playerProfiles[territory.owner]);
      living.add(territory.owner);
    } else {
      assert.equal(territory.units, 0);
      assert.ok(!territory.isHeadquarters);
    }
  }
  for (const owner of living) {
    const headquarters = s.territories.filter(t => t.owner === owner && t.isHeadquarters);
    assert.ok(headquarters.length <= 1);
    if (s.lostHeadquarters[owner]) assert.equal(headquarters.length, 0);
  }
  assert.ok(s.reinforcementsAvailable >= 0);
  if (s.gamePhase === 'GAME_LOOP') assert.ok(living.has(s.currentPlayer), 'Eliminated player received a turn');
  if (s.gamePhase === 'GAME_OVER') assert.ok(living.size <= 1);
  if (s.lastCombatResult !== previous?.lastCombatResult && s.lastCombatResult) {
    const roll = s.lastCombatResult;
    for (const die of [...roll.attackerDice, ...roll.defenderDice]) assert.ok(die >= 1 && die <= 6);
    if (roll.conquest) assert.equal(s.territories.find(t => t.id === roll.targetId).owner, roll.attacker);
  }
}

test('crowded hidden openings keep all commanders in the match', () => {
  for (let count = 2; count <= 6; count++) {
    const territories = line(count).territories.map(t => ({ ...t, owner: 0 }));
    const adjacency = Object.fromEntries(territories.map(t => [t.id, [t.id - 1, t.id + 1].filter(id => id >= 0 && id < count)]));
    for (let seed = 1; seed <= 30; seed++) {
      Math.random = seededRandom(seed);
      const picks = Object.fromEntries(territories.map(t => [t.id + 1, seed % 2 ? 0 : t.id % 3]));
      const resolved = resolveOpeningPicks(picks, territories, adjacency);
      assert.equal(new Set(resolved.territories.map(t => t.owner)).size, count);
      assert.ok(resolved.territories.every(t => t.owner > 0 && t.units === 1));
    }
  }
});

test('a blocked claimant can start a foothold and then must expand from owned land', () => {
  const territories = line(5).territories.map((t, id) => ({ ...t, owner: [1, 2, 0, 0, 0][id] }));
  const s = { territories, openingPhase: 'open', setupRules: { expansion: 'connected' },
    adjacencyMap: { 0: [1], 1: [0, 2], 2: [1, 3], 3: [2, 4], 4: [3] } };
  assert.deepEqual(getClaimOptions(s, 1), { ids: [2, 3, 4], adjacentOnly: false });
  territories[4].owner = 1;
  assert.deepEqual(getClaimOptions(s, 1), { ids: [3], adjacentOnly: true });
});

test('HQ timeout honors a valid selection, and pause blocks confirmation and the countdown', () => {
  Math.random = () => .99;
  reset({ claimMode: 'random' });
  act('handleTerritoryClick', 1);
  assert.equal(state().selectedTerritoryId, null);
  act('handleTerritoryClick', 0);
  act('pause');
  act('confirmHeadquarters');
  advance(30000);
  assert.equal(state().gamePhase, 'SETUP_HQ');
  act('resume');
  advance(16000);
  assert.equal(state().gamePhase, 'SETUP_DISTRIBUTION');
  assert.equal(state().territories.find(t => t.id === 0).isHeadquarters, true);
  assert.equal(state().territories.filter(t => t.isHeadquarters).length, 2);
});

test('HQ capture keeps the defender alive and captures earn spoils exactly once', () => {
  Math.random = () => .99;
  reset({ claimMode: 'random' });
  act('handleTerritoryClick', 0);
  act('confirmHeadquarters');
  deployAt(2);
  assert.equal(state().turnSubPhase, 'ATTACK');
  act('handleTerritoryClick', 2);
  assert.deepEqual([...state().claimableIds].sort(), [1, 3]);
  const attack = target => {
    let roll = 0;
    Math.random = () => roll++ < 3 ? .99 : .01;
    act('handleTerritoryClick', target);
    checkState();
  };
  for (let i = 0; i < 15 && !state().lostHeadquarters[2]; i++) attack(3);
  assert.equal(state().lostHeadquarters[2], true);
  assert.equal(state().territories[3].isHeadquarters, false);
  assert.equal(state().territories[1].owner, 2);
  assert.equal(state().gamePhase, 'GAME_LOOP');
  assert.ok(state().pendingTransfer);
  const { survivors } = state().pendingTransfer;
  act('nextPhase');
  act('handleTerritoryClick', 1);
  assert.equal(state().turnSubPhase, 'ATTACK');
  assert.ok(state().pendingTransfer);
  act('confirmTransfer', 2);
  assert.equal(state().pendingTransfer, null);
  assert.equal(state().territories[2].units, survivors - 2);
  assert.equal(state().territories[3].units, 2);
  act('nextPhase');
  assert.equal(state().turnSubPhase, 'SPOILS');
  const before = state().reinforcementsAvailable;
  assert.equal(before, 2);
  act('handleTerritoryClick', 1);
  assert.equal(state().reinforcementsAvailable, before);
  act('nextPhase');
  assert.equal(state().turnSubPhase, 'SPOILS');
  for (let i = 0; i < before; i++) act('handleTerritoryClick', 3);
  assert.equal(state().currentPlayer, 2);
  advanceUntil(() => state().currentPlayer === 1);
  assert.equal(state().lostHeadquarters[2], true);
  assert.ok(!state().territories.some(t => t.owner === 2 && t.isHeadquarters));
});

test('the last capture ends the match immediately and keeps the final dice available', () => {
  Math.random = () => .99;
  const initialMapData = line(2, id => ({ owner: id + 1, units: id === 0 ? 12 : 1, isHeadquarters: true }));
  reset({ initialMapData, demoStartInCombat: true }, { autoplay: true });
  let roll = 0;
  Math.random = () => roll++ < 3 ? .99 : .01;
  advance(1150);
  assert.equal(state().gamePhase, 'GAME_OVER');
  assert.equal(state().lastCombatResult.conquest, true);
  assert.equal(state().lastCombatResult.headquarters, true);
  assert.equal(state().reinforcementsAvailable, 0);
  const match = state().territories;
  act('handleTerritoryClick', 0);
  act('nextPhase');
  advance(30000);
  assert.deepEqual(state().territories, match);
});

test('a human who loses their HQ still receives a playable turn on surviving land', () => {
  const initialMapData = line(5, id => ({
    owner: id === 0 || id === 2 ? 1 : 2,
    units: [1, 12, 45, 1, 1][id],
    isHeadquarters: id === 0 || id === 4
  }));
  Math.random = () => .99;
  reset({ initialMapData, demoStartInCombat: true }, { autoplay: true });
  act('nextPhase');
  advanceUntil(() => state().currentPlayer === 2 && state().turnSubPhase === 'ATTACK');
  let roll = 0;
  Math.random = () => roll++ < 3 ? .99 : .01;
  advanceUntil(() => state().lostHeadquarters[1]);
  assert.equal(state().territories[0].owner, 2);
  assert.equal(state().territories[0].isHeadquarters, false);
  assert.equal(state().territories[2].owner, 1);
  advanceUntil(() => state().currentPlayer === 1);
  assert.equal(state().turnSubPhase, 'REINFORCE');
  assert.deepEqual(state().claimableIds, [2]);
  assert.ok(state().reinforcementsAvailable >= 3);
});

test('timers advance combat and fortify, while required placements remain available', () => {
  Math.random = () => .99;
  reset({ initialMapData: line(6), claimMode: 'select', hiddenOpening: false, headquarters: false });
  for (let pick = 0; pick < 3; pick++) {
    act('handleTerritoryClick', pick);
    advance(280);
  }
  assert.ok(!state().territories.some(t => t.isHeadquarters));
  advance(60000);
  assert.equal(state().gamePhase, 'SETUP_DISTRIBUTION');
  deployAt(0);
  act('pause');
  act('nextPhase');
  advance(60000);
  assert.equal(state().turnSubPhase, 'ATTACK');
  act('resume');
  advanceUntil(() => state().turnSubPhase === 'FORTIFY', 32000);
  advanceUntil(() => state().currentPlayer === 2, 17000);
});

test('Vanguard beachheads conserve armies and trigger once per turn', () => {
  combatFixture([12, 1, 1, 1], 'vanguard', 'human');
  assert.ok(attackWith(0, 1, [.9, .9, .9, .1]).beachhead);
  assert.deepEqual([state().territories[0].units, state().territories[1].units], [2, 10]);
  assert.equal(attackWith(1, 2, [.9, .9, .9, .1]).beachhead, false);
  assert.equal(state().territories[1].units, 1);

  combatFixture([2, 1, 1], 'vanguard', 'human');
  assert.equal(attackWith(0, 1, [.9, .1]).beachhead, false);
  assert.equal(state().territories[1].units, 1);
});

test('Warden forts add militia only on an enemy border', () => {
  const initialMapData = line(4, id => ({ owner: id < 3 ? 1 : 2, units: 3 }));
  for (const [source, target, expectedUnits] of [[1, 2, 6], [0, 1, 5]]) {
    reset({ initialMapData, demoStartInCombat: true, demoRaces: ['warden'] }, { autoplay: true });
    act('handleTerritoryClick', source);
    act('handleTerritoryClick', target);
    assert.equal(state().territories[source].units, 1);
    assert.equal(state().territories[target].units, expectedUnits);
    assert.equal(state().currentPlayer, 2);
  }
});

test('Seers keep the better die and cannot reroll twice in one turn', () => {
  combatFixture([5, 4], 'seer', 'human');
  let result = attackWith(0, 1, [.1, .2, .6, .5, .99]);
  assert.deepEqual(result.foresight, { original: 2, rerolled: 6, kept: 6 });
  assert.equal(result.attackerDice[0], 6);
  result = attackWith(0, 1, [.1, .1, .9, .99]);
  assert.equal(result.foresight, null);
  assert.equal(result.attackerDice[0], 1);
});

test('Stewards earn one reinforcement for two qualifying regions and none when joined', () => {
  for (const [owners, expected] of [[[1, 1, 2, 1, 1, 2], 1], [[1, 1, 1, 1, 2, 2], 0]]) {
    Math.random = () => .99;
    const initialMapData = line(owners.length, id => ({ owner: owners[id], units: owners[id] === 1 ? 14 : 1 }));
    reset({ initialMapData, demoStartInCombat: true, demoRaces: ['steward', 'human'] }, { autoplay: true });
    act('nextPhase');
    advanceUntil(() => state().currentPlayer === 1);
    assert.equal(state().reinforcementBreakdown.outpostBonus, expected);
  }
});

test('mountains, farmland, woods and marshes compose with the dice and economy rules', () => {
  assert.equal(defendingDiceCount({ units: 2, terrain: 'hills', isHeadquarters: true }), 2);
  const biomes = ['hills', 'hills', 'farmland', 'hills', 'hills', 'forest', 'marsh'];
  Math.random = () => .99;
  reset({ initialMapData: line(12, id => ({ terrain: biomes[id] || 'plains' })),
    claimMode: 'select', hiddenOpening: false, headquarters: false });
  for (let pick = 0; pick < 6; pick++) {
    act('handleTerritoryClick', pick);
    advance(280);
  }
  deployAt(5);
  assert.equal(state().reinforcementBreakdown.bestSupply, 3);
  assert.equal(state().reinforcementBreakdown.territoryBonus, 1);
  act('handleTerritoryClick', 5);
  act('handleTerritoryClick', 6);
  const roll = state().lastCombatResult;
  assert.ok(roll.marshLimit);
  assert.deepEqual(roll.attackerDice, [6, 6]);
  assert.equal(roll.huntingBonus, 1);
  assert.equal(roll.attackerWon[0], true);
});

test('terrain offers distinct legal builds and upgrade effects respect supply and combat rules', () => {
  for (const terrain of Object.keys(TERRAIN)) {
    const builds = territoryBuilds(terrain);
    assert.equal(new Set(builds).size, builds.length);
    assert.ok(builds.length >= 4 && builds.length <= 8);
    const tile = { terrain, units: 13 };
    const families = buildingFamilies(terrain);
    assert.deepEqual(nextTerritoryBuilds(tile), families.map(tiers => tiers[0]));
    assert.equal(new Set(families.flat()).size, builds.length);
    for (const tiers of families) {
      tiers.forEach((kind, index) => {
        const previous = index ? { ...tile, upgrade: tiers[index - 1] } : tile;
        assert.equal(upgradeBlock(previous, kind, false), null);
        if (index) assert.ok(upgradeBlock(tile, kind, false));
      });
      assert.deepEqual(nextTerritoryBuilds({ ...tile, upgrade: tiers.at(-1) }), []);
    }
  }
  const territories = [
    { id: 1, owner: 1, isHeadquarters: true },
    { id: 2, owner: 1, terrain: 'farmland', upgrade: 'farm' },
    { id: 3, owner: 2, terrain: 'hills', upgrade: 'highCamp' },
    { id: 4, owner: 1, terrain: 'badlands', upgrade: 'cistern' }
  ];
  assert.deepEqual(connectedDepots(1, territories, { 1: [2], 2: [1, 3], 3: [2, 4], 4: [3] }), [2]);
  assert.ok(upgradeBlock({ terrain: 'forest', units: 7 }, 'farm', false));
  const stable = { id: 2, owner: 1, terrain: 'farmland', upgrade: 'stable' };
  const stableMap = [territories[0], stable, ...territories.slice(2)];
  assert.deepEqual(connectedDepots(1, stableMap, { 1: [2], 2: [1] }), []);
  assert.deepEqual(connectedDepots(1, stableMap, { 1: [2], 2: [1, 3] }), [2]);
  assert.ok(upgradeBlock({ id: 5, owner: 1, terrain: 'farmland', units: 13, upgrade: 'farm' }, 'stable', false, stableMap));
  const roll = (source, target, values) => resolveCombatRoll({
    source: { units: 2, ...source }, target: { units: 1, ...target },
    random: () => (values.shift() - 0.5) / 6
  });
  assert.equal(roll({ upgradeAttack: 1 }, {}, [3, 3]).defLoss, 1);
  const guarded = roll({}, { watchtowerReady: true, upgrade: 'stockade' }, [4, 2, 5]);
  assert.equal(guarded.watchtowerReroll, true);
  assert.equal(guarded.attLoss, 1);
});

test('a lone mountain defender survives a split roll and falls only if both dice lose', () => {
  const target = { terrain: 'hills', units: 1, owner: 2 };
  const source = { terrain: 'plains', units: 4, owner: 1 };
  const fight = rolls => resolveCombatRoll({ source, target, random: () => (rolls.shift() - 0.5) / 6 });
  assert.equal(defendingDiceCount(target), 2);
  assert.equal(mountainAttackMinimum(target, 'human'), 4);
  assert.equal(mountainAttackMinimum(target, 'titan'), 5);
  const split = fight([6, 2, 5, 3]);
  assert.deepEqual([split.attLoss, split.defLoss], [1, 0]);
  const sweep = fight([6, 5, 4, 3]);
  assert.deepEqual([sweep.attLoss, sweep.defLoss], [0, 1]);
  const held = fight([4, 3, 4, 3]);
  assert.deepEqual([held.attLoss, held.defLoss], [2, 0]);
});

test('spoils distinguish no combat, failed attacks, and capped captures', () => {
  assert.equal(roundSpoils().amount, 0);
  assert.equal(roundSpoils({ battles: 3 }).amount, 2);
  assert.equal(roundSpoils({ battles: 1, conquests: 1 }).amount, 2);
  assert.equal(roundSpoils({ battles: 5, conquests: 4 }).amount, 3);
});

test('bots reinforce the front and fortify through friendly land', () => {
  Math.random = () => .99;
  const board = line(6, id => ({ owner: id < 3 ? 1 : 2, units: [1, 5, 2, 15, 1, 1][id] }));
  reset({ initialMapData: board, demoStartInCombat: true }, { autoplay: true });
  advanceUntil(() => state().currentPlayer === 2);
  assert.ok(state().territories[2].units >= 6, 'Bot should move spare rear units to the border');
  const borderBefore = state().territories[3].units;
  advanceUntil(() => state().turnSubPhase === 'ATTACK');
  assert.ok(state().territories[3].units > borderBefore);
});


function combatFixture(units, attacker, defender, terrain = []) {
  Math.random = () => .99;
  reset({
    initialMapData: line(units.length, id => ({
      units: units[id], terrain: terrain[id], owner: id === 0 ? 1 : 2
    })),
    demoStartInCombat: true,
    demoRaces: [attacker, defender]
  }, { autoplay: true });
}

function attackWith(source, target, rolls) {
  let index = 0;
  Math.random = () => rolls[index++] ?? .01;
  if (state().selectedTerritoryId !== source) act('handleTerritoryClick', source);
  act('handleTerritoryClick', target);
  return state().lastCombatResult;
}

test('Infernal mirror ties use one chance, and Cyborg and Swarm can preserve armies', () => {
  combatFixture([2, 1], 'infernal', 'infernal');
  let roll = attackWith(0, 1, [.5, .5, .3, .1]);
  assert.equal(roll.attLoss, 1);
  assert.equal(roll.defLoss, 0);

  combatFixture([2, 1], 'infernal', 'infernal');
  roll = attackWith(0, 1, [.5, .5, .1]);
  assert.equal(roll.defLoss, 1);

  combatFixture([2, 1], 'human', 'cyborg');
  roll = attackWith(0, 1, [.9, .1, .05]);
  assert.ok(roll.armorSaved);
  assert.equal(roll.defLoss, 0);

  combatFixture([2, 1], 'swarm', 'human');
  roll = attackWith(0, 1, [.1, .9, .05]);
  assert.ok(roll.overwhelmSaved);
  assert.equal(roll.attLoss, 0);
});

test('Titan stack thresholds change the rolled dice count', () => {
  for (const [units, dice] of [[4, 1], [5, 2], [8, 2], [9, 3]]) {
    combatFixture([units, 1], 'titan', 'human');
    assert.equal(attackWith(0, 1, []).attackerDice.length, dice);
  }
});

test('comeback ramps after three losses and changes only one comparison', () => {
  assert.deepEqual(Array.from({ length: 9 }, (_, losses) => comebackPercent(losses)),
    [0, 0, 0, 10, 20, 30, 40, 50, 50]);
  const source = { units: 5 };
  const target = { units: 3 };
  const resolve = (losingStreak, values) => {
    let index = 0;
    return resolveCombatRoll({ source, target, losingStreak, random: () => values[index++] });
  };
  const twoLosses = resolve(2, [.1, .1, .9, .9]);
  assert.deepEqual([twoLosses.attLoss, twoLosses.defLoss, twoLosses.nextComebackChance], [2, 0, 10]);
  const thirdLoss = resolve(3, [.1, .1, .9, .9, .05]);
  assert.ok(thirdLoss.comebackTriggered);
  assert.deepEqual([thirdLoss.attLoss, thirdLoss.defLoss, thirdLoss.nextComebackChance], [1, 1, 0]);
  const ordinaryWin = resolve(8, [.9, .9, .1, .1]);
  assert.equal(ordinaryWin.comebackTriggered, false);
  assert.equal(ordinaryWin.nextComebackChance, 0);
  const failedComeback = resolve(3, [.1, .1, .9, .9, .12]);
  assert.equal(failedComeback.nextComebackChance, 20);
});

test('comeback applies to repeated attacks from one stack against one target', () => {
  Math.random = () => .99;
  const board = line(3, id => ({ owner: id === 1 ? 1 : 2, units: id === 1 ? 12 : 1 }));
  reset({ initialMapData: board, demoStartInCombat: true }, { autoplay: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    assert.equal(attackWith(1, 0, [.1, .1, .1, .99]).defLoss, 0);
  }
  assert.equal(state().lastCombatResult.nextComebackChance, 10);
  const changedTarget = attackWith(1, 2, [.1, .1, .99, .01]);
  assert.equal(changedTarget.comebackChance, 0);
  assert.equal(changedTarget.nextLosingStreak, 1);
  assert.equal(changedTarget.defLoss, 0);
});

test('Specter recovery is limited to one army between turns', () => {
  combatFixture([12, 1, 1, 1], 'human', 'specter');
  attackWith(0, 1, [.9, .9, .9, .1, .1, .1]);
  assert.equal(state().territories[2].units, 2);
  let result = attackWith(1, 2, [.9, .9, .9, .1]);
  assert.equal(result.conquest, false);
  result = attackWith(1, 2, [.9, .9, .9, .1]);
  assert.ok(result.conquest);
  assert.equal(state().territories[3].units, 1);
});

test('Mycelians count a forest twice and can only earn one Proliferation bonus per turn', () => {
  combatFixture([18, 1, 1, 1, 1, 1], 'mycelian', 'human', ['plains', 'forest', 'plains', 'forest', 'forest', 'plains']);
  for (let source = 0; source < 4; source++) {
    const result = attackWith(source, source + 1, [.9, .9, .9, .1]);
    assert.ok(result.conquest);
    assert.equal(result.mycelianBonus, source === 1 ? 1 : 0);
  }
});

test('Nomad four-step fortification requires uninterrupted plains and moves at most four armies', () => {
  for (const interrupted of [false, true]) {
    const board = line(6, id => ({ owner: id < 5 ? 1 : 2, units: id === 0 ? 10 : 1,
      terrain: interrupted && id === 2 ? 'hills' : 'plains' }));
    reset({ initialMapData: board, demoRaces: ['nomad'], demoStartInCombat: true }, { autoplay: true });
    act('handleTerritoryClick', 0);
    assert.equal(state().transferIds.includes(4), !interrupted);
    act('handleTerritoryClick', 4);
    assert.equal(state().territories[4].units, interrupted ? 1 : 5);
    assert.equal(state().territories[0].units, interrupted ? 10 : 6);
    if (!interrupted) assert.equal(state().currentPlayer, 2);
  }
});

test('Celestials earn Divinity after a peaceful turn and Ancients earn Dominion on six connected territories', () => {
  Math.random = () => .99;
  reset({ claimMode: 'random', headquarters: false, playerRace: 'celestial' });
  deployAt(0);
  assert.equal(state().reinforcementBreakdown.divinityBonus, 0);
  act('nextPhase');
  advanceUntil(() => state().currentPlayer === 1);
  assert.equal(state().reinforcementBreakdown.divinityBonus, 2);

  Math.random = () => .99;
  reset({ initialMapData: line(12), claimMode: 'select', hiddenOpening: false,
    headquarters: false, playerRace: 'ancient' });
  for (let pick = 0; pick < 6; pick++) {
    act('handleTerritoryClick', pick);
    advance(280);
  }
  deployAt(0);
  assert.equal(state().reinforcementBreakdown.ancientBonus, 1);
});

test('seeded skirmishes exercise every race with two to six commanders', () => {
  for (const [index, race] of RACES.entries()) {
    for (const count of [2, 4, 6]) {
      Math.random = seededRandom(index * 313 + count);
      const initialMapData = line(count * 3, id => ({
        terrain: [undefined, 'plains', 'hills', 'marsh', 'farmland', 'forest'][id % 7]
      }));
      reset({ initialMapData, botCount: count - 1, hiddenOpening: index % 2 === 0,
        claimMode: index % 2 === 0 ? 'select' : 'random',
        expansion: index % 3 === 0 ? 'anywhere' : 'connected',
        headquarters: index % 3 !== 0, demoRaces: [race.id] }, { autoplay: true });
      let combatSeen = false;
      for (let step = 0; step < 600 && state().gamePhase !== 'GAME_OVER'; step++) {
        const previous = state();
        advance(250);
        combatSeen ||= !!state().lastCombatResult;
        checkState(previous);
      }
      assert.ok(combatSeen, race.name + ' should reach combat against ' + (count - 1) + ' opponents');
    }
  }
  Date.now = realNow;
  Math.random = realRandom;
});

test('scaled, rerolled pass maps place unclaimable walls between three reachable gates', async () => {
  const { territoryAdjacency } = await import('../src/utils/mapRoutes.js');
  const bundled = await build({
    stdin: {
      contents: "export { generateHighPass } from './src/maps/highPass.js'; export { generateMap } from './src/utils/mapGenerator.js'; export { generatePassMap } from './src/utils/passMap.js';",
      resolveDir: process.cwd()
    },
    bundle: true, format: 'esm', platform: 'node', write: false
  });
  const { generateHighPass, generateMap, generatePassMap } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64')
  );

  function check(map, highPass) {
    const { territories, visualHexes } = map;
    const walls = visualHexes.filter(hex => hex.blocked);
    assert.ok(walls.length > 0);
    assert.ok(walls.every(hex => hex.territoryId === null));
    assert.equal(new Set(visualHexes.map(hex => hex.id)).size, visualHexes.length);
    const land = new Set(territories.flatMap(t => t.hexIds));
    assert.equal(land.size + walls.length, visualHexes.length);
    assert.ok(walls.every(wall => !land.has(wall.id)));
    const adjacency = territoryAdjacency(territories, visualHexes);
    const reach = (start, blocked = []) => {
      const reached = new Set([start]);
      for (const id of reached) {
        for (const neighbor of adjacency[id]) if (!blocked.includes(neighbor)) reached.add(neighbor);
      }
      return reached;
    };
    assert.equal(reach(0).size, territories.length);
    if (highPass) {
      const passes = territories.filter(t => t.isCommandPost).map(t => t.id);
      assert.equal(passes.length, 3);
      assert.ok(reach(0, passes).size < territories.length - passes.length);
      for (const pass of passes) assert.equal(reach(0, passes.filter(id => id !== pass)).size, territories.length - 2);
    }
  }

  try {
    for (const size of [4, 8, 12, 15]) {
      Math.random = seededRandom(size);
      check(generateHighPass(size, 4), true);
      for (const shape of ['IRREGULAR', 'RECTANGLE', 'HEXAGON']) {
        check(generatePassMap(generateMap(size, shape, null, 4).visualHexes, size, 4), false);
      }
    }
    const small = generateHighPass(4, 4);
    const large = generateHighPass(12, 4);
    const reroll = generateHighPass(12, 4);
    assert.ok(large.territories.length > small.territories.length * 3);
    assert.notDeepEqual(
      large.visualHexes.filter(h => h.blocked).map(h => h.id),
      reroll.visualHexes.filter(h => h.blocked).map(h => h.id)
    );
    assert.ok(generateHighPass(12, 8).territories.length < large.territories.length);
  } finally {
    Math.random = () => .99;
  }
});

test('combat cannot cross a blocked border and can attack through connected ports', () => {
  const initialMapData = line(4, id => ({ owner: id === 0 ? 1 : 2, units: id === 0 ? 8 : 2 }));
  initialMapData.routes = {
    borders: [{ ids: [0, 1], kind: 'river' }],
    sea: { ids: [0, 3], points: [] }
  };
  reset({ initialMapData, demoStartInCombat: true, demoRaces: ['human', 'human'] }, { autoplay: true });
  act('handleTerritoryClick', 0);
  assert.deepEqual(state().claimableIds, [3]);
  assert.equal(attackWith(0, 1, [.9, .9, .9, .1]), null);
  assert.equal(attackWith(0, 3, [.9, .9, .9, .1]).targetId, 3);
  Math.random = () => .99;
});

test('HQ drops are limited to one call per cooldown and pay the territory holder at round end', () => {
  Math.random = () => .99;
  const initialMapData = line(4, id => ({
    owner: id < 2 ? 1 : 2, units: id < 2 ? 50 : 2, isHeadquarters: id === 0
  }));
  reset({ initialMapData, supplyDrops: true, demoStartInCombat: true }, { autoplay: true });
  act('pause');
  act('useHQAbility');
  assert.equal(state().supply.drops.length, 0);
  act('resume');
  act('useHQAbility');
  act('useHQAbility');
  assert.equal(state().supply.drops.length, 1);
  assert.equal(state().supply.hqReady[1], 6);
  const [drop] = state().supply.drops;
  assert.deepEqual(drop, { territoryId: 2, dueRound: 2, armies: 10, commander: 1 });
  act('nextPhase');
  advanceUntil(() => state().supply.round === 2);
  assert.equal(state().supply.drops.length, 1);
  deployAt(0);
  act('nextPhase');
  advanceUntil(() => state().supply.round === 3);
  assert.equal(state().supply.drops.length, 0);
  assert.ok(state().combatLog.some(entry => entry.msg.includes('secured +10 armies at Territory 3')));
});

test('a captured drop goes to the new owner and an unowned or future drop does not pay early', async () => {
  const { resolveSupplyDrops } = await import('../src/utils/supplyDrops.js');
  const territories = [{ id: 0, owner: 2, units: 1 }, { id: 1, owner: 0, units: 0 }, { id: 2, owner: 1, units: 1 }];
  const drops = [{ territoryId: 0, armies: 3, dueRound: 2 }, { territoryId: 1, armies: 3, dueRound: 2 },
    { territoryId: 2, armies: 5, dueRound: 3 }];
  const resolved = resolveSupplyDrops({ round: 2, drops }, territories);
  assert.deepEqual(resolved.territories.map(t => t.units), [4, 0, 1]);
  assert.deepEqual(resolved.deliveries.map(t => t.owner), [2]);
  assert.deepEqual(resolved.drops, [drops[2]]);
});

test('separated layouts stay connected through redundant water routes without touching land in the channels', async () => {
  const { territoryAdjacency } = await import('../src/utils/mapRoutes.js');
  const bundled = await build({
    entryPoints: ['src/utils/islandMap.js'], bundle: true, format: 'esm', platform: 'node', write: false
  });
  const { generateIslandMap } = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'));
  try {
    for (const size of [4, 8, 12, 15]) {
      for (let seed = 1; seed <= 5; seed++) {
        Math.random = seededRandom(size * 100 + seed);
        const map = generateIslandMap(size, seed + 3);
        const { territories, visualHexes, routes, islandCount } = map;
        const bare = territoryAdjacency(territories, visualHexes);
        const linked = territoryAdjacency(territories, visualHexes, routes);
        const visit = (start, graph) => {
          const seen = new Set([start]);
          for (const id of seen) for (const neighbor of graph[id]) seen.add(neighbor);
          return seen;
        };
        const left = new Set(territories.map(t => t.id));
        const islandByTerritory = new Map();
        let island = 0;
        for (const id of left) {
          for (const member of visit(id, bare)) {
            islandByTerritory.set(member, island);
            left.delete(member);
          }
          island++;
        }
        assert.equal(island, islandCount);
        assert.equal(visit(0, linked).size, territories.length);
        const linksPerIsland = Array(islandCount).fill(0);
        const keys = new Set(visualHexes.map(cell => cell.id));
        assert.equal(keys.size, visualHexes.length);
        for (const { ids: [a, b], points } of routes.seaLinks) {
          assert.ok(linked[a].includes(b) && linked[b].includes(a));
          assert.notEqual(islandByTerritory.get(a), islandByTerritory.get(b));
          for (const id of [a, b]) linksPerIsland[islandByTerritory.get(id)]++;
          assert.ok(points.length >= 3);
          for (const { q, r } of points.slice(1, -1)) assert.ok(!keys.has([q, r, -q - r].join(',')));
        }
        assert.ok(linksPerIsland.every(count => count >= 2));
      }
    }
  } finally {
    Math.random = () => .99;
  }
});

test('waterways have unclaimable water, an inland lake, and direct passes between banks', async () => {
  const { territoryAdjacency } = await import('../src/utils/mapRoutes.js');
  const { TERRAIN } = await import('../src/utils/terrain.js');
  const bundled = await build({
    stdin: {
      contents: "export { generatePassMap } from './src/utils/passMap.js'; export { generateHexGrid } from './src/utils/mapGenerator.js';",
      resolveDir: process.cwd()
    },
    bundle: true, format: 'esm', platform: 'node', write: false
  });
  const { generatePassMap, generateHexGrid } = await import(
    'data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64')
  );
  try {
    Math.random = seededRandom(112);
    const { territories, visualHexes } = generatePassMap(generateHexGrid(12, 'HEXAGON'), 12, 4, false, 'mixed');
    const water = visualHexes.filter(cell => cell.water);
    assert.ok(water.length > 7 && water.every(cell => cell.territoryId === null && cell.blocked));
    assert.ok(water.some(cell => cell.water === 'lake'));
    assert.ok(water.some(cell => cell.water === 'river'));
    function passes(map) {
      const groups = new Map();
      assert.ok(map.territories.every(t => t.terrain !== 'bridge'));
      for (const h of map.visualHexes.filter(h => h.passId != null)) {
        const bank = map.territories[h.territoryId];
        assert.ok(bank.hexIds.includes(h.id));
        assert.ok(map.visualHexes.some(v => v.territoryId === bank.id && v.passId == null));
        if (!groups.has(h.passId)) groups.set(h.passId,{ crossingWidth:h.crossingWidth,hexIds:[] });
        groups.get(h.passId).hexIds.push(h.id);
      }
      return [...groups.values()];
    }
    assert.equal(passes({territories,visualHexes}).length,3);
    const withoutPasses = territoryAdjacency(territories,visualHexes.filter(h=>h.passId == null));
    const reached = new Set([0]);
    for (const id of reached) for (const neighbor of withoutPasses[id]) reached.add(neighbor);
    assert.ok(reached.size < territories.length);
    const observed = { rivers: false, wide: false, lakes: false, variableCrossings: false, twoTileRiver: false };
    for (const style of Object.keys(observed)) {
      for (const size of [4, 8, 12, 15]) {
        for (const shape of ['HEXAGON', 'RECTANGLE']) {
          Math.random = seededRandom(size * 119 + style.length);
          const map = generatePassMap(generateHexGrid(size, shape), size, 4, false, style);
          const graph = territoryAdjacency(map.territories, map.visualHexes);
          const seen = new Set([0]);
          for (const id of seen) for (const neighbor of graph[id]) seen.add(neighbor);
          assert.equal(seen.size, map.territories.length, style + ' ' + shape + ' ' + size);
          assert.equal(new Set(map.visualHexes.map(cell => cell.id)).size, map.visualHexes.length);
          const gates = passes(map);
          const crossingWidths = new Set(gates.map(t => t.crossingWidth));
          observed.variableCrossings ||= [1, 2, 3].every(width => crossingWidths.has(width));
          observed.twoTileRiver ||= style !== 'wide' && gates.some(t => t.hexIds.length >= t.crossingWidth * 2);
          if (style === 'rivers') observed.rivers ||= gates.length > 3;
          if (style === 'wide') observed.wide ||= gates.some(t => t.hexIds.length >= 3);
          if (style === 'lakes') {
            const lake = new Set(map.visualHexes.filter(h => h.water === 'lake').map(h => h.id));
            const areas = [];
            for (const id of lake) {
              const basin = new Set([id]);
              lake.delete(id);
              for (const key of basin) {
                const [q, r] = key.split(',').map(Number);
                for (const [dq, dr] of [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]) {
                  const neighbor = [q + dq, r + dr, -q - r - dq - dr].join(',');
                  if (lake.delete(neighbor)) basin.add(neighbor);
                }
              }
              areas.push(basin.size);
            }
            observed.lakes ||= areas.length >= 2 && Math.max(...areas) >= 12 && new Set(areas).size >= 2;
          }
        }
      }
    }
    assert.deepEqual(observed, { rivers: true, wide: true, lakes: true, variableCrossings: true, twoTileRiver: true });
  } finally {
    Math.random = () => .99;
  }
});

test('a friendly click transfers directly from attack and places spoils before handing over the turn', () => {
  combatFixture([12, 1, 1, 2], 'human', 'human');
  const capture = attackWith(0, 1, [.9, .9, .9, .1]);
  assert.ok(capture.conquest);
  assert.equal(state().territories[1].owner, 1);
  act('handleTerritoryClick', 1);
  assert.ok(state().transferIds.includes(0));
  assert.ok(state().claimableIds.includes(2));
  act('handleTerritoryClick', 0);
  assert.equal(state().territories[0].units, 11);
  assert.equal(state().territories[1].units, 1);
  assert.equal(state().turnSubPhase, 'SPOILS');
  assert.equal(state().currentPlayer, 1);
  assert.equal(state().reinforcementsAvailable, 2);
  act('handleTerritoryClick', 0);
  act('handleTerritoryClick', 0);
  assert.equal(state().currentPlayer, 2);
});

test('human fortify previews one army, allows cancel, and only transfers the confirmed amount', () => {
  Math.random = () => .99;
  const map = line(4);
  map.routes = { seaLinks: [{ ids: [0, 2] }] };
  reset({ initialMapData: map, claimMode: 'random', headquarters: false });
  deployAt(2);
  act('handleTerritoryClick', 2);
  const initial = state().territories;
  act('handleTerritoryClick', 0);
  assert.equal(state().pendingTransfer.kind, 'fortify');
  assert.equal(state().pendingTransfer.initialAmount, 1);
  assert.equal(state().pendingTransfer.maxAdvance, initial[2].units - 1);
  assert.strictEqual(state().territories, initial);
  act('nextPhase');
  assert.equal(state().currentPlayer, 1);
  act('cancelTransfer');
  assert.equal(state().pendingTransfer, null);
  assert.strictEqual(state().territories, initial);
  assert.equal(state().selectedTerritoryId, 2);
  act('handleTerritoryClick', 0);
  act('confirmTransfer', 3);
  assert.equal(state().territories[2].units, initial[2].units - 3);
  assert.equal(state().territories[0].units, initial[0].units + 3);
  assert.equal(state().currentPlayer, 2);
  act('confirmTransfer', 3);
  assert.equal(state().territories[0].units, initial[0].units + 3);
});

test('guided practice demonstrates Muster, one airdrop, and victory', async () => {
  const { TRAINING_CONFIG, practiceLesson } = await import('../src/maps/training.js');
  for (const [campId, keepGarrison, raceId] of [
    [0, true, 'human'], [4, false, 'celestial'], [0, true, 'cyborg'], [4, false, 'swarm']
  ]) {
    Math.random = () => campId === 0 ? .99 : .01;
    reset(TRAINING_CONFIG);
    const lesson = () => practiceLesson(state(), true);
    const follow = () => {
      assert.ok(Number.isInteger(lesson().target));
      act('handleTerritoryClick', lesson().target);
    };
    assert.equal(practiceLesson(state(), false).step, 0);
    assert.equal(state().humanPlayerId, 2);
    assert.equal(state().visualHexes.length, 61);
    assert.ok(state().territories.every(t => t.owner === 0 && t.units === 0));
    const bluePicks = campId === 0 ? [4, 5, 6, 8, 2] : [0, 1, 3, 7, 2];
    const redPicks = campId === 0 ? [0, 1, 3, 7] : [4, 5, 6, 8];
    act('startPracticeOpening', 'Mira Storm', raceId);
    assert.equal(state().playerProfiles[2].name, 'Mira Storm');
    assert.equal(state().playerProfiles[2].race.id, raceId);
    for (let turn = 0; turn < bluePicks.length; turn++) {
      assert.equal(state().currentPlayer, 1);
      assert.equal(lesson().action, 'blue-claim');
      assert.equal(lesson().highlight, bluePicks[turn]);
      assert.equal(state().territories.filter(t => t.owner === 1).length, turn);
      assert.equal(state().territories.find(t => t.id === 2).owner, 0);
      advance(800);
      assert.equal(state().territories.filter(t => t.owner === 1).length, turn + 1);
      assert.equal(lesson().rivalName, state().territories.find(t => t.id === bluePicks[turn]).name);
      const blueCard = lesson().title;
      advance(10000);
      assert.equal(lesson().title, blueCard);
      if (turn === bluePicks.length - 1) {
        assert.equal(practiceLesson(state(), true, false).action, 'reveal-post');
        assert.equal(lesson().rivalLine, 'The center is mine!');
        assert.equal(state().territories.find(t => t.id === 2).owner, 1);
      }
      if (turn === bluePicks.length - 1) act('acknowledgePracticeNotice');
      if (turn < redPicks.length) {
        assert.equal(state().currentPlayer, 2);
        const redPick = redPicks[turn];
        if (turn === 0) {
          assert.deepEqual(lesson().targets, [redPick]);
          assert.equal(lesson().terrain, 'plains');
          act('handleTerritoryClick', redPicks[1]);
          assert.equal(state().territories.find(t => t.id === redPicks[1]).owner, 0);
          act('handleTerritoryClick', redPick);
        } else {
          assert.equal(lesson().target, redPick);
          assert.equal(lesson().terrain, ['plains', 'forest', 'hills', 'farmland'][turn]);
          follow();
        }
        assert.equal(state().territories.find(t => t.id === redPick).units, 1);
      }
    }
    assert.equal(state().territories.find(t => t.id === 2).owner, 1);
    assert.equal(state().territories.find(t => t.id === 2).units, 1);
    assert.equal(state().territories.filter(t => t.owner === 0).length, 0);
    assert.equal(practiceLesson(state(), true, false).action, 'reveal-post');
    assert.equal(lesson().step, 2);
    assert.equal(lesson().target, campId);
    follow();
    act('confirmHeadquarters');
    for (let i = 0; i < 3; i++) follow();
    assert.equal(state().territories.find(t => t.id === campId).units, 4);
    assert.equal(state().currentPlayer, 1);
    const blueUnits = () => state().territories.filter(t => t.owner === 1).reduce((sum, t) => sum + t.units, 0);
    const beforeReinforcing = blueUnits();
    assert.equal(lesson().action, 'acknowledge');
    advance(10000);
    assert.equal(blueUnits(), beforeReinforcing);
    const blueHq = state().territories.find(t => t.owner === 1 && t.isHeadquarters);
    act('acknowledgePracticeNotice');
    advanceUntil(() => state().trainingNotice?.kind === 'hq-muster');
    assert.equal(state().territories.find(t => t.id === blueHq.id).units, blueHq.units + 3);
    assert.equal(state().supply.drops.length, 0);
    act('acknowledgePracticeNotice');
    advanceUntil(() => lesson().action === 'roll-defense');
    assert.ok(blueUnits() > beforeReinforcing);
    assert.equal(state().territories.find(t => t.id === 2).units, 3);
    act('rollPracticeDefense');
    assert.equal(state().lastCombatResult.attacker, 1);
    assert.equal(state().lastCombatResult.defender, 2);
    assert.equal(state().lastCombatResult.attLoss, 1);
    assert.equal(state().lastCombatResult.defLoss, 0);
    assert.equal(state().territories.find(t => t.id === campId).units, 4);
    assert.equal(lesson().action, 'acknowledge');
    advance(10000);
    assert.equal(state().roundStats.battles, 1);
    act('acknowledgePracticeNotice');
    advanceUntil(() => state().roundStats.battles === 2);
    assert.equal(state().territories.find(t => t.id === 2).units, 1);
    assert.equal(state().territories.find(t => t.id === campId).units, 4);
    act('acknowledgePracticeNotice');
    advanceUntil(() => state().turnSubPhase === 'SPOILS');
    assert.equal(state().reinforcementsAvailable, 2);
    advance(10000);
    assert.equal(state().reinforcementsAvailable, 2);
    act('acknowledgePracticeNotice');
    advanceUntil(() => state().currentPlayer === 2);
    assert.equal(state().reinforcementBreakdown.total, state().reinforcementsAvailable);
    assert.equal(state().territories.find(t => t.id === 2).units, 3);
    assert.equal(lesson().step, 3);
    const depotSite = redPicks[1];
    assert.equal(lesson().action, "practice-upgrade");
    assert.equal(lesson().highlight, depotSite);
    assert.equal(lesson().target, undefined);
    assert.equal(state().territories.find(t => t.id === depotSite).units, 4);
    act('buildTerritoryUpgrade', depotSite, 'depot');
    assert.equal(state().territories.find(t => t.id === depotSite).units, 1);
    assert.equal(state().territories.find(t => t.id === depotSite).upgrade, 'depot');
    assert.equal(state().reinforcementForecast.depotBonus, 1);
    assert.equal(lesson().target, campId);
    while (state().turnSubPhase === 'REINFORCE') follow();
    assert.equal(lesson().step, 4);
    follow();
    follow();
    assert.equal(state().lastCombatResult.conquest, false);
    assert.equal(state().lastCombatResult.attLoss, 1);
    assert.equal(state().lastCombatResult.defLoss, 1);
    follow();
    follow();
    assert.equal(lesson().step, 5);
    assert.equal(state().territories.find(t => t.id === 2).owner, 2);
    assert.equal(state().lastCombatResult.conquest, true);
    assert.equal(state().roundStats.conquests, 1);
    const split = state().pendingTransfer;
    act('confirmTransfer', keepGarrison ? split.minAdvance : split.maxAdvance);
    assert.equal(lesson().action, 'call-drop');
    assert.equal(state().supply.drops.length, 0);
    act('useHQAbility');
    assert.equal(state().supply.drops.length, 1);
    assert.equal(lesson().title, 'Your HQ airdrop landed');
    act('acknowledgePracticeNotice');
    assert.equal(state().supply.drops.length, 1);
    const hqDrop = state().supply.drops.find(drop => drop.commander === state().humanPlayerId);
    assert.equal(hqDrop.dueRound, 2);
    assert.ok(state().territories.find(t => t.id === lesson().target).units > 1);
    follow();
    follow();
    assert.equal(state().pendingTransfer.kind, 'fortify');
    act('confirmTransfer', 1);
    assert.equal(lesson().step, 8);
    const postUnits = state().territories.find(t => t.id === 2).units;
    follow();
    assert.equal(state().territories.find(t => t.id === 2).units, postUnits + 1);
    const depotUnits = state().territories.find(t => t.id === depotSite).units;
    follow();
    assert.equal(lesson().step, 9);
    assert.equal(state().territories.find(t => t.id === 2).units, postUnits + 2);
    assert.equal(state().commandScore[2], 1);
    assert.equal(state().territories.find(t => t.id === depotSite).units, depotUnits + 1);
    assert.equal(state().supply.round, 2);
    const hqUnits = state().territories.find(t => t.id === hqDrop.territoryId).units;
    act('advancePracticeRound');
    assert.equal(state().territories.find(t => t.id === hqDrop.territoryId).units, hqUnits + 10 + Number(hqDrop.territoryId === depotSite));
    assert.equal(lesson().action, 'hold-post');
    for (const points of [3, 4, 5]) {
      act('advancePracticeRound');
      assert.equal(state().commandScore[2], points);
      assert.equal(state().supply.drops.length, 0);
    }
    assert.equal(state().winnerId, 2);
    const totals = state().finalStats;
    assert.ok(totals[2].captures > 0);
    assert.ok(totals[2].attacks >= totals[2].captures);
    assert.ok(totals[1].losses > 0);
    assert.ok(totals[2].turns > 0);
    const elapsed = state().elapsedTime;
    assert.equal(state().gamePhase, 'GAME_OVER');
    assert.equal(lesson().step, 10);
    advance(60000);
    assert.equal(state().elapsedTime, elapsed);
    assert.equal(lesson().step, 10);
  }
});

test('equipped Muster supplies the HQ once per cooldown even with airdrops disabled', () => {
  const initialMapData = line(4, id => ({ owner: id < 2 ? 1 : 2, units: id === 0 ? 40 : 2, isHeadquarters: id === 0 }));
  reset({ initialMapData, demoStartInCombat: true, hqAbility: 'hq-muster' }, { autoplay: true });
  act('useHQAbility');
  assert.equal(state().territories[0].units, 43);
  assert.equal(state().supply.drops.length, 0);
  assert.equal(state().supply.hqReady[1], 6);
  act('useHQAbility');
  assert.equal(state().territories[0].units, 43);
});

test('race buildings respect terrain, owner, supply and capture windows', () => {
  const signatures = Object.entries(TERRITORY_UPGRADES).filter(([, item]) => item.race);
  assert.equal(new Set(signatures.map(([, item]) => item.race)).size, 14);
  for (const [kind, item] of signatures) {
    for (const terrain of Object.keys(TERRAIN)) {
      const choices = territoryBuilds(terrain, item.race);
      assert.ok(choices.length <= 9);
      assert.equal(choices.includes(kind), item.terrains.includes(terrain));
      const tile = { terrain, units: 14, newFront: true };
      assert.ok(upgradeBlock(tile, kind, false, [], 'other'));
      assert.equal(!upgradeBlock(tile, kind, false, [], item.race), item.terrains.includes(terrain));
    }
  }
  const grove = { id: 1, owner: 1, terrain: 'forest', upgrade: 'grove' };
  const marsh = { id: 2, owner: 1, terrain: 'marsh' };
  assert.equal(buildingSupply(grove, [grove, marsh], { 1: [2] }), 4);
  assert.equal(buildingSupply(grove, [grove, { ...marsh, owner: 2 }], { 1: [2] }), 0);
  assert.ok(upgradeBlock({ terrain: 'bridge', units: 6 }, 'beachDepot', false, [], 'vanguard'));
});

test('a Relay Camp adds one friendly fortification step without stacking', () => {
  const board = line(8, id => ({ owner: id < 7 ? 1 : 2, units: id === 0 ? 10 : 1,
    terrain: 'plains', upgrade: [1, 3].includes(id) ? 'relay' : undefined }));
  reset({ initialMapData: board, demoRaces: ['nomad'], demoStartInCombat: true }, { autoplay: true });
  act('handleTerritoryClick', 0);
  assert.ok(state().transferIds.includes(5));
  assert.ok(!state().transferIds.includes(6));
});

test('Bastion absorbs a single loss while ready', () => {
  for (const militiaReady of [true, false]) {
    const rolls = [.99, 0];
    const result = resolveCombatRoll({ source: { units: 2 }, target: { units: 1, upgrade: 'bastion', militiaReady },
      random: () => rolls.shift() });
    assert.equal(result.defLoss, militiaReady ? 0 : 1);
  }
});

test('campaign gates sequential victories independently of replays and skirmishes', async () => {
  const { STAGES, canLaunch, afterVictory } = await import('../src/maps/campaign.js');
  let count = 0;
  assert.ok(canLaunch(undefined, 0));
  for (const stage of STAGES) {
    assert.ok(canLaunch(count, stage.index));
    assert.ok(!canLaunch(count, stage.index + 1));
    assert.equal(afterVictory(count, undefined), count);
    assert.equal(afterVictory(count, stage.index + 1), count);
    count = afterVictory(count, stage.index);
    assert.equal(count, stage.index + 1);
    assert.equal(afterVictory(count, stage.index), count);
    assert.ok(canLaunch(count, 0));
  }
  assert.ok(!canLaunch(count, STAGES.length));
});

test('campaign stages generate playable maps from two to six commanders', async () => {
  const { STAGES } = await import('../src/maps/campaign.js');
  const result = await build({ entryPoints: ['src/maps/campaignMatch.js'], bundle: true,
    platform: 'node', write: false, format: 'esm' });
  const { campaignMatch } = await import('data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].text).toString('base64'));
  const previous = Math.random;
  Math.random = seededRandom(123);
  try {
    assert.deepEqual([...new Set(STAGES.map(s => s.bots))], [1,2,3,4,5]);
    for (const stage of STAGES) {
      const match = campaignMatch(stage, 'human');
      const { territories } = match.initialMapData;
      assert.ok(territories.length > stage.bots, stage.name);
      assert.equal(territories.filter(t => t.isCommandPost).length, match.commandPosts ? 3 : 0);
      reset(match);
      assert.equal(Object.keys(state().playerProfiles).length, stage.bots + 1);
      const first = state().territories[0].id;
      act('handleTerritoryClick', first);
      advance(3000);
      assert.ok(state().territories.some(t => t.owner > 1), stage.name);
    }
  } finally { Math.random = previous; }
});

test('elite campaign bots prioritize capture points and avoid exposing headquarters', async () => {
  const { campaignStrategy } = await import('../src/utils/campaignStrategy.js');
  const home = { id: 0, owner: 2, units: 6, isHeadquarters: true };
  const point = { id: 1, owner: 1, units: 2, isCommandPost: true };
  const easy = { id: 2, owner: 1, units: 1 };
  const threat = { id: 3, owner: 1, units: 6 };
  const board = { territories: [home, point, easy, threat], adjacencyMap: { 0: [1,2,3] }, commandScore: { 1: 4 } };
  const elite = campaignStrategy(board, 2, 9);
  assert.ok(elite.claim(1) > elite.claim(2));
  assert.ok(elite.attack(home, point) > elite.attack(home, easy));
  assert.ok(elite.attack(home, easy) < 0);
  assert.ok(campaignStrategy(board, 2, 1).attack(home, easy) > 0);
});

test('every campaign hex is a unique level touching the previous level', async () => {
  const { STAGES, savedProgress } = await import('../src/maps/campaign.js');
  assert.equal(STAGES.length, 399);
  assert.equal(new Set(STAGES.map(s => [s.x, s.y].join(','))).size, 399);
  for (const stage of STAGES.slice(1)) {
    const previous = STAGES[stage.index - 1];
    const distance = Math.hypot(previous.x - stage.x, previous.y - stage.y);
    assert.ok(distance > 39 && distance <= 40, 'Level ' + (stage.index + 1));
    assert.ok(stage.bots >= previous.bots);
  }
  for (let count = 0; count <= 10; count++) {
    assert.equal(savedProgress({ campaignCleared: count }), STAGES.filter(s => s.chapter < count).length);
  }
  assert.equal(savedProgress({ campaignCleared: 1, campaignHexes: 38 }), 38);
});

test('HQ deliveries target friendly holdings only and respect cooldowns', () => {
  for (const [hqAbility, expected] of [['hq-network',[41,2,3,2]],['hq-relief',[40,1,4,2]],['hq-reserve',[42,1,2,2]]]) {
    const initialMapData = line(4, id => ({ owner: id < 3 ? 1 : 2, units: [40,1,2,2][id], isHeadquarters: id === 0 }));
    reset({ initialMapData, demoStartInCombat: true, hqAbility }, { autoplay: true });
    act('useHQAbility');
    act('useHQAbility');
    assert.deepEqual(state().territories.map(t => t.units),expected);
    assert.equal(state().supply.hqReady[1],6);
  }
});
