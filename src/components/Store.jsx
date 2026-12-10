import React, { useMemo, useRef, useState } from 'react';
import { RACES } from '../constants/races';
import { useAccount } from '../account/AccountContext';
import { BACKGROUNDS, SHAPES, TITLES, racePrice, titleName } from '../account/catalog';
import GameBoard from './GameBoard';
import ArmyBadge from './ArmyBadge';
import { TERRITORY_SKINS } from '../constants/skins';
import './front-end.css';
import './match.css';
import './store.css';

const TABS = [
  ['races', 'Races'],
  ['titles', 'Titles'],
  ['shapes', 'Badges'],
  ['territories', 'Territory designs'],
  ['backgrounds', 'Board themes']
];
const PACK_TABS = [['all', 'All'], ...TABS];
const OWNERSHIP = [
  ['all', 'Everything'],
  ['owned', 'Owned'],
  ['locked', 'Not owned']
];

const SHELVES = {
  titles: TITLES.map(item => ({ ...item, slot: 'titles' })),
  shapes: SHAPES.map(item => ({ ...item, slot: 'shapes' })),
  backgrounds: BACKGROUNDS.map(item => ({ ...item, slot: 'backgrounds' })),
  territories: TERRITORY_SKINS.map(item => ({ ...item, slot: 'territories' })),
  races: RACES.map(race => ({ ...race, slot: 'races', price: racePrice(race.id), description: race.summary }))
};

const EQUIPMENT_SLOTS = { titles: 'title', shapes: 'shape', backgrounds: 'background', territories: 'territory' };
const PREVIEW_HEXES = [[0, 0, 0], [-1, 0, 0], [0, -1, 0], [1, -1, 0], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
const PREVIEW_MAP = {
  visualHexes: PREVIEW_HEXES.map(([q, r, territoryId]) => ({ id: [q, r, -q - r].join(','), q, r, s: -q - r, territoryId })),
  territories: [{ id: 0, owner: 1, units: 8 }, { id: 1, owner: 2, units: 4 }]
};
const BADGE_HEXES = [[0, 0], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]];
const BADGE_PREVIEW_MAP = {
  visualHexes: BADGE_HEXES.map(([q, r], territoryId) => ({
    id: [q, r, -q - r].join(','), q, r, s: -q - r, territoryId
  })),
  territories: BADGE_HEXES.map((_, id) => ({ id, owner: id === 0 ? 1 : 0, units: id === 0 ? 8 : 0 }))
};
const SWATCH_MAPS = Object.fromEntries(TERRITORY_SKINS.map(item => [
  item.id,
  {
    ...PREVIEW_MAP,
    playerProfiles: { 1: { selectedSkins: { territory: item.id } }, 2: { selectedSkins: { territory: item.id } } },
    territories: PREVIEW_MAP.territories.map(territory => ({ ...territory, owner: 1, units: 0 }))
  }
]));

function itemState(account, item) {
  const hasItem = account.owned[item.slot].includes(item.id);
  const canUse = hasItem || account.unlockAll;
  const isEquipped = account.equipped[EQUIPMENT_SLOTS[item.slot]] === item.id;
  return { hasItem, canUse, isEquipped, shortfall: Math.max(0, item.price - account.gold) };
}

function Art({ item, name }) {
  if (item.slot === 'territories') {
    return <div className="store-card-art store-territory-swatch" aria-hidden="true"><GameBoard decorative gameState={SWATCH_MAPS[item.id]} /></div>;
  }
  if (item.slot === 'backgrounds') {
    return <div className="store-card-art match-map" data-board={item.id}><span className="store-theme-sample" /></div>;
  }
  return (
    <div className="store-card-art" style={{ '--item-accent': item.color }}>
      {item.slot === 'races' && <img className="store-race-emblem" src={item.emblem} alt="" />}
      {item.slot === 'titles' && <div className="store-title-sample"><span>{name}</span><strong>{item.name}</strong></div>}
      {item.slot === 'shapes' && <span className="store-badge" aria-hidden="true"><ArmyBadge emblem={RACES[0].emblem} raceId={RACES[0].id} count={8} shape={item.id} size={75} /></span>}
    </div>
  );
}

function ItemPreview({ item, account, buy, equip, panelRef, mode }) {
  const { hasItem, canUse, isEquipped, shortfall } = itemState(account, item);
  const badgePreview = item.slot === 'shapes';
  const race = item.slot === 'races' ? item : RACES[0];
  const shape = badgePreview ? item.id : account.equipped.shape;
  const background = item.slot === 'backgrounds' ? item.id : account.equipped.background;
  const title = item.slot === 'titles' ? item.name : titleName(account.equipped.title);
  const territory = item.slot === 'territories' ? item.id : account.equipped.territory;
  const boardState = useMemo(() => ({
    ...(badgePreview ? BADGE_PREVIEW_MAP : PREVIEW_MAP),
    playerProfiles: {
      1: { race, selectedSkins: { shape, territory } },
      2: { race: RACES.find(entry => entry.id === 'infernal') }
    }
  }), [badgePreview, race, shape, territory]);

  return (
    <aside ref={panelRef} id="store-item-preview" className="store-detail" aria-label="Item preview">
      <div className="store-live-preview match-map" data-board={background} data-preview={badgePreview ? 'badge' : undefined}>
        <GameBoard gameState={boardState} decorative />
        {!badgePreview && <div className="store-preview-name"><strong>{account.name}</strong><span>{title}</span></div>}
      </div>
      <div className="store-detail-body">
        <h2>{item.name}</h2>
        <p>{item.description}</p>
        {item.slot === 'races' && (
          <dl className="store-ability">
            <div><dt>{item.bonusName}</dt><dd>{item.bonusDesc}</dd></div>
            {item.drawback && <div><dt>Drawback</dt><dd>{item.drawback}</dd></div>}
          </dl>
        )}
        <div className="store-action">
          {mode === 'store' && !hasItem && !account.unlockAll && (
            <>
              <button className="front-button front-primary" disabled={shortfall > 0} onClick={() => buy(item)}>
                {item.slot === 'races' ? 'Unlock' : 'Buy'} · {item.price} gold
              </button>
              {shortfall > 0 && <p>Need {shortfall} more gold. Earn gold by winning skirmishes.</p>}
            </>
          )}
          {canUse && item.slot === 'races' && <p className="store-current" role="status">Available in Skirmish Setup</p>}
          {isEquipped && <p className="store-current" role="status">Equipped</p>}
          {canUse && item.slot !== 'races' && !isEquipped && (
            <button className="front-button front-primary" onClick={() => equip(item)}>Equip {item.name}</button>
          )}
          {!canUse && <p>Not in your pack yet. Owned pieces can be equipped here.</p>}
        </div>
      </div>
    </aside>
  );
}

export default function Store({ onBack, mode = 'store', onOpenPack, onOpenStore }) {
  const { account, buy, equip, setName } = useAccount();
  const [tab, setTab] = useState(mode === 'backpack' ? 'all' : 'races');
  const [ownership, setOwnership] = useState('all');
  const [selection, setSelection] = useState({});
  const [draft, setDraft] = useState(account.name);
  const panelRef = useRef(null);
  const tabs = mode === 'backpack' ? PACK_TABS : TABS;
  const pool = tab === 'all' ? Object.values(SHELVES).flat() : SHELVES[tab];
  const items = pool.filter(item => {
    if (mode !== 'backpack' || ownership === 'all') return true;
    const { hasItem } = itemState(account, item);
    return ownership === 'owned' ? hasItem : !hasItem;
  });
  const selected = items.find(item => item.id === selection[tab] && item.slot === (selection[`${tab}-slot`] || item.slot)) || items[0];

  return (
    <main className="front-shell store-screen" data-mode={mode}>
      <header className="store-header">
        <div className="store-header-actions">
          <button className="front-button" onClick={onBack}>← Main menu</button>
          {mode === 'store'
            ? <button className="front-button" onClick={onOpenPack}>Backpack</button>
            : <button className="front-button" onClick={onOpenStore}>Store</button>}
        </div>
        <div className="store-wallet">
          {account.unlockAll && <span className="gold-pill">All access</span>}
          <span className="gold-pill"><i />{account.gold.toLocaleString()} gold</span>
        </div>
        <h1>{mode === 'backpack' ? 'Backpack' : 'Store'}</h1>
        <details className="store-profile">
          <summary>{account.picture && <img src={account.picture} alt="" />}{account.name}</summary>
          <div className="store-profile-body">
            <p>{titleName(account.equipped.title)} · {SHAPES.find(item => item.id === account.equipped.shape)?.name} badge · {BACKGROUNDS.find(item => item.id === account.equipped.background)?.name}</p>
            {account.provider === 'guest' && (
              <form onSubmit={event => {
                event.preventDefault();
                const name = draft.trim();
                if (!name) return;
                setName(name);
                setDraft(name);
              }}>
                <label htmlFor="commander-name">Commander name</label>
                <div>
                  <input id="commander-name" maxLength={24} value={draft} onChange={event => setDraft(event.target.value)} />
                  <button className="front-button" disabled={!draft.trim() || draft.trim() === account.name}>Save</button>
                </div>
              </form>
            )}
          </div>
        </details>
      </header>

      <div className="store-content">
        <nav className="store-tabs" aria-label={mode === 'backpack' ? 'Backpack categories' : 'Store categories'}>
          {tabs.map(([id, label]) => (
            <button key={id} className="front-button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
        </nav>
        {mode === 'backpack' && (
          <div className="store-filters" role="group" aria-label="Ownership">
            {OWNERSHIP.map(([id, label]) => (
              <button key={id} className="front-button" aria-pressed={ownership === id} onClick={() => setOwnership(id)}>{label}</button>
            ))}
          </div>
        )}
        {items.length === 0 ? (
          <p className="store-note">Nothing in this filter.</p>
        ) : (
          <section className="store-grid" aria-label={tabs.find(([id]) => id === tab)[1]}>
            {items.map(item => {
              const { hasItem, canUse, isEquipped, shortfall } = itemState(account, item);
              const locked = mode === 'store' && !hasItem && !account.unlockAll && shortfall > 0;
              const label = isEquipped
                ? 'Equipped'
                : mode === 'backpack'
                  ? (hasItem ? 'Owned' : 'Not owned')
                  : (item.price === 0 || hasItem ? (hasItem && item.price ? 'Owned' : 'Included') : account.unlockAll ? 'All access' : item.price + ' gold');
              return (
                <button key={`${item.slot}-${item.id}`} className="store-card" aria-pressed={item.id === selected.id && item.slot === selected.slot}
                  data-locked={locked || undefined}
                  data-unowned={!canUse || undefined}
                  title={locked ? `Need ${shortfall} more gold` : undefined}
                  aria-controls="store-item-preview" onClick={() => {
                    setSelection(previous => ({ ...previous, [tab]: item.id, [`${tab}-slot`]: item.slot }));
                    if (window.matchMedia('(max-width: 720px)').matches) {
                      panelRef.current?.scrollIntoView({ block: 'nearest' });
                    }
                  }}>
                  <Art item={item} name={account.name} />
                  <span className="store-card-caption"><strong>{item.name}</strong><span>{label}</span></span>
                </button>
              );
            })}
          </section>
        )}
        {selected && <ItemPreview item={selected} account={account} buy={buy} equip={equip} panelRef={panelRef} mode={mode} />}
      </div>
    </main>
  );
}
