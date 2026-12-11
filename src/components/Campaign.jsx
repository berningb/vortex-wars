import React, { useState, useRef, useLayoutEffect } from 'react';
import { useAccount } from '../account/AccountContext';
import { RACES } from '../constants/races';
import { AREAS, HEX_POINTS, STAGES, canLaunch } from '../maps/campaign';
import { campaignMatch } from '../maps/campaignMatch';
import RaceMascot from './RaceMascot';
import './campaign.css';

const hex = HEX_POINTS.join(' ');

function WorldMap({ cleared, selected, select }) {
  const [zoom, setZoom] = useState(() => window.matchMedia('(max-width: 680px)').matches);
  const viewport = useRef(null);
  const active = STAGES[selected];
  const [hover, setHover] = useState(null);
  useLayoutEffect(() => {
    const frame = viewport.current;
    if (zoom) {
      frame.scrollLeft = frame.scrollWidth * active.x / 960 - frame.clientWidth / 2;
      frame.scrollTop = frame.scrollHeight * active.y / 640 - frame.clientHeight / 2;
    }
  }, [zoom, active]);

  function navigate(event) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step || !STAGES[selected + step]) return;
    event.preventDefault();
    select(selected + step);
    viewport.current.querySelectorAll('[role=button]')[selected + step].focus({ preventScroll: true });
  }

  return (
    <section className="campaign-atlas" aria-label="Campaign map">
      <div className="campaign-viewport" ref={viewport} data-zoom={zoom}>
        <div className="campaign-world">
          <svg viewBox="0 0 960 640" preserveAspectRatio="none" role="group"
            aria-label="Select a hex. Use arrow keys to browse levels." onKeyDown={navigate}>
            {STAGES.map(({ index, name, x, y, chapter }) => {
              const areaLocked = cleared < AREAS[chapter].start;
              const status = index < cleared ? 'Cleared' : index === cleared ? 'Available' : 'Locked';
              const showNumber = index === selected || (!areaLocked && (zoom || Math.abs(index - cleared) < 5));
              return (
                <g key={index} transform={`translate(${x} ${y})`} role="button"
                  tabIndex={index === selected ? 0 : -1} data-status={status} data-shaded={areaLocked}
                  aria-pressed={index === selected} aria-label={`Level ${index + 1}, ${name}, ${status}`}
                  onPointerEnter={() => setHover(index)} onPointerLeave={() => setHover(null)}
                  onClick={() => select(index)}>
                  <title>Level {index + 1} · {name} · {status}</title>
                  <polygon className="world-cells" points={hex} />
                  <text className="hex-number" data-visible={showNumber} y="5">{index + 1}</text>
                </g>
              );
            })}
            <g className="area-lines" aria-hidden="true">
              {AREAS.map(area => <path key={area.name} d={area.outline} />)}
              {!zoom && AREAS.map(({ name, x, y, start, end }) => {
                const near = tile => tile && Math.abs(tile.x - x) < 86 && Math.abs(tile.y - y) < 25;
                const offset = near(active) ? (active.y < y ? 41 : -41) : 0;
                return (
                  <text key={name} x={x} y={y + offset} visibility={near(STAGES[hover]) ? 'hidden' : 'visible'}
                    fill={cleared >= end ? '#8feaff' : cleared >= start ? '#ffda74' : '#a5b2c6'}>
                    {cleared < start ? '\uD83D\uDD12 ' : ''}{name}
                  </text>
                );
              })}
            </g>
            <polygon className="world-selection" points={hex} transform={`translate(${active.x} ${active.y})`} />
          </svg>
        </div>
      </div>
      <div className="atlas-controls">
        <button onClick={() => select(Math.min(cleared, STAGES.length - 1))}>
          {cleared === STAGES.length ? 'Final level' : 'Current level ' + (cleared + 1)}
        </button>
        <button aria-pressed={zoom} onClick={() => setZoom(value => !value)}>{zoom ? 'Full map' : 'Zoom in'}</button>
      </div>
    </section>
  );
}

export default function Campaign({ onStartGame }) {
  const { account, ownsRace } = useAccount();
  const cleared = account.campaignHexes;
  const [selected, select] = useState(Math.min(cleared, STAGES.length - 1));
  const [race, setRace] = useState('human');
  const stage = STAGES[selected];
  const area = AREAS[stage.chapter];
  const areaWins = Math.max(0, Math.min(cleared, area.end) - area.start);
  const available = canLaunch(cleared, selected);
  const replay = selected < cleared;
  return (
    <main className="campaign">
      <header>
        <h1>Campaign</h1>
        <strong>{cleared === STAGES.length ? 'Campaign complete' : cleared + ' / ' + STAGES.length + ' conquered'}</strong>
      </header>
      <div className="campaign-layout">
        <WorldMap cleared={cleared} selected={selected} select={select} />
        <aside aria-label="Location details">
          <div aria-live="polite">
            <img src={'/board-pieces/' + stage.art + '.png'} alt="" />
            <strong>Level {selected + 1} · {replay ? 'Conquered' : available ? 'Frontier' : 'Locked'}</strong>
            <h2>{stage.name}</h2>
            <p className="area-progress">Area {stage.chapter + 1} · {areaWins} / {area.end - area.start} hexes conquered</p>
            <p>{stage.region} · {stage.bots + 1} commanders · {stage.difficulty} AI</p>
            <p>{selected < 2 ? 'Defeat your rival to win.' : 'Eliminate your rivals or earn 5 points by holding capture points.'}</p>
          </div>
          {selected === cleared && STAGES[selected + 1] && (
            <p>Win to unlock <strong>level {selected + 2}</strong>{selected + 1 === area.end ? ' in ' + STAGES[selected + 1].name : ' on the next hex'}.</p>
          )}
          {available ? <>
            <label className="campaign-race">
              <RaceMascot raceId={race} />
              <span>Choose a race
                <select value={race} onChange={event => setRace(event.target.value)}>
                  {RACES.filter(entry => ownsRace(entry.id)).map(entry => (
                    <option key={entry.id} value={entry.id}>{entry.name}</option>
                  ))}
                </select>
              </span>
            </label>
            <button className="front-button front-primary" onClick={() => onStartGame(campaignMatch(stage, race))}>
              {replay ? 'Replay battle' : 'Start battle'}
            </button>
          </> : <>
            {cleared < area.start
              ? <p>Conquer all {area.start - AREAS[stage.chapter - 1].start} hexes in <strong>{AREAS[stage.chapter - 1].name}</strong> to unlock {area.name}.</p>
              : <p>Win <strong>level {selected}</strong> to unlock this hex.</p>}
            <button className="front-button" onClick={() => select(cleared)}>Go to level {cleared + 1}</button>
          </>}
        </aside>
      </div>
    </main>
  );
}
