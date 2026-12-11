import React, { useEffect, useRef } from 'react';
import { drawCelebration } from './celebration';
import { COMMAND_POST_GOAL } from '../utils/commandPosts';
import RaceMascot from './RaceMascot';
import './results.css';

const colors = ['#ffcf48', '#ff528b', '#50baff', '#68ffb1', '#b385ff', '#ff7041'];

function VictoryFireworks() {
  const canvas = useRef(null);
  useEffect(() => {
    const node = canvas.current;
    const ctx = node.getContext('2d');
    if (!ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame;
    const start = performance.now();
    function paint(now) {
      const w = node.width;
      const h = node.height;
      const pitch = Math.min(w / 48, h / 34);
      ctx.clearRect(0, 0, w, h);
      // Stagger the title's seven-burst sequences around the edges of the board.
      for (let i = 0; i < 6; i++) {
        const elapsed = now - start + i * 787 + 490;
        const cycle = Math.floor(elapsed / 5050);
        const x = i % 2 ? .86 : .14;
        const y = [.26, .61, .88][Math.floor(i / 2)];
        drawCelebration(ctx, elapsed % 5050, pitch, w * x, h * y + pitch * 6,
          colors[(cycle + i) % colors.length]);
      }
      if (!reduced.matches) frame = requestAnimationFrame(paint);
    }
    function resize() {
      cancelAnimationFrame(frame);
      const ratio = Math.min(window.devicePixelRatio, 2);
      node.width = Math.round(node.clientWidth * ratio);
      node.height = Math.round(node.clientHeight * ratio);
      paint(performance.now());
    }
    resize();
    window.addEventListener('resize', resize);
    reduced.addEventListener('change', resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      reduced.removeEventListener('change', resize);
    };
  }, []);
  return <canvas className="victory-fireworks" ref={canvas} aria-hidden="true" />;
}

export default function MatchResults({ state, stage, training, reward, open, onClose, onLeave, onRematch, onPracticeComplete }) {
  const dialog = useRef(null);
  const { winnerId, humanPlayerId, playerProfiles, territories, commandScore, finalStats, elapsedTime } = state;
  const won = winnerId === humanPlayerId;
  const winner = playerProfiles[winnerId];
  const pointsWin = (commandScore[winnerId] || 0) >= COMMAND_POST_GOAL;
  const duration = Math.floor(elapsedTime / 60) + ':' + String(elapsedTime % 60).padStart(2, '0');
  useEffect(() => {
    const panel = dialog.current;
    if (open) panel.showModal();
    return () => panel.close();
  }, [open]);

  return (
    <>
      {open && <div className="results-shade" />}
      {won && <VictoryFireworks />}
      <dialog className="results-panel" ref={dialog} aria-labelledby="results-title"
        onCancel={event => { event.preventDefault(); onClose(); }}>
        <header>
          <RaceMascot raceId={playerProfiles[humanPlayerId].race.portraitId || playerProfiles[humanPlayerId].race.id} animated />
          <div>
            <strong>{stage ? stage.name + ' · Level ' + (stage.index + 1) : training ? 'Guided practice' : 'Skirmish'} · {duration} · {finalStats[humanPlayerId].turns} turns</strong>
            <h1 id="results-title">{won ? 'Victory' : winner ? 'Defeat' : 'Draw'}</h1>
            {winner && <p>{won ? 'You' : winner.name} won by {pointsWin ? 'holding capture points' : 'eliminating all rivals'}.</p>}
          </div>
          {reward > 0 && <strong className="results-gold">+{reward} gold</strong>}
        </header>
        <div className="results-table">
          <table aria-label="Match statistics">
            <thead><tr>
              <th>Commander</th><th>Land held</th><th>Armies</th><th>Attacks</th><th>Captures</th><th>Losses</th>
              {state.commandPosts && <th>Points</th>}
            </tr></thead>
            <tbody>
              {Object.keys(playerProfiles).map(Number).map(id => {
                const held = territories.filter(t => t.owner === id);
                const stats = finalStats[id];
                return (
                  <tr key={id} data-winner={winnerId === id}>
                    <th scope="row">{winnerId === id && '♛ '}{id === humanPlayerId ? 'You' : playerProfiles[id].name}</th>
                    <td>{held.length}</td><td>{held.reduce((total, t) => total + t.units, 0)}</td>
                    <td>{stats.attacks}</td><td>{stats.captures}</td><td>{stats.losses}</td>
                    {state.commandPosts && <td>{commandScore[id] || 0}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="results-note">Captures count defended territories taken. Losses count armies lost in combat.</p>
        <footer>
          <button onClick={onClose}>View board</button>
          <button onClick={onRematch}>{training ? 'Practice again' : 'Rematch'}</button>
          {training && <button onClick={onPracticeComplete}>Skirmish</button>}
          <button className="results-end" onClick={onLeave}>{stage ? 'Campaign map' : 'End game'}</button>
        </footer>
      </dialog>
    </>
  );
}
