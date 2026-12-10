import React, { useState } from 'react';
import MainMenu from './components/MainMenu';
import MapSelect from './components/MapSelect';
import MapEditor from './components/MapEditor';
import GameView from './components/GameView';
import Store from './components/Store';
import { AccountProvider, useAccount } from './account/AccountContext';

function AppShell() {
  const { account, ready } = useAccount();
  const [currentView, setCurrentView] = useState('MENU');
  const [gameConfig, setGameConfig] = useState(null);

  const handleStartGame = (config) => {
    setGameConfig({
      ...config,
      startedAt: Date.now(),
      commanderName: account.name,
      commanderTitle: account.equipped.title,
      boardBackground: account.equipped.background,
      selectedSkins: { ...config.selectedSkins, territory: account.equipped.territory },
      emblemShape: account.equipped.shape
    });
    setCurrentView('GAME');
  };

  if (!ready) return null;

  const renderView = () => {
    switch (currentView) {
      case 'MENU':
        return <MainMenu onNavigate={setCurrentView} />;

      case 'MAP_SELECT':
        return <MapSelect onStartGame={handleStartGame} onBack={() => setCurrentView('MENU')} />;

      case 'STORE':
        return <Store onBack={() => setCurrentView('MENU')} onOpenPack={() => setCurrentView('BACKPACK')} />;

      case 'BACKPACK':
        return (
          <Store
            mode="backpack"
            onBack={() => setCurrentView('MENU')}
            onOpenStore={() => setCurrentView('STORE')}
          />
        );

      case 'MAP_EDITOR':
        return <MapEditor onBack={() => setCurrentView('MENU')} />;

      case 'GAME':
        return (
          <GameView
            gameConfig={gameConfig}
            onLeave={() => {
              setCurrentView('MENU');
              setGameConfig(null);
            }}
          />
        );

      case 'SETTINGS':
        return (
          <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white">
            <h1 className="text-4xl font-bold mb-4 text-gray-500">SETTINGS</h1>
            <p className="mb-8">Under Construction</p>
            <button onClick={() => setCurrentView('MENU')} className="px-6 py-2 bg-gray-800 rounded hover:bg-gray-700">Back</button>
          </div>
        );

      default:
        return <MainMenu onNavigate={setCurrentView} />;
    }
  };

  return (
    <div className="font-sans antialiased h-screen w-screen overflow-hidden bg-gray-950">
      {renderView()}
    </div>
  );
}

export default function App() {
  return (
    <AccountProvider>
      <AppShell />
    </AccountProvider>
  );
}
