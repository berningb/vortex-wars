import React, { useEffect, useRef, useState } from 'react';
import { RACES } from '../constants/races';
import { TERRAIN } from '../utils/terrain';
import { TERRITORY_UPGRADES, buildingFamilies } from '../utils/territoryUpgrades';
import { HQ_ABILITIES } from '../utils/hqAbilities';
import TerrainArtwork from './TerrainArtwork';
import { MapRouteKey } from './MapRouteArtwork';
import './field-guide.css';

const SECTIONS = ['Board pieces', 'Terrain', 'Crossings'];
const CROSSINGS = {
  borders: ['river', 'ridge', 'bridge', 'ford', 'trail', 'pass', 'valley'].map(kind => ({ kind })),
  seaLinks: [{}]
};

const MARKERS = [
  { name: 'Army badge', mark: '8', description: 'Shows how many armies are stationed in a territory.' },
  { name: 'Headquarters', mark: 'HQ', description: 'Your HQ can roll two defense dice with two armies and lets you use your equipped HQ ability.' },
  { name: 'Capture point', mark: '⚑', description: 'Start your turn holding this territory to score a point. The first commander to five points wins.' },
  { name: 'Field crate', mark: '+3', description: 'The territory owner at the end of the round receives three armies.' },
  ...HQ_ABILITIES.map(item => ({ ...item, mark: item.glyph }))
];

function TerrainSample({ id, color }) {
  const hex = { id, terrain: id, q: 1, r: 0, s: -1 };
  return (
    <svg viewBox="5 -33 60 66" aria-hidden="true">
      <polygon points="35,-28 59,-14 59,14 35,28 11,14 11,-14" fill={color} stroke="#b1a68d" />
      <TerrainArtwork visualHexes={[hex]} hexSize={20} />
    </svg>
  );
}

const GROUPS = {
  income: ['Raise armies', '⚑', 'Per turn', 'Gain armies here at turn start while connected to HQ.'],
  supply: ['Supply', '▤', 'Supply', 'Add supply to this connected group when calculating reinforcements.'],
  reroll: ['Defense', '⛨', 'Die result', 'Reroll one defense die showing the listed result between your turns.'],
  attack: ['Attack', '⚔', 'Attack', 'Add to the highest attack die when attacking from this territory.'],
  faction: ['Faction buildings', '♛', 'Effect', 'Only the listed faction can build each piece.'],
  markers: ['Board & HQ', '◆']
};

const BUILDINGS = Object.keys(TERRAIN).flatMap(terrainId =>
  buildingFamilies(terrainId, undefined, true).map(kinds => {
    const [id] = kinds;
    const item = TERRITORY_UPGRADES[id];
    return {
      ...item, id, kinds, terrainId,
      group: item.race ? 'faction' : Object.keys(GROUPS).find(key => item[key]),
      faction: RACES.find(r => r.id === item.race)?.name
    };
  })
);
const PIECES = [...BUILDINGS, ...MARKERS.map(item => ({ ...item, group: 'markers' }))];

function TierDetails({ kinds, showName = false }) {
  const base = TERRITORY_UPGRADES[kinds[0]];
  return (
    <details className="piece-tiers">
      <summary>{showName ? base.name : 'View ' + kinds.length + ' tiers'}</summary>
      <ol>{kinds.map((kind, index) => {
        const tier = TERRITORY_UPGRADES[kind];
        return (
          <li key={kind}>
            <img src={'/board-pieces/' + tier.art + '.png'} alt="" />
            <div><strong>{index === 0 ? 'Build' : 'Tier ' + (index + 1)} · {tier.name} · {tier.cost} armies</strong>
              {tier.race && <small>{RACES.find(r => r.id === tier.race)?.name}</small>}
              <p>{tier.description}</p>
            </div>
          </li>
        );
      })}</ol>
    </details>
  );
}

function PieceBrowser() {
  const [group, setGroup] = useState('income');
  const [query, setQuery] = useState('');
  const [terrain, setTerrain] = useState('');
  const search = query.trim().toLowerCase();
  const [title, icon, metric, rule] = GROUPS[group];
  const markers = !search && group === 'markers';
  const matches = PIECES.filter(item => {
    if (terrain && item.terrainId !== terrain) return false;
    if (!search) return item.group === group;
    return [item.name, item.faction, GROUPS[item.group][0], item.description, ...item.kinds?.map(id => TERRITORY_UPGRADES[id].name) ?? []]
      .some(text => text?.toLowerCase().includes(search));
  });

  return (
    <section className="piece-browser" aria-label="Board pieces">
      <div className="piece-tools">
        <input type="search" aria-label="Search all board pieces" placeholder="Find a piece" value={query}
          onChange={event => setQuery(event.target.value)} />
        <div className="piece-groups">
          {Object.entries(GROUPS).map(([key, [name, symbol]]) => (
            <button key={key} type="button" aria-pressed={!search && group === key}
              onClick={() => {
                setGroup(key);
                setQuery('');
                if (key === 'markers') setTerrain('');
              }}>
              <span aria-hidden="true">{symbol}</span>{name}
            </button>
          ))}
        </div>
      </div>
      <div className="piece-content">
        <div className="piece-heading">
          <h2>{search ? 'Search results' : <><span aria-hidden="true">{icon}</span> {title}</>}</h2>
          {!markers && <select aria-label="Filter by terrain" value={terrain} onChange={event => setTerrain(event.target.value)}>
            <option value="">All terrain</option>
            {Object.entries(TERRAIN).map(([id, t]) => <option key={id} value={id}>{t.label}</option>)}
          </select>}
        </div>
        {!search && rule && <p>{rule}</p>}
        <div className="piece-list" key={[group, terrain, search].join(':')}>
          {!matches.length ? <p role="status">No matching pieces. <button type="button" onClick={() => {
            setQuery('');
            setTerrain('');
          }}>Clear filters</button></p> : <>
            {!markers && <div className="piece-line piece-labels">
              <span>{search ? 'Piece' : 'Building'}</span><span>Terrain</span>
              <span>{search ? 'Effect' : metric}</span><span>Build cost</span>
            </div>}
            {matches.map(item => item.mark ? (
              <div key={item.name} className="piece-marker">
                <strong>{item.mark}</strong><div><b>{item.name}</b><p>{item.description}</p></div>
              </div>
            ) : (
              <div className="piece-line" key={item.terrainId + item.id}>
                <div className="piece-name">
                  <img src={'/board-pieces/' + item.art + '.png'} alt="" />
                  <div><b>{item.name}</b>
                    {item.faction && <small>{item.faction}</small>}
                    {item.frontlineOnly && !search && <small>Must border an enemy · One per commander</small>}
                  </div>
                </div>
                <div className="piece-terrain">
                  <span><TerrainSample id={item.terrainId} color={TERRAIN[item.terrainId].color} />
                    {TERRAIN[item.terrainId].label}</span>
                </div>
                <strong className="piece-effect">{search || item.race ? item.label :
                  item.reroll ? (item.reroll === 1 ? '1' : '1–' + item.reroll) : '+' + item[group]}</strong>
                <strong className="piece-cost">{item.cost} armies</strong>
                {(search || item.race) && <p>{item.description}</p>}
                {item.kinds.length > 1 && <TierDetails kinds={item.kinds} />}
              </div>
            ))}
          </>}
        </div>
      </div>
    </section>
  );
}

export default function FieldGuide({ onClose, inline = false }) {
  const dialog = useRef(null);
  const [section, setSection] = useState(SECTIONS[0]);
  useEffect(() => {
    if (inline) {
      const dismiss = event => { if (event.key === 'Escape') onClose(); };
      window.addEventListener('keydown', dismiss);
      return () => window.removeEventListener('keydown', dismiss);
    }
  }, [inline, onClose]);

  useEffect(() => {
    if (inline) return;
    const book = dialog.current;
    book.showModal();
    return () => { if (book.open) book.close(); };
  }, [inline]);

  const content = (
    <>
      <header>
        <h1 id="field-guide-title">Field Guide</h1>
        <button type="button" onClick={onClose} aria-label="Close field guide">Close</button>
      </header>
      <nav aria-label="Field guide chapters">
        {SECTIONS.map(name => (
          <button key={name} type="button" aria-pressed={section === name} onClick={() => setSection(name)}>{name}</button>
        ))}
      </nav>
      {section === 'Board pieces' ? <PieceBrowser /> : (
      <section key={section} aria-label={section} className="field-guide-pages">
        {section === 'Terrain' && Object.entries(TERRAIN).map(([id, terrain]) => (
          <article key={id} className="field-guide-terrain">
            <div className="field-guide-preview"><TerrainSample id={id} color={terrain.color} /></div>
            <div>
              <h2>{terrain.label}</h2>
              <p>{terrain.description}</p>
              <p className="field-guide-note">{terrain.supply ?? 1} base supply</p>
            </div>
            <div className="field-guide-builds">
              {buildingFamilies(id, undefined, true).map(kinds => (
                <TierDetails key={kinds[0]} kinds={kinds} showName />
              ))}
            </div>
          </article>
        ))}
        {section === 'Crossings' && (
          <>
            <article><div><h2>Water</h2><p>Water tiles are unclaimable. Use marked crossings and sea lanes to reach territory across them.</p></div></article>
            <article><div><h2>Route markers</h2><p>Rivers and ridges block movement across their edges unless a crossing is marked. Sea lanes link marked shores in both directions.</p>
              <div className="field-guide-routes"><MapRouteKey routes={CROSSINGS} /></div>
            </div></article>
          </>
        )}
      </section>)}
    </>
  );
  if (inline) return <main className="field-guide" aria-labelledby="field-guide-title">{content}</main>;
  return (
    <dialog className="field-guide" ref={dialog} aria-labelledby="field-guide-title"
      onCancel={event => { event.preventDefault(); onClose(); }}>
      {content}
    </dialog>
  );
}
