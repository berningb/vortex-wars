import React, { useState, useEffect } from 'react';
import { gameService } from '../services/gameService';
import { RACES } from '../constants/races';
import { TERRITORY_SKINS, RACE_SKINS, NAMEPLATE_SKINS } from '../constants/skins';
import { getGuestId, getGuestName, isGuestId } from '../utils/guestUtils';
import { generateMap } from '../utils/mapGenerator';

const GameWaitingRoom = ({ gameId, user, onStartGame, onLeave }) => {
  const [game, setGame] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!gameId) return;

    const unsubscribe = gameService.subscribeToGame(gameId, (gameData) => {
      if (gameData) {
        setGame(gameData);
        setLoading(false);
        setError(null);

        // If game has started, trigger start
        if (gameData.status === 'IN_PROGRESS' && gameData.gameState) {
          onStartGame(gameData);
        }
      } else {
        setError('Game not found');
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [gameId, onStartGame]);

  const handleReady = async () => {
    if (!game) return;

    // Get current user ID (authenticated or guest)
    const currentUserId = user ? user.uid : getGuestId();
    const player = game.players.find(p => p.userId === currentUserId);
    
    if (!player) return;

    try {
      await gameService.setPlayerReady(gameId, currentUserId, !player.isReady);
    } catch (err) {
      setError(err.message || 'Failed to update ready status');
    }
  };

  const handleColorChange = async (color) => {
    if (!game) return;

    // Get current user ID (authenticated or guest)
    const currentUserId = user ? user.uid : getGuestId();
    const player = game.players.find(p => p.userId === currentUserId);
    
    if (!player) return;

    // Check if color is already taken
    const colorTaken = game.players.some(p => p.userId !== currentUserId && p.color === color);
    if (colorTaken) {
      setError('Color is already taken by another player');
      return;
    }

    try {
      await gameService.updatePlayerColor(gameId, currentUserId, color);
      setError(null);
    } catch (err) {
      setError(err.message || 'Failed to update color');
    }
  };

  const handleStartGame = async () => {
    // Only authenticated users can create/start games, so check for user
    if (!user || !game || game.hostId !== user.uid) return;

    // Check if all players are ready
    const allReady = game.players.every(p => p.isReady);
    if (!allReady) {
      setError('All players must be ready to start');
      return;
    }

    // Generate map if not already generated
    const mapData = game.initialMapData || generateMap(
      game.mapSize,
      game.mapShape,
      null,
      game.territorySize
    );

    // Store original player colors for reference (so bots keep original colors when players leave)
    const playerColors = {};
    game.players.forEach(player => {
      playerColors[player.playerId] = player.color || 1;
    });

    // Initialize game state
    const gameState = {
      territories: mapData.territories.map(t => ({
        ...t,
        owner: 0,
        units: 0
      })),
      visualHexes: mapData.visualHexes,
      gamePhase: 'SETUP_SELECTION',
      turnSubPhase: null,
      currentPlayer: 1,
      playerArmies: {},
      reinforcementsAvailable: 0,
      combatLog: [],
      selectedTerritoryId: null,
      lastCombatResult: null,
      canReAttack: false,
      playerColors: playerColors // Store original colors
    };

    // Initialize player armies
    const totalPlayers = game.players.length + (game.botCount || 0);
    const initialArmies = 15; // Same as single player
    game.players.forEach(player => {
      gameState.playerArmies[player.playerId] = initialArmies;
    });

    try {
      await gameService.startGame(gameId, gameState);
      // The subscription will detect status change and call onStartGame
    } catch (err) {
      setError(err.message || 'Failed to start game');
    }
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center text-white bg-gray-900">
        <div className="text-center">
          <div className="animate-spin w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-4"></div>
          <p>Loading game room...</p>
        </div>
      </div>
    );
  }

  if (error && !game) {
    return (
      <div className="h-screen flex items-center justify-center text-white bg-gray-900">
        <div className="text-center">
          <p className="text-red-400 mb-4">{error}</p>
          <button
            onClick={onLeave}
            className="px-6 py-3 bg-gray-800 hover:bg-gray-700 rounded-lg font-bold"
          >
            Back to Menu
          </button>
        </div>
      </div>
    );
  }

  if (!game) return null;

  // Get current user ID (authenticated or guest)
  const currentUserId = user ? user.uid : getGuestId();
  const isHost = game.hostId === currentUserId;
  const currentPlayer = game.players.find(p => p.userId === currentUserId);
  const allReady = game.players.length > 0 && game.players.every(p => p.isReady);
  const canStart = isHost && allReady && game.players.length >= 2;

  return (
    <div className="h-screen flex items-center justify-center bg-gray-900 text-white relative overflow-hidden">
      {/* Background Animation */}
      <div className="absolute inset-0 z-0 opacity-20">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-blue-500 rounded-full blur-[100px] animate-pulse"></div>
      </div>

      <div className="z-10 w-full max-w-4xl px-4">
        {/* Header */}
        <div className="text-center mb-8">
          <h1 className="text-5xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500 drop-shadow-2xl mb-2">
            GAME ROOM
          </h1>
          <p className="text-gray-400">Waiting for players...</p>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-4 p-4 bg-red-900/50 border border-red-700 rounded-lg text-red-200 text-center">
            {error}
          </div>
        )}

        {/* Game Settings */}
        <div className="bg-gray-800/90 backdrop-blur-lg border border-gray-700 rounded-2xl p-6 mb-6">
          <h2 className="text-xl font-bold mb-4 text-gray-300">Game Settings</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
            <div>
              <span className="text-gray-500">Map:</span>
              <span className="text-white font-bold ml-2">{game.mapShape}</span>
            </div>
            <div>
              <span className="text-gray-500">Size:</span>
              <span className="text-white font-bold ml-2">{game.mapSize}</span>
            </div>
            <div>
              <span className="text-gray-500">Bots:</span>
              <span className="text-white font-bold ml-2">{game.botCount || 0}</span>
            </div>
            <div>
              <span className="text-gray-500">Max Players:</span>
              <span className="text-white font-bold ml-2">{game.maxPlayers}</span>
            </div>
          </div>
        </div>

        {/* Players List */}
        <div className="bg-gray-800/90 backdrop-blur-lg border border-gray-700 rounded-2xl p-6 mb-6">
          <h2 className="text-xl font-bold mb-4 text-gray-300">
            Players ({game.players.length}/{game.maxPlayers})
          </h2>
          <div className="space-y-3">
            {game.players.map((player) => {
              const race = RACES.find(r => r.id === player.race) || RACES[0];
              const territorySkin = TERRITORY_SKINS.find(s => s.id === player.selectedSkins?.territory);
              const raceSkin = RACE_SKINS.find(s => s.id === player.selectedSkins?.race);
              const nameplateSkin = NAMEPLATE_SKINS.find(s => s.id === player.selectedSkins?.nameplate);
              const isMe = user && player.userId === user.uid;
              const isHostPlayer = player.userId === game.hostId;

              return (
                <div
                  key={player.userId}
                  className={`
                    flex items-center gap-4 p-4 rounded-lg border transition-all
                    ${isMe ? 'bg-blue-900/30 border-blue-500' : 'bg-gray-700/50 border-gray-600'}
                    ${player.isReady ? 'opacity-100' : 'opacity-70'}
                  `}
                >
                  {/* Avatar */}
                  {player.photoURL ? (
                    <img
                      src={player.photoURL}
                      alt={player.displayName}
                      className="w-12 h-12 rounded-full border-2 border-blue-500"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-blue-600 flex items-center justify-center text-lg font-bold border-2 border-blue-500">
                      {player.displayName ? player.displayName[0].toUpperCase() : '?'}
                    </div>
                  )}

                  {/* Player Info */}
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-bold text-white">{player.displayName}</span>
                      {isHostPlayer && (
                        <span className="px-2 py-0.5 bg-blue-600/30 text-blue-300 text-xs font-bold rounded">
                          HOST
                        </span>
                      )}
                      {isMe && (
                        <span className="px-2 py-0.5 bg-green-600/30 text-green-300 text-xs font-bold rounded">
                          YOU
                        </span>
                      )}
                      {isGuestId(player.userId) && (
                        <span className="px-2 py-0.5 bg-gray-600/30 text-gray-300 text-xs font-bold rounded">
                          GUEST
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-sm text-gray-400">
                      <span>{race.icon}</span>
                      <span>{race.name}</span>
                    </div>
                  {player.selectedSkins && (
                    <div className="mt-2 text-[11px] text-gray-400 flex flex-wrap gap-2">
                      {territorySkin && (
                        <span className="px-2 py-1 bg-gray-800 rounded border border-gray-700">
                          Territory: <span className="text-blue-300 font-semibold">{territorySkin.name}</span>
                        </span>
                      )}
                      {raceSkin && (
                        <span className="px-2 py-1 bg-gray-800 rounded border border-gray-700">
                          Race: <span className="text-purple-300 font-semibold">{raceSkin.name}</span>
                        </span>
                      )}
                      {nameplateSkin && (
                        <span className="px-2 py-1 bg-gray-800 rounded border border-gray-700">
                          Nameplate: <span className="text-emerald-300 font-semibold">{nameplateSkin.name}</span>
                        </span>
                      )}
                    </div>
                  )}
                  </div>

                  {/* Ready Status and Color Picker */}
                  <div className="flex items-center gap-2">
                    {player.isReady ? (
                      <span className="px-4 py-2 bg-green-600 text-white rounded-lg font-bold text-sm">
                        READY ✓
                      </span>
                    ) : (
                      <span className="px-4 py-2 bg-gray-600 text-gray-300 rounded-lg font-bold text-sm">
                        NOT READY
                      </span>
                    )}
                    {isMe && (
                      <div className="flex items-center gap-1 ml-2">
                        {[1, 2, 3, 4].map(colorId => {
                          const colorHex = colorId === 1 ? '#2563eb' : colorId === 2 ? '#dc2626' : colorId === 3 ? '#16a34a' : '#9333ea';
                          const isSelected = player.color === colorId;
                          const isTaken = game.players.some(p => p.userId !== currentUserId && p.color === colorId);
                          
                          return (
                            <button
                              key={colorId}
                              onClick={() => !isTaken && handleColorChange(colorId)}
                              disabled={isTaken}
                              className={`
                                w-6 h-6 rounded-full border-2 transition-all
                                ${isSelected ? 'border-white scale-110 shadow-lg' : 'border-gray-600'}
                                ${isTaken ? 'opacity-30 cursor-not-allowed' : 'hover:scale-110 cursor-pointer'}
                              `}
                              style={{ backgroundColor: colorHex }}
                              title={isTaken ? 'Color taken' : `Select color ${colorId}`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-4 justify-center">
          {currentPlayer && (
            <button
              onClick={handleReady}
              className={`
                px-8 py-4 rounded-xl font-bold text-lg transition-all transform hover:scale-105
                ${currentPlayer.isReady
                  ? 'bg-yellow-600 hover:bg-yellow-500 text-white'
                  : 'bg-green-600 hover:bg-green-500 text-white'
                }
              `}
            >
              {currentPlayer.isReady ? 'NOT READY' : 'READY'}
            </button>
          )}

          {canStart && (
            <button
              onClick={handleStartGame}
              className="px-8 py-4 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white rounded-xl font-bold text-lg shadow-lg transition-all transform hover:scale-105"
            >
              START GAME
            </button>
          )}

          <button
            onClick={onLeave}
            className="px-8 py-4 bg-gray-800 hover:bg-gray-700 text-white rounded-xl font-bold text-lg transition-colors"
          >
            LEAVE
          </button>
        </div>
      </div>
    </div>
  );
};

export default GameWaitingRoom;

