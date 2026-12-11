import React, { useMemo, useState } from 'react';
import GameBoard from './GameBoard';
import RaceMascot from './RaceMascot';
import { generateMap } from '../utils/mapGenerator';
import { RACES } from '../constants/races';
import { PLAYER_COLORS } from '../constants/playerColors';
import { generateIslandMap } from '../utils/islandMap';
import { generatePassMap } from '../utils/passMap';
import { MapRouteKey } from './MapRouteArtwork';
import { addTerrain, TERRAIN } from '../utils/terrain';
import { isSetupClaimable } from '../utils/openingSetup';
import { useAccount } from '../account/AccountContext';
import { racePrice } from '../account/catalog';
import { getHQAbility } from '../utils/hqAbilities';
import { placeCommandPosts } from '../utils/commandPosts';
import { generateHighPass, HIGH_PASS_NAME } from '../maps/highPass';
import './front-end.css';

const DEFAULT_CONFIG = {
  raisedBoard: true,
  mapSize: 9,
  terrain: true,
  layout: 'waterways',
  waterStyle: 'rivers',
  mapShape: 'IRREGULAR',
  playerColor: 1,
  botCount: 3,
  territorySize: 4,
  playerRace: 'human',
  claimMode: 'select',
  expansion: 'connected',
  hiddenOpening: true,
  headquarters: true,
  commandPosts: true,
  supplyDrops: true,
  scenario: 'skirmish'
};

const COLORS = ['Blue', 'Red', 'Green', 'Purple', 'Amber', 'Pink'];
const TABS = ['Commander', 'Map', 'Rules'];

function Options({ label, value, choices, onChange }) {
  return (
    <fieldset className="setup-field">
      <legend>{label}</legend>
      <div className="setup-options">
        {choices.map(([id, name]) => (
          <button key={String(id)} className="front-button" aria-pressed={value === id}
            onClick={() => onChange(id)}>{name}</button>
        ))}
      </div>
    </fieldset>
  );
}

function RangeField({ label, value, min, max, onChange }) {
  return (
    <label className="setup-range">
      <span>{label}<output>{value}</output></span>
      <input type="range" aria-label={label} min={min} max={max} value={value} onChange={event => onChange(Number(event.target.value))} />
    </label>
  );
}

export default function MapSelect({ onStartGame }) {
  const { account, ownsRace } = useAccount();
  const [config, setConfig] = useState(DEFAULT_CONFIG);
  const [tab, setTab] = useState('Map');
  const [revision, regenerate] = useState(0);
  const { mapSize, mapShape, territorySize, terrain, layout, waterStyle } = config;
  const scenarioMap = config.scenario === 'high-pass';
  const separated = !scenarioMap && layout === 'separated';
  const waterways = !scenarioMap && layout === 'waterways';
  const hasTerrain = scenarioMap || terrain || layout === 'chokepoints' || waterways;
  const generated = useMemo(() => {
    if (scenarioMap) return generateHighPass(mapSize, territorySize);
    if (separated) return generateIslandMap(mapSize, territorySize);
    const base = generateMap(mapSize, mapShape, null, territorySize);
    return layout === 'chokepoints' || waterways
      ? generatePassMap(base.visualHexes, mapSize, territorySize, false, waterways ? waterStyle : null)
      : base;
  }, [scenarioMap, separated, waterways, waterStyle, layout, mapSize, mapShape, territorySize, revision]);
  const map = useMemo(() => {
    const needsTerrain = hasTerrain && !generated.territories.some(t => t.terrain);
    const withTerrain = needsTerrain ? addTerrain(generated) : generated;
    return config.commandPosts ? placeCommandPosts(withTerrain) : withTerrain;
  }, [generated, hasTerrain, config.commandPosts]);
  const race = RACES.find(entry => entry.id === config.playerRace);
  const change = (key, value) => setConfig(current => ({ ...current, [key]: value }));
  const enoughTerritories = map.territories.filter(isSetupClaimable).length >= config.botCount + 1;

  return (
    <main className="setup-screen">
      <header className="setup-header">
        <h1>Skirmish setup</h1>
        <button className="front-button front-primary" disabled={!enoughTerritories}
          onClick={() => onStartGame({ ...config, initialMapData: map })}>Start match</button>
      </header>
      <div className="setup-layout">
        <section className="setup-preview" aria-label="Map preview">
          <div className="setup-map-header">
            <div>
              <h2>{scenarioMap ? HIGH_PASS_NAME : {
                continuous: 'Continuous', chokepoints: 'Chokepoints', separated: 'Separated', waterways: 'Waterways'
              }[layout]}</h2>
              <p>{map.territories.length} territories{separated && ' / ' + map.islandCount + ' islands'} · {config.botCount + 1} commanders</p>
            </div>
            <div className="setup-options">
              <button className="front-button" aria-pressed={config.raisedBoard}
                onClick={() => change('raisedBoard', !config.raisedBoard)}>{config.raisedBoard ? "Isometric" : "Top down"}</button>
              <button className="front-button" onClick={() => regenerate(count => count + 1)}>Reroll map</button>
            </div>
          </div>
          <GameBoard decorative raisedBoard={config.raisedBoard} gameState={map} showTerrain={hasTerrain} />
          {(hasTerrain || map.routes) && <div className="setup-terrain-key">
            {Object.entries(TERRAIN).filter(([kind]) => map.territories.some(t => t.terrain === kind)).map(([, { label, color, description }]) => (
              <span key={label} title={description}><i style={{ backgroundColor: color }} />{label}</span>
            ))}
            {map.visualHexes.some(hex => hex.water) && <span><i style={{ backgroundColor: '#23485a' }} />Impassable water</span>}
            <MapRouteKey routes={map.routes} />
          </div>}
        </section>

        <section className="setup-controls" aria-label="Match configuration">
          <nav className="setup-tabs" aria-label="Setup sections">
            {TABS.map(name => (
              <button key={name} className="front-button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>
            ))}
          </nav>

          <div className="setup-content">
            {tab === 'Commander' && <>
              <div className="setup-race">
                <RaceMascot animated raceId={race.id} />
                <div>
                  <h2>{race.name}</h2>
                  <p><strong>{race.bonusName}</strong> · {race.bonusDesc}</p>
                  <p>{race.drawback}</p>
                  {(scenarioMap || hasTerrain) && race.id === 'nomad' && <p>All-plains routes extend fortify range to four territories.</p>}
                  {(scenarioMap || hasTerrain) && race.id === 'mycelian' && <p>Capturing an occupied forest counts twice toward Proliferation.</p>}
                </div>
              </div>
              <fieldset className="setup-field">
                <legend>Choose a race</legend>
                <div className="setup-races">
                  {RACES.map(entry => {
                    const unlocked = ownsRace(entry.id);
                    return (
                      <button key={entry.id} className="front-button" aria-pressed={unlocked && entry.id === race.id}
                        disabled={!unlocked} onClick={() => change('playerRace', entry.id)}>
                        <RaceMascot raceId={entry.id} />
                        <span>{entry.name}{!unlocked && <small>{racePrice(entry.id)} gold</small>}</span>
                      </button>
                    );
                  })}
                </div>
                {!account.unlockAll && <p className="setup-race-note">Locked races can be bought in the store. You have {account.gold} gold.</p>}
              </fieldset>
              <fieldset className="setup-field">
                <legend>Army color</legend>
                <div className="setup-colors">
                  {COLORS.map((name, index) => (
                    <button key={name} className="setup-swatch" style={{ background: PLAYER_COLORS[index + 1] }}
                      aria-label={name} aria-pressed={config.playerColor === index + 1}
                      onClick={() => change('playerColor', index + 1)} />
                  ))}
                </div>
              </fieldset>
            </>}

            {tab === 'Map' && <>
              <Options label="Battlefield" value={config.scenario} onChange={value => setConfig(current => ({
                ...current,
                scenario: value,
                commandPosts: value === 'high-pass' ? true : current.commandPosts
              }))} choices={[[ 'skirmish', 'Skirmish' ], [ 'high-pass', 'The High Pass' ]]} />
              {scenarioMap && <p className="setup-rule-note">Gaps in the land split the map into two sides. The three mountain crossings are capture points.</p>}
              {!scenarioMap && <>
                <Options label="Layout" value={layout} onChange={value => change('layout', value)}
                  choices={[[ 'continuous', 'Continuous' ], [ 'chokepoints', 'Chokepoints' ], [ 'separated', 'Separated' ], [ 'waterways', 'Waterways' ]]} />
                {layout === 'chokepoints' && <p className="setup-rule-note">Rivers widen and narrow. Crossings can be one, two, or three hexes across.</p>}
                {separated && <p className="setup-rule-note">Fight for a central island or move between outer islands using the marked sea lanes.</p>}
                {waterways && <>
                  <Options label="Water layout" value={waterStyle} onChange={value => change('waterStyle', value)}
                    choices={[[ 'mixed', 'Mixed' ], [ 'rivers', 'River network' ], [ 'wide', 'Wide rivers' ], [ 'lakes', 'Lake district' ]]} />
                  <p className="setup-rule-note">River passes connect neighboring territories directly. Cross them like any shared border.</p>
                </>}
                <label className="setup-check">
                  <input type="checkbox" checked={hasTerrain} disabled={layout === 'chokepoints' || waterways} onChange={event => change('terrain', event.target.checked)} />
                  <span><strong>Terrain</strong><small>Generate woods, mountains, farmland, and marshes with combat and reinforcement effects.</small></span>
                </label>
                {!separated && <Options label="Map shape" value={mapShape} onChange={value => change('mapShape', value)}
                  choices={[[ 'IRREGULAR', 'Irregular' ], [ 'HEXAGON', 'Hexagon' ], [ 'RECTANGLE', 'Rectangle' ]]} />}
              </>}
              <RangeField label="Map size" value={mapSize} min={4} max={15} onChange={value => change('mapSize', value)} />
              <RangeField label="Territory size" value={territorySize} min={3} max={10}
                onChange={value => change('territorySize', value)} />
            </>}

            {tab === 'Rules' && <>
              <RangeField label="Bot opponents" value={config.botCount} min={1} max={5}
                onChange={value => change('botCount', value)} />
              <Options label="Starting territories" value={config.claimMode}
                onChange={value => change('claimMode', value)} choices={[[ 'select', 'Claim' ], [ 'random', 'Random deal' ]]} />
              {config.claimMode === 'select' && <>
                <Options label="First pick" value={config.hiddenOpening}
                  onChange={value => change('hiddenOpening', value)} choices={[[ true, 'Hidden' ], [ false, 'Visible' ]]} />
                <Options label="Later claims" value={config.expansion}
                  onChange={value => change('expansion', value)} choices={[[ 'connected', 'Adjacent' ], [ 'anywhere', 'Anywhere' ]]} />
                {config.expansion === 'connected' && (
                  <p className="setup-rule-note">If none of your territories touches open land, you can start a new foothold anywhere.</p>
                )}
              </>}
              <label className="setup-check">
                <input type="checkbox" checked={scenarioMap || config.commandPosts} disabled={scenarioMap}
                  onChange={event => change('commandPosts', event.target.checked)} />
                <span><strong>Capture points</strong><small>Three marked territories score 1 each at the start of your turn. First to 5 wins.</small></span>
              </label>
              <label className="setup-check">
                <input type="checkbox" checked={config.supplyDrops}
                  onChange={event => change('supplyDrops', event.target.checked)} />
                <span><strong>Supply drops</strong><small>Hold a marked territory through the payout round to receive its armies. Enables field crates and the HQ Airdrop ability.</small></span>
              </label>
              <label className="setup-check">
                <input type="checkbox" checked={config.headquarters}
                  onChange={event => change('headquarters', event.target.checked)} />
                <span><strong>Headquarters</strong><small>Choose an HQ before deployment. It rolls two defense dice with two armies. Equipped ability: {getHQAbility(account.equipped.hqAbility).name}.</small></span>
              </label>
            </>}
          </div>
          {!enoughTerritories && <p className="setup-warning" role="status">Increase map size or reduce the number of bots.</p>}
        </section>
      </div>
    </main>
  );
}
