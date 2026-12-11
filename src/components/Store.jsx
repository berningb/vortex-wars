import { AVATARS } from '../account/catalog';
import PlayerAvatar from './PlayerAvatar';
import React, { useMemo, useRef, useState } from 'react';
import { RACES } from '../constants/races';
import { useAccount } from '../account/AccountContext';
import { BACKGROUNDS, SHAPES, TITLES, racePrice, titleName } from '../account/catalog';
import GameBoard from './GameBoard';
import ArmyBadge from './ArmyBadge';
import RaceMascot from './RaceMascot';
import { TERRITORY_SKINS } from '../constants/skins';
import './front-end.css';
import './match.css';
import { HQ_ABILITIES } from '../utils/hqAbilities';
import './store.css';

const TABS = [
  ['races', 'Races'],
  ['avatars', 'Avatars'],
  ['hqAbilities', 'HQ abilities'],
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
  avatars: AVATARS.map(item => ({ ...item, slot: "avatars" })),
  hqAbilities: HQ_ABILITIES.map(item => ({ ...item, slot: 'hqAbilities' })),
  titles: TITLES.map(item => ({ ...item, slot: 'titles' })),
  shapes: SHAPES.map(item => ({ ...item, slot: 'shapes' })),
  backgrounds: BACKGROUNDS.map(item => ({ ...item, slot: 'backgrounds' })),
  territories: TERRITORY_SKINS.map(item => ({ ...item, slot: 'territories' })),
  races: RACES.map(race => ({ ...race, slot: 'races', price: racePrice(race.id), description: race.summary }))
};

const EQUIPMENT_SLOTS = { avatars: "avatar", titles: 'title', shapes: 'shape', backgrounds: 'background', territories: 'territory', hqAbilities: 'hqAbility' };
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
  const canUse = hasItem || (item.slot !== 'hqAbilities' && item.slot !== 'avatars' && account.unlockAll);
  const isEquipped = account.equipped[EQUIPMENT_SLOTS[item.slot]] === item.id;
  return { hasItem, canUse, isEquipped, shortfall: Math.max(0, item.price - account.gold) };
}

const insignia = {
  'title-recruit': 'M5 15L24 4l19 11v8L24 12 5 23z M5 31l19-11 19 11v8L24 28 5 39z',
  'title-scout': 'M3 30L11 9h8l3 21M26 30l3-21h8l8 21M20 22h8 M22 31a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M46 31a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  'title-cartographer': 'M44 24a20 20 0 1 1-40 0 20 20 0 1 1 40 0 M33 11L20 20l-5 17 13-9z M20 20l8 8',
  'title-warden': 'M24 3L5 10v10q0 15 19 25 19-10 19-25V10z M24 12l4 7 8 1-6 6 1 8-7-4-7 4 1-8-6-6 8-1z',
  'title-warlord': 'M24 3L6 17v22l11 4V29l-5-7 12 5 12-5-5 7v14l11-4V17z M24 4v14',
  'title-standard-bearer': 'M9 45V4 M9 7q9-6 18 0t14 0v21q-6 6-14 0T9 28z',
  'title-sovereign': 'M4 12l10 10L24 5l10 17 10-10-5 23H9z M10 41h28',
  'hq-airdrop': 'M3 20a21 17 0 0 1 42 0q-5-5-10 0-11-6-22 0-5-5-10 0z M13 20Q14 6 24 3q10 3 11 17 M3 20l15 11-5-11 M45 20L30 31l5-11 M16 31h16v13H16z M24 31v13',
  'hq-relief': 'M17 4h14v13h13v14H31v13H17V31H4V17h13z',
  'hq-network': 'M24 4l8 8-8 8-8-8z M12 28l8 8-8 8-8-8z M36 28l8 8-8 8-8-8z M24 20v4l-12 4m12-4 12 4',
  'hq-reserve': 'M24 4L5 12v8q0 15 19 24 19-9 19-24v-8z M24 13v20m-9-10h18',
  'hq-muster': 'M31 13a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M12 41v-9a12 10 0 0 1 24 0v9z M12 12a6 6 0 1 0 0 12Q3 25 3 37h5 M36 12a6 6 0 1 1 0 12q9 1 9 13h-5'
};

function Insignia({ item }) {
  return (
    <svg className="store-insignia" viewBox="0 0 48 48" aria-hidden="true" style={{ color: item.color }}>
      <path d={insignia[item.id]} stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round"
        strokeLinecap="round" fill="currentColor" fillOpacity=".2" />
    </svg>
  );
}

function Art({ item }) {
  const { account } = useAccount();
  if (item.slot === "avatars") return <div className="store-card-art"><PlayerAvatar account={account} id={item.id}/></div>;
  if (item.slot === 'territories') {
    return <div className="store-card-art store-territory-swatch" aria-hidden="true"><GameBoard decorative gameState={SWATCH_MAPS[item.id]} /></div>;
  }
  if (item.slot === 'backgrounds') {
    return <div className="store-card-art match-map" data-board={item.id}><span className="store-theme-sample" /></div>;
  }
  return (
    <div className="store-card-art" style={{ '--item-accent': item.color }}>
      {insignia[item.id] && <Insignia item={item} />}
      {item.slot === 'races' && <RaceMascot raceId={item.id} /> }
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
        {item.slot === 'races' && <RaceMascot animated raceId={item.id} />}
        {item.slot === 'hqAbilities' && <Insignia item={item} />}
        {item.slot === "avatars" ? <PlayerAvatar account={account} id={item.id}/> : <GameBoard gameState={boardState} decorative />}
        {item.slot === 'hqAbilities' && <span className="store-hq-preview" style={{ color: item.color }}>{item.glyph} armies</span>}
        {!badgePreview && item.slot !== 'races' && <div className="store-preview-name"><strong>{account.name}</strong><span>{title}</span></div>}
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
          {mode === 'store' && !canUse && (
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

export default function Store({ mode = 'store' }) {
  const { account, buy, equip } = useAccount();
  const [tab, setTab] = useState(mode === 'backpack' ? 'all' : 'races');
  const [ownership, setOwnership] = useState('all');
  const [selection, setSelection] = useState({});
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
    <main className="store-screen" data-mode={mode}>
      <header className="store-header">
        <div className="store-wallet">
          {account.unlockAll && <span className="gold-pill">All access</span>}
          <span className="gold-pill"><i />{account.gold.toLocaleString()} gold</span>
        </div>
        <h1>{mode === 'backpack' ? 'Backpack' : 'Store'}</h1>
        <details className="store-profile">
          <summary><PlayerAvatar account={account} />{account.name}</summary>
          <div className="store-profile-body">
            <p>{titleName(account.equipped.title)} · {SHAPES.find(item => item.id === account.equipped.shape)?.name} badge · {BACKGROUNDS.find(item => item.id === account.equipped.background)?.name}</p>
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
              const locked = mode === 'store' && !canUse && shortfall > 0;
              const label = isEquipped
                ? 'Equipped'
                : mode === 'backpack'
                  ? (hasItem ? 'Owned' : 'Not owned')
                  : (item.price === 0 || hasItem ? (hasItem && item.price ? 'Owned' : 'Included') : canUse ? 'All access' : item.price + ' gold');
              return (
                <button key={`${item.slot}-${item.id}`} className="store-card" aria-pressed={item.id === selected.id && item.slot === selected.slot}
                  data-equipped={isEquipped || undefined}
                  data-locked={locked || undefined}
                  data-unowned={!canUse || undefined}
                  title={locked ? `Need ${shortfall} more gold` : undefined}
                  aria-controls="store-item-preview" onClick={() => {
                    setSelection(previous => ({ ...previous, [tab]: item.id, [`${tab}-slot`]: item.slot }));
                    if (window.matchMedia('(max-width: 720px)').matches) {
                      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: 'start' }));
                    }
                  }}>
                  <Art item={item} />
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
