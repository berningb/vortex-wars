import React, { useEffect, useRef, useState } from 'react';
import { RACES } from '../constants/races';
import { TERRAIN } from '../utils/terrain';
import { TERRITORY_UPGRADES, territoryBuilds } from '../utils/territoryUpgrades';
import { HQ_ABILITIES } from '../utils/hqAbilities';
import TerrainArtwork from './TerrainArtwork';
import { MapRouteKey } from './MapRouteArtwork';
import './field-guide.css';

const SECTIONS = ['Board pieces', 'Terrain', 'Crossings'];
const CROSSINGS = {
  borders: ['river', 'ridge', 'bridge', 'ford', 'trail', 'pass', 'valley'].map(kind => ({ kind })),
  seaLinks: [{}]
};

const PIECES = [
  ...Object.keys(TERRITORY_UPGRADES).map(id => ({
    ...TERRITORY_UPGRADES[id], image: '/board-pieces/' + TERRITORY_UPGRADES[id].art + '.png'
  })),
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
      <section key={section} aria-label={section} className="field-guide-pages">
        {section === 'Board pieces' && PIECES.map(item => (
          <article key={item.name}>
            <div className="field-guide-preview" aria-hidden="true">
              {item.image ? <img src={item.image} alt="" /> : <span>{item.mark}</span>}
            </div>
            <div>
              <h2>{item.name}</h2>
              {item.race && <p>{RACES.find(r => r.id === item.race).name} · {item.terrains.map(id => TERRAIN[id].label).join(' / ')}</p>}
              <p>{item.description}</p>
              {item.cost && <p className="field-guide-note">Build cost {item.cost} armies</p>}
            </div>
          </article>
        ))}
        {section === 'Terrain' && Object.entries(TERRAIN).map(([id, terrain]) => (
          <article key={id} className="field-guide-terrain">
            <div className="field-guide-preview"><TerrainSample id={id} color={terrain.color} /></div>
            <div>
              <h2>{terrain.label}</h2>
              <p>{terrain.description}</p>
              <p className="field-guide-note">{terrain.supply ?? 1} base supply</p>
            </div>
            <details className="field-guide-builds">
              <summary>{territoryBuilds(id).length} upgrades + race options</summary>
              <ul>{territoryBuilds(id, undefined, true).map(kind => {
                const upgrade = TERRITORY_UPGRADES[kind];
                return (
                  <li key={kind}>
                    <img src={'/board-pieces/' + upgrade.art + '.png'} alt="" />
                    <strong>{upgrade.name}</strong>
                    <span>{upgrade.race && RACES.find(r => r.id === upgrade.race).name + ' / '}{upgrade.path && upgrade.path + ' / '}{upgrade.cost} armies</span>
                    <p>{upgrade.description}</p>
                  </li>
                );
              })}</ul>
            </details>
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
      </section>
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
