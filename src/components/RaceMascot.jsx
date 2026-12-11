import React from 'react';
import './race-mascot.css';

// The cells are ordered across each row, from left to right.
const MASCOT_CELLS = [
  'human', 'celestial', 'cyborg', 'swarm',
  'ancient', 'infernal', 'specter', 'titan',
  'nomad', 'mycelian', 'vanguard', 'warden',
  'seer', 'steward'
];

export default function RaceMascot({ raceId, animated = false }) {
  const cell = Math.max(0, MASCOT_CELLS.indexOf(raceId));
  const x = (cell % 4) * 100 / 3;
  const y = Math.floor(cell / 4) * 100 / 3;
  return (
    <span className={animated ? 'race-mascot race-mascot-animated' : 'race-mascot'}
      style={{ backgroundPosition: x + '% ' + y + '%' }} aria-hidden="true" />
  );
}
