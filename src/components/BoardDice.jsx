import React from 'react';
import './board-dice.css';

const PIPS = [
  [4], [0, 8], [0, 4, 8], [0, 2, 6, 8],
  [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]
];

// Each face points outward. The landing rotation turns the rolled face forward.
const FACES = [
  [0, 0], [90, 0], [0, 90],
  [0, -90], [-90, 0], [0, 180]
];

function Die({ value, bonus, won, index }) {
  const [x, y] = FACES[value - 1];
  const pose = {
    '--land-x': `${-x}deg`,
    '--land-y': `${-y}deg`,
    '--roll-delay': `${index * 45}ms`,
    '--roll-direction': index % 2 ? -1 : 1
  };
  return (
    <div className="board-die" data-won={won} style={pose}>
      <div className="board-die-stage" aria-hidden="true">
        <div className="board-die-shadow" />
        <div className="board-die-cube">
          {FACES.map(([faceX, faceY], i) => (
            <div className="board-die-face" key={i} style={{
              transform: `rotateX(${faceX}deg) rotateY(${faceY}deg) translateZ(var(--die-depth))`
            }}>
              {PIPS[i].map(pip => (
                <i key={pip} style={{ gridColumn: pip % 3 + 1, gridRow: Math.floor(pip / 3) + 1 }} />
              ))}
            </div>
          ))}
        </div>
      </div>
      <span className="board-die-value">{bonus ? `${value} + ${bonus} = ${value + bonus}` : value}</span>
    </div>
  );
}

export default function BoardDice({ result, playerName }) {
  const sides = [
    { label: 'Attack', player: result.attacker, dice: result.attackerDice, loss: result.attLoss },
    { label: 'Defense', player: result.defender, dice: result.defenderDice, loss: result.defLoss }
  ];
  return (
    <section className="board-roll" aria-label="Dice roll" aria-live="polite">
      <div className="board-roll-sides" key={result.rollId}>
        {sides.map(({ label, player, dice, loss }, side) => (
          <div className="board-roll-side" data-side={side === 0 ? 'attack' : 'defense'} key={label}>
            <h2>{label}<span>{playerName(player)}</span></h2>
            <div className="board-roll-dice">
              {dice.map((value, index) => (
                <Die key={index} value={value} bonus={side === 0 && index === 0 ? (result.huntingBonus ?? 0) + (result.upgradeAttack ?? 0) : 0}
                  won={index < result.attackerWon.length ? result.attackerWon[index] === (side === 0) : undefined}
                  index={index * 2 + side} />
              ))}
            </div>
            <p>{loss} {loss === 1 ? 'army' : 'armies'} lost</p>
          </div>
        ))}
      </div>
      {result.foresight && (
        <p className="board-roll-capture">Foresight · {result.foresight.original} rerolled to {result.foresight.rerolled}
          {result.foresight.rerolled < result.foresight.original ? ` · Kept ${result.foresight.kept}` : ''}
        </p>
      )}
      {result.conquest && (
        <strong className="board-roll-capture">{result.headquarters ? 'Headquarters captured' : 'Territory captured'}</strong>
      )}
    </section>
  );
}
