import React, { useEffect, useState } from 'react';
import GameBoard from './GameBoard';
import { useGameLogic } from '../hooks/useGameLogic';
import { generateMap } from '../utils/mapGenerator';
import { useAccount } from '../account/AccountContext';
import { titleName } from '../account/catalog';
import GoogleSignIn from './GoogleSignIn';
import './front-end.css';

const DEMO_CONFIG = {
  botCount: 1,
  demoStartInCombat: true,
  demoRaces: ['human', 'infernal']
};

function createDemoBoard() {
  const map = generateMap(5, 'IRREGULAR', null, 5);
  const hexes = new Map(map.visualHexes.map(hex => [hex.id, hex]));
  const distance = territory => territory.hexIds.reduce((sum, id) => {
    const { q, r } = hexes.get(id);
    return sum + q + r / 2;
  }, 0) / territory.hexIds.length;
  const ordered = map.territories.map(territory => ({ territory, x: distance(territory) }))
    .sort((a, b) => a.x - b.x);
  const front = Math.ceil(ordered.length / 2);
  return {
    ...map,
    territories: ordered.map(({ territory }, index) => ({
      ...territory,
      owner: index < front ? 1 : 2,
      units: index < front ? 8 + index % 5 : 3 + index % 4,
      isHeadquarters: index === 0 || index === ordered.length - 1
    }))
  };
}

function DemoMatch({ onFinish }) {
  const [config] = useState(() => ({
    ...DEMO_CONFIG,
    initialMapData: createDemoBoard()
  }));
  const [suspended, setSuspended] = useState(() => (
    document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ));
  const { gameState } = useGameLogic(config, { autoplay: true, suspendAutoplay: suspended });
  const { gamePhase, lastCombatResult } = gameState;

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setSuspended(document.hidden || motion.matches);
    motion.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      motion.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  useEffect(() => {
    if (gamePhase !== 'GAME_OVER' || suspended) return;
    const timer = window.setTimeout(onFinish, 3800);
    return () => clearTimeout(timer);
  }, [gamePhase, onFinish, suspended]);

  return (
    <div className="title-battle" aria-hidden="true">
      <GameBoard decorative gameState={gameState} combatHighlight={lastCombatResult} />
    </div>
  );
}

export default function MainMenu({ onNavigate }) {
  const [match, setMatch] = useState(0);
  const { account, signIn, signOut } = useAccount();
  const signInGuest = () => signIn({ id: 'guest', provider: 'guest', name: 'Guest' });
  const startPractice = () => {
    if (!account) signInGuest();
    onNavigate('TUTORIAL');
  };
  return (
    <main className="front-shell title-screen">
      <DemoMatch key={match} onFinish={() => setMatch(number => number + 1)} />
      <div className="title-content">
        <h1>Vortex <span>Wars</span></h1>
        <p>Claim territory, build your armies, and hold the line.</p>
        {account && (
          <p className="account-line">
            {account.picture && <img src={account.picture} alt="" />}
            <span>{account.name} · {titleName(account.equipped.title)}</span>
            <span className="gold-pill"><i />{account.gold} gold</span>
          </p>
        )}
        <nav aria-label="Main menu">
          {account ? (
            <>
              <button className="front-button front-primary title-play" onClick={() => onNavigate('MAP_SELECT')}>
                Play Skirmish <span aria-hidden="true">↗</span>
              </button>
              <button className="front-button" onClick={() => onNavigate('STORE')}>Store</button>
              <button className="front-button" onClick={() => onNavigate('BACKPACK')}>Backpack</button>
            </>
          ) : (
            <>
              <div className="title-play"><GoogleSignIn onCredential={signIn} /></div>
              <button className="front-button front-primary title-play" onClick={signInGuest}>Continue as guest</button>
            </>
          )}
          <button className="front-button" onClick={startPractice}>Tutorial</button>
          <button className="front-button" onClick={() => onNavigate('MAP_EDITOR')}>Map Workshop</button>
          <button className="front-button title-settings" onClick={() => onNavigate('SETTINGS')}>Settings</button>
          {account && <button className="front-button title-settings" onClick={signOut}>Sign out</button>}
        </nav>
      </div>
    </main>
  );
}
