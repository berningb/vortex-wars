import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { GridGenerator, HexUtils } from 'react-hexgrid';
import { generateMap } from '../utils/mapGenerator';
import { RACES } from '../constants/races';
import { gameService } from '../services/gameService';

// Game Constants
const PHASES = {
  SETUP_SELECTION: 'SETUP_SELECTION',
  SETUP_EXPANSION: 'SETUP_EXPANSION',
  GAME_LOOP: 'GAME_LOOP',
  GAME_OVER: 'GAME_OVER'
};

const SUB_PHASES = {
  REINFORCE: 'REINFORCE',
  ATTACK: 'ATTACK',
  FORTIFY: 'FORTIFY'
};

const INITIAL_ARMIES = 15;
const BASE_REINFORCEMENT = 3;

// Helper: Calculate Largest Connected Component size for a player
const getLargestConnectedGroupSize = (player, allTerritories, adjacencyMap) => {
    const ownedIds = allTerritories.filter(t => t.owner === player).map(t => t.id);
    if (ownedIds.length === 0) return 0;

    const visited = new Set();
    let maxGroupSize = 0;
    const ownedSet = new Set(ownedIds);

    for (const tId of ownedIds) {
        if (visited.has(tId)) continue;

        let currentGroupSize = 0;
        const stack = [tId];
        visited.add(tId);

        while (stack.length > 0) {
            const current = stack.pop();
            currentGroupSize++;

            // Find neighbors that are also owned by player
            const neighbors = adjacencyMap[current] || [];
            
            for (const neighborId of neighbors) {
                if (ownedSet.has(neighborId) && !visited.has(neighborId)) {
                    visited.add(neighborId);
                    stack.push(neighborId);
                }
            }
        }
        if (currentGroupSize > maxGroupSize) {
            maxGroupSize = currentGroupSize;
        }
    }
    return maxGroupSize;
};

// Helper: Build adjacency map for territories
const buildAdjacencyMap = (territories, visualHexes) => {
    const hexToTerritory = {};
    visualHexes.forEach(h => hexToTerritory[h.id] = h.territoryId);

    const adjacency = {};
    territories.forEach(t => adjacency[t.id] = new Set());

    visualHexes.forEach(h => {
        const myTid = h.territoryId;
        const neighbors = [
            { q: h.q + 1, r: h.r - 1, s: h.s },
            { q: h.q - 1, r: h.r + 1, s: h.s },
            { q: h.q + 1, r: h.r, s: h.s - 1 },
            { q: h.q - 1, r: h.r, s: h.s + 1 },
            { q: h.q, r: h.r + 1, s: h.s - 1 },
            { q: h.q, r: h.r - 1, s: h.s + 1 }
        ];

        neighbors.forEach(n => {
            const nid = `${n.q},${n.r},${n.s}`;
            const neighborTid = hexToTerritory[nid];
            if (neighborTid !== undefined && neighborTid !== myTid) {
                adjacency[myTid].add(neighborTid);
            }
        });
    });
    
    const result = {};
    Object.keys(adjacency).forEach(k => result[k] = Array.from(adjacency[k]));
    return result;
};


const getTurnDuration = (phase, subPhase) => {
    if (phase === PHASES.SETUP_SELECTION) return 15;
    if (phase === PHASES.SETUP_EXPANSION) return 15;
    if (phase === PHASES.GAME_LOOP) {
        if (subPhase === SUB_PHASES.REINFORCE) return 15;
        if (subPhase === SUB_PHASES.ATTACK) return 30;
        if (subPhase === SUB_PHASES.FORTIFY) return 15;
    }
    return 15;
};

export const useGameLogic = (config) => {
  // Config Defaults
  const mapSize = config?.mapSize || 4;
  const botCount = config?.botCount || 1;
  const isMultiplayer = config?.isMultiplayer || false;
  const gameId = config?.gameId;
  const userId = config?.userId;
  const gameRoomData = config?.gameRoomData; // Passed from GameView
  
  // In multiplayer, humanPlayerId comes from gameRoomData
  // Use a state to track this so it updates when gameRoomData changes
  const [humanPlayerId, setHumanPlayerId] = useState(() => {
    if (isMultiplayer && gameRoomData && userId) {
      const player = gameRoomData.players.find(p => p.userId === userId);
      return player ? player.playerId : 1;
    }
    return 1;
  });
  
  // Update humanPlayerId when gameRoomData changes
  useEffect(() => {
    if (isMultiplayer && gameRoomData && userId) {
      const player = gameRoomData.players.find(p => p.userId === userId);
      if (player) {
        setHumanPlayerId(player.playerId);
      }
    }
  }, [isMultiplayer, gameRoomData, userId]);
  
  // Track if we're syncing to avoid infinite loops
  const isSyncingRef = useRef(false);
  // Track if we've initialized from Firestore state (only do this once)
  const initializedFromFirestoreRef = useRef(false);

  // Generate Player IDs - for multiplayer, use actual players from gameRoomData
  const playerIds = useMemo(() => {
    if (isMultiplayer && gameRoomData && gameRoomData.players) {
      // Get all player IDs from the game room
      const ids = new Set(gameRoomData.players.map(p => p.playerId));
      
      // Include players who left (have territories but aren't in players list)
      // These are converted to bots but keep their original playerId
      if (gameRoomData.gameState && gameRoomData.gameState.territories) {
        gameRoomData.gameState.territories.forEach(t => {
          if (t.owner > 0) {
            ids.add(t.owner);
          }
        });
      }
      
      // Add additional bot IDs if any (beyond converted players)
      if (gameRoomData.botCount > 0) {
        const activePlayerIds = gameRoomData.players.map(p => p.playerId);
        const maxPlayerId = Math.max(...activePlayerIds, 0);
        // Calculate how many new bots to add (total bots - converted bots)
        const convertedBots = Array.from(ids).filter(id => !activePlayerIds.includes(id)).length;
        const newBotsNeeded = Math.max(0, gameRoomData.botCount - convertedBots);
        for (let i = 0; i < newBotsNeeded; i++) {
          ids.add(maxPlayerId + 1 + i);
        }
      }
      
      return Array.from(ids).sort((a, b) => a - b);
    }
    // Single player - use humanPlayerId + bots
    const ids = [humanPlayerId];
    for (let i = 0; i < botCount; i++) {
      ids.push(2 + i);
    }
    return ids;
  }, [isMultiplayer, gameRoomData, humanPlayerId, botCount]);

  // --- STATE INITIALIZATION ---
  const [territories, setTerritories] = useState([]);
  const [visualHexes, setVisualHexes] = useState([]);
  const [adjacencyMap, setAdjacencyMap] = useState({});
  const [playerProfiles, setPlayerProfiles] = useState({});

  useEffect(() => {
    // For multiplayer, use the game state from Firestore if available (only once on initial load)
    if (isMultiplayer && config?.initialGameState && !initializedFromFirestoreRef.current) {
      const state = config.initialGameState;
      if (state.territories && state.visualHexes && state.territories.length > 0) {
        initializedFromFirestoreRef.current = true;
        setTerritories(state.territories);
        setVisualHexes(state.visualHexes);
        setAdjacencyMap(buildAdjacencyMap(state.territories, state.visualHexes));
        return; // Don't generate new map for multiplayer
      }
    }
    
    // Skip if already initialized from Firestore
    if (isMultiplayer && initializedFromFirestoreRef.current) {
      return;
    }
    
    // Single player or initial setup - generate map
    let data;
    if (config?.initialMapData) {
        data = config.initialMapData;
    } else {
        data = generateMap(mapSize, config?.mapShape || 'IRREGULAR');
    }
    
    setTerritories(data.territories.map(t => ({
        ...t,
        owner: 0,
        units: 0
    })));
    
    setVisualHexes(data.visualHexes);
    setAdjacencyMap(buildAdjacencyMap(data.territories, data.visualHexes));
    
    // Only set profiles if not multiplayer (multiplayer profiles come from Firestore)
    if (!isMultiplayer) {
      const profiles = {};
      playerIds.forEach(pid => {
          let race;
          let selectedSkins = null;
          if (pid === humanPlayerId) {
              const selectedRaceId = config?.playerRace || 'human';
              race = RACES.find(r => r.id === selectedRaceId) || RACES[0];
              selectedSkins = config?.selectedSkins || null;
          } else {
              const availableRaces = RACES.filter(r => !r.isLocked);
              race = availableRaces[Math.floor(Math.random() * availableRaces.length)];
          }

          profiles[pid] = {
              id: pid,
              isBot: pid !== humanPlayerId,
              race: race,
              name: pid === humanPlayerId ? 'Commander' : `Bot ${pid - 1}`,
              selectedSkins: selectedSkins
          };
      });
      setPlayerProfiles(profiles);
    }

  }, [config?.initialMapData, isMultiplayer, mapSize, config?.mapShape, humanPlayerId, config?.playerRace, playerIds]);

  // Initialize player profiles from gameRoomData if available (for multiplayer)
  const profilesInitializedRef = useRef(false);
  useEffect(() => {
    if (isMultiplayer && gameRoomData && gameRoomData.players && !profilesInitializedRef.current) {
      profilesInitializedRef.current = true;
      const profiles = {};
      const activePlayerIds = new Set(gameRoomData.players.map(p => p.playerId));
      
      // Add all active human players
      gameRoomData.players.forEach(player => {
        const race = RACES.find(r => r.id === player.race) || RACES[0];
        profiles[player.playerId] = {
          id: player.playerId,
          isBot: false,
          race: race,
          name: player.displayName,
          selectedSkins: player.selectedSkins || null
        };
      });
      
      // Check for players who left (have territories but aren't in players list)
      if (gameRoomData.gameState && gameRoomData.gameState.territories) {
        const territoryOwners = new Set(
          gameRoomData.gameState.territories
            .map(t => t.owner)
            .filter(owner => owner > 0)
        );
        
        console.log('Initial setup - Checking for leaving players:', {
          activePlayerIds: Array.from(activePlayerIds),
          territoryOwners: Array.from(territoryOwners)
        });
        
        territoryOwners.forEach(playerId => {
          // Only convert if playerId is NOT in active players list
          if (!activePlayerIds.has(playerId) && !profiles[playerId]) {
            // This player left - convert to bot
            console.log(`Initial setup: Converting leaving player ${playerId} to bot (not in active players: ${Array.from(activePlayerIds).join(', ')})`);
            const availableRaces = RACES.filter(r => !r.isLocked);
            const race = availableRaces[Math.floor(Math.random() * availableRaces.length)];
            profiles[playerId] = {
              id: playerId,
              isBot: true,
              race: race,
              name: `Bot ${playerId - 1}`
            };
          }
        });
      }
      
      // Add additional bots if any (beyond converted players)
      if (gameRoomData.botCount > 0) {
        const availableRaces = RACES.filter(r => !r.isLocked);
        const maxPlayerId = gameRoomData.players.length > 0 ? Math.max(...gameRoomData.players.map(p => p.playerId), 0) : 0;
        const existingBotIds = Object.keys(profiles)
          .map(pid => parseInt(pid))
          .filter(pid => profiles[pid]?.isBot);
        const maxExistingBotId = existingBotIds.length > 0 ? Math.max(...existingBotIds) : maxPlayerId;
        
        const existingBotCount = existingBotIds.length;
        const newBotsNeeded = Math.max(0, gameRoomData.botCount - existingBotCount);
        
        for (let i = 0; i < newBotsNeeded; i++) {
          const botId = maxExistingBotId + 1 + i;
          const race = availableRaces[Math.floor(Math.random() * availableRaces.length)];
          profiles[botId] = {
            id: botId,
            isBot: true,
            race: race,
            name: `Bot ${botId - 1}`
          };
        }
      }
      
      // Only update profiles if they've actually changed to avoid unnecessary re-renders
      const profilesStr = JSON.stringify(profiles);
      const currentProfilesStr = JSON.stringify(playerProfiles);
      
      if (profilesStr !== currentProfilesStr) {
        console.log('Updating player profiles:', profiles);
        setPlayerProfiles(profiles);
      }
    }
  }, [isMultiplayer, gameId]);

  // Multiplayer: Sync state from Firestore
  useEffect(() => {
    if (!isMultiplayer || !gameId) return;

    const unsubscribe = gameService.subscribeToGame(gameId, (game) => {
      // If game was deleted, don't process updates
      if (!game) {
        console.log('Game document was deleted');
        return;
      }
      
      if (!game.gameState) return;
      
      // Don't process updates if we're currently syncing our own changes
      // This prevents overwriting our own updates before they're saved
      if (isSyncingRef.current) return;
      
      // Handle initial load separately
      if (!initializedFromFirestoreRef.current && game.gameState.territories && game.gameState.territories.length > 0) {
        initializedFromFirestoreRef.current = true;
        setTerritories(game.gameState.territories);
        if (game.gameState.visualHexes) {
          setVisualHexes(game.gameState.visualHexes);
          setAdjacencyMap(buildAdjacencyMap(game.gameState.territories, game.gameState.visualHexes));
        }
      }
      
      // Update territories if they exist (only after initial load, to avoid overwriting during sync)
      if (initializedFromFirestoreRef.current && game.gameState.territories) {
        setTerritories(game.gameState.territories);
      }
      
      // Update game state - ALWAYS use Firestore as source of truth in multiplayer
      // Use functional updates to ensure we're using the latest state
      if (game.gameState.currentPlayer !== undefined) {
        setCurrentPlayer(prev => {
          // Only update if different to avoid unnecessary re-renders
          if (prev !== game.gameState.currentPlayer) {
            return game.gameState.currentPlayer;
          }
          return prev;
        });
      }
      if (game.gameState.gamePhase) {
        setGamePhase(prev => prev !== game.gameState.gamePhase ? game.gameState.gamePhase : prev);
      }
      if (game.gameState.turnSubPhase !== undefined) {
        setTurnSubPhase(prev => prev !== game.gameState.turnSubPhase ? game.gameState.turnSubPhase : prev);
      }
      if (game.gameState.selectedTerritoryId !== undefined) {
        setSelectedTerritoryId(prev => prev !== game.gameState.selectedTerritoryId ? game.gameState.selectedTerritoryId : prev);
      }
      if (game.gameState.combatLog) {
        setCombatLog(game.gameState.combatLog);
      }
      if (game.gameState.playerArmies) {
        setPlayerArmies(prev => {
          // Deep compare to avoid unnecessary updates
          const currentStr = JSON.stringify(prev);
          const newStr = JSON.stringify(game.gameState.playerArmies);
          return currentStr !== newStr ? game.gameState.playerArmies : prev;
        });
      }
      if (game.gameState.reinforcementsAvailable !== undefined) {
        setReinforcementsAvailable(prev => prev !== game.gameState.reinforcementsAvailable ? game.gameState.reinforcementsAvailable : prev);
      }
      if (game.gameState.lastCombatResult !== undefined) {
        setLastCombatResult(game.gameState.lastCombatResult);
      }
      if (game.gameState.gameStartTime) {
          setGameStartTime(game.gameState.gameStartTime);
      }
      if (game.gameState.turnStartTime) {
          setTurnStartTime(game.gameState.turnStartTime);
      }
      
      // Update player profiles from game room data (always update to get latest player info)
      if (game.players) {
        const profiles = {};
        const activePlayerIds = new Set(game.players.map(p => p.playerId));
        
        // First, add all active human players
        game.players.forEach(player => {
          const race = RACES.find(r => r.id === player.race) || RACES[0];
          profiles[player.playerId] = {
            id: player.playerId,
            isBot: false,
            race: race,
            name: player.displayName,
            selectedSkins: player.selectedSkins || null
          };
        });
        
        // Check for players who left (have territories but aren't in players list)
        // Convert them to bots - ALWAYS use gameState territories as source of truth
        const territoriesToCheck = game.gameState?.territories || territories;
        if (territoriesToCheck && territoriesToCheck.length > 0) {
          const territoryOwners = new Set(
            territoriesToCheck
              .map(t => t.owner)
              .filter(owner => owner > 0) // Exclude neutral territories
          );
          
          // Debug: Log what we're checking (only log once to avoid spam)
          const shouldLog = !playerProfiles || Object.keys(playerProfiles).length === 0 || 
                           !territoryOwners.has(1) || playerProfiles[1]?.isBot !== true;
          
          if (shouldLog) {
            console.log('Checking for leaving players:', {
              activePlayerIds: Array.from(activePlayerIds),
              territoryOwners: Array.from(territoryOwners),
              currentProfiles: Object.keys(profiles),
              existingPlayerProfiles: playerProfiles ? Object.keys(playerProfiles) : []
            });
          }
          
          territoryOwners.forEach(playerId => {
            // Only convert if playerId is NOT in active players list
            if (!activePlayerIds.has(playerId)) {
              // This player left - convert to bot
              // Always preserve existing bot profile if it exists, otherwise create new one
              const existingProfile = playerProfiles[playerId];
              
              if (existingProfile && existingProfile.isBot) {
                // Profile already exists as bot - preserve it
                profiles[playerId] = existingProfile;
              } else {
                // Create new bot profile or update existing human profile to bot
                if (shouldLog) {
                  console.log(`Converting leaving player ${playerId} to bot (not in active players: ${Array.from(activePlayerIds).join(', ')})`);
                }
                
                const race = existingProfile?.race 
                  ? (RACES.find(r => r.id === existingProfile.race) || RACES[0])
                  : RACES[Math.floor(Math.random() * RACES.filter(r => !r.isLocked).length)];
                
                profiles[playerId] = {
                  id: playerId,
                  isBot: true,
                  race: race,
                  name: `Bot ${playerId - 1}`
                };
              }
            }
          });
        }
        
        // Add additional bots if any (beyond converted players)
        if (game.botCount > 0) {
          const availableRaces = RACES.filter(r => !r.isLocked);
          const maxPlayerId = game.players.length > 0 ? Math.max(...game.players.map(p => p.playerId), 0) : 0;
          const existingBotIds = Object.keys(profiles)
            .map(pid => parseInt(pid))
            .filter(pid => profiles[pid]?.isBot);
          const maxExistingBotId = existingBotIds.length > 0 ? Math.max(...existingBotIds) : maxPlayerId;
          
          // Calculate how many new bots to add (total bots - existing bots)
          const existingBotCount = existingBotIds.length;
          const newBotsNeeded = Math.max(0, game.botCount - existingBotCount);
          
          for (let i = 0; i < newBotsNeeded; i++) {
            const botId = maxExistingBotId + 1 + i;
            const race = availableRaces[Math.floor(Math.random() * availableRaces.length)];
            profiles[botId] = {
              id: botId,
              isBot: true,
              race: race,
              name: `Bot ${botId - 1}`
            };
          }
        }
        
        setPlayerProfiles(profiles);
      }
    });

    return () => unsubscribe();
  }, [isMultiplayer, gameId]);

  // Initialize state from Firestore if multiplayer, otherwise use defaults
  const getInitialState = () => {
    if (isMultiplayer && config?.initialGameState) {
      const state = config.initialGameState;
      // In multiplayer, ALWAYS use Firestore state as source of truth
      return {
        currentPlayer: state.currentPlayer !== undefined ? state.currentPlayer : 1,
        gamePhase: state.gamePhase || PHASES.SETUP_SELECTION,
        turnSubPhase: state.turnSubPhase !== undefined ? state.turnSubPhase : null,
        selectedTerritoryId: state.selectedTerritoryId || null,
        combatLog: state.combatLog || [],
        playerArmies: state.playerArmies || (() => {
          const armies = {};
          playerIds.forEach(id => armies[id] = INITIAL_ARMIES);
          return armies;
        })(),
        reinforcementsAvailable: state.reinforcementsAvailable !== undefined ? state.reinforcementsAvailable : 0,
        lastCombatResult: state.lastCombatResult || null,
        isCombatCooldown: false,
        gameStartTime: state.gameStartTime || Date.now(),
        turnStartTime: state.turnStartTime || Date.now()
      };
    }
    return {
      currentPlayer: humanPlayerId,
      gamePhase: PHASES.SETUP_SELECTION,
      turnSubPhase: SUB_PHASES.REINFORCE,
      selectedTerritoryId: null,
      combatLog: [],
      playerArmies: (() => {
        const armies = {};
        playerIds.forEach(id => armies[id] = INITIAL_ARMIES);
        return armies;
      })(),
      reinforcementsAvailable: 0,
      lastCombatResult: null,
      isCombatCooldown: false,
      gameStartTime: Date.now(),
      turnStartTime: Date.now()
    };
  };

  const initialState = getInitialState();
  const [currentPlayer, setCurrentPlayer] = useState(initialState.currentPlayer);
  const [gamePhase, setGamePhase] = useState(initialState.gamePhase);
  const [turnSubPhase, setTurnSubPhase] = useState(initialState.turnSubPhase);
  const [selectedTerritoryId, setSelectedTerritoryId] = useState(initialState.selectedTerritoryId);
  const [combatLog, setCombatLog] = useState(initialState.combatLog);
  const [playerArmies, setPlayerArmies] = useState(initialState.playerArmies);
  const [reinforcementsAvailable, setReinforcementsAvailable] = useState(initialState.reinforcementsAvailable);
  const [lastCombatResult, setLastCombatResult] = useState(initialState.lastCombatResult);
  const [isCombatCooldown, setIsCombatCooldown] = useState(initialState.isCombatCooldown);
  const [gameStartTime, setGameStartTime] = useState(initialState.gameStartTime);
  const [turnStartTime, setTurnStartTime] = useState(initialState.turnStartTime);
  const [elapsedTime, setElapsedTime] = useState(0); 
  const [timeLeft, setTimeLeft] = useState(0);

  // Store playerColors ref to preserve it across syncs
  const playerColorsRef = useRef(null);
  
  // Initialize playerColors ref from gameState
  useEffect(() => {
    if (isMultiplayer && config?.initialGameState?.playerColors) {
      playerColorsRef.current = config.initialGameState.playerColors;
    }
  }, [isMultiplayer, config?.initialGameState?.playerColors]);
  
  // Helper function to sync state to Firestore (called manually after actions)
  // Accepts optional state overrides to use latest values instead of stale closure values
  const syncToFirestore = useCallback((stateOverrides = {}) => {
    if (!isMultiplayer || !gameId) return;
    
    // Don't sync if already syncing (unless we're continuing a sync that was started)
    if (isSyncingRef.current && Object.keys(stateOverrides).length === 0) return;
    
    // Set sync flag if not already set (may have been set before state updates)
    if (!isSyncingRef.current) {
      isSyncingRef.current = true;
    }
    
    const currentState = {
      territories: stateOverrides.territories ?? territories,
      visualHexes: stateOverrides.visualHexes ?? visualHexes,
      gamePhase: stateOverrides.gamePhase ?? gamePhase,
      turnSubPhase: stateOverrides.turnSubPhase ?? turnSubPhase,
      currentPlayer: stateOverrides.currentPlayer ?? currentPlayer,
      selectedTerritoryId: stateOverrides.selectedTerritoryId ?? selectedTerritoryId,
      combatLog: stateOverrides.combatLog ?? combatLog,
      playerArmies: stateOverrides.playerArmies ?? playerArmies,
      reinforcementsAvailable: stateOverrides.reinforcementsAvailable ?? reinforcementsAvailable,
      lastCombatResult: stateOverrides.lastCombatResult ?? lastCombatResult,
      gameStartTime: stateOverrides.gameStartTime ?? gameStartTime,
      turnStartTime: stateOverrides.turnStartTime ?? turnStartTime,
      // Always preserve playerColors if it exists in ref
      ...(playerColorsRef.current && { playerColors: playerColorsRef.current })
    };
    
    // Update Firestore asynchronously
    gameService.updateGameState(gameId, currentState)
      .then(() => {
        // Small delay to prevent rapid syncing
        setTimeout(() => {
          isSyncingRef.current = false;
        }, 50);
      })
      .catch(err => {
        console.error('Failed to sync game state:', err);
        // If game document doesn't exist, don't keep trying to sync
        if (err.code === 'not-found' || err.message?.includes('No document to update')) {
          console.log('Game document no longer exists, stopping sync attempts');
        }
        isSyncingRef.current = false;
      });
  }, [isMultiplayer, gameId, territories, visualHexes, gamePhase, turnSubPhase, currentPlayer, selectedTerritoryId, combatLog, playerArmies, reinforcementsAvailable, lastCombatResult]);

  // Store sync function in ref so it can be called from state setters
  const syncToFirestoreRef = useRef(syncToFirestore);
  useEffect(() => {
    syncToFirestoreRef.current = syncToFirestore;
  }, [syncToFirestore]);

  // --- AUTO-TRANSITION FROM REINFORCE TO ATTACK ---
  useEffect(() => {
    if (gamePhase === PHASES.GAME_LOOP && 
        turnSubPhase === SUB_PHASES.REINFORCE && 
        reinforcementsAvailable === 0 &&
        currentPlayer === humanPlayerId) {
      setTurnSubPhase(SUB_PHASES.ATTACK);
      setTurnStartTime(Date.now());
      if (isMultiplayer && gameId) {
          setTimeout(() => {
             syncToFirestore({
                 turnSubPhase: SUB_PHASES.ATTACK,
                 turnStartTime: Date.now()
             });
          }, 0);
      }
    }
  }, [reinforcementsAvailable, turnSubPhase, gamePhase, currentPlayer, humanPlayerId, isMultiplayer, gameId]);

  // --- AI LOGIC TRIGGER ---
  useEffect(() => {
    // Only trigger AI for actual bots, not other human players in multiplayer
    const currentProfile = playerProfiles[currentPlayer];
    const isCurrentPlayerBot = currentProfile?.isBot === true;
    
    console.log('AI Trigger Check:', {
      currentPlayer,
      currentProfile,
      isBot: isCurrentPlayerBot,
      territoriesLength: territories.length,
      gamePhase,
      turnSubPhase
    });
    
    if (isCurrentPlayerBot && territories.length > 0) {
      console.log(`Triggering AI turn for bot player ${currentPlayer}`);
      const timer = setTimeout(() => {
        handleAITurn(currentPlayer);
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [currentPlayer, gamePhase, turnSubPhase, reinforcementsAvailable, territories, playerProfiles]);

  const getNextPlayer = (current) => {
      const idx = playerIds.indexOf(current);
      if (idx === -1 || idx === playerIds.length - 1) return playerIds[0];
      return playerIds[idx + 1];
  };

  const endTurn = () => {
    const nextPlayer = getNextPlayer(currentPlayer);
    startTurn(nextPlayer);
  };
  
  const startTurn = (player, forceGameLoop = false) => {
      // Check if we're in game loop phase, or if we're forcing it (for setup->game transition)
      if (gamePhase === PHASES.GAME_LOOP || forceGameLoop) {
        const playerTerritories = territories.filter(t => t.owner === player);
        
        if (playerTerritories.length === 0) {
             const nextNext = getNextPlayer(player);
             const alivePlayers = playerIds.filter(pid => territories.some(t => t.owner === pid));
             if (alivePlayers.length <= 1) {
                 setGamePhase(PHASES.GAME_OVER);
                 setCombatLog(prev => [{ msg: `GAME OVER! Winner: ${alivePlayers[0] === humanPlayerId ? 'You' : `Bot ${alivePlayers[0]-1}`}`, id: Date.now() + Math.random() }, ...prev]);
                 return;
             }

             if (nextNext !== player) { 
                 startTurn(nextNext, forceGameLoop);
                 return;
             }
        }

        const maxConnected = getLargestConnectedGroupSize(player, territories, adjacencyMap);
        const territoryBonus = Math.floor(maxConnected / 3); 
        const totalReinforcements = Math.max(3, BASE_REINFORCEMENT + territoryBonus);

        setReinforcementsAvailable(totalReinforcements);
        setTurnSubPhase(SUB_PHASES.REINFORCE);
        setCurrentPlayer(player);
        setTurnStartTime(Date.now());
        setCombatLog(prev => [{ 
            msg: `${player === humanPlayerId ? 'Player' : `Bot ${player-1}`} turn. +${totalReinforcements} Armies`, 
            id: Date.now() + Math.random()
        }, ...prev]);
      } else {
          setCurrentPlayer(player);
          setTurnStartTime(Date.now());
      }
      
      // Sync to Firestore after state updates
      if (isMultiplayer && gameId) {
        setTimeout(() => {
          if (!isSyncingRef.current) {
            // Need to pass turnStartTime explicitly because state update might not be ready in closure
            syncToFirestore({
                turnStartTime: Date.now(),
                currentPlayer: player,
                gamePhase: (gamePhase === PHASES.GAME_LOOP || forceGameLoop) ? PHASES.GAME_LOOP : gamePhase,
                turnSubPhase: (gamePhase === PHASES.GAME_LOOP || forceGameLoop) ? SUB_PHASES.REINFORCE : turnSubPhase,
                reinforcementsAvailable: (gamePhase === PHASES.GAME_LOOP || forceGameLoop) ? Math.max(3, BASE_REINFORCEMENT + Math.floor(getLargestConnectedGroupSize(player, territories, adjacencyMap) / 3)) : reinforcementsAvailable
            });
          }
        }, 100);
      }
  };

  const handleAITurn = (botId) => {
    if (gamePhase === PHASES.SETUP_SELECTION) {
      const neutral = territories.filter(t => t.owner === 0);
      if (neutral.length > 0) {
        const random = neutral[Math.floor(Math.random() * neutral.length)];
        handleSetupSelection(random.id, botId);
      }
    } 
    else if (gamePhase === PHASES.SETUP_EXPANSION) {
      handleAIExpansion(botId);
    }
    else if (gamePhase === PHASES.GAME_LOOP) {
       handleAIGameLoop(botId);
    }
  };

  const handleAIExpansion = (botId) => {
      const myTerrs = territories.filter(t => t.owner === botId);
      if (myTerrs.length === 0) { checkSetupPhaseEnd(); return; }

      let expanded = false;
      const shuffled = [...myTerrs].sort(() => Math.random() - 0.5);

      for (const t of shuffled) {
          const neighbors = adjacencyMap[t.id] || [];
          const neutralNeighbors = neighbors
                .map(nid => territories.find(x => x.id === nid))
                .filter(n => n && n.owner === 0);
          
          if (neutralNeighbors.length > 0) {
              handleSetupExpansion(neutralNeighbors[0].id, botId);
              expanded = true;
              break;
          }
      }

      if (!expanded) {
          const random = myTerrs[Math.floor(Math.random() * myTerrs.length)];
          handleSetupExpansion(random.id, botId);
      }
  };

  const handleAIGameLoop = (botId) => {
      if (turnSubPhase === SUB_PHASES.REINFORCE) {
          if (reinforcementsAvailable > 0) {
              const myTerrs = territories.filter(t => t.owner === botId);
              if (myTerrs.length > 0) {
                  const random = myTerrs[Math.floor(Math.random() * myTerrs.length)];
                  handleReinforcementClick(random.id, botId);
              } else {
                  setTurnSubPhase(SUB_PHASES.ATTACK);
              }
          } else {
              setTurnSubPhase(SUB_PHASES.ATTACK);
          }
          return;
      }

      if (turnSubPhase === SUB_PHASES.ATTACK) {
          const myTerrs = territories.filter(t => t.owner === botId && t.units > 1);
          let attacked = false;

          for (const t of myTerrs) {
              const neighborIds = adjacencyMap[t.id] || [];
              const targets = neighborIds
                    .map(nid => territories.find(x => x.id === nid))
                    .filter(n => n && n.owner !== botId);
              
              for (const target of targets) {
                  if (target.owner === 0 || target.units === 0) {
                      handleAttack(t.id, target.id, botId);
                      attacked = true;
                      break;
                  }
                  if (t.units > target.units + 1) {
                      handleAttack(t.id, target.id, botId);
                      attacked = true;
                      break; 
                  }
              }
              if (attacked) break;
          }
          
          if (!attacked) {
             setTurnSubPhase(SUB_PHASES.FORTIFY);
          }
          return;
      }

      if (turnSubPhase === SUB_PHASES.FORTIFY) {
          endTurn();
      }
  };

  const handleTerritoryClick = useCallback((tId) => {
    // Never allow clicks if it's not this player's turn
    if (currentPlayer !== humanPlayerId) return;
    
    if (gamePhase === PHASES.SETUP_SELECTION) {
      handleSetupSelection(tId, humanPlayerId);
    } 
    else if (gamePhase === PHASES.SETUP_EXPANSION) {
      const target = territories.find(t => t.id === tId);
      if (!target) return;
      handleSetupExpansion(tId, humanPlayerId);
    }
    else if (gamePhase === PHASES.GAME_LOOP) {
      handleGameLoopClick(tId);
    }
  }, [isMultiplayer, currentPlayer, humanPlayerId, gamePhase, turnSubPhase, selectedTerritoryId, territories, playerArmies, reinforcementsAvailable]);

  const handleSetupSelection = (tId, player) => {
    // Enforce strict turn order for setup selection
    if (player !== currentPlayer) return;

    const target = territories.find(t => t.id === tId);
    if (!target || target.owner !== 0) return;

    const newTerritories = territories.map(t => 
      t.id === tId ? { ...t, owner: player, units: 1 } : t
    );
    
    const updatedArmies = { ...playerArmies, [player]: playerArmies[player] - 1 };
    const isLastPlayer = player === playerIds[playerIds.length - 1];
    const nextPhase = isLastPlayer ? PHASES.SETUP_EXPANSION : gamePhase;
    const nextPlayer = isLastPlayer ? playerIds[0] : getNextPlayer(player);
    
    // Set sync flag BEFORE updating state to prevent subscription from overwriting
    if (isMultiplayer && gameId) {
      isSyncingRef.current = true;
    }
    
    // Update all state at once
    setTerritories(newTerritories);
    setPlayerArmies(updatedArmies);
    if (isLastPlayer) {
      setGamePhase(PHASES.SETUP_EXPANSION);
    }
    setCurrentPlayer(nextPlayer);
    setTurnStartTime(Date.now());
    
    // Sync to Firestore with ALL the new state values at once
    if (isMultiplayer && gameId) {
      setTimeout(() => {
        syncToFirestore({
          territories: newTerritories,
          playerArmies: updatedArmies,
          gamePhase: nextPhase,
          currentPlayer: nextPlayer,
          turnStartTime: Date.now()
        });
      }, 50);
    } else {
      // Single player - use startTurn for turn management
      if (isLastPlayer) {
        startTurn(playerIds[0]); 
      } else {
        startTurn(getNextPlayer(player));
      }
    }
  };

  const handleSetupExpansion = (tId, player) => {
    // Enforce strict turn order for expansion placement
    if (player !== currentPlayer) return;

    if (playerArmies[player] <= 0) {
        checkSetupPhaseEnd();
        return;
    }
    
    const target = territories.find(t => t.id === tId);
    if (!target) return;
    // Allow placing reserves on any neutral territory or any territory already owned by this player
    if (target.owner !== 0 && target.owner !== player) return;

    const newTerritories = territories.map(t => {
        if (t.id === tId) {
            return { ...t, owner: player, units: t.units + 1 };
        }
        return t;
    });

    const updatedArmies = { ...playerArmies, [player]: playerArmies[player] - 1 };
    const allArmiesSpent = playerIds.every(id => 
        (id === player ? updatedArmies[id] : playerArmies[id]) <= 0
    );

    let nextPhase = gamePhase;
    let nextPlayer = currentPlayer;
    let nextTurnSubPhase = turnSubPhase;
    
    // Set sync flag BEFORE updating ANY state to prevent subscription from overwriting
    if (isMultiplayer && gameId) {
      isSyncingRef.current = true;
    }
    
    if (allArmiesSpent) {
        nextPhase = PHASES.GAME_LOOP;
        nextPlayer = playerIds[0];
        nextTurnSubPhase = SUB_PHASES.REINFORCE;
        setGamePhase(PHASES.GAME_LOOP);
        setTurnSubPhase(SUB_PHASES.REINFORCE);
        setCurrentPlayer(nextPlayer);
    } else {
        let next = getNextPlayer(player);
        let loops = 0;
        while (updatedArmies[next] <= 0 && loops < playerIds.length) {
            next = getNextPlayer(next);
            loops++;
        }
        nextPlayer = next;
        setCurrentPlayer(nextPlayer);
    }
    
    setTurnStartTime(Date.now());

    // Update state
    setTerritories(newTerritories);
    setPlayerArmies(updatedArmies);
    
    // Sync to Firestore with ALL the new state values at once
    if (isMultiplayer && gameId) {
      setTimeout(() => {
        syncToFirestore({
          territories: newTerritories,
          playerArmies: updatedArmies,
          gamePhase: nextPhase,
          currentPlayer: nextPlayer,
          turnSubPhase: nextTurnSubPhase,
          turnStartTime: Date.now()
        });
      }, 50);
    } else {
      // Single player - use startTurn for turn management
      if (allArmiesSpent) {
        startTurn(playerIds[0], true); // Force game loop phase for first turn
      } else {
        let next = getNextPlayer(player);
        let loops = 0;
        while (updatedArmies[next] <= 0 && loops < playerIds.length) {
            next = getNextPlayer(next);
            loops++;
        }
        startTurn(next);
      }
    }
  };

  const checkSetupPhaseEnd = () => {
       const allSpent = playerIds.every(id => playerArmies[id] <= 0);
       if (allSpent) {
           setGamePhase(PHASES.GAME_LOOP);
           startTurn(playerIds[0], true); // Force game loop phase for first turn
       } else {
           endTurn();
       }
  };

  const handleReinforcementClick = (tId, player) => {
      const target = territories.find(t => t.id === tId);
      if (target.owner !== player) return;
      if (reinforcementsAvailable <= 0) return;

      const newTerritories = territories.map(t => t.id === tId ? { ...t, units: t.units + 1 } : t);
      setTerritories(newTerritories);
      setReinforcementsAvailable(prev => prev - 1);
      
      // Sync to Firestore after state updates
      if (isMultiplayer && gameId) {
        setTimeout(() => {
          if (!isSyncingRef.current) {
            syncToFirestore();
          }
        }, 100);
      }
  };

  const handleGameLoopClick = (clickedTid) => {
    const clickedTerr = territories.find(t => t.id === clickedTid);

    if (turnSubPhase === SUB_PHASES.REINFORCE) {
        if (clickedTerr.owner === currentPlayer) {
            handleReinforcementClick(clickedTid, currentPlayer);
        }
        return;
    }

    if (turnSubPhase === SUB_PHASES.ATTACK) {
        // Block NEW attacks during cooldown, but allow deselection and selection changes
        if (isCombatCooldown) {
            // Allow deselection or changing selection, but not new attacks
            if (selectedTerritoryId === clickedTid) {
                setSelectedTerritoryId(null);
                return;
            }
            if (clickedTerr.owner === currentPlayer && clickedTerr.units > 1) {
                setSelectedTerritoryId(clickedTid);
                return;
            }
            return; // Block actual attacks
        }
        
        if (selectedTerritoryId === clickedTid) {
            setSelectedTerritoryId(null);
            return;
        }
        if (selectedTerritoryId === null) {
            if (clickedTerr.owner === currentPlayer && clickedTerr.units > 1) {
                setSelectedTerritoryId(clickedTid);
            }
            return;
        }
        if (selectedTerritoryId !== null) {
            const neighbors = adjacencyMap[selectedTerritoryId] || [];
            if (neighbors.includes(clickedTid) && clickedTerr.owner !== currentPlayer) {
                handleAttack(selectedTerritoryId, clickedTid, currentPlayer);
            }
            if (clickedTerr.owner === currentPlayer && clickedTerr.units > 1) {
                setSelectedTerritoryId(clickedTid);
            }
        }
        return;
    }

    if (turnSubPhase === SUB_PHASES.FORTIFY) {
        if (selectedTerritoryId === clickedTid) {
            setSelectedTerritoryId(null);
            return;
        }
        if (selectedTerritoryId === null) {
            if (clickedTerr.owner === currentPlayer && clickedTerr.units > 1) {
                setSelectedTerritoryId(clickedTid);
            }
            return;
        }
        if (selectedTerritoryId !== null) {
            const neighbors = adjacencyMap[selectedTerritoryId] || [];
            if (neighbors.includes(clickedTid) && clickedTerr.owner === currentPlayer) {
                handleMove(selectedTerritoryId, clickedTid);
                endTurn();
            } else {
                 if (clickedTerr.owner === currentPlayer && clickedTerr.units > 1) {
                    setSelectedTerritoryId(clickedTid);
                 } else {
                     setSelectedTerritoryId(null);
                 }
            }
        }
    }
  };

  const handleAttack = (sourceId, targetId, attacker) => {
    // Use functional update to get latest state
    setTerritories(prevTerritories => {
        const source = prevTerritories.find(t => t.id === sourceId);
        const target = prevTerritories.find(t => t.id === targetId);
        
        if (!source || !target) {
            console.error("Territory not found!", { sourceId, targetId });
            return prevTerritories;
        }

        // Auto-conquer empty territories (no combat needed)
        if (target.units === 0 || target.owner === 0) {
             const moveAmount = source.units - 1; 
             const newTerritories = prevTerritories.map(t => {
                if (t.id === sourceId) return { ...t, units: 1 };
                if (t.id === targetId) return { ...t, owner: attacker, units: moveAmount };
                return t;
            });
            setSelectedTerritoryId(null);
            setCombatLog(prev => [{ msg: `${attacker === humanPlayerId ? 'You' : 'Bot'} claimed territory!`, id: Date.now() + Math.random() }, ...prev].slice(0, 5));
            setLastCombatResult(null);
            return newTerritories;
        }

        // --- DICE ROLL LOGIC ---
        let attUnits = source.units;
        let defUnits = target.units;

    // Determine Dice Counts
    let attDiceCount = 1;
    if (attUnits >= 4) attDiceCount = 2;
    if (attUnits >= 10) attDiceCount = 3;
    // Cap attacker dice by available units (must leave 1 behind)
    attDiceCount = Math.min(attDiceCount, attUnits - 1);

    let defDiceCount = 1;
    if (defUnits >= 3) defDiceCount = 2;
    // Cap defender dice by available units
    defDiceCount = Math.min(defDiceCount, defUnits);

    // Roll Dice
    const attDice = Array.from({length: attDiceCount}, () => Math.floor(Math.random() * 6) + 1).sort((a, b) => b - a);
    const defDice = Array.from({length: defDiceCount}, () => Math.floor(Math.random() * 6) + 1).sort((a, b) => b - a);

    // Resolve Combat (Round)
    let attLoss = 0;
    let defLoss = 0;
    const comparisons = Math.min(attDiceCount, defDiceCount);
    
    for (let i = 0; i < comparisons; i++) {
        if (attDice[i] > defDice[i]) {
            defLoss++;
        } else {
            attLoss++;
        }
    }

        // Apply Results
        let newAttUnits = Math.max(1, attUnits - attLoss); // Attacker must leave at least 1
        let newDefUnits = Math.max(0, defUnits - defLoss); // Defender can be eliminated
        let conquest = false;

        let newTerritories = [...prevTerritories];
        let resultMsg = "";

        if (newDefUnits <= 0) {
            // CONQUEST - Move all remaining units except 1 (must leave 1 behind)
            conquest = true;
            const moveAmount = Math.max(1, newAttUnits - 1); // Ensure at least 1 unit moves
            
            console.log(`CONQUEST: Moving ${moveAmount} units from ${sourceId} to ${targetId}. Source will have 1, target will have ${moveAmount}`);
            console.log(`Before: Source=${source.units}, Target=${target.units} (owner=${target.owner})`);
            
            newTerritories = newTerritories.map(t => {
                if (t.id === sourceId) {
                    console.log(`Updating source ${sourceId}: units = 1`);
                    return { ...t, units: 1 };
                }
                if (t.id === targetId) {
                    console.log(`Updating target ${targetId}: owner = ${attacker}, units = ${moveAmount}`);
                    return { ...t, owner: attacker, units: moveAmount };
                }
                return t;
            });
            resultMsg = `${attacker === humanPlayerId ? 'You' : 'Bot'} conquered!`;
            setSelectedTerritoryId(null); 
        } else {
            // TACTICAL VICTORY / DEFEAT / STALEMATE
            newTerritories = newTerritories.map(t => {
                if (t.id === sourceId) return { ...t, units: newAttUnits };
                if (t.id === targetId) return { ...t, units: newDefUnits };
                return t;
            });
            resultMsg = `Battle Report: -${attLoss} Att / -${defLoss} Def`;
            // Keep selection if Attacker can still fight
            if (newAttUnits <= 1) setSelectedTerritoryId(null);
        }

        setCombatLog(prev => [{ msg: resultMsg, id: Date.now() + Math.random() }, ...prev].slice(0, 5));
        
        // Store Result for Display
        setLastCombatResult({
            attackerDice: attDice,
            defenderDice: defDice,
            attLoss,
            defLoss,
            conquest,
            attacker,
            defender: target.owner,
            sourceId,
            targetId
        });

        // Block further attacks while result is showing
        setIsCombatCooldown(true);

        return newTerritories;
    });
    
    // Sync to Firestore after state updates (use setTimeout to ensure state is updated)
    if (isMultiplayer && gameId) {
      setTimeout(() => {
        if (!isSyncingRef.current) {
          syncToFirestore();
        }
      }, 100);
    }
  };

  const clearCombatResult = () => {
      setLastCombatResult(null);
      setIsCombatCooldown(false);
      setSelectedTerritoryId(null); // Clear selection so user can start fresh
  };

  const reAttack = () => {
      if (!lastCombatResult || !lastCombatResult.sourceId || !lastCombatResult.targetId) return;
      
      // Store values before clearing state
      const { sourceId, targetId, attacker } = lastCombatResult;
      
      // Clear the combat result first
      setLastCombatResult(null);
      setIsCombatCooldown(false);
      
      // Set selection to source territory so user can see which territory is attacking
      setSelectedTerritoryId(sourceId);
      
      // Re-attack with the same source and target
      handleAttack(sourceId, targetId, attacker);
  };

  const handleMove = (sourceId, targetId) => {
    const source = territories.find(t => t.id === sourceId);
    const moveAmount = source.units - 1;
    const newTerritories = territories.map(t => {
      if (t.id === sourceId) return { ...t, units: 1 };
      if (t.id === targetId) return { ...t, units: t.units + moveAmount };
      return t;
    });
    setTerritories(newTerritories);
    setSelectedTerritoryId(null);
    setCombatLog(prev => [{ msg: `Fortified ${moveAmount} units.`, id: Date.now() + Math.random() }, ...prev]);
    
    // Sync to Firestore after state updates
    if (isMultiplayer && gameId) {
      setTimeout(() => {
        if (!isSyncingRef.current) {
          syncToFirestore();
        }
      }, 100);
    }
  };

  const nextPhase = () => {
      if (turnSubPhase === SUB_PHASES.REINFORCE) {
          if (reinforcementsAvailable > 0) return;
          setTurnSubPhase(SUB_PHASES.ATTACK);
          setTurnStartTime(Date.now());
      } else if (turnSubPhase === SUB_PHASES.ATTACK) {
          setTurnSubPhase(SUB_PHASES.FORTIFY);
          setTurnStartTime(Date.now());
      } else if (turnSubPhase === SUB_PHASES.FORTIFY) {
          endTurn();
          return; // endTurn will sync
      }
      
      // Sync to Firestore after state updates
      if (isMultiplayer && gameId) {
        setTimeout(() => {
          if (!isSyncingRef.current) {
            syncToFirestore({
                turnStartTime: Date.now(),
                turnSubPhase: turnSubPhase === SUB_PHASES.REINFORCE ? SUB_PHASES.ATTACK : SUB_PHASES.FORTIFY
            });
          }
        }, 100);
      }
  };

  // Helper to check if re-attack is possible
  const canReAttack = () => {
    if (!lastCombatResult || !lastCombatResult.sourceId || !lastCombatResult.targetId) return false;
    
    const source = territories.find(t => t.id === lastCombatResult.sourceId);
    const target = territories.find(t => t.id === lastCombatResult.targetId);
    
    if (!source || !target) return false;
    
    // Check if source has enough units to attack (need at least 2 - 1 to leave behind)
    if (source.units <= 1) return false;
    
    // Check if target is still an enemy (not conquered)
    if (target.owner === lastCombatResult.attacker) return false;
    
    // Check if territories are still adjacent
    const neighbors = adjacencyMap[lastCombatResult.sourceId] || [];
    if (!neighbors.includes(lastCombatResult.targetId)) return false;
    
    return true;
  };

  const handleTimeout = useCallback(() => {
    // Only the current player handles their own timeout to avoid race conditions
    // In multiplayer, ensure we match
    if (isMultiplayer && currentPlayer !== humanPlayerId) return;
    
    // In single player, bots should be handled by AI logic, but if they get stuck, this can force it.
    // However, existing AI logic uses setTimeout which might race.
    // Let's assume this is mainly for the HUMAN player to be forced forward.
    if (currentPlayer !== humanPlayerId) return;

    console.log("Turn Timeout! Phase:", gamePhase, turnSubPhase);

    if (gamePhase === PHASES.SETUP_SELECTION) {
        // Randomly select a neutral territory
        const neutral = territories.filter(t => t.owner === 0);
        if (neutral.length > 0) {
            const random = neutral[Math.floor(Math.random() * neutral.length)];
            handleSetupSelection(random.id, currentPlayer);
        } else {
             setGamePhase(PHASES.SETUP_EXPANSION);
        }
    } else if (gamePhase === PHASES.SETUP_EXPANSION) {
        // Place reserve randomly on owned territory
        const myTerrs = territories.filter(t => t.owner === currentPlayer);
        if (myTerrs.length > 0) {
            const random = myTerrs[Math.floor(Math.random() * myTerrs.length)];
            handleSetupExpansion(random.id, currentPlayer);
        } else {
            checkSetupPhaseEnd();
        }
    } else if (gamePhase === PHASES.GAME_LOOP) {
        if (turnSubPhase === SUB_PHASES.REINFORCE) {
            // Dump reinforcements
            if (reinforcementsAvailable > 0) {
                const myTerrs = territories.filter(t => t.owner === currentPlayer);
                if (myTerrs.length > 0) {
                    const random = myTerrs[Math.floor(Math.random() * myTerrs.length)];
                    const newTerritories = territories.map(t => 
                        t.id === random.id ? { ...t, units: t.units + reinforcementsAvailable } : t
                    );
                    setTerritories(newTerritories);
                    setReinforcementsAvailable(0);
                    setTurnSubPhase(SUB_PHASES.ATTACK);
                    setTurnStartTime(Date.now());
                    
                    if (isMultiplayer && gameId) {
                        setTimeout(() => syncToFirestore({
                            territories: newTerritories,
                            reinforcementsAvailable: 0,
                            turnSubPhase: SUB_PHASES.ATTACK,
                            turnStartTime: Date.now()
                        }), 0);
                    }
                }
            } else {
                 setTurnSubPhase(SUB_PHASES.ATTACK);
                 setTurnStartTime(Date.now());
                 if(isMultiplayer && gameId) setTimeout(() => syncToFirestore({turnSubPhase: SUB_PHASES.ATTACK, turnStartTime: Date.now()}), 0);
            }
        } else if (turnSubPhase === SUB_PHASES.ATTACK) {
            // End attack phase -> Go to Fortify
            setTurnSubPhase(SUB_PHASES.FORTIFY); 
            setTurnStartTime(Date.now());
             if(isMultiplayer && gameId) setTimeout(() => syncToFirestore({turnSubPhase: SUB_PHASES.FORTIFY, turnStartTime: Date.now()}), 0);
        } else if (turnSubPhase === SUB_PHASES.FORTIFY) {
            endTurn();
        }
    }
  }, [gamePhase, turnSubPhase, currentPlayer, territories, reinforcementsAvailable, isMultiplayer, humanPlayerId, gameId, playerArmies]);

  // TIMER LOOP
  useEffect(() => {
    const timer = setInterval(() => {
        const now = Date.now();
        setElapsedTime(Math.floor((now - gameStartTime) / 1000));
        
        const duration = getTurnDuration(gamePhase, turnSubPhase);
        const elapsedTurn = (now - turnStartTime) / 1000;
        const remaining = Math.max(0, duration - elapsedTurn);
        
        setTimeLeft(Math.floor(remaining));
        
        if (remaining <= 0) {
            handleTimeout();
        }
    }, 1000);
    
    return () => clearInterval(timer);
  }, [gameStartTime, turnStartTime, gamePhase, turnSubPhase, handleTimeout]);

  return {
    gameState: {
      territories,
      visualHexes,
      currentPlayer,
      selectedTerritoryId,
      gamePhase,
      turnSubPhase,
      combatLog,
      playerArmies,
      reinforcementsAvailable,
      humanPlayerId,
      playerProfiles,
      lastCombatResult,
      canReAttack: canReAttack(),
      elapsedTime,
      timeLeft
    },
    actions: {
      handleTerritoryClick,
      endTurn,
      nextPhase,
      clearCombatResult,
      reAttack
    }
  };
};
