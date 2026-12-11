import PlayerAvatar from './PlayerAvatar';
import React, { useState } from 'react';
import { useAccount } from '../account/AccountContext';
import { titleName } from '../account/catalog';

export default function ProfileSettings() {
  const { account, setName } = useAccount();
  const [draft, setDraft] = useState(account?.name || '');
  const [status, setStatus] = useState(null);

  const save = async event => {
    event.preventDefault();
    try {
      const { validateCommanderName } = await import('../utils/commanderName');
      const { name, error } = validateCommanderName(draft);
      if (error) {
        setStatus({ error });
        return;
      }
      setName(name);
      setDraft(name);
      setStatus({ saved: true });
    } catch {
      setStatus({ error: 'Could not check your name. Try again.' });
    }
  };

  return (
    <main className="profile-settings">
      <h1>Settings</h1>
      {account ? (
        <div className="profile-layout">
          <div className="profile-identity">
            <PlayerAvatar account={account} />
            <div><strong>{account.name}</strong>{titleName(account.equipped.title)}</div>
          </div>
          <form className="training-name-form" onSubmit={save}>
            <label htmlFor="settings-commander-name">Commander name</label>
            <input id="settings-commander-name" value={draft} maxLength={40} onChange={event => {
              setDraft(event.target.value);
              setStatus(null);
            }} aria-invalid={Boolean(status?.error)} aria-describedby={status?.error ? 'settings-name-error' : undefined} />
            {status?.error && <p id="settings-name-error" role="alert">{status.error}</p>}
            {status?.saved && <p role="status">Commander name saved.</p>}
            <button className="front-button front-primary" disabled={!draft.trim() || draft.trim() === account.name}>Save name</button>
          </form>
        </div>
      ) : <p>Sign in or continue as guest to set a commander name.</p>}
    </main>
  );
}
