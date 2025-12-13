import React, { useState, useEffect } from 'react';
import { gameService } from '../services/gameService';
import { auth } from '../firebase';
import { getGuestId, getGuestName } from '../utils/guestUtils';

const Lobby = ({ user, userProfile, onBack, onJoinGame, onCreateGame }) => {
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    // Subscribe to real-time updates of public games
    const unsubscribe = gameService.subscribeToPublicGames((updatedGames) => {
      setGames(updatedGames);
      setLoading(false);
      setError(null);
    });

    return () => unsubscribe();
  }, []);

  const handleJoinGame = async (gameId) => {
    try {
      let userId, displayName, photoURL;
      
      if (user) {
        // Authenticated user
        userId = user.uid;
        displayName = user.displayName || user.email;
        photoURL = user.photoURL;
      } else {
        // Guest user
        userId = getGuestId();
        displayName = getGuestName();
        photoURL = null;
      }

      await gameService.joinGame(
        gameId,
        userId,
        displayName,
        photoURL,
        'human',
        userProfile?.preferredColor || null,
        userProfile?.selectedSkins || null
      );
      onJoinGame(gameId);
    } catch (err) {
      setError(err.message || 'Failed to join game');
      console.error('Join game error:', err);
    }
  };

  const formatTimeAgo = (timestamp) => {
    if (!timestamp) return 'Just now';
    const now = new Date();
    const created = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    const diff = Math.floor((now - created) / 1000);
    
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return `${Math.floor(diff / 86400)}d ago`;
  };

  return (
    <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white relative overflow-hidden">
      {/* Background Animation */}
      <div className="absolute inset-0 z-0 opacity-20">
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-blue-500 rounded-full blur-[100px] animate-pulse"></div>
      </div>

      <div className="z-10 w-full max-w-6xl px-4 py-8">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-5xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500 drop-shadow-2xl mb-2">
            MULTIPLAYER LOBBY
          </h1>
          <p className="text-gray-400 text-sm mb-4">
            {user ? 'Create or join a public game' : 'Join any public game as a guest (no sign-in required)'}
          </p>
          <div className="flex gap-4">
            {user && (
              <button
                onClick={onCreateGame}
                className="px-6 py-3 bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 text-white rounded-lg font-bold shadow-lg transition-all transform hover:scale-105"
              >
                CREATE GAME
              </button>
            )}
            <button
              onClick={onBack}
              className="px-6 py-3 bg-gray-800 hover:bg-gray-700 text-white rounded-lg font-bold transition-colors"
            >
              BACK
            </button>
          </div>
        </div>

        {/* Error Message */}
        {error && (
          <div className="mb-4 p-4 bg-red-900/50 border border-red-700 rounded-lg text-red-200">
            {error}
          </div>
        )}

        {/* Games List */}
        <div className="bg-gray-800/90 backdrop-blur-lg border border-gray-700 rounded-2xl shadow-2xl overflow-hidden">
          {loading ? (
            <div className="p-12 text-center text-gray-400">
              <div className="animate-spin w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full mx-auto mb-4"></div>
              Loading games...
            </div>
          ) : games.length === 0 ? (
            <div className="p-12 text-center text-gray-400">
              <p className="text-xl mb-2">No active games</p>
              <p className="text-sm">
                {user ? 'Be the first to create a game!' : 'Sign in to create a game'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-gray-700">
              {games.map((game) => {
                // Get current user ID (authenticated or guest)
                const currentUserId = user ? user.uid : getGuestId();
                const isHost = game.hostId === currentUserId;
                const isJoined = game.players.some(p => p.userId === currentUserId);
                const canJoin = !isJoined && game.players.length < game.maxPlayers && game.status === 'WAITING';

                return (
                  <div
                    key={game.id}
                    className="p-6 hover:bg-gray-700/50 transition-colors"
                  >
                    <div className="flex items-center justify-between">
                      {/* Left: Game Info */}
                      <div className="flex items-center gap-6 flex-1">
                        {/* Host Avatar */}
                        <div className="flex-shrink-0">
                          {game.hostPhotoURL ? (
                            <img
                              src={game.hostPhotoURL}
                              alt={game.hostName}
                              className="w-16 h-16 rounded-full border-2 border-blue-500"
                            />
                          ) : (
                            <div className="w-16 h-16 rounded-full bg-blue-600 flex items-center justify-center text-xl font-bold border-2 border-blue-500">
                              {game.hostName ? game.hostName[0].toUpperCase() : 'H'}
                            </div>
                          )}
                        </div>

                        {/* Game Details */}
                        <div className="flex-1">
                          <div className="flex items-center gap-3 mb-2">
                            <h3 className="text-xl font-bold text-white">
                              {game.hostName}'s Game
                            </h3>
                            {isHost && (
                              <span className="px-2 py-1 bg-blue-600/30 text-blue-300 text-xs font-bold rounded">
                                HOST
                              </span>
                            )}
                            {isJoined && !isHost && (
                              <span className="px-2 py-1 bg-green-600/30 text-green-300 text-xs font-bold rounded">
                                JOINED
                              </span>
                            )}
                          </div>
                          
                          <div className="flex flex-wrap gap-4 text-sm text-gray-400">
                            <span>
                              <span className="text-gray-500">Players:</span>{' '}
                              <span className="text-white font-bold">
                                {game.players.length}/{game.maxPlayers}
                              </span>
                            </span>
                            <span>
                              <span className="text-gray-500">Bots:</span>{' '}
                              <span className="text-white font-bold">{game.botCount || 0}</span>
                            </span>
                            <span>
                              <span className="text-gray-500">Map:</span>{' '}
                              <span className="text-white font-bold">{game.mapShape}</span>
                            </span>
                            <span>
                              <span className="text-gray-500">Size:</span>{' '}
                              <span className="text-white font-bold">{game.mapSize}</span>
                            </span>
                            <span className="text-gray-500">
                              {formatTimeAgo(game.createdAt)}
                            </span>
                          </div>

                          {/* Players List */}
                          <div className="mt-3 flex flex-wrap gap-2">
                            {game.players.map((player) => (
                              <div
                                key={player.userId}
                                className="flex items-center gap-2 px-2 py-1 bg-gray-700/50 rounded text-xs"
                              >
                                {player.photoURL ? (
                                  <img
                                    src={player.photoURL}
                                    alt={player.displayName}
                                    className="w-5 h-5 rounded-full"
                                  />
                                ) : (
                                  <div className="w-5 h-5 rounded-full bg-gray-600 flex items-center justify-center text-[10px] font-bold">
                                    {player.displayName ? player.displayName[0].toUpperCase() : '?'}
                                  </div>
                                )}
                                <span className="text-gray-300">{player.displayName}</span>
                                {player.isReady && (
                                  <span className="text-green-400">✓</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Right: Action Button */}
                      <div className="flex-shrink-0 ml-4">
                        {isJoined ? (
                          <button
                            onClick={() => onJoinGame(game.id)}
                            className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-lg font-bold transition-colors"
                          >
                            ENTER GAME
                          </button>
                        ) : canJoin ? (
                          <button
                            onClick={() => handleJoinGame(game.id)}
                            className="px-6 py-3 bg-green-600 hover:bg-green-500 text-white rounded-lg font-bold transition-colors"
                          >
                            JOIN
                          </button>
                        ) : (
                          <button
                            disabled
                            className="px-6 py-3 bg-gray-700 text-gray-400 rounded-lg font-bold cursor-not-allowed"
                          >
                            FULL
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Lobby;

