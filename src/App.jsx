import React, { useEffect, useState } from 'react';
import MainMenu from './components/MainMenu';
import MapSelect from './components/MapSelect';
import MapEditor from './components/MapEditor';
import GameView from './components/GameView';
import { TRAINING_CONFIG } from './maps/training';
import ProfileSettings from './components/ProfileSettings';
import Store from './components/Store';
import { AccountProvider, useAccount } from './account/AccountContext';

function AppShell() {
  const { account, ready, markTutorialOffered } = useAccount();
  const [currentView, setCurrentView] = useState('MENU');
  const [gameConfig, setGameConfig] = useState(null);

  useEffect(() => {
    if (ready && account?.tutorialOffered === false) {
      setCurrentView('ONBOARDING');
      markTutorialOffered();
    }
  }, [ready, account?.id, account?.tutorialOffered, markTutorialOffered]);

  const handleStartGame = (config) => {
    setGameConfig({
      ...config,
      startedAt: Date.now(),
      commanderName: account.name,
      commanderTitle: account.equipped.title,
      boardBackground: account.equipped.background,
      selectedSkins: { ...config.selectedSkins, territory: account.equipped.territory },
      hqAbility: account.equipped.hqAbility,
      emblemShape: account.equipped.shape
    });
    setCurrentView('GAME');
  };

  if (!ready) return null;

  const renderView = () => {
    switch (currentView) {
      case 'MENU':
        return <MainMenu onNavigate={setCurrentView} />;

      case 'ONBOARDING':
      case 'TUTORIAL':
        return <GameView gameConfig={TRAINING_CONFIG} firstPractice={currentView === 'ONBOARDING' || account?.tutorialOffered === false} onLeave={() => setCurrentView('MENU')}
          onPracticeComplete={() => setCurrentView(account ? 'MAP_SELECT' : 'MENU')} />;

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
        return <ProfileSettings onBack={() => setCurrentView('MENU')} />;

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
