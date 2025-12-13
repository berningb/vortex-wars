import { collection, addDoc, doc, getDoc, updateDoc, deleteDoc, query, where, getDocs, onSnapshot, serverTimestamp, arrayUnion, arrayRemove } from 'firebase/firestore';
import { db } from '../firebase';

export const gameService = {
  /**
   * Creates a new multiplayer game room
   */
  async createGame(hostUserId, hostDisplayName, hostPhotoURL, config) {
    try {
      const gameData = {
        hostId: hostUserId,
        hostName: hostDisplayName,
        hostPhotoURL: hostPhotoURL,
        status: 'WAITING', // WAITING, IN_PROGRESS, FINISHED
        visibility: 'PUBLIC', // PUBLIC, PRIVATE
        players: [{
          userId: hostUserId,
          displayName: hostDisplayName,
          photoURL: hostPhotoURL,
          playerId: 1, // Host is always player 1
          isReady: false,
          race: config?.playerRace || 'human',
          color: config?.playerColor || 1,
          selectedSkins: config?.selectedSkins || null
        }],
        maxPlayers: config?.maxPlayers || 4,
        botCount: config?.botCount || 0,
        mapSize: config?.mapSize || 12,
        mapShape: config?.mapShape || 'IRREGULAR',
        territorySize: config?.territorySize || 4,
        reserveMode: config?.reserveMode || 'TURN',
        initialMapData: config?.initialMapData || null,
        gameState: null, // Will be set when game starts
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'games'), gameData);
      return docRef.id;
    } catch (error) {
      console.error("Error creating game:", error);
      throw error;
    }
  },

  /**
   * Gets a game by ID
   */
  async getGame(gameId) {
    try {
      const gameDoc = await getDoc(doc(db, 'games', gameId));
      if (gameDoc.exists()) {
        return { id: gameDoc.id, ...gameDoc.data() };
      }
      return null;
    } catch (error) {
      console.error("Error getting game:", error);
      throw error;
    }
  },

  /**
   * Joins a game (supports both authenticated users and guests)
   */
  async joinGame(gameId, userId, displayName, photoURL = null, race = 'human', color = null, selectedSkins = null) {
    try {
      const gameRef = doc(db, 'games', gameId);
      const gameSnap = await getDoc(gameRef);
      
      if (!gameSnap.exists()) {
        throw new Error('Game not found');
      }

      const game = gameSnap.data();
      
      // Check if game is joinable
      if (game.status !== 'WAITING') {
        throw new Error('Game is not accepting new players');
      }

      if (game.players.length >= game.maxPlayers) {
        throw new Error('Game is full');
      }

      // Check if user is already in the game
      if (game.players.some(p => p.userId === userId)) {
        return; // Already joined
      }

      // Assign next available player ID
      const existingPlayerIds = game.players.map(p => p.playerId).sort((a, b) => a - b);
      let newPlayerId = 1;
      for (let i = 0; i < existingPlayerIds.length; i++) {
        if (existingPlayerIds[i] === newPlayerId) {
          newPlayerId++;
        } else {
          break;
        }
      }

      // Assign color if not provided or if provided color is taken
      const usedColors = game.players.map(p => p.color);
      
      if (!color || usedColors.includes(color)) {
        const availableColors = [1, 2, 3, 4].filter(c => !usedColors.includes(c));
        // If preferred color was taken, try to give it up and take another
        // If preferred color wasn't provided, just take first available
        color = availableColors[0] || 1;
      }

      const newPlayer = {
        userId,
        displayName,
        photoURL,
        playerId: newPlayerId,
        isReady: false,
        race,
        color,
        selectedSkins: selectedSkins || null
      };

      await updateDoc(gameRef, {
        players: arrayUnion(newPlayer),
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Error joining game:", error);
      throw error;
    }
  },

  /**
   * Leaves a game
   */
  async leaveGame(gameId, userId) {
    try {
      const gameRef = doc(db, 'games', gameId);
      const gameSnap = await getDoc(gameRef);
      
      if (!gameSnap.exists()) {
        return;
      }

      const game = gameSnap.data();
      const playerToRemove = game.players.find(p => p.userId === userId);
      
      if (!playerToRemove) {
        return; // Not in game
      }

      // If game is in progress, convert player to bot instead of removing (even if host)
      if (game.status === 'IN_PROGRESS' && game.gameState) {
        const playerId = playerToRemove.playerId;
        const updatedPlayers = game.players.filter(p => p.userId !== userId);
        
        // If host leaves, transfer host to the first remaining player
        let updates = {
          players: updatedPlayers,
          botCount: (game.botCount || 0) + 1,
          updatedAt: serverTimestamp()
        };
        
        if (game.hostId === userId && updatedPlayers.length > 0) {
          // Transfer host to first remaining player
          updates.hostId = updatedPlayers[0].userId;
          updates.hostName = updatedPlayers[0].displayName;
          updates.hostPhotoURL = updatedPlayers[0].photoURL;
        }
        
        await updateDoc(gameRef, updates);
        
        // Note: The game logic hook will handle converting the player profile to a bot
        // when it detects the player is no longer in the players list but has territories
      } else {
        // Game not started yet
        if (game.hostId === userId) {
          // If host leaves before game starts, delete the game
          await deleteDoc(gameRef);
        } else {
          // Just remove player
          await updateDoc(gameRef, {
            players: game.players.filter(p => p.userId !== userId),
            updatedAt: serverTimestamp()
          });
        }
      }
    } catch (error) {
      console.error("Error leaving game:", error);
      throw error;
    }
  },

  /**
   * Sets player ready status
   */
  async setPlayerReady(gameId, userId, isReady) {
    try {
      const gameRef = doc(db, 'games', gameId);
      const gameSnap = await getDoc(gameRef);
      
      if (!gameSnap.exists()) {
        throw new Error('Game not found');
      }

      const game = gameSnap.data();
      const updatedPlayers = game.players.map(p => 
        p.userId === userId ? { ...p, isReady } : p
      );

      await updateDoc(gameRef, {
        players: updatedPlayers,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Error setting player ready:", error);
      throw error;
    }
  },

  /**
   * Updates player color
   */
  async updatePlayerColor(gameId, userId, color) {
    try {
      const gameRef = doc(db, 'games', gameId);
      const gameSnap = await getDoc(gameRef);
      
      if (!gameSnap.exists()) {
        throw new Error('Game not found');
      }

      const game = gameSnap.data();
      
      // Check if color is already taken by another player
      const colorTaken = game.players.some(p => p.userId !== userId && p.color === color);
      if (colorTaken) {
        throw new Error('Color is already taken by another player');
      }

      const updatedPlayers = game.players.map(p => 
        p.userId === userId ? { ...p, color } : p
      );

      await updateDoc(gameRef, {
        players: updatedPlayers,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Error updating player color:", error);
      throw error;
    }
  },

  /**
   * Starts the game (host only)
   */
  async startGame(gameId, gameState) {
    try {
      const gameRef = doc(db, 'games', gameId);
      await updateDoc(gameRef, {
        status: 'IN_PROGRESS',
        gameState,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      console.error("Error starting game:", error);
      throw error;
    }
  },

  /**
   * Updates game state during gameplay
   */
  async updateGameState(gameId, gameState) {
    try {
      const gameRef = doc(db, 'games', gameId);
      const gameSnap = await getDoc(gameRef);
      
      // Check if game document exists before updating
      if (!gameSnap.exists()) {
        console.warn(`Game document ${gameId} does not exist, cannot update game state`);
        return; // Silently fail if game doesn't exist (might have been deleted)
      }
      
      await updateDoc(gameRef, {
        gameState,
        updatedAt: serverTimestamp()
      });
    } catch (error) {
      // If document doesn't exist, don't throw (game might have been deleted)
      if (error.code === 'not-found' || error.message?.includes('No document to update')) {
        console.warn(`Game document ${gameId} no longer exists`);
        return;
      }
      console.error("Error updating game state:", error);
      throw error;
    }
  },

  /**
   * Gets all public waiting games
   */
  async getPublicGames() {
    try {
      const q = query(
        collection(db, 'games'),
        where('status', '==', 'WAITING'),
        where('visibility', '==', 'PUBLIC')
      );
      const querySnapshot = await getDocs(q);
      return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    } catch (error) {
      console.error("Error getting public games:", error);
      throw error;
    }
  },

  /**
   * Subscribes to public games (real-time updates)
   */
  subscribeToPublicGames(callback) {
    const q = query(
      collection(db, 'games'),
      where('status', '==', 'WAITING'),
      where('visibility', '==', 'PUBLIC')
    );
    
    return onSnapshot(q, (snapshot) => {
      const games = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      callback(games);
    }, (error) => {
      console.error("Error subscribing to games:", error);
      callback([]);
    });
  },

  /**
   * Subscribes to a specific game (real-time updates)
   */
  subscribeToGame(gameId, callback) {
    const gameRef = doc(db, 'games', gameId);
    
    return onSnapshot(gameRef, (snapshot) => {
      if (snapshot.exists()) {
        callback({ id: snapshot.id, ...snapshot.data() });
      } else {
        callback(null);
      }
    }, (error) => {
      console.error("Error subscribing to game:", error);
      callback(null);
    });
  }
};

