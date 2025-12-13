import React, { useMemo, useEffect, useState, useRef } from 'react';
import GameBoard from './GameBoard';
import Flag from './Flag';
import { useGameLogic } from '../hooks/useGameLogic';
import { userService } from '../services/userService';
import { gameService } from '../services/gameService';
import { getGuestId } from '../utils/guestUtils';

// Need player colors here for the list (should match GameBoard logic ideally)
const PLAYER_COLORS_HEX = {
  0: '#4b5563', // gray-600
  1: '#2563eb', // blue-600
  2: '#dc2626', // red-600
  3: '#16a34a', // green-600
  4: '#9333ea'  // purple-600
};

const GameView = ({ gameConfig, user, gameId, isMultiplayer, onLeave }) => {
  const [gameRoom, setGameRoom] = useState(null);
  const [gameRoomLoaded, setGameRoomLoaded] = useState(!isMultiplayer);
  
  // Get current user ID (authenticated or guest)
  const currentUserId = user ? user.uid : getGuestId();
  
  // Track previous color map to preserve colors when players leave
  const previousColorMapRef = useRef({});
  
  // Subscribe to multiplayer game updates
  useEffect(() => {
    if (isMultiplayer && gameId) {
      const unsubscribe = gameService.subscribeToGame(gameId, (game) => {
        setGameRoom(game);
        if (game && game.gameState) {
          setGameRoomLoaded(true);
        }
      });

      return () => unsubscribe();
    }
  }, [isMultiplayer, gameId]);
  
  // Update previous color map when gameRoom changes to preserve colors before players leave
  useEffect(() => {
    if (isMultiplayer && gameRoom && gameRoom.players) {
      // Store current player colors before they might leave
      gameRoom.players.forEach(player => {
        previousColorMapRef.current[player.playerId] = player.color || 1;
      });
      // Also store from gameState.playerColors if available (for initial load)
      if (gameRoom.gameState?.playerColors) {
        Object.assign(previousColorMapRef.current, gameRoom.gameState.playerColors);
      }
    }
  }, [isMultiplayer, gameRoom]);
  
  // Prepare config for useGameLogic with multiplayer data
  // Always provide a config (use gameConfig as fallback for multiplayer until loaded)
  const gameLogicConfig = isMultiplayer && gameRoom && gameRoomLoaded ? {
    ...gameConfig,
    isMultiplayer: true,
    gameId: gameId,
    userId: currentUserId,
    gameRoomData: gameRoom,
    initialGameState: gameRoom.gameState,
    initialMapData: gameRoom.gameState ? {
      territories: gameRoom.gameState.territories,
      visualHexes: gameRoom.gameState.visualHexes
    } : null
  } : gameConfig;
  
  // Always call useGameLogic (Rules of Hooks - hooks must be called in same order)
  const { gameState, actions } = useGameLogic(gameLogicConfig);
  const { territories, gamePhase, turnSubPhase, currentPlayer, playerArmies, reinforcementsAvailable, combatLog, humanPlayerId, playerProfiles, lastCombatResult, canReAttack, elapsedTime, timeLeft } = gameState;
  const showCombatOverlay = !!(lastCombatResult && (lastCombatResult.attacker === humanPlayerId || lastCombatResult.defender === humanPlayerId));
  const combatHighlight = !showCombatOverlay && lastCombatResult && lastCombatResult.sourceId && lastCombatResult.targetId
    ? { sourceId: lastCombatResult.sourceId, targetId: lastCombatResult.targetId }
    : null;

  const isSetup = gamePhase.startsWith('SETUP');
  const humanTurn = currentPlayer === humanPlayerId;

  // Handle Game Over - Award Gold (only for authenticated users, not guests)
  // IMPORTANT: All hooks must be called before any conditional returns
  useEffect(() => {
      if (gamePhase === 'GAME_OVER' && user && !isMultiplayer) {
          // Only award coins/stats for single-player games with authenticated users
          // Multiplayer games handle this separately, and guests don't get rewards
          const survivingPlayers = new Set(territories.map(t => t.owner));
          const isWinner = survivingPlayers.has(humanPlayerId) && survivingPlayers.size === 1; // Simplistic check
          
          // Better check: gameLogic combatLog says winner, or we infer. 
          // Logic: if user has > 0 territories and only user is left.
          if (isWinner) {
              userService.awardGold(user.uid, 50);
              userService.recordWin(user.uid);
          } else {
              userService.recordGamePlayed(user.uid);
          }
      }
  }, [gamePhase, user, territories, humanPlayerId, isMultiplayer]);

  // Determine player colors - MUST be called before conditional return
  const playerColorMap = useMemo(() => {
      const map = {};
      
      // For multiplayer, use colors from game room data
      if (isMultiplayer && gameRoom && gameRoom.players) {
        // First, assign colors to active players
        gameRoom.players.forEach(player => {
          map[player.playerId] = player.color || 1;
        });
        
        // Preserve colors for players who left (have territories but aren't in players list)
        // Check territories to find all players who own territories
        if (gameRoom.gameState && gameRoom.gameState.territories) {
          const territoryOwners = new Set(
            gameRoom.gameState.territories
              .map(t => t.owner)
              .filter(owner => owner > 0)
          );
          const activePlayerIds = new Set(gameRoom.players.map(p => p.playerId));
          
          // Get original player colors from gameState if available
          const originalColors = gameRoom.gameState.playerColors || {};
          
          // Use ref to get previous colors before player left
          const previousColorMap = previousColorMapRef.current;
          
          territoryOwners.forEach(playerId => {
            if (!activePlayerIds.has(playerId) && !map[playerId]) {
              // Player left - preserve their original color
              // Priority: 1) stored playerColors in gameState, 2) previous color map from ref, 3) playerId-based
              let preservedColor = originalColors[playerId] || previousColorMap[playerId];
              
              // If not stored, try to infer from playerId (assuming sequential assignment)
              if (!preservedColor) {
                preservedColor = playerId <= 4 ? playerId : ((playerId - 1) % 4) + 1;
              }
              
              console.log(`Preserving color for leaving player ${playerId}:`, {
                fromPlayerColors: originalColors[playerId],
                fromPreviousMap: previousColorMap[playerId],
                finalColor: preservedColor,
                allOriginalColors: originalColors,
                allPreviousColors: previousColorMap
              });
              
              map[playerId] = preservedColor;
            }
          });
        }
        
        // Add bot colors if any (only for new bots, not converted players)
        if (gameRoom.botCount > 0) {
          const usedColors = new Set(Object.values(map));
          const availableColors = [1, 2, 3, 4].filter(c => !usedColors.has(c));
          const maxPlayerId = Math.max(...Object.keys(map).map(pid => parseInt(pid)), 0);
          const activePlayerIds = new Set(gameRoom.players.map(p => p.playerId));
          
          // Count how many bots are converted players (already have colors)
          const convertedBotCount = Object.keys(map).filter(pid => {
            const playerId = parseInt(pid);
            return !activePlayerIds.has(playerId);
          }).length;
          
          // Add colors for new bots only
          const newBotsNeeded = Math.max(0, gameRoom.botCount - convertedBotCount);
          for (let i = 0; i < newBotsNeeded; i++) {
            const botId = maxPlayerId + 1 + i;
            map[botId] = availableColors[i % availableColors.length] || (i + 1);
          }
        }
        return map;
      }
      
      // Single player - use gameConfig colors
      const chosenColor = gameConfig?.playerColor || 1;
      map[humanPlayerId] = chosenColor; 

      const availableColors = [1, 2, 3, 4].filter(c => c !== chosenColor);
      let botId = 2;
      let colorIdx = 0;
      while (colorIdx < availableColors.length) {
          map[botId] = availableColors[colorIdx];
          botId++;
          colorIdx++;
      }
      return map;
  }, [isMultiplayer, gameRoom, gameConfig, humanPlayerId]);

  // Identify all active players (excluding neutral 0) - MUST be called before conditional return
  const activePlayerIds = useMemo(() => {
    // For multiplayer, get all players from playerProfiles or gameRoom (includes all real players + bots)
    if (isMultiplayer) {
      // First try playerProfiles
      if (playerProfiles && Object.keys(playerProfiles).length > 0) {
        return Object.keys(playerProfiles).map(pid => parseInt(pid)).sort((a, b) => a - b);
      }
      // Fallback to gameRoom data if playerProfiles not yet populated
      if (gameRoom && gameRoom.players) {
        const ids = gameRoom.players.map(p => p.playerId);
        // Add bots if any
        if (gameRoom.botCount > 0) {
          const maxPlayerId = Math.max(...ids, 0);
          for (let i = 0; i < gameRoom.botCount; i++) {
            ids.push(maxPlayerId + 1 + i);
          }
        }
        return ids.sort((a, b) => a - b);
      }
    }
    
    // Single player - use humanPlayerId + bots
    const ids = new Set([humanPlayerId]);
    if (gameConfig?.botCount) {
        for(let i=0; i<gameConfig.botCount; i++) ids.add(2+i);
    }
    return Array.from(ids).sort();
  }, [isMultiplayer, playerProfiles, gameRoom, gameConfig, humanPlayerId]);

  // Calculate stats for panel - MUST be called before conditional return
  const playerStats = useMemo(() => {
      const stats = {};
      activePlayerIds.forEach(pid => {
          // Total units on board
          const onBoard = territories
            .filter(t => t.owner === pid)
            .reduce((sum, t) => sum + t.units, 0);
          
          // Available reinforcements (only relevant for current player in reinforcement phase or setup)
          // But technically playerArmies tracks setup pool.
          // Let's show "Army Size" as total strength (On Board + Reserve)
          
          let reserve = 0;
          if (isSetup) {
              reserve = playerArmies[pid] || 0;
          } else if (pid === currentPlayer && turnSubPhase === 'REINFORCE') {
              reserve = reinforcementsAvailable;
          }

          stats[pid] = {
              total: onBoard + reserve,
              onBoard,
              reserve
          };
      });
      return stats;
  }, [territories, playerArmies, reinforcementsAvailable, currentPlayer, turnSubPhase, isSetup, activePlayerIds]);
  
  // Show loading screen if multiplayer game room isn't loaded yet
  // This must come AFTER all hooks are called
  if (isMultiplayer && !gameRoomLoaded) {
    return (
      <div className="h-screen flex items-center justify-center text-white bg-gray-900">
        <div className="text-center">
          <div className="animate-spin w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-4"></div>
          <p>Loading game...</p>
        </div>
      </div>
    );
  }


  const getPhaseMessage = () => {
    if (gamePhase === 'GAME_OVER') return "GAME OVER";
    if (gamePhase === 'SETUP_SELECTION') return "Select your Starting Region";
    if (gamePhase === 'SETUP_EXPANSION') return "Expand your Empire (Click adjacent regions)";
    if (gamePhase === 'GAME_LOOP') {
        if (!humanTurn) {
          const currentPlayerProfile = playerProfiles[currentPlayer];
          const playerName = currentPlayerProfile?.name || `Player ${currentPlayer}`;
          return `${playerName} is playing...`;
        }
        if (turnSubPhase === 'REINFORCE') return `Place Reinforcements (${reinforcementsAvailable} left)`;
        if (turnSubPhase === 'ATTACK') return "Attack Enemies (Select Source -> Target)";
        if (turnSubPhase === 'FORTIFY') return "Fortify: Move troops once (Source -> Target)";
    }
    return "";
  };

  const getActionButtonText = () => {
      if (turnSubPhase === 'REINFORCE') return 'Start Attacking'; 
      if (turnSubPhase === 'ATTACK') return 'End Combat (Fortify)';
      if (turnSubPhase === 'FORTIFY') return 'End Turn';
      return 'End Turn';
  };

  return (
    <div className="h-screen bg-gray-900 text-white p-4 overflow-hidden select-none relative flex flex-col">
      <header className="mb-2 flex justify-between items-center max-w-7xl mx-auto w-full z-10 relative">
        <button onClick={onLeave} className="bg-gray-800 p-2 rounded hover:bg-red-900/50 text-xs text-gray-400 hover:text-red-200 transition-colors">
            ABORT
        </button>

        <div className="flex flex-col items-center">
          <h1 className="text-2xl font-bold text-blue-400 drop-shadow-lg tracking-wider">VORTEX WARS</h1>
          <div className="flex gap-2">
            <span className="text-xs text-gray-500 tracking-widest uppercase">{gamePhase.replace('_', ' ')}</span>
            {!isSetup && gamePhase !== 'GAME_OVER' && <span className="text-xs text-yellow-500 tracking-widest uppercase border-l pl-2 border-gray-700">{turnSubPhase}</span>}
          </div>
        </div>
        
        <div className="flex gap-4 items-center">
            {/* Game Timer */}
            <div className="bg-gray-800 px-3 py-1 rounded border border-gray-700 flex flex-col items-center justify-center min-w-[60px]">
                 <span className="text-[10px] text-gray-500 leading-none">TIME</span>
                 <span className="font-mono text-sm font-bold text-gray-300">
                    {Math.floor(elapsedTime / 60)}:{String(elapsedTime % 60).padStart(2, '0')}
                 </span>
            </div>

            {isSetup && (
                <div className="bg-gray-800 px-4 py-2 rounded-lg border border-blue-500/50">
                    <span className="text-blue-300 text-sm font-bold">Reserves: {playerArmies[humanPlayerId]}</span>
                </div>
            )}

            {/* Turn Timer */}
            {gamePhase !== 'GAME_OVER' && (
                <div className={`bg-gray-800 px-3 py-1 rounded border ${timeLeft <= 5 ? 'border-red-500/50 bg-red-900/10' : 'border-gray-700'} flex flex-col items-center justify-center min-w-[60px]`}>
                     <span className={`text-[10px] leading-none ${timeLeft <= 5 ? 'text-red-400' : 'text-gray-500'}`}>TURN</span>
                     <span className={`font-mono text-xl font-bold leading-none ${timeLeft <= 5 ? 'text-red-500 animate-pulse' : 'text-white'}`}>
                        {timeLeft}
                     </span>
                </div>
            )}

            <div className="bg-gray-800 px-4 py-2 rounded-lg border border-gray-700">
                <span className="text-gray-400 text-sm">Turn: </span>
                <span className={`font-bold ${humanTurn ? 'text-blue-400' : 'text-red-400'}`}>
                    {humanTurn ? 'You' : (playerProfiles[currentPlayer]?.name || `Player ${currentPlayer}`)}
                </span>
            </div>
            
            {!isSetup && humanTurn && gamePhase !== 'GAME_OVER' && turnSubPhase !== 'REINFORCE' && (
                <button 
                    onClick={actions.nextPhase}
                    className="font-bold py-2 px-4 rounded border-b-4 transition-all bg-yellow-600 hover:bg-yellow-500 border-yellow-800 active:border-b-0 active:translate-y-1 text-white"
                >
                    {getActionButtonText()}
                </button>
            )}
        </div>
      </header>

      {/* Instruction Overlay */}
      <div className="absolute top-24 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="bg-black/40 backdrop-blur-md px-6 py-2 rounded-full border border-white/10 text-white/90 font-medium shadow-xl">
             {getPhaseMessage()}
          </div>
      </div>
      
      {/* Main Content Area: Board + Sidebar */}
      <div className="flex-1 flex gap-4 max-w-7xl mx-auto w-full h-full overflow-hidden mt-2 relative">
          
          {/* Game Board Container */}
          <main className="flex-1 flex justify-center items-center border border-gray-700/50 rounded-xl bg-gradient-to-b from-gray-800 to-gray-900 shadow-2xl backdrop-blur-sm relative overflow-hidden">
            {/* Combat Log Overlay */}
            <div className="absolute top-4 left-4 z-20 w-64 pointer-events-none flex flex-col gap-1">
              {combatLog.map((log) => (
                 <div key={log.id} className="bg-black/60 p-2 rounded text-xs border-l-2 border-yellow-500 text-yellow-100 animate-fade-in">
                    {log.msg}
                 </div>
              ))}
            </div>

            {/* GAME OVER Overlay */}
            {gamePhase === 'GAME_OVER' && (
                <div className="absolute inset-0 z-50 bg-black/80 flex flex-col items-center justify-center backdrop-blur-sm">
                    <h1 className="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-orange-500 drop-shadow-[0_0_20px_rgba(234,179,8,0.5)] mb-8">
                        GAME OVER
                    </h1>
                    <div className="text-2xl text-white mb-8">
                        Mission Complete
                    </div>
                    <button 
                        onClick={onLeave}
                        className="px-8 py-4 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold text-xl shadow-xl transition-all"
                    >
                        Return to Menu
                    </button>
                </div>
            )}

            {/* DICE ROLL RESULT OVERLAY (only when human is involved) */}
            {showCombatOverlay && lastCombatResult && (
                <div className="absolute inset-0 z-40 bg-black/50 flex items-center justify-center backdrop-blur-sm animate-fade-in">
                    <div className="bg-gray-900/90 border border-gray-600 p-6 rounded-xl shadow-2xl flex flex-col items-center gap-4 transform scale-110 pointer-events-auto">
                        <h2 className="text-xl font-black text-white tracking-widest uppercase border-b border-gray-700 pb-2 w-full text-center">
                            Combat Log
                        </h2>
                        
                        <div className="flex items-center gap-8">
                            {/* Attacker Side */}
                            <div className="flex flex-col items-center gap-2">
                                <div className="flex flex-col items-center gap-1">
                                    <span className="text-blue-400 font-bold text-sm uppercase">Attacker</span>
                                    <span className="text-white font-bold text-xs">
                                        {playerProfiles[lastCombatResult.attacker]?.name || `Player ${lastCombatResult.attacker}`}
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    {lastCombatResult.attackerDice.map((val, i) => (
                                        <div key={i} className={`
                                            w-10 h-10 rounded-lg flex items-center justify-center text-xl font-black shadow-lg border-2
                                            ${i < lastCombatResult.defLoss + lastCombatResult.attLoss // Only color compared dice
                                                ? (lastCombatResult.attackerDice[i] > (lastCombatResult.defenderDice[i] || 0) 
                                                    ? 'bg-green-600 border-green-400 text-white' // Win
                                                    : 'bg-red-600 border-red-400 text-white') // Loss
                                                : 'bg-gray-700 border-gray-600 text-gray-400'} // Unused
                                        `}>
                                            {val}
                                        </div>
                                    ))}
                                </div>
                                <div className="text-red-500 font-bold text-xs">
                                    -{lastCombatResult.attLoss} Units
                                </div>
                            </div>

                            <div className="text-gray-500 font-bold text-2xl">VS</div>

                            {/* Defender Side */}
                            <div className="flex flex-col items-center gap-2">
                                <div className="flex flex-col items-center gap-1">
                                    <span className="text-red-400 font-bold text-sm uppercase">Defender</span>
                                    <span className="text-white font-bold text-xs">
                                        {playerProfiles[lastCombatResult.defender]?.name || `Player ${lastCombatResult.defender}`}
                                    </span>
                                </div>
                                <div className="flex gap-2">
                                    {lastCombatResult.defenderDice.map((val, i) => (
                                        <div key={i} className={`
                                            w-10 h-10 rounded-lg flex items-center justify-center text-xl font-black shadow-lg border-2
                                            ${i < lastCombatResult.defLoss + lastCombatResult.attLoss
                                                ? (lastCombatResult.defenderDice[i] >= (lastCombatResult.attackerDice[i] || 0) 
                                                    ? 'bg-green-600 border-green-400 text-white' // Win (Ties win for def)
                                                    : 'bg-red-600 border-red-400 text-white') // Loss
                                                : 'bg-gray-700 border-gray-600 text-gray-400'}
                                        `}>
                                            {val}
                                        </div>
                                    ))}
                                </div>
                                <div className="text-red-500 font-bold text-xs">
                                    -{lastCombatResult.defLoss} Units
                                </div>
                            </div>
                        </div>

                        {lastCombatResult.conquest && (
                            <div className="mt-2 bg-yellow-600/20 text-yellow-400 px-4 py-1 rounded border border-yellow-600/50 font-bold text-sm animate-pulse">
                                TERRITORY CONQUERED
                            </div>
                        )}

                        {/* Action Buttons */}
                        <div className="mt-4 flex gap-3">
                            {!lastCombatResult.conquest && canReAttack && (
                                <button
                                    onClick={actions.reAttack}
                                    className="px-8 py-3 bg-green-600 hover:bg-green-500 text-white rounded-lg font-bold text-sm shadow-lg transition-all transform hover:scale-105 active:scale-95"
                                >
                                    AGAIN
                                </button>
                            )}
                            <button
                                onClick={actions.clearCombatResult}
                                className="px-8 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold text-sm shadow-lg transition-all transform hover:scale-105 active:scale-95"
                            >
                                CONTINUE
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-blue-900/10 via-transparent to-transparent pointer-events-none"></div>
            
            <GameBoard 
                gameState={gameState} 
                onHexClick={actions.handleTerritoryClick} 
                playerColorMap={playerColorMap}
                mapSize={gameConfig?.mapSize}
                combatHighlight={combatHighlight}
            />
          </main>

          {/* Right Sidebar: Player Stats */}
          <aside className="w-64 flex flex-col gap-4 h-full">
              <div className="flex-1 bg-gray-800/90 backdrop-blur border border-gray-700 rounded-xl p-4 shadow-xl flex flex-col overflow-hidden">
                  <h3 className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-4 border-b border-gray-700 pb-2">
                      Commanders
                  </h3>
                  
                  <div className="flex flex-col gap-3 overflow-y-auto pr-1">
                      {activePlayerIds.map(pid => {
                          const isMe = pid === humanPlayerId;
                          const isCurrent = pid === currentPlayer;
                          const colorHex = PLAYER_COLORS_HEX[playerColorMap[pid]];
                          const stats = playerStats[pid];
                          const profile = playerProfiles[pid] || { name: 'Unknown', race: { icon: '?', name: 'Unknown' } };

                          return (
                              <div 
                                key={pid}
                                className={`
                                    relative rounded-lg overflow-hidden transition-all shrink-0 flex items-stretch h-20
                                    ${isCurrent ? 'bg-gray-700 shadow-lg translate-x-1' : 'bg-gray-800/50 opacity-80'}
                                `}
                              >
                                  {/* Left: Flag Area */}
                                  <div 
                                    className="w-16 bg-gray-900/50 flex items-center justify-center p-2 border-r border-gray-700/50 group/flag relative"
                                    title={`${profile.race.bonusName}: ${profile.race.bonusDesc}`}
                                  >
                                      <Flag race={profile.race.id} color={colorHex} seed={pid} />
                                      
                                      {/* Tooltip on Hover */}
                                      <div className="absolute left-full top-0 ml-2 w-48 bg-black/90 text-white text-[10px] p-2 rounded border border-gray-600 shadow-xl opacity-0 group-hover/flag:opacity-100 pointer-events-none z-50 transition-opacity">
                                          <div className="font-bold text-green-400 mb-1">{profile.race.bonusName}</div>
                                          <div>{profile.race.bonusDesc}</div>
                                      </div>
                                  </div>

                                  {/* Color Line */}
                                  <div className="w-1.5" style={{ backgroundColor: colorHex }}></div>

                                  {/* Right: Content */}
                                  <div className="flex-1 p-2 flex flex-col justify-center min-w-0">
                                      {/* Header */}
                                      <div className="flex justify-between items-center mb-1">
                                          <div className="flex flex-col truncate">
                                            <span className={`font-bold text-sm leading-tight truncate ${isMe ? 'text-white' : 'text-gray-300'}`}>
                                                {profile.name}
                                            </span>
                                            <span className="text-[10px] text-gray-500 uppercase leading-none">{profile.race.name}</span>
                                          </div>
                                          {isCurrent && (
                                              <span className="shrink-0 animate-pulse w-2 h-2 rounded-full bg-yellow-400 shadow-[0_0_8px_rgba(250,204,21,0.8)] ml-1"></span>
                                          )}
                                      </div>
                                      
                                      {/* Stats */}
                                      <div className="flex justify-between items-end text-xs mt-1">
                                          <div className="flex flex-col">
                                              <span className="text-gray-500 text-[10px] uppercase">Army</span>
                                              <span className="font-mono text-lg font-bold text-white leading-none">
                                                  {stats.total}
                                              </span>
                                          </div>
                                          
                                          {stats.reserve > 0 && (
                                              <div className="flex flex-col items-end">
                                                  <span className="text-gray-500 text-[10px] uppercase">Res</span>
                                                  <span className="font-mono text-green-400 font-bold leading-none">
                                                      +{stats.reserve}
                                                  </span>
                                              </div>
                                          )}
                                      </div>
                                  </div>

                                  {/* Background Gradient for Active Player */}
                                  {isCurrent && (
                                      <div 
                                        className="absolute inset-0 pointer-events-none opacity-10"
                                        style={{ background: `linear-gradient(90deg, transparent, ${colorHex} 20%, transparent)` }}
                                      />
                                  )}
                              </div>
                          );
                      })}
                  </div>
              </div>
          </aside>
      </div>
    </div>
  );
};

export default GameView;
