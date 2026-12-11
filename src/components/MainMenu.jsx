import PlayerAvatar from './PlayerAvatar';
import React from 'react';
import VortexScene from './FloatingTiles';
import HexTitle from './HexTitle';
import { useAccount } from '../account/AccountContext';
import { titleName } from '../account/catalog';
import GoogleSignIn from './GoogleSignIn';
import './front-end.css';
import './menu-pages.css';

const links = [
  ['Store', 'STORE', 'M2 3h3l3 13h12l2-10H6 M10 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0 M20 20a1 1 0 1 1-2 0 1 1 0 1 1 2 0'],
  ['Backpack', 'BACKPACK', 'M9 5V4a3 3 0 0 1 6 0v1 M4 20V11a8 7 0 0 1 16 0v9q0 2-2 2H6q-2 0-2-2 M4 14h16 M15 14v3'],
  ['Tutorial', 'TUTORIAL', 'M1 8l11-5 11 5-11 5z M5 10v7q7 5 14 0v-7 M22 9v7'],
  ['Field Guide', 'GUIDE', 'M12 6Q7 2 2 4v16q5-2 10 1 5-3 10-1V4q-5-2-10 2v15'],
  ['Map Workshop', 'MAP_EDITOR', 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5'],
  ['Settings', 'SETTINGS', 'M10 2h4l.7 2.7 2 .8 2.5-1.2 2.5 3.6-2 2.1v4l2 2.1-2.5 3.6-2.5-1.2-2 .8L14 22h-4l-.7-2.7-2-.8-2.5 1.2-2.5-3.6 2-2.1v-4l-2-2.1 2.5-3.6 2.5 1.2 2-.8z M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0']
];

export default function MainMenu({ view: current, onNavigate, children }) {
  const home = current === 'MENU';
  const { account, signIn, signOut } = useAccount();
  const signInGuest = () => signIn({ id: 'guest', provider: 'guest', name: 'Guest' });
  function navigate(view) {
    if (view === 'TUTORIAL' && !account) signInGuest();
    onNavigate(view);
  }

  return (
    <div className="front-shell vortex-menu" data-page={current}>
      <VortexScene />
      <nav aria-label="Main menu">
        {links.slice(account ? 0 : 2).map(([label, view, path]) => (
          <button key={view} aria-current={current === view ? 'page' : undefined} onClick={() => navigate(view)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.9"
              fill="none" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
            {label}
          </button>
        ))}
      </nav>
      {home ? (
        <>
          <div className="vortex-launch">
            <HexTitle />
            {account ? (
              <div className="mode-choices">
                <button className="vortex-play" onClick={() => navigate('MAP_SELECT')}>Skirmish</button>
                <button className="vortex-play" onClick={() => navigate('CAMPAIGN')}>Campaign</button>
              </div>
            ) : (
              <div className="vortex-login">
                <button className="vortex-play" onClick={signInGuest}>Continue as guest</button>
                <GoogleSignIn onCredential={signIn} />
              </div>
            )}
          </div>
          {account && (
            <footer>
              <PlayerAvatar account={account} />
              <div>
                <strong>{account.name}</strong>
                {titleName(account.equipped.title)}
                <span className="gold-pill"><i />{account.gold} gold</span>
              </div>
              <button onClick={signOut}>Sign out</button>
            </footer>
          )}
        </>
      ) : (
        <div className="menu-stage" key={current}>
          <button className="menu-return" aria-label="Main menu" title="Main menu" onClick={() => navigate('MENU')}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" strokeLinejoin="round"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
            <span>Main menu</span>
          </button>
          {children}
        </div>
      )}
    </div>
  );
}
