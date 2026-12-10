import { resolveCombatRoll } from '../src/utils/combatDice.js';

const TRIALS = 10000;
function randomFrom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

const samples = [0, 0, 0, 0, 0, 0];
const sampleRandom = randomFrom(4242);
for (let i = 0; i < TRIALS; i++) {
  const { attackerDice: [face] } = resolveCombatRoll({ source: { units: 2 }, target: { units: 1 }, random: sampleRandom });
  samples[face - 1]++;
}
console.log('10,000 raw attack dice, faces 1–6:', samples.join(', '));

const cases = [
  ['10 vs 1', { units: 10 }, { units: 1 }],
  ['5 vs 1', { units: 5 }, { units: 1 }],
  ['10 vs 5', { units: 10 }, { units: 5 }],
  ['10 vs 10', { units: 10 }, { units: 10 }],
  ['10 woods vs 5', { units: 10, terrain: 'forest' }, { units: 5 }],
  ['10 vs 2 mountain HQ, Cyborg', { units: 10 }, { units: 2, terrain: 'hills', isHeadquarters: true }, 'cyborg'],
  ['10 vs 5 marsh', { units: 10 }, { units: 5, terrain: 'marsh' }]
];

function simulate(source, target, defenderRace, enabled) {
  let wins = 0;
  let attackersLost = 0;
  let triggers = 0;
  for (let i = 0; i < TRIALS; i++) {
    const random = randomFrom(i + 31073);
    let remainingAttack = source.units;
    let remainingDefense = target.units;
    let streak = 0;
    while (remainingAttack > 1 && remainingDefense > 0) {
      const result = resolveCombatRoll({
        source: { ...source, units: remainingAttack },
        target: { ...target, units: remainingDefense },
        defenderRace, losingStreak: enabled ? streak : 0, random
      });
      remainingAttack -= result.attLoss;
      remainingDefense -= result.defLoss;
      streak = result.nextLosingStreak;
      if (result.comebackTriggered) triggers++;
    }
    if (!remainingDefense) wins++;
    attackersLost += source.units - remainingAttack;
  }
  return { wins, avgAttackLoss: (attackersLost / TRIALS).toFixed(2), triggers };
}

console.log('Per matchup: 10,000 assaults with each ruleset. Each assault attacks until capture or one army remains.');
for (const [name, source, target, defenderRace] of cases) {
  const base = simulate(source, target, defenderRace, false);
  const tuned = simulate(source, target, defenderRace, true);
  console.log(name + ': ' + JSON.stringify({ base, tuned }));
}
