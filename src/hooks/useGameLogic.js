import { campaignStrategy } from '../utils/campaignStrategy';
import { useState, useEffect, useRef } from 'react';
import { generateMap } from '../utils/mapGenerator';
import { RACES } from '../constants/races';
import { territoryAdjacency } from '../utils/mapRoutes';
import { TERRAIN } from '../utils/terrain';
import { buildingSupply, nextTerritoryBuilds, connectedDepots, TERRITORY_UPGRADES, upgradeBlock } from '../utils/territoryUpgrades';
import { mountainAttackMinimum, resolveCombatRoll } from '../utils/combatDice';
import {
  readSetupRules,
  canClaimTerritory,
  chooseHeadquarters,
  dealTerritories,
  getClaimOptions,
  isSetupClaimable,
  resolveOpeningPicks
} from '../utils/openingSetup';
import { roundSpoils } from '../utils/roundSpoils';
import { PRACTICE_RACE_IDS, practiceClaimTargets, practiceRivalTarget } from '../maps/training';
import { getHQAbility, HQ_AIRDROP, HQ_MUSTER, HQ_ABILITY_COOLDOWN } from '../utils/hqAbilities';
import { createDrop, newSupplyState, resolveSupplyDrops, supplyTargets } from '../utils/supplyDrops';
import {
  COMMAND_POST_GOAL,
  advanceLimits,
  chooseAdvance,
  isExposed,
  placeCommandPosts,
  territoriesAfterAdvance
} from '../utils/commandPosts';

export { defendingDiceCount } from '../utils/combatDice';

const PHASES = {
  SETUP_SELECTION: 'SETUP_SELECTION',
  SETUP_HQ: 'SETUP_HQ',
  SETUP_DISTRIBUTION: 'SETUP_DISTRIBUTION',
  GAME_LOOP: 'GAME_LOOP',
  GAME_OVER: 'GAME_OVER'
};

const SUB_PHASES = {
  REINFORCE: 'REINFORCE',
  ATTACK: 'ATTACK',
  FORTIFY: 'FORTIFY',
  SPOILS: 'SPOILS'
};

const INITIAL_ARMIES = 15;
const BASE_REINFORCEMENT = 3;

const startingArmiesFor = (race) => race?.startingArmies ?? INITIAL_ARMIES;

const raceIdOf = (profiles, playerId) => profiles?.[playerId]?.race?.id || null;

const friendlyWithin = (sourceId, owner, steps, territories, adjacency) => {
  const owned = new Set(territories.filter(t => t.owner === owner).map(t => t.id));
  const distance = { [sourceId]: 0 };
  const queue = [sourceId];
  const found = [];
  while (queue.length > 0) {
    const current = queue.shift();
    if (distance[current] >= steps) continue;
    for (const nextId of (adjacency[current] || [])) {
      if (!owned.has(nextId) || distance[nextId] !== undefined) continue;
      distance[nextId] = distance[current] + 1;
      found.push(nextId);
      queue.push(nextId);
    }
  }
  return found;
};

const fortifyTargets = (source, raceId, territories, adjacency) => {
  const targets = friendlyWithin(source.id, source.owner, raceId === 'nomad' ? 3 : 1, territories, adjacency);
  if (raceId !== 'nomad') return targets;
  const destinations = new Set(targets);
  const extendRoute = (land, limit) => {
    const reachable = friendlyWithin(source.id, source.owner, limit, land, adjacency);
    for (const id of reachable) destinations.add(id);
    const camps = land.filter(t => t.owner === source.owner && t.upgrade === 'relay');
    for (const camp of camps) {
      if (camp.id !== source.id && !reachable.includes(camp.id)) continue;
      const distance = camp.id === source.id ? 0 : Array.from({ length: limit }, (_, i) => i + 1)
        .find(steps => friendlyWithin(source.id, source.owner, steps, land, adjacency).includes(camp.id));
      for (const id of friendlyWithin(camp.id, source.owner, limit + 1 - distance, land, adjacency)) {
        destinations.add(id);
      }
    }
  };
  extendRoute(territories, 3);
  if (source.terrain === 'plains') extendRoute(territories.filter(t => t.terrain === 'plains'), 4);
  destinations.delete(source.id);
  return [...destinations];
};

function recordMycelianConquest(raceState, player, terrain) {
  const progress = terrain === 'forest' ? 2 : 1;
  raceState.mycelianConquests[player] = (raceState.mycelianConquests[player] || 0) + progress;
  if (raceState.mycelianConquests[player] < 3 || raceState.mycelianBonusUsed[player]) return 0;
  raceState.mycelianBonusUsed[player] = true;
  return 1;
}

function getBotFront(state, player) {
  const byId = new Map(state.territories.map(territory => [territory.id, territory]));
  return state.territories.filter(territory => territory.owner === player).map(territory => {
    const enemies = (state.adjacencyMap[territory.id] || [])
      .map(id => byId.get(id)).filter(neighbor => neighbor && neighbor.owner !== player);
    const pressure = Math.max(0, ...enemies.map(enemy => enemy.units - territory.units));
    return { territory, exposed: enemies.length > 0, pressure };
  });
}

function deliverySites(state, player, type) {
  const holdings = getBotFront(state, player).sort((a,b) => a.territory.units - b.territory.units);
  if (!holdings.length) return [];
  if (type === 'pilot' || type === 'hq-network') return holdings.slice(0,3).map(entry => entry.territory.id);
  if (type === 'veteran' || type === 'hq-relief') return [(holdings.find(entry => entry.exposed) || holdings[0]).territory.id];
  const hq = holdings.find(entry => entry.territory.isHeadquarters);
  return [(type !== 'hq-reserve' && hq || holdings.at(-1)).territory.id];
}

const freshRaceState = () => ({
  attackedSinceLastReinforce: {},
  hasActedBefore: {},
  specterRecovered: {},
  mycelianConquests: {},
  mycelianBonusUsed: {},
  beachheadUsed: {},
  foresightUsed: {}
});

const getConnectedTerritoryTotals = (player, allTerritories, adjacencyMap) => {
  const owned = new Map(allTerritories.filter(t => t.owner === player).map(t => [t.id, t]));
  const visited = new Set();
  let largest = 0;
  let bestSupply = 0;
  let outposts = 0;

  for (const tId of owned.keys()) {
    if (visited.has(tId)) continue;

    let currentGroupSize = 0;
    let supply = 0;
    const stack = [tId];
    visited.add(tId);

    while (stack.length > 0) {
      const current = stack.pop();
      currentGroupSize++;
      const territory = owned.get(current);
      supply += (TERRAIN[territory.terrain]?.supply ?? 1) + buildingSupply(territory, allTerritories, adjacencyMap);
      const neighbors = adjacencyMap[current] || [];
      for (const neighborId of neighbors) {
        if (owned.has(neighborId) && !visited.has(neighborId)) {
          visited.add(neighborId);
          stack.push(neighborId);
        }
      }
    }
    largest = Math.max(largest, currentGroupSize);
    bestSupply = Math.max(bestSupply, supply);
    if (currentGroupSize >= 2) outposts++;
  }
  return { largest, bestSupply, outposts };
};

const getTurnDuration = (phase, subPhase) => {
  if (phase === PHASES.GAME_LOOP && subPhase === SUB_PHASES.ATTACK) return 30;
  if (phase === PHASES.GAME_LOOP && subPhase === SUB_PHASES.FORTIFY) return 15;
  return 15;
};

function reinforcementTotals(player, state, raceState) {
  const { largest, bestSupply, outposts } = getConnectedTerritoryTotals(player, state.territories, state.adjacencyMap);
  const raceId = state.playerProfiles[player]?.race.id;
  const territoryBonus = Math.floor(bestSupply / 3);
  const ancientBonus = raceId === 'ancient' && largest >= 6 ? 1 : 0;
  const divinityBonus = raceId === 'celestial' && raceState.hasActedBefore[player]
    && !raceState.attackedSinceLastReinforce[player] ? 2 : 0;
  const outpostBonus = raceId === 'steward' && outposts >= 2 ? 1 : 0;
  return {
    base: BASE_REINFORCEMENT, territoryBonus, bestSupply, ancientBonus, divinityBonus, outpostBonus,
    depotBonus: connectedDepots(player, state.territories, state.adjacencyMap).reduce((sum, id) => (
      sum + TERRITORY_UPGRADES[state.territories.find(t => t.id === id).upgrade].income
    ), 0),
    total: BASE_REINFORCEMENT + territoryBonus + ancientBonus + divinityBonus + outpostBonus
  };
}

const getNextPlayer = (current, playerIds) => {
  const idx = playerIds.indexOf(current);
  if (idx === -1 || idx === playerIds.length - 1) return playerIds[0];
  return playerIds[idx + 1];
};

// A turn cannot pass while this player still has a legal piece to put down.
const playerMustPlace = (s) => {
  const player = s.currentPlayer;
  if (!s.territories || s.territories.length === 0) return false;

  if (s.gamePhase === PHASES.SETUP_SELECTION) {
    return canClaimTerritory(s, player);
  }

  if (s.gamePhase === PHASES.SETUP_DISTRIBUTION) {
    const reserves = s.playerArmies?.[player] || 0;
    if (reserves <= 0) return false;
    return s.territories.some(t => t.owner === player);
  }

  if (s.gamePhase === PHASES.GAME_LOOP && (s.turnSubPhase === SUB_PHASES.REINFORCE || s.turnSubPhase === SUB_PHASES.SPOILS)) {
    if ((s.reinforcementsAvailable || 0) <= 0) return false;
    return s.territories.some(t => t.owner === player);
  }

  return false;
};

const playerHasAttack = (s, player) => (s.territories || []).some(source => (
  source.owner === player && source.units > 1 &&
  (s.adjacencyMap?.[source.id] || []).some(id => {
    const target = s.territories.find(territory => territory.id === id);
    return target && target.owner !== player;
  })
));

export const useGameLogic = (config, { autoplay = false, suspendAutoplay = false } = {}) => {
  const mapSize = config?.mapSize || 4;
  const botCount = config?.botCount || 1;
  const humanPlayerId = config?.training ? 2 : 1;
  const playerIds = Array.from({ length: botCount + 1 }, (_, index) => index + 1);

  const [territories, setTerritories] = useState([]);
  const [visualHexes, setVisualHexes] = useState([]);
  const [adjacencyMap, setAdjacencyMap] = useState({});
  const [playerProfiles, setPlayerProfiles] = useState({});
  const [currentPlayer, setCurrentPlayer] = useState(humanPlayerId);
  const builtThisTurn = useRef(false);
  const [trainingNotice, setTrainingNotice] = useState(null);
  const [trainingOpeningCamp] = useState(() => config?.training ? (Math.random() < .5 ? 0 : 4) : null);
  const [gamePhase, setGamePhase] = useState(PHASES.SETUP_SELECTION);
  const [turnSubPhase, setTurnSubPhase] = useState(SUB_PHASES.REINFORCE);
  const [selectedTerritoryId, setSelectedTerritoryId] = useState(null);
  const [combatLog, setCombatLog] = useState([]);
  const [playerArmies, setPlayerArmies] = useState(() => {
    const armies = {};
    playerIds.forEach(id => { armies[id] = INITIAL_ARMIES; });
    return armies;
  });
  const [reinforcementsAvailable, setReinforcementsAvailable] = useState(0);
  const [reinforcementBreakdown, setReinforcementBreakdown] = useState(null);
  const [lastCombatResult, setLastCombatResult] = useState(null);
  const [gameStartTime, setGameStartTime] = useState(() => Date.now());
  const [turnStartTime, setTurnStartTime] = useState(() => Date.now());
  const [elapsedTime, setElapsedTime] = useState(0);
  const [timeLeft, setTimeLeft] = useState(null);
  const [lostHeadquarters, setLostHeadquarters] = useState({});
  const [paused, setPaused] = useState(false);
  const pausedAt = useRef(null);

  const latestRef = useRef({});
  const runAIRef = useRef(() => {});
  const timeoutRef = useRef(() => {});
  const expiredTurnRef = useRef(null);
  const matchTotals = useRef({});
  const [finalStats, setFinalStats] = useState(null);
  const combatRollRef = useRef(0);
  const losingStreakRef = useRef(null);
  const raceStateRef = useRef(freshRaceState());
  const roundRef = useRef({ battles: 0, conquests: 0 });
  const [roundStats, setRoundStats] = useState({ battles: 0, conquests: 0 });
  const [setupRules, setSetupRules] = useState(() => readSetupRules(config));
  const [openingPhase, setOpeningPhase] = useState(() => {
    const rules = readSetupRules(config);
    if (rules.claimMode === 'random') return 'done';
    return rules.hiddenOpening ? 'hidden' : 'open';
  });
  const [pendingPicks, setPendingPicks] = useState({});
  const [commandScore, setCommandScore] = useState({});
  const [winnerId, setWinnerId] = useState(null);
  const [pendingTransfer, setPendingTransfer] = useState(null);
  const [supply, setSupply] = useState(newSupplyState);
  const supplyRef = useRef(supply);
  const updateSupply = (next) => {
    supplyRef.current = next;
    setSupply(next);
  };

  latestRef.current = {
    territories,
    visualHexes,
    adjacencyMap,
    playerProfiles,
    currentPlayer,
    gamePhase,
    turnSubPhase,
    selectedTerritoryId,
    playerArmies,
    reinforcementsAvailable,
    humanPlayerId,
    playerIds,
    turnStartTime,
    setupRules,
    openingPhase,
    pendingPicks,
    commandScore,
    winnerId,
    pendingTransfer,
    trainingNotice
  };

  const commit = (partial) => {
    latestRef.current = { ...latestRef.current, ...partial };
  };

  const updateTrainingNotice = (notice) => {
    setTrainingNotice(notice);
    commit({ trainingNotice: notice });
  };

  const pushLog = (msg) => {
    setCombatLog(prev => [{ msg, id: Date.now() + Math.random() }, ...prev].slice(0, 50));
  };

  const pause = () => {
    if (pausedAt.current !== null) return;
    pausedAt.current = Date.now();
    setPaused(true);
  };

  const resume = () => {
    if (pausedAt.current === null) return;
    const delay = Date.now() - pausedAt.current;
    pausedAt.current = null;
    setTurnStartTime(start => start + delay);
    setGameStartTime(start => start + delay);
    setPaused(false);
  };

  const labelFor = pid => autoplay
    ? latestRef.current.playerProfiles[pid]?.race.name || 'Commander'
    : pid === humanPlayerId ? 'You' : playerProfiles[pid]?.name || `Bot ${pid - 1}`;

  useEffect(() => {
    let data;
    if (config?.initialMapData) {
      data = config.initialMapData;
    } else {
      data = generateMap(mapSize, config?.mapShape || 'IRREGULAR');
    }

    const rules = readSetupRules(config);
    if (rules.commandPosts) data = placeCommandPosts(data);
    const adjacency = territoryAdjacency(data.territories, data.visualHexes, data.routes);
    let nextTerritories = data.territories.map(t => ({ ...t, owner: 0, units: 0, isHeadquarters: false }));
    let phase = PHASES.SETUP_SELECTION;
    let opening = rules.hiddenOpening ? 'hidden' : 'open';
    const training = Boolean(config?.training);
    const startInCombat = autoplay && config?.demoStartInCombat;
    const startSubPhase = startInCombat ? SUB_PHASES.ATTACK : SUB_PHASES.REINFORCE;
    if (training) {
      nextTerritories = data.territories;
    } else if (startInCombat) {
      nextTerritories = data.territories;
      phase = PHASES.GAME_LOOP;
      opening = 'done';
    } else if (rules.claimMode === 'random') {
      nextTerritories = dealTerritories(nextTerritories, playerIds);
      phase = rules.headquarters ? PHASES.SETUP_HQ : PHASES.SETUP_DISTRIBUTION;
      opening = 'done';
    }
    setTerritories(nextTerritories);
    setVisualHexes(data.visualHexes);
    setAdjacencyMap(adjacency);
    setSetupRules(rules);
    setOpeningPhase(opening);
    setPendingPicks({});
    setLostHeadquarters({});
    setCommandScore({});
    updateSupply(newSupplyState());
    setWinnerId(null);
    setPendingTransfer(null);

    const profiles = {};
    playerIds.forEach(pid => {
      let race;
      if (autoplay && config?.demoRaces?.[pid - 1]) {
        race = RACES.find(r => r.id === config.demoRaces[pid - 1]) || RACES[0];
      } else if (pid === humanPlayerId) {
        race = RACES.find(r => r.id === (config?.playerRace || 'human')) || RACES[0];
      } else {
        const availableRaces = RACES.filter(r => !r.isLocked && !r.baseRace);
        race = training ? RACES.find(r => r.id === 'cyborg') : availableRaces[Math.floor(Math.random() * availableRaces.length)];
      }
      if (race.baseRace) race = { ...race, portraitId: race.id, id: race.baseRace };
      profiles[pid] = {
        id: pid,
        isBot: autoplay || pid !== humanPlayerId,
        hqAbility: pid === humanPlayerId ? getHQAbility(config?.hqAbility).id
          : training ? HQ_MUSTER : HQ_AIRDROP,
        race,
        name: pid === humanPlayerId ? (config?.commanderName || 'Commander') : `Bot ${pid < humanPlayerId ? pid : pid - 1}`,
        selectedSkins: pid === humanPlayerId ? {
          ...(config?.selectedSkins || {}),
          shape: config?.emblemShape || 'shape-circle'
        } : null
      };
    });
    setPlayerProfiles(profiles);

    const armies = {};
    playerIds.forEach(id => { armies[id] = training ? (id === humanPlayerId ? 3 : 0) : startInCombat ? 0 : startingArmiesFor(profiles[id].race); });
    setPlayerArmies(armies);
    setCurrentPlayer(humanPlayerId);
    setGamePhase(phase);
    setTrainingNotice(null);
    setTurnSubPhase(startSubPhase);
    setReinforcementsAvailable(0);
    setReinforcementBreakdown(null);
    setSelectedTerritoryId(null);
    setCombatLog([]);
    setLastCombatResult(null);
    const now = Date.now();
    setGameStartTime(now);
    setTurnStartTime(now);
    expiredTurnRef.current = null;
    matchTotals.current = Object.fromEntries(playerIds.map(id => [id, {
      attacks: 0, captures: 0, losses: 0, turns: 0
    }]));
    setFinalStats(null);
    setElapsedTime(0);
    combatRollRef.current = 0;
    losingStreakRef.current = null;
    raceStateRef.current = freshRaceState();
    commit({
      territories: nextTerritories,
      visualHexes: data.visualHexes,
      adjacencyMap: adjacency,
      playerProfiles: profiles,
      playerArmies: armies,
      currentPlayer: humanPlayerId,
      gamePhase: phase,
      turnSubPhase: startSubPhase,
      reinforcementsAvailable: 0,
      selectedTerritoryId: null,
      turnStartTime: now,
      setupRules: rules,
      openingPhase: opening,
      pendingPicks: {},
      commandScore: {},
      winnerId: null,
      pendingTransfer: null,
      trainingNotice: null
    });
    if (!startInCombat && rules.claimMode === 'random') pushLog('Territories dealt at random.');
  }, [config?.initialMapData, mapSize, config?.mapShape, config?.playerRace, config?.hqAbility, botCount, config?.claimMode, config?.expansion, config?.hiddenOpening, config?.headquarters, config?.commandPosts, config?.supplyDrops, config?.demoRaces, config?.demoStartInCombat, config?.training, autoplay]);

  const beginSetupTurn = (player) => {
    const now = Date.now();
    expiredTurnRef.current = null;
    setCurrentPlayer(player);
    setTurnStartTime(now);
    setSelectedTerritoryId(null);
    commit({ currentPlayer: player, turnStartTime: now, selectedTerritoryId: null });
  };

  const endMatch = (winner, message) => {
    setElapsedTime(Math.max(0, Math.floor((Date.now() - gameStartTime) / 1000)));
    setTimeLeft(null);
    setFinalStats(matchTotals.current);
    setGamePhase(PHASES.GAME_OVER);
    setWinnerId(winner ?? null);
    setPendingTransfer(null);
    setSelectedTerritoryId(null);
    setReinforcementsAvailable(0);
    setReinforcementBreakdown(null);
    commit({
      gamePhase: PHASES.GAME_OVER,
      winnerId: winner ?? null,
      selectedTerritoryId: null,
      reinforcementsAvailable: 0,
      pendingTransfer: null
    });
    pushLog(message);
  };

  const beginGameTurn = (startPlayer) => {
    const s = latestRef.current;
    const alive = s.playerIds.filter(pid => s.territories.some(t => t.owner === pid));
    if (alive.length <= 1) {
      const winner = alive[0];
      endMatch(winner, winner == null ? 'Match ended in a draw.' : `${labelFor(winner)} won the match.`);
      return;
    }

    let player = startPlayer;
    let guard = 0;
    while (!s.territories.some(t => t.owner === player) && guard < s.playerIds.length) {
      player = getNextPlayer(player, s.playerIds);
      guard++;
    }

    losingStreakRef.current = null;
    const rs = raceStateRef.current;
    matchTotals.current[player].turns++;
    const breakdown = reinforcementTotals(player, s, rs);
    const { total: totalReinforcements, ancientBonus, divinityBonus, outpostBonus } = breakdown;
    roundRef.current = { battles: 0, conquests: 0 };
    setRoundStats(roundRef.current);
    const firstTurn = !rs.hasActedBefore[player];
    rs.hasActedBefore[player] = true;
    rs.attackedSinceLastReinforce[player] = false;
    rs.specterRecovered[player] = false;
    rs.mycelianConquests[player] = 0;
    rs.mycelianBonusUsed[player] = false;
    rs.foresightUsed[player] = false;
    if (s.setupRules.commandPosts) {
      const held = s.territories.filter(t => t.isCommandPost && t.owner === player).length;
      const score = (s.commandScore?.[player] || 0) + held;
      const nextScore = { ...s.commandScore, [player]: score };
      setCommandScore(nextScore);
      commit({ commandScore: nextScore });
      if (held > 0) {
        pushLog(`${labelFor(player)} holds ${held} capture ${held === 1 ? 'point' : 'points'}. Score ${score}.`);
      }
      if (score >= COMMAND_POST_GOAL) {
        endMatch(player, `${labelFor(player)} reached ${COMMAND_POST_GOAL} points.`);
        return;
      }
    }
    const bonusNote = [
      ancientBonus ? 'Dominion +1' : null,
      divinityBonus ? 'Divinity +2' : null,
      outpostBonus ? 'Outpost Network +1' : null
    ].filter(Boolean).join(', ');
    const now = Date.now();

    builtThisTurn.current = false;
    const depots = new Set(connectedDepots(player, s.territories, s.adjacencyMap));
    const variant = s.playerProfiles[player].race.portraitId;
    const sites = firstTurn && variant ? deliverySites(s, player, variant) : [];
    const practiceDepotSite = config?.training && player === s.humanPlayerId && firstTurn
      ? s.territories.find(t => t.owner === player && t.terrain === 'forest') : null;
    const nextTerritories = s.territories.map(t => {
      if (sites.includes(t.id)) t = { ...t, units: t.units + (variant === 'pilot' ? 1 : variant === 'veteran' ? 2 : 3) };
      if (t.id === practiceDepotSite?.id) return { ...t, units: Math.max(t.units, 4) };
      if (t.owner !== player) return t;
      if (t.justCaptured || t.newFront) t = { ...t, newFront: !!t.justCaptured, justCaptured: false };
      if (!t.upgrade) return t;
      if (t.upgrade === 'bastion') return { ...t, militiaReady: true };
      const upgrade = TERRITORY_UPGRADES[t.upgrade];
      if (depots.has(t.id)) return { ...t, units: t.units + upgrade.income, firstDelivery: false };
      if (upgrade?.reroll) return { ...t, watchtowerReady: true, guardActivated: true };
      if (upgrade?.attack) return { ...t, upgradeAttack: upgrade.attack };
      return t;
    });
    setTerritories(nextTerritories);
    commit({ territories: nextTerritories });
    setGamePhase(PHASES.GAME_LOOP);
    setReinforcementsAvailable(totalReinforcements);
    setReinforcementBreakdown(breakdown);
    if (config?.training && player !== s.humanPlayerId) updateTrainingNotice({ kind: 'blue-reinforce' });
    setTurnSubPhase(SUB_PHASES.REINFORCE);
    setCurrentPlayer(player);
    setTurnStartTime(now);
    setSelectedTerritoryId(null);
    setLastCombatResult(null);
    commit({
      gamePhase: PHASES.GAME_LOOP,
      reinforcementsAvailable: totalReinforcements,
      turnSubPhase: SUB_PHASES.REINFORCE,
      currentPlayer: player,
      turnStartTime: now,
      selectedTerritoryId: null
    });
    pushLog(`${player === s.humanPlayerId ? 'Player' : (s.playerProfiles[player]?.name || `Bot ${player - 1}`)} turn. +${totalReinforcements} Armies${bonusNote ? ` (${bonusNote})` : ''}`);
  };

  const useHQAbility = (player) => {
    const s = latestRef.current;
    const supply = supplyRef.current;
    const hq = s.territories.find(t => t.owner === player && t.isHeadquarters);
    if (!hq || pausedAt.current !== null || s.gamePhase !== PHASES.GAME_LOOP
      || s.pendingTransfer || s.trainingNotice || s.currentPlayer !== player
      || supply.round < (supply.hqReady[player] || 1)) return false;

    const ability = getHQAbility(s.playerProfiles[player]?.hqAbility);
    const nextSupply = { ...supply, hqReady: { ...supply.hqReady, [player]: supply.round + HQ_ABILITY_COOLDOWN } };
    if (ability.id !== HQ_AIRDROP) {
      const recipients = deliverySites(s, player, ability.id);
      const nextTerritories = s.territories.map(t => recipients.includes(t.id) ? { ...t, units: t.units + ability.armies } : t);
      setTerritories(nextTerritories);
      commit({ territories: nextTerritories });
      updateSupply(nextSupply);
      if (config?.training) updateTrainingNotice({ kind: 'hq-muster', id: hq.id });
      pushLog(labelFor(player) + ' used ' + ability.name + ' to add ' + (ability.armies * recipients.length) + ' armies.');
      return true;
    }

    if (!config?.supplyDrops) return false;
    const drop = createDrop(supply, s.territories, s.adjacencyMap, player, config?.training ? 2 : undefined);
    if (!drop) return false;
    updateSupply({ ...nextSupply, drops: [...supply.drops, drop] });
    if (config?.training) updateTrainingNotice({ kind: 'hq-drop', id: drop.territoryId });
    pushLog(labelFor(player) + ' called an HQ airdrop. It pays +' + drop.armies + ' at the end of round ' + drop.dueRound + '.');
    return true;
  };

  const addFieldDrop = (supply, territories, adjacency) => {
    const drop = createDrop(supply, territories, adjacency);
    if (!drop) return supply;
    pushLog('A field supply drop has landed. Hold its territory through the end of this round.');
    return { ...supply, drops: [...supply.drops, drop] };
  };

  const advanceGameTurn = (player) => {
    const s = latestRef.current;
    const order = s.playerIds;
    const currentIndex = order.indexOf(player);
    const remaining = order.slice(currentIndex + 1).some(id => s.territories.some(t => t.owner === id));
    if (!remaining) {
      const supply = supplyRef.current;
      const resolved = resolveSupplyDrops(supply, s.territories);
      if (resolved.territories !== s.territories) {
        setTerritories(resolved.territories);
        commit({ territories: resolved.territories });
      }
      for (const reward of resolved.deliveries) {
        pushLog(labelFor(reward.owner) + ' secured +' + reward.armies + ' armies at ' + reward.name + '.');
      }
      const next = { ...supply, round: supply.round + 1, drops: resolved.drops };
      updateSupply(config?.supplyDrops && !config?.training && (next.round - 1) % 3 === 0
        ? addFieldDrop(next, resolved.territories, s.adjacencyMap)
        : next);
    }
    beginGameTurn(config?.training ? s.humanPlayerId : getNextPlayer(player, order));
  };

  const advancePracticeRound = () => {
    if (!config?.training || pausedAt.current !== null) return;
    const s = latestRef.current;
    if (s.gamePhase !== PHASES.GAME_LOOP || supplyRef.current.round < 2 || s.currentPlayer !== s.humanPlayerId) return;
    if (s.territories.some(t => t.isCommandPost && t.owner === s.humanPlayerId)) {
      advanceGameTurn(s.humanPlayerId);
    }
  };

  const beginSpoils = (spoils) => {
    const s = latestRef.current;
    const now = Date.now();
    setReinforcementsAvailable(spoils.amount);
    setReinforcementBreakdown({ kind: 'spoils', ...spoils });
    if (config?.training && s.currentPlayer !== s.humanPlayerId) updateTrainingNotice({ kind: 'blue-spoils' });
    setTurnSubPhase(SUB_PHASES.SPOILS);
    setTurnStartTime(now);
    setSelectedTerritoryId(null);
    setLastCombatResult(null);
    commit({
      reinforcementsAvailable: spoils.amount,
      turnSubPhase: SUB_PHASES.SPOILS,
      turnStartTime: now,
      selectedTerritoryId: null
    });
    const reason = spoils.consolation
      ? 'failed attack, rebuild'
      : `${spoils.captures} from captures`;
    pushLog(`${labelFor(s.currentPlayer)} earned ${spoils.amount} ${spoils.amount === 1 ? 'army' : 'armies'} (${reason}).`);
  };

  const finishFortify = () => {
    const s = latestRef.current;
    const spoils = roundSpoils(roundRef.current);
    roundRef.current = { battles: 0, conquests: 0 };
    setRoundStats(roundRef.current);
    if (spoils.amount > 0 && s.territories.some(t => t.owner === s.currentPlayer)) {
      beginSpoils(spoils);
      return;
    }
    advanceGameTurn(s.currentPlayer);
  };

  const endTurn = () => {
    const s = latestRef.current;
    if (s.gamePhase === PHASES.GAME_LOOP && s.turnSubPhase === SUB_PHASES.FORTIFY) finishFortify();
  };

  const beginDistributionTurn = (startPlayer) => {
    const s = latestRef.current;
    let next = startPlayer;
    let loops = 0;
    while (loops < s.playerIds.length) {
      const reserves = s.playerArmies[next] || 0;
      const ownsLand = s.territories.some(t => t.owner === next);
      if (reserves > 0 && ownsLand) {
        beginSetupTurn(next);
        return;
      }
      next = getNextPlayer(next, s.playerIds);
      loops++;
    }
    setGamePhase(PHASES.GAME_LOOP);
    commit({ gamePhase: PHASES.GAME_LOOP });
    if (config?.supplyDrops && !config?.training) updateSupply(addFieldDrop(supplyRef.current, s.territories, s.adjacencyMap));
    beginGameTurn(s.playerIds[0]);
  };

  const endSelection = (startPlayer, nextTerritories) => {
    const s = latestRef.current;
    const chooseHQ = s.setupRules.headquarters && nextTerritories.some(t => t.owner === s.humanPlayerId);
    const gamePhase = chooseHQ ? PHASES.SETUP_HQ : PHASES.SETUP_DISTRIBUTION;
    setOpeningPhase('done');
    setGamePhase(gamePhase);
    commit({
      territories: nextTerritories,
      openingPhase: 'done',
      gamePhase
    });
    pushLog('All territories claimed.');
    if (chooseHQ) beginSetupTurn(s.humanPlayerId);
    else beginDistributionTurn(startPlayer);
  };

  const confirmHeadquarters = (useFallback = false) => {
    const s = latestRef.current;
    if (pausedAt.current !== null || s.gamePhase !== PHASES.SETUP_HQ || !s.territories.length) return;
    const selected = s.territories.find(t => t.id === s.selectedTerritoryId && t.owner === s.humanPlayerId);
    if (!selected && !useFallback) return;

    const headquartersIds = new Set(s.playerIds.map(player => (
      player === s.humanPlayerId && selected
        ? selected.id
        : chooseHeadquarters(s.territories, s.adjacencyMap, player)
    )));
    const nextTerritories = s.territories.map(t => ({ ...t, isHeadquarters: headquartersIds.has(t.id) }));
    setTerritories(nextTerritories);
    setGamePhase(PHASES.SETUP_DISTRIBUTION);
    commit({ territories: nextTerritories, gamePhase: PHASES.SETUP_DISTRIBUTION });
    pushLog('Headquarters revealed. Deploy your reserves.');
    beginDistributionTurn(s.humanPlayerId);
  };

  const advanceOpenSelection = (fromPlayer, nextTerritories) => {
    const s = latestRef.current;
    let next = getNextPlayer(fromPlayer, s.playerIds);
    for (let i = 0; i < s.playerIds.length; i++) {
      if (canClaimTerritory({ ...s, territories: nextTerritories, openingPhase: 'open' }, next)) {
        beginSetupTurn(next);
        return;
      }
      next = getNextPlayer(next, s.playerIds);
    }
    endSelection(s.playerIds[0], nextTerritories);
  };

  const finishHiddenRound = (picks) => {
    const s = latestRef.current;
    const resolved = resolveOpeningPicks(picks, s.territories, s.adjacencyMap);
    setTerritories(resolved.territories);
    setPendingPicks({});
    setOpeningPhase('open');
    commit({
      territories: resolved.territories,
      pendingPicks: {},
      openingPhase: 'open'
    });
    pushLog(resolved.contested.length > 0
      ? 'First claims revealed. Overlapping choices shifted to available land.'
      : 'First claims revealed.');
    if (!resolved.territories.some(isSetupClaimable)) {
      endSelection(getNextPlayer(s.currentPlayer, s.playerIds), resolved.territories);
      return;
    }
    advanceOpenSelection(s.currentPlayer, resolved.territories);
  };

  const handleSetupSelection = (tId, player) => {
    const s = latestRef.current;
    if (s.gamePhase !== PHASES.SETUP_SELECTION) return;
    if (player !== s.currentPlayer) return;

    const target = s.territories.find(t => t.id === tId);
    if (!isSetupClaimable(target)) return;
    if (config?.training) {
      const allowed = player === s.humanPlayerId
        ? practiceClaimTargets(s.territories, player)
        : [practiceRivalTarget(s.territories, trainingOpeningCamp)];
      if (!allowed.includes(tId)) return;
    }

    if (s.openingPhase === 'hidden') {
      if (s.pendingPicks[player] != null) return;
      const picks = { ...s.pendingPicks, [player]: tId };
      setPendingPicks(picks);
      commit({ pendingPicks: picks });
      const allChosen = s.playerIds.every(pid => picks[pid] != null);
      if (allChosen) finishHiddenRound(picks);
      else beginSetupTurn(getNextPlayer(player, s.playerIds));
      return;
    }

    if (!getClaimOptions(s, player).ids.includes(tId)) {
      if (player === s.humanPlayerId) pushLog('Claim a territory next to your land first.');
      return;
    }

    const nextTerritories = s.territories.map(t => (
      t.id === tId ? { ...t, owner: player, units: 1 } : t
    ));
    setTerritories(nextTerritories);
    commit({ territories: nextTerritories });

    if (config?.training) {
      pushLog(labelFor(player) + ' claimed ' + target.name + '.');
      const nextPlayer = getNextPlayer(player, s.playerIds);
      if (player !== s.humanPlayerId) updateTrainingNotice({ kind: 'blue-claim', id: tId, final: !!target.isCommandPost });
      if (!nextTerritories.some(isSetupClaimable)) endSelection(nextPlayer, nextTerritories);
      else beginSetupTurn(nextPlayer);
      return;
    }
    if (!nextTerritories.some(isSetupClaimable)) {
      endSelection(getNextPlayer(player, s.playerIds), nextTerritories);
      return;
    }
    advanceOpenSelection(player, nextTerritories);
  };

  const handleDistribution = (tId, player) => {
    const s = latestRef.current;
    if (s.gamePhase !== PHASES.SETUP_DISTRIBUTION) return;
    if (player !== s.currentPlayer) return;
    if ((s.playerArmies[player] || 0) <= 0) return;

    const target = s.territories.find(t => t.id === tId);
    if (!target || target.owner !== player) return;

    const nextTerritories = s.territories.map(t => (
      t.id === tId ? { ...t, units: t.units + 1 } : t
    ));
    const nextArmies = { ...s.playerArmies, [player]: s.playerArmies[player] - 1 };

    setTerritories(nextTerritories);
    setPlayerArmies(nextArmies);
    commit({ territories: nextTerritories, playerArmies: nextArmies });
    beginDistributionTurn(getNextPlayer(player, s.playerIds));
  };

  const placeReinforcement = (tId, player) => {
    const s = latestRef.current;
    if (s.gamePhase !== PHASES.GAME_LOOP) return;
    if (s.turnSubPhase !== SUB_PHASES.REINFORCE && s.turnSubPhase !== SUB_PHASES.SPOILS) return;
    if (player !== s.currentPlayer) return;
    if (s.reinforcementsAvailable <= 0) return;

    const target = s.territories.find(t => t.id === tId);
    if (!target || target.owner !== player) return;

    const nextTerritories = s.territories.map(t => (
      t.id === tId ? { ...t, units: t.units + 1 } : t
    ));
    const nextReinforcements = s.reinforcementsAvailable - 1;
    setTerritories(nextTerritories);
    setReinforcementsAvailable(nextReinforcements);
    commit({ territories: nextTerritories, reinforcementsAvailable: nextReinforcements });

    if (nextReinforcements === 0) {
      if (s.turnSubPhase === SUB_PHASES.SPOILS) {
        advanceGameTurn(player);
        return;
      }
      const now = Date.now();
      setTurnSubPhase(SUB_PHASES.ATTACK);
      setTurnStartTime(now);
      setSelectedTerritoryId(null);
      commit({ turnSubPhase: SUB_PHASES.ATTACK, turnStartTime: now, selectedTerritoryId: null });
    }
  };

  const settleCapture = ({
    attacker, sourceId, targetId, survivors, mycelianBonus = 0, beachhead = false,
    recoverId = null, message, combatResult = null
  }) => {
    const s = latestRef.current;
    const limits = advanceLimits(survivors);
    const source = s.territories.find(territory => territory.id === sourceId);
    const automated = autoplay || s.playerProfiles[attacker]?.isBot;
    const advance = automated
      ? chooseAdvance(survivors, {
        sourceExposed: isExposed(sourceId, attacker, s.territories, s.adjacencyMap, targetId),
        sourcePost: !!source?.isCommandPost,
        targetExposed: isExposed(targetId, attacker, s.territories, s.adjacencyMap, sourceId)
      })
      : limits.maxAdvance;
    const outcome = {
      attacker,
      sourceId,
      targetId,
      survivors,
      mycelianBonus,
      beachhead,
      recoverId
    };
    const nextTerritories = territoriesAfterAdvance(s.territories, outcome, advance);
    const now = Date.now();
    const enemiesRemain = nextTerritories.some(territory => territory.owner > 0 && territory.owner !== attacker);
    const minAdvance = beachhead ? 2 : 1;
    const decision = !automated && enemiesRemain && limits.maxAdvance > minAdvance
      ? { ...outcome, origin: s.territories, minAdvance, maxAdvance: limits.maxAdvance, initialAmount: limits.maxAdvance }
      : null;
    setPendingTransfer(decision);
    if (decision) setTimeLeft(null);
    expiredTurnRef.current = null;
    setTerritories(nextTerritories);
    setSelectedTerritoryId(null);
    setTurnStartTime(now);
    setLastCombatResult(combatResult);
    commit({
      territories: nextTerritories,
      selectedTerritoryId: null,
      turnStartTime: now,
      pendingTransfer: decision
    });
    pushLog(message);
    if (!enemiesRemain) endMatch(attacker, `${labelFor(attacker)} won the match.`);
  };

  const clearTransfer = () => {
    const now = Date.now();
    expiredTurnRef.current = null;
    setPendingTransfer(null);
    setTurnStartTime(now);
    commit({ pendingTransfer: null, turnStartTime: now });
  };

  const cancelTransfer = () => {
    if (latestRef.current.pendingTransfer?.kind === 'fortify') clearTransfer();
  };

  const confirmTransfer = (value) => {
    const s = latestRef.current;
    const decision = s.pendingTransfer;
    if (!decision || pausedAt.current !== null || !Number.isInteger(value)) return;
    const amount = Math.max(decision.minAdvance, Math.min(decision.maxAdvance, value));
    clearTransfer();
    if (decision.kind === 'fortify') {
      if (handleMove(decision.sourceId, decision.targetId, { amount })) finishFortify();
      return;
    }
    const nextTerritories = territoriesAfterAdvance(decision.origin, decision, amount);
    setTerritories(nextTerritories);
    commit({ territories: nextTerritories });
  };

  const buildUpgrade = (id, kind, player) => {
    const s = latestRef.current;
    const territory = s.territories.find(t => t.id === id);
    const upgrade = TERRITORY_UPGRADES[kind];
    if (pausedAt.current !== null || s.trainingNotice || !upgrade
      || s.currentPlayer !== player || territory?.owner !== player
      || s.gamePhase !== PHASES.GAME_LOOP || s.turnSubPhase !== SUB_PHASES.REINFORCE
      || upgradeBlock(territory, kind, builtThisTurn.current, s.territories, raceIdOf(s.playerProfiles, player))) return;
    builtThisTurn.current = true;
    const next = s.territories.map(t => t.id === id
      ? { ...t, units: t.units - upgrade.cost, upgrade: kind, watchtowerReady: false, firstDelivery: kind === 'beachDepot', militiaReady: kind === 'bastion' } : t);
    setTerritories(next);
    commit({ territories: next });
    pushLog(labelFor(player) + (territory.upgrade ? ' upgraded to ' : ' built a ') + upgrade.name + ' on ' + territory.name + '.');
  };

  const handleAttack = (sourceId, targetId, attacker) => {
    const s = latestRef.current;
    if (s.gamePhase !== PHASES.GAME_LOOP || s.turnSubPhase !== SUB_PHASES.ATTACK) return;
    if (attacker !== s.currentPlayer) return;
    const source = s.territories.find(t => t.id === sourceId);
    const target = s.territories.find(t => t.id === targetId);
    if (!source || !target) return;
    if (source.owner !== attacker || source.units <= 1) return;
    if (target.owner === attacker || !s.adjacencyMap[sourceId]?.includes(targetId)) return;

    const attackerRace = raceIdOf(s.playerProfiles, attacker);
    const minimum = mountainAttackMinimum(target, attackerRace);
    if (source.units < minimum) {
      if (attacker === s.humanPlayerId) pushLog('Bring at least ' + minimum + ' armies to attack a lone mountain defender.');
      return;
    }
    raceStateRef.current.attackedSinceLastReinforce[attacker] = true;
    const defenderRace = raceIdOf(s.playerProfiles, target.owner);

    if (target.units === 0 || target.owner === 0) {
      losingStreakRef.current = null;
      settleCapture({
        attacker,
        sourceId,
        targetId,
        survivors: source.units,
        message: `${labelFor(attacker)} claimed ${target.name || 'a territory'}.`
      });
      return;
    }

    roundRef.current = {
      battles: roundRef.current.battles + 1,
      conquests: roundRef.current.conquests
    };
    setRoundStats(roundRef.current);

    const previous = losingStreakRef.current;
    const sameAttack = previous?.sourceId === sourceId && previous?.targetId === targetId;
    const rs = raceStateRef.current;
    // Blue loses both practice attacks. Red trades losses on the first counterattack.
    let practiceDie = 0;
    const rehearsal = attacker !== s.humanPlayerId ? [.05, .75, .9]
      : target.units >= 3 ? [.91, .05, .55, .55] : [.91, .75, .05];
    const dice = resolveCombatRoll({
      source, target, attackerRace, defenderRace, losingStreak: sameAttack ? previous.count : 0,
      foresightAvailable: !rs.foresightUsed[attacker],
      random: config?.training ? () => rehearsal[practiceDie++] ?? .1 : Math.random
    });
    const { attLoss, defLoss, armorSaved, overwhelmSaved } = dice;
    matchTotals.current[attacker].attacks++;
    matchTotals.current[attacker].losses += attLoss;
    matchTotals.current[target.owner].losses += defLoss;
    if (dice.foresight) rs.foresightUsed[attacker] = true;
    losingStreakRef.current = { sourceId, targetId, count: dice.nextLosingStreak };

    const newAttUnits = Math.max(1, source.units - attLoss);
    const newDefUnits = Math.max(0, target.units - defLoss);
    let mycelianBonus = 0;
    let beachhead = false;
    const defender = target.owner;

    if (newDefUnits <= 0) {
      matchTotals.current[attacker].captures++;
      roundRef.current = {
        battles: roundRef.current.battles,
        conquests: roundRef.current.conquests + 1
      };
      setRoundStats(roundRef.current);
      if (attackerRace === 'mycelian') mycelianBonus = recordMycelianConquest(rs, attacker, target.terrain);
      let recoverId = null;
      if (defenderRace === 'specter' && !rs.specterRecovered[defender] && Math.random() < 0.25) {
        const options = (s.adjacencyMap[targetId] || [])
          .map(id => s.territories.find(t => t.id === id))
          .filter(t => t && t.owner === defender);
        if (options.length > 0) {
          recoverId = options[Math.floor(Math.random() * options.length)].id;
          rs.specterRecovered[defender] = true;
        }
      }
      beachhead = attackerRace === 'vanguard' && newAttUnits >= 3 && !rs.beachheadUsed[attacker];
      if (beachhead) rs.beachheadUsed[attacker] = true;
      const notes = [
        mycelianBonus ? 'Proliferation +1' : null,
        recoverId != null ? 'Specter saved 1' : null,
        beachhead ? 'Beachhead garrison' : null
      ].filter(Boolean);
      const captured = target.isHeadquarters
        ? (!autoplay && defender === s.humanPlayerId ? 'your HQ' : `${labelFor(defender)}’ HQ`)
        : (target.name || 'a territory');
      if (target.isHeadquarters) setLostHeadquarters(previous => ({ ...previous, [defender]: true }));
      settleCapture({
        attacker,
        sourceId,
        targetId,
        survivors: newAttUnits,
        mycelianBonus,
        beachhead,
        recoverId,
        message: `${labelFor(attacker)} captured ${captured}.${notes.length ? ` (${notes.join(', ')})` : ''}`,
        combatResult: {
          rollId: ++combatRollRef.current,
          ...dice,
          conquest: true,
          headquarters: target.isHeadquarters,
          headquartersBonus: target.isHeadquarters && target.units === 2 && !TERRAIN[target.terrain]?.defenseThreshold,
          mountainBonus: target.terrain === 'hills' && target.units <= 2,
          mycelianBonus,
          beachhead,
          forestBonus: attackerRace === 'mycelian' && target.terrain === 'forest',
          attacker,
          defender,
          sourceId,
          targetId
        }
      });
      return;
    }

    if (config?.training && defender === s.humanPlayerId) {
      updateTrainingNotice({ kind: 'defense-result', hqId: targetId, enemyUnits: newAttUnits });
    }
    const nextTerritories = s.territories.map(t => {
      if (t.id === sourceId) return { ...t, units: newAttUnits };
      if (t.id === targetId) return { ...t, units: newDefUnits, militiaReady: t.militiaReady && !dice.militiaSaved, watchtowerReady: t.watchtowerReady && !dice.watchtowerReroll };
      return t;
    });
    const notes = [
      dice.comebackTriggered ? 'Comeback won a comparison' : null,
      dice.militiaSaved ? 'Bastion militia absorbed one loss' : null,
      dice.watchtowerReroll ? 'Defense upgrade rerolled a die' : null,
      dice.mountainLastStand ? 'Mountain defender survived' : null,
      armorSaved ? 'Armor held' : null,
      overwhelmSaved ? 'Overwhelm' : null
    ].filter(Boolean);
    const resultMsg = `Battle Report: -${attLoss} Att / -${defLoss} Def${notes.length ? ` (${notes.join(', ')})` : ''}`;
    if (newAttUnits <= 1) {
      setSelectedTerritoryId(null);
      commit({ selectedTerritoryId: null });
    }

    setTerritories(nextTerritories);
    const foughtAt = Date.now();
    expiredTurnRef.current = null;
    setTurnStartTime(foughtAt);
    commit({ territories: nextTerritories, turnStartTime: foughtAt });
    pushLog(resultMsg);
    setLastCombatResult({
      rollId: ++combatRollRef.current,
      ...dice,
      conquest: false,
      headquarters: target.isHeadquarters,
      headquartersBonus: target.isHeadquarters && target.units === 2 && !TERRAIN[target.terrain]?.defenseThreshold,
      mountainBonus: target.terrain === 'hills' && target.units <= 2,
      mycelianBonus,
      beachhead,
      forestBonus: false,
      attacker,
      defender,
      sourceId,
      targetId
    });
  };

  const handleMove = (sourceId, targetId, { amount, offerChoice = false } = {}) => {
    const s = latestRef.current;
    const source = s.territories.find(t => t.id === sourceId);
    const target = s.territories.find(t => t.id === targetId);
    if (!source || !target || source.units <= 1) return;
    if (source.owner !== s.currentPlayer || target.owner !== s.currentPlayer) return;
    const raceId = raceIdOf(s.playerProfiles, s.currentPlayer);
    const allowed = fortifyTargets(source, raceId, s.territories, s.adjacencyMap);
    if (!allowed.includes(targetId)) return;

    const moveCap = raceId === 'nomad' ? 4 : source.units - 1;
    const maxAdvance = Math.min(moveCap, source.units - 1);
    const militia = raceId === 'warden' && s.adjacencyMap[targetId]?.some(id =>
      s.territories.some(t => t.id === id && t.owner > 0 && t.owner !== s.currentPlayer)
    ) ? 1 : 0;
    if (offerChoice && maxAdvance > 1) {
      const decision = {
        kind: 'fortify', sourceId, targetId, sourceUnits: source.units, destinationUnits: target.units,
        militia, minAdvance: 1, maxAdvance, initialAmount: 1
      };
      setPendingTransfer(decision);
      setTimeLeft(null);
      commit({ pendingTransfer: decision });
      return true;
    }
    const moveAmount = Math.min(amount ?? maxAdvance, maxAdvance);
    const nextTerritories = s.territories.map(t => {
      if (t.id === sourceId) return { ...t, units: source.units - moveAmount };
      if (t.id === targetId) return { ...t, units: t.units + moveAmount + militia };
      return t;
    });
    setTerritories(nextTerritories);
    setSelectedTerritoryId(null);
    commit({ territories: nextTerritories, selectedTerritoryId: null });
    pushLog(`Transferred ${moveAmount} ${moveAmount === 1 ? 'army' : 'armies'}.${militia ? ' Militia Posts added one army.' : ''}`);
    return true;
  };

  const handleGameLoopClick = (clickedTid) => {
    const s = latestRef.current;
    if (s.pendingTransfer) return;
    const clicked = s.territories.find(t => t.id === clickedTid);
    if (!clicked) return;
    const friendly = clicked.owner === s.currentPlayer;
    if (s.turnSubPhase === SUB_PHASES.REINFORCE || s.turnSubPhase === SUB_PHASES.SPOILS) {
      if (friendly) placeReinforcement(clickedTid, s.currentPlayer);
      return;
    }
    if (s.turnSubPhase !== SUB_PHASES.ATTACK && s.turnSubPhase !== SUB_PHASES.FORTIFY) return;

    const sourceId = s.selectedTerritoryId;
    if (sourceId !== null && sourceId !== clickedTid) {
      if (friendly && handleMove(sourceId, clickedTid, { offerChoice: !autoplay })) {
        if (!latestRef.current.pendingTransfer) finishFortify();
        return;
      }
      if (!friendly && s.turnSubPhase === SUB_PHASES.ATTACK) {
        handleAttack(sourceId, clickedTid, s.currentPlayer);
        return;
      }
    }
    const selected = friendly && clicked.units > 1 && sourceId !== clickedTid ? clickedTid : null;
    setSelectedTerritoryId(selected);
    commit({ selectedTerritoryId: selected });
  };

  const handleTerritoryClick = (tId) => {
    const s = latestRef.current;
    if (s.trainingNotice && (s.trainingNotice.kind !== 'blue-claim' || s.trainingNotice.final)) return;
    if (pausedAt.current !== null) return;
    if (s.currentPlayer !== s.humanPlayerId) return;
    if (s.gamePhase === PHASES.GAME_OVER) return;

    if (s.gamePhase === PHASES.SETUP_SELECTION) {
      if (s.trainingNotice?.kind === 'blue-claim') {
        if (!practiceClaimTargets(s.territories, s.humanPlayerId).includes(tId)) return;
        updateTrainingNotice(null);
      }
      handleSetupSelection(tId, s.humanPlayerId);
    }
    else if (s.gamePhase === PHASES.SETUP_HQ && s.territories.some(t => t.id === tId && t.owner === s.humanPlayerId)) {
      setSelectedTerritoryId(tId);
      commit({ selectedTerritoryId: tId });
    }
    else if (s.gamePhase === PHASES.SETUP_DISTRIBUTION) handleDistribution(tId, s.humanPlayerId);
    else if (s.gamePhase === PHASES.GAME_LOOP) handleGameLoopClick(tId);
  };

  const goToFortify = () => {
    const now = Date.now();
    setTurnSubPhase(SUB_PHASES.FORTIFY);
    setTurnStartTime(now);
    setSelectedTerritoryId(null);
    setLastCombatResult(null);
    commit({
      turnSubPhase: SUB_PHASES.FORTIFY,
      turnStartTime: now,
      selectedTerritoryId: null
    });
  };

  const nextPhase = () => {
    const s = latestRef.current;
    if (pausedAt.current !== null) return;
    if (s.currentPlayer !== s.humanPlayerId) return;
    if (s.gamePhase !== PHASES.GAME_LOOP) return;
    if (s.pendingTransfer || playerMustPlace(s)) return;

    if (s.turnSubPhase === SUB_PHASES.REINFORCE || s.turnSubPhase === SUB_PHASES.SPOILS) return;
    finishFortify();
  };

  const handleTimeout = () => {
    const s = latestRef.current;
    if (s.gamePhase === PHASES.SETUP_HQ) {
      confirmHeadquarters(true);
      return;
    }
    if (s.gamePhase === PHASES.GAME_OVER) return;
    if (s.pendingTransfer || playerMustPlace(s)) return;
    if (s.gamePhase === PHASES.GAME_LOOP && s.turnSubPhase === SUB_PHASES.ATTACK) {
      if (playerHasAttack(s, s.currentPlayer)) {
        const now = Date.now();
        expiredTurnRef.current = null;
        setTurnStartTime(now);
        commit({ turnStartTime: now });
        return;
      }
      goToFortify();
    }
    else if (s.gamePhase === PHASES.GAME_LOOP && s.turnSubPhase === SUB_PHASES.FORTIFY) endTurn();
  };

  const runAI = (botId) => {
    const s = latestRef.current;
    if (s.currentPlayer !== botId) return;
    if (s.playerProfiles[botId] && s.playerProfiles[botId].isBot === false) return;
    const strategy = config?.campaignRank > 0 ? campaignStrategy(s, botId, config.campaignRank) : null;

    if (s.gamePhase === PHASES.SETUP_HQ) {
      confirmHeadquarters(true);
      return;
    }

    if (s.gamePhase === PHASES.SETUP_SELECTION) {
      if (config?.training) {
        const target = practiceRivalTarget(s.territories, trainingOpeningCamp);
        if (target != null) handleSetupSelection(target, botId);
        return;
      }
      const { ids } = getClaimOptions(s, botId);
      if (ids.length === 0) {
        advanceOpenSelection(botId, s.territories);
        return;
      }
      const pick = strategy
        ? ids.reduce((best, id) => strategy.claim(id) > strategy.claim(best) ? id : best)
        : ids[Math.floor(Math.random() * ids.length)];
      handleSetupSelection(pick, botId);
      return;
    }

    if (s.gamePhase === PHASES.SETUP_DISTRIBUTION) {
      if ((s.playerArmies[botId] || 0) <= 0) return;
      const myTerrs = s.territories.filter(t => t.owner === botId);
      if (myTerrs.length === 0) return;
      myTerrs.sort((a, b) => strategy
        ? strategy.reinforce(b) - strategy.reinforce(a)
        : a.units - b.units || Number(b.isHeadquarters) - Number(a.isHeadquarters));
      handleDistribution(myTerrs[0].id, botId);
      return;
    }

    if (s.gamePhase !== PHASES.GAME_LOOP) return;
    if (!s.territories.some(t => t.owner > 0 && t.owner !== botId)) {
      beginGameTurn(botId);
      return;
    }

    if (config?.training) {
      const crown = s.territories.find(t => t.owner === botId && t.isCommandPost);
      if (s.turnSubPhase === SUB_PHASES.REINFORCE) {
        if (useHQAbility(botId)) return;
        const target = crown && crown.units < 3 ? crown
          : s.territories.filter(t => t.owner === botId && !t.isCommandPost).sort((a, b) => a.units - b.units)[0];
        if (target) placeReinforcement(target.id, botId);
      } else if (s.turnSubPhase === SUB_PHASES.SPOILS && crown) {
        placeReinforcement(crown.id, botId);
      } else if (s.turnSubPhase === SUB_PHASES.ATTACK && roundRef.current.battles > 0) {
        const hq = s.territories.find(t => t.owner === s.humanPlayerId && t.isHeadquarters);
        if (crown?.units > 1 && hq) handleAttack(crown.id, hq.id, botId);
        else finishFortify();
      }
      return;
    }
    if (s.turnSubPhase === SUB_PHASES.REINFORCE || s.turnSubPhase === SUB_PHASES.SPOILS) {
      if (s.turnSubPhase === SUB_PHASES.REINFORCE) useHQAbility(botId);
      if (s.reinforcementsAvailable <= 0) return;
      const owned = getBotFront(s, botId);
      if (!builtThisTurn.current && s.turnSubPhase === SUB_PHASES.REINFORCE) {
        const race = raceIdOf(s.playerProfiles, botId);
        for (const { territory, exposed } of owned) {
          const options = nextTerritoryBuilds(territory, race).filter(kind =>
            !upgradeBlock(territory, kind, false, s.territories, race) &&
            territory.units - TERRITORY_UPGRADES[kind].cost >= (exposed ? 4 : 2));
          const choice = options.find(kind => TERRITORY_UPGRADES[kind].race) ||
            options.find(kind => exposed ? TERRITORY_UPGRADES[kind].reroll : TERRITORY_UPGRADES[kind].supply);
          if (choice) {
            buildUpgrade(territory.id, choice, botId);
            return;
          }
        }
      }
      const threatenedHQ = owned.find(entry => entry.territory.isHeadquarters && entry.pressure > 0);
      const front = owned.filter(entry => entry.exposed).sort((a, b) => b.territory.units - a.territory.units);
      if (strategy) front.sort((a, b) => strategy.reinforce(b.territory) - strategy.reinforce(a.territory));
      const target = threatenedHQ || front[0] || owned[0];
      if (target) placeReinforcement(target.territory.id, botId);
      return;
    }

    if (s.turnSubPhase === SUB_PHASES.ATTACK) {
      const myTerrs = s.territories.filter(t => t.owner === botId && t.units > 1);
      let bestAttack = null;
      for (const t of myTerrs) {
        const targets = (s.adjacencyMap[t.id] || [])
          .map(nid => s.territories.find(x => x.id === nid))
          .filter(n => n && n.owner !== botId);
        for (const target of targets) {
          if (t.units >= mountainAttackMinimum(target, raceIdOf(s.playerProfiles, botId))
            && (target.owner === 0 || target.units === 0 || t.units > target.units + 1)) {
            if (!strategy) {
              handleAttack(t.id, target.id, botId);
              return;
            }
            const score = strategy.attack(t, target);
            if (score > 0 && (!bestAttack || score > bestAttack.score)) {
              bestAttack = { from: t.id, to: target.id, score };
            }
          }
        }
      }
      if (bestAttack) handleAttack(bestAttack.from, bestAttack.to, botId);
      else goToFortify();
      return;
    }

    if (s.turnSubPhase === SUB_PHASES.FORTIFY) {
      const positions = getBotFront(s, botId);
      const rear = positions.filter(entry => !entry.exposed && !entry.territory.isHeadquarters && entry.territory.units > 1)
        .sort((a, b) => b.territory.units - a.territory.units);
      const front = positions.filter(entry => entry.exposed).sort((a, b) => b.pressure - a.pressure);
      const race = raceIdOf(s.playerProfiles, botId);
      for (const { territory: source } of rear) {
        const reachable = fortifyTargets(source, race, s.territories, s.adjacencyMap);
        const target = front.find(entry => reachable.includes(entry.territory.id));
        if (target) {
          handleMove(source.id, target.territory.id);
          break;
        }
      }
      endTurn();
    }
  };

  runAIRef.current = runAI;
  timeoutRef.current = handleTimeout;

  useEffect(() => {
    if (paused || suspendAutoplay || trainingNotice) return;
    if (!playerProfiles[currentPlayer]?.isBot) return;
    if (territories.length === 0) return;
    if (gamePhase === PHASES.GAME_OVER) return;

    const trainingClaim = config?.training && gamePhase === PHASES.SETUP_SELECTION;
    const delay = config?.training
      ? (trainingClaim ? 800 : 460) : autoplay
      ? (gamePhase === PHASES.GAME_LOOP && turnSubPhase === SUB_PHASES.ATTACK ? 1150 : 220)
      : (gamePhase === PHASES.GAME_LOOP ? 700 : 280);
    const timer = setTimeout(() => {
      if (pausedAt.current === null) runAIRef.current(currentPlayer);
    }, delay);
    return () => clearTimeout(timer);
  }, [currentPlayer, gamePhase, turnSubPhase, reinforcementsAvailable, territories, paused, autoplay, suspendAutoplay, playerProfiles, config?.training, trainingNotice]);

  useEffect(() => {
    if (paused || autoplay || config?.training || gamePhase === PHASES.GAME_OVER) return;
    const tick = () => {
      if (pausedAt.current !== null) return;
      const current = latestRef.current;
      if (current.pendingTransfer) return;
      if (current.turnStartTime !== turnStartTime || current.currentPlayer !== currentPlayer
        || current.gamePhase !== gamePhase || current.turnSubPhase !== turnSubPhase) return;
      const now = Date.now();
      setElapsedTime(Math.floor((now - gameStartTime) / 1000));

      const waiting = playerMustPlace({
        territories,
        currentPlayer,
        gamePhase,
        turnSubPhase,
        playerArmies,
        reinforcementsAvailable,
        adjacencyMap,
        setupRules,
        openingPhase
      });

      if (waiting || gamePhase === PHASES.GAME_OVER) {
        setTimeLeft(null);
        return;
      }

      const duration = getTurnDuration(gamePhase, turnSubPhase);
      const remaining = Math.max(0, duration - (now - turnStartTime) / 1000);
      setTimeLeft(Math.ceil(remaining));

      if (remaining <= 0 && expiredTurnRef.current !== turnStartTime) {
        expiredTurnRef.current = turnStartTime;
        timeoutRef.current();
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [config?.training, gameStartTime, turnStartTime, gamePhase, turnSubPhase, territories, currentPlayer, playerArmies, reinforcementsAvailable, adjacencyMap, setupRules, openingPhase, paused, autoplay]);

  const awaitingPlacement = playerMustPlace({
    territories,
    currentPlayer,
    gamePhase,
    turnSubPhase,
    playerArmies,
    reinforcementsAvailable,
    adjacencyMap,
    setupRules,
    openingPhase
  });

  let claimableIds = null;
  let claimAdjacentOnly = false;
  if (
    gamePhase === PHASES.SETUP_SELECTION &&
    currentPlayer === humanPlayerId
  ) {
    const options = getClaimOptions({ territories, adjacencyMap, setupRules, openingPhase }, humanPlayerId);
    claimableIds = options.ids;
    claimAdjacentOnly = options.adjacentOnly;
  }
  const humanTurn = currentPlayer === humanPlayerId;
  const selected = territories.find(t => t.id === selectedTerritoryId);
  if (humanTurn && (gamePhase === PHASES.SETUP_HQ || gamePhase === PHASES.SETUP_DISTRIBUTION
    || (gamePhase === PHASES.GAME_LOOP && (turnSubPhase === SUB_PHASES.REINFORCE || turnSubPhase === SUB_PHASES.SPOILS)))) {
    claimableIds = territories.filter(t => t.owner === humanPlayerId).map(t => t.id);
  }
  let transferIds = [];
  if (humanTurn && selected && gamePhase === PHASES.GAME_LOOP) {
    if (turnSubPhase === SUB_PHASES.ATTACK || turnSubPhase === SUB_PHASES.FORTIFY) {
      transferIds = fortifyTargets(selected, raceIdOf(playerProfiles, humanPlayerId), territories, adjacencyMap);
    }
    if (turnSubPhase === SUB_PHASES.ATTACK) {
      claimableIds = (adjacencyMap[selected.id] || []).filter(id => territories.some(t => t.id === id
        && t.owner !== humanPlayerId && selected.units >= mountainAttackMinimum(t, raceIdOf(playerProfiles, humanPlayerId))));
    }
    if (turnSubPhase === SUB_PHASES.FORTIFY) {
      claimableIds = transferIds;
    }
  }

  return {
    gameState: {
      territories,
      visualHexes,
      routes: config?.initialMapData?.routes,
      supply: config?.supplyDrops || setupRules.headquarters ? supply : null,
      supplyDropsEnabled: !!config?.supplyDrops,
      hasSupplyTarget: config?.supplyDrops && gamePhase === PHASES.GAME_LOOP
        && supplyTargets(supply, territories, adjacencyMap).length > 0,
      currentPlayer,
      selectedTerritoryId,
      gamePhase,
      turnSubPhase,
      combatLog,
      playerArmies,
      reinforcementsAvailable,
      reinforcementBreakdown,
      builtThisTurn: builtThisTurn.current,
      adjacencyMap,
      raceStatus: raceStateRef.current,
      forecastFor: player => reinforcementTotals(player, latestRef.current, raceStateRef.current),
      reinforcementForecast: gamePhase === PHASES.GAME_LOOP
        ? reinforcementTotals(humanPlayerId, latestRef.current, raceStateRef.current) : null,
      roundStats,
      humanPlayerId,
      playerProfiles,
      lastCombatResult,
      elapsedTime,
      finalStats,
      timeLeft,
      awaitingPlacement,
      setupRules,
      openingPhase,
      lostHeadquarters,
      paused,
      claimAdjacentOnly,
      claimableIds,
      transferIds,
      commandScore,
      winnerId,
      pendingTransfer,
      trainingOpeningCamp,
      trainingNotice,
      commandPosts: setupRules.commandPosts
    },
    actions: {
      handleTerritoryClick,
      confirmHeadquarters: () => confirmHeadquarters(),
      buildTerritoryUpgrade: (id, kind) => buildUpgrade(id, kind, humanPlayerId),
      pause,
      resume,
      nextPhase,
      confirmTransfer,
      cancelTransfer,
      useHQAbility: () => useHQAbility(humanPlayerId),
      advancePracticeRound,
      acknowledgePracticeNotice: () => {
        const s = latestRef.current;
        if (!config?.training || pausedAt.current !== null || !s.trainingNotice) return;
        updateTrainingNotice(null);
      },
      rollPracticeDefense: () => {
        const s = latestRef.current;
        if (!config?.training || pausedAt.current !== null || s.currentPlayer === s.humanPlayerId
          || s.trainingNotice || roundRef.current.battles > 0) return;
        const hq = s.territories.find(t => t.owner === s.humanPlayerId && t.isHeadquarters);
        const crown = s.territories.find(t => t.owner === s.currentPlayer && t.isCommandPost);
        if (hq && crown) handleAttack(crown.id, hq.id, s.currentPlayer);
      },
      startPracticeOpening: (name, raceId) => {
        const s = latestRef.current;
        if (!config?.training || s.gamePhase !== PHASES.SETUP_SELECTION || s.currentPlayer !== s.humanPlayerId
          || !s.territories.every(t => t.owner === 0)) return;
        const profile = s.playerProfiles[s.humanPlayerId];
        const race = RACES.find(r => r.id === raceId && PRACTICE_RACE_IDS.includes(r.id));
        if (profile && race && name) {
          const profiles = { ...s.playerProfiles, [s.humanPlayerId]: { ...profile, name, race } };
          setPlayerProfiles(profiles);
          commit({ playerProfiles: profiles });
        }
        beginSetupTurn(s.playerIds[0]);
      }
    }
  };
};
