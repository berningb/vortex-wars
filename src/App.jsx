import Campaign from './components/Campaign';
import { canLaunch } from './maps/campaign';
import React, { useEffect, useState } from 'react';
import MainMenu from './components/MainMenu';
import MapSelect from './components/MapSelect';
import MapEditor from './components/MapEditor';
import GameView from './components/GameView';
import { TRAINING_CONFIG } from './maps/training';
import ProfileSettings from './components/ProfileSettings';
import FieldGuide from './components/FieldGuide';
import Store from './components/Store';
import { AccountProvider, useAccount } from './account/AccountContext';

function AppShell() {
  const { account, ready, markTutorialOffered } = useAccount();
  const [currentView, setCurrentView] = useState('MENU');
  const [gameConfig, setGameConfig] = useState(null);

  useEffect(() => {
    if (currentView === 'TUTORIAL' && ready && account?.tutorialOffered === false) {
      setCurrentView('ONBOARDING');
      markTutorialOffered();
    }
  }, [currentView, ready, account?.tutorialOffered, markTutorialOffered]);

  const handleStartGame = (config) => {
    if (config.campaignIndex != null && !canLaunch(account.campaignHexes, config.campaignIndex)) return;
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
      case 'ONBOARDING':
      case 'TUTORIAL':
        return <GameView gameConfig={TRAINING_CONFIG} firstPractice={currentView === 'ONBOARDING' || account?.tutorialOffered === false} onLeave={() => setCurrentView('MENU')}
          onPracticeComplete={() => setCurrentView(account ? 'MAP_SELECT' : 'MENU')} />;

      case 'GAME':
        return (
          <GameView
            gameConfig={gameConfig}
            onLeave={() => {
              setCurrentView(gameConfig.campaignIndex != null ? 'CAMPAIGN' : 'MENU');
              setGameConfig(null);
            }}
          />
        );

      default:
        return (
          <MainMenu view={currentView} onNavigate={setCurrentView}>
            {currentView === 'CAMPAIGN' && <Campaign onStartGame={handleStartGame} />}
            {currentView === 'MAP_SELECT' && <MapSelect onStartGame={handleStartGame} />}
            {currentView === 'STORE' && <Store />}
            {currentView === 'BACKPACK' && <Store mode="backpack" />}
            {currentView === 'GUIDE' && <FieldGuide inline onClose={() => setCurrentView('MENU')} />}
            {currentView === 'MAP_EDITOR' && <MapEditor />}
            {currentView === 'SETTINGS' && <ProfileSettings />}
          </MainMenu>
        );
    }
  };

  return (
    <div className="font-sans antialiased game-viewport h-screen w-screen overflow-hidden bg-gray-950">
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
