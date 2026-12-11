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
  const variant = ['admiral', 'veteran', 'pilot'].indexOf(raceId);
  if (variant >= 0) return <span className="race-mascot" aria-hidden="true"
    style={{ backgroundImage: 'url(/portraits.png)', backgroundSize: '300% 300%', backgroundPosition: variant * 50 + '% 0%', borderRadius: '50%' }}/>;
  const cell = Math.max(0, MASCOT_CELLS.indexOf(raceId));
  const x = (cell % 4) * 100 / 3;
  const y = Math.floor(cell / 4) * 100 / 3;
  return (
    <span className={animated ? 'race-mascot race-mascot-animated' : 'race-mascot'}
      style={{ backgroundPosition: x + '% ' + y + '%' }} aria-hidden="true" />
  );
}
