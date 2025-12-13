import React, { useState, useEffect } from 'react';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';
import { auth } from './firebase';
import { userService } from './services/userService';
import { gameService } from './services/gameService';
import { getGuestId } from './utils/guestUtils';
import MainMenu from './components/MainMenu';
import MapSelect from './components/MapSelect';
import MapEditor from './components/MapEditor';
import GameView from './components/GameView';
import Lobby from './components/Lobby';
import GameWaitingRoom from './components/GameWaitingRoom';
import Profile from './components/Profile';
import Shop from './components/Shop';

function App() {
  const [currentView, setCurrentView] = useState('MENU'); // MENU, MAP_SELECT, GAME, PROFILE, SHOP, SETTINGS, MAP_EDITOR, LOBBY, CREATE_MULTIPLAYER
  const [gameConfig, setGameConfig] = useState(null);
  const [currentGameId, setCurrentGameId] = useState(null);
  const [isMultiplayer, setIsMultiplayer] = useState(false);
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [networkError, setNetworkError] = useState(null);

  const refreshUserProfile = async (uid) => {
    if (!uid) return;
    try {
        const timeoutPromise = new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Request timed out')), 10000)
        );
        
        const profile = await Promise.race([
            userService.getUserProfile(uid),
            timeoutPromise
        ]);
        
        setUserProfile(profile);
        setNetworkError(null);
    } catch (error) {
        console.error("Error fetching user profile:", error);
        // Don't clear profile on refresh error to avoid UI flicker if it's just a transient issue
        
        if (error.code === 'unavailable' || error.message?.includes('BLOCKED_BY_CLIENT')) {
            setNetworkError("Connection to game server blocked. Please disable ad-blockers or privacy extensions for this site.");
        } else if (error.message?.includes('offline')) {
             setNetworkError("You are currently offline. Please check your internet connection.");
        } else if (error.message === 'Request timed out') {
             setNetworkError("Connection timed out. Please check your internet connection.");
        }
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
          await refreshUserProfile(currentUser.uid);
      } else {
          setUserProfile(null);
          setNetworkError(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleLogin = async () => {
    const provider = new GoogleAuthProvider();
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login failed:", error);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const handleStartGame = (config) => {
    setGameConfig(config);
    setIsMultiplayer(false);
    setCurrentGameId(null);
    setCurrentView('GAME');
  };

  const handleCreateMultiplayerGame = async (config) => {
    if (!user) {
      alert('Please sign in to create a multiplayer game');
      return;
    }

    try {
      const gameId = await gameService.createGame(
        user.uid,
        user.displayName || user.email,
        user.photoURL,
        {
          ...config,
          maxPlayers: config.maxPlayers || 4,
          selectedSkins: userProfile?.selectedSkins || null
        }
      );
      setCurrentGameId(gameId);
      setGameConfig({ ...config, gameId, isMultiplayer: true });
      setIsMultiplayer(true);
      setCurrentView('WAITING_ROOM');
    } catch (error) {
      console.error('Failed to create game:', error);
      setNetworkError('Failed to create game: ' + (error.message || 'Unknown error'));
    }
  };

  const handleJoinGame = (gameId) => {
    setCurrentGameId(gameId);
    setIsMultiplayer(true);
    setCurrentView('WAITING_ROOM');
  };

  // Get guest ID for multiplayer games if user is not signed in
  const getCurrentUserId = () => {
    if (user) return user.uid;
    return getGuestId();
  };

  const handleStartMultiplayerGame = (gameData) => {
    // Load game config from game data
    setGameConfig({
      ...gameData,
      gameId: gameData.id,
      isMultiplayer: true,
      initialMapData: gameData.gameState ? {
        territories: gameData.gameState.territories,
        visualHexes: gameData.gameState.visualHexes
      } : null
    });
    setCurrentView('GAME');
  };

  const renderView = () => {
    if (loading) return <div className="h-screen flex items-center justify-center text-white bg-gray-900">Loading...</div>;

    switch (currentView) {
      case 'MENU':
        return <MainMenu onNavigate={setCurrentView} user={user} userProfile={userProfile} onLogin={handleLogin} onLogout={handleLogout} />;
      
      case 'MAP_SELECT':
        return <MapSelect onStartGame={handleStartGame} onBack={() => setCurrentView('MENU')} userProfile={userProfile} />;
      
      case 'LOBBY':
        return (
          <Lobby
            user={user}
            userProfile={userProfile}
            onBack={() => setCurrentView('MENU')}
            onJoinGame={handleJoinGame}
            onCreateGame={() => setCurrentView('CREATE_MULTIPLAYER')}
          />
        );
      
      case 'CREATE_MULTIPLAYER':
        return (
          <MapSelect
            onStartGame={handleCreateMultiplayerGame}
            onBack={() => setCurrentView('LOBBY')}
            isMultiplayer={true}
            userProfile={userProfile}
          />
        );
      
      case 'WAITING_ROOM':
        return (
          <GameWaitingRoom
            gameId={currentGameId}
            user={user}
            onStartGame={handleStartMultiplayerGame}
            onLeave={async () => {
              if (currentGameId) {
                const userId = user ? user.uid : getGuestId();
                await gameService.leaveGame(currentGameId, userId).catch(console.error);
              }
              setCurrentView('LOBBY');
              setCurrentGameId(null);
              setIsMultiplayer(false);
            }}
          />
        );
      
      case 'MAP_EDITOR':
        return <MapEditor onBack={() => setCurrentView('MENU')} />;
      
      case 'GAME':
        return (
          <GameView
            gameConfig={gameConfig}
            user={user}
            gameId={currentGameId}
            isMultiplayer={isMultiplayer}
            onLeave={async () => {
              if (isMultiplayer && currentGameId) {
                const userId = user ? user.uid : getGuestId();
                await gameService.leaveGame(currentGameId, userId).catch(console.error);
              }
              setCurrentView('MENU');
              setCurrentGameId(null);
              setIsMultiplayer(false);
            }}
          />
        );

      case 'PROFILE':
        return (
          <Profile 
            user={user} 
            userProfile={userProfile} 
            onBack={() => setCurrentView('MENU')} 
            onProfileUpdate={() => refreshUserProfile(user?.uid)}
          />
        );

      case 'SHOP':
        return (
          <Shop
            user={user}
            userProfile={userProfile}
            onBack={() => setCurrentView('MENU')}
            onProfileUpdate={() => refreshUserProfile(user?.uid)}
          />
        );

      case 'SETTINGS':
        return (
            <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white">
                <h1 className="text-4xl font-bold mb-4 text-gray-500">{currentView}</h1>
                <p className="mb-8">Under Construction</p>
                <button onClick={() => setCurrentView('MENU')} className="px-6 py-2 bg-gray-800 rounded hover:bg-gray-700">Back</button>
            </div>
        );
        
      default:
        return <MainMenu onNavigate={setCurrentView} user={user} onLogin={handleLogin} onLogout={handleLogout} />;
    }
  };

  return (
    <div className="font-sans antialiased h-screen w-screen overflow-hidden bg-gray-950">
       {networkError && (
          <div className="absolute top-0 left-0 w-full bg-red-600 text-white p-2 text-center z-50">
             {networkError}
          </div>
       )}
       {renderView()}
    </div>
  );
}

export default App;
