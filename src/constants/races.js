export const STANDARD_ARMIES = 15;

export const RACES = [
  {
    id: 'human',
    name: 'Humans',
    emblem: '/races/human.png',
    role: 'Beginner-friendly · Early expansion',
    bonusName: 'Militia',
    bonusDesc: 'Start with 18 armies instead of 15.',
    drawback: 'No additional abilities after deployment.',
    summary: 'Rewards strong opening decisions without a permanent combat advantage.',
    startingArmies: 18,
    isLocked: false,
    color: '#3b82f6',
    attributes: { attack: 3, defense: 3, growth: 3, mobility: 3, opening: 5 }
  },
  {
    id: 'celestial',
    name: 'Celestials',
    emblem: '/races/celestial.png',
    role: 'Defensive · Peaceful growth',
    bonusName: 'Divinity',
    bonusDesc: 'Gain 2 bonus reinforcements if you did not attack last turn.',
    drawback: 'Start with only 13 armies.',
    summary: 'Rewards patience and buildup instead of an early rush.',
    startingArmies: 13,
    isLocked: false,
    color: '#eab308',
    attributes: { attack: 2, defense: 3, growth: 5, mobility: 3, opening: 2 }
  },
  {
    id: 'cyborg',
    name: 'Cyborgs',
    emblem: '/races/cyborg.png',
    role: 'Defensive · Attrition',
    bonusName: 'Reinforced Armor',
    bonusDesc: '10% chance to prevent one defensive army loss per attack.',
    drawback: 'Start with 13 armies instead of 15.',
    summary: 'Holds ground under pressure without becoming impossible to remove.',
    startingArmies: 13,
    isLocked: false,
    color: '#94a3b8',
    attributes: { attack: 3, defense: 5, growth: 3, mobility: 3, opening: 2 }
  },
  {
    id: 'swarm',
    name: 'Swarm',
    emblem: '/races/swarm.png',
    role: 'Offensive · Expansion',
    bonusName: 'Overwhelm',
    bonusDesc: '10% chance to prevent one attacking army loss per attack.',
    drawback: 'Start with 13 armies instead of 15.',
    summary: 'The aggressive counterpart to Cyborgs.',
    startingArmies: 13,
    isLocked: false,
    color: '#ec4899',
    attributes: { attack: 5, defense: 3, growth: 3, mobility: 3, opening: 2 }
  },
  {
    id: 'ancient',
    name: 'Ancients',
    emblem: '/races/ancient.png',
    role: 'Economic · Territorial control',
    bonusName: 'Dominion',
    bonusDesc: 'Gain 1 bonus reinforcement when your largest connected region has at least 6 territories.',
    drawback: 'Start with only 12 armies.',
    summary: 'Weak in the opening, stronger once the land is consolidated.',
    startingArmies: 12,
    isLocked: false,
    color: '#22c55e',
    attributes: { attack: 3, defense: 3, growth: 5, mobility: 3, opening: 1 }
  },
  {
    id: 'infernal',
    name: 'Infernals',
    emblem: '/races/infernal.png',
    role: 'Offensive · High risk',
    bonusName: 'Retribution',
    bonusDesc: '20% chance to win a tied attacking die. When defending, 20% chance to lose a tied die.',
    drawback: 'The same tie rule cuts both ways.',
    summary: 'Strong when they start the fight, exposed when someone hits back.',
    startingArmies: 15,
    isLocked: false,
    color: '#ef4444',
    attributes: { attack: 5, defense: 2, growth: 3, mobility: 3, opening: 3 }
  },
  {
    id: 'specter',
    name: 'Specters',
    emblem: '/races/specter.png',
    role: 'Survival · Tactical positioning',
    bonusName: 'Displacement',
    bonusDesc: 'When a territory is conquered, 25% chance to save 1 army onto an adjacent friendly territory.',
    drawback: 'Only one army can be saved between your turns.',
    summary: 'A small recovery that rewards staying connected.',
    startingArmies: 15,
    isLocked: false,
    color: '#22d3ee',
    attributes: { attack: 3, defense: 4, growth: 3, mobility: 3, opening: 3 }
  },
  {
    id: 'titan',
    name: 'Titans',
    emblem: '/races/titan.png',
    role: 'Heavy armies · Concentrated power',
    bonusName: 'Colossus',
    bonusDesc: 'Third attacking die at 9 armies instead of 10.',
    drawback: 'Second attacking die at 5 armies instead of 4.',
    summary: 'Favors one large stack. Small forces hit softer.',
    startingArmies: 15,
    isLocked: false,
    color: '#cbd5e1',
    attributes: { attack: 4, defense: 3, growth: 3, mobility: 3, opening: 3 }
  },
  {
    id: 'nomad',
    name: 'Nomads',
    emblem: '/races/nomad.png',
    role: 'Mobility · Tactical flexibility',
    bonusName: 'Migration',
    bonusDesc: 'Fortify up to 3 friendly territories away.',
    drawback: 'Fortify moves at most 4 armies.',
    summary: 'Shifts smaller forces a long way, and cannot haul a whole stack in one march.',
    startingArmies: 15,
    isLocked: false,
    color: '#d97706',
    attributes: { attack: 3, defense: 3, growth: 3, mobility: 5, opening: 3 }
  },
  {
    id: 'mycelian',
    name: 'Mycelians',
    emblem: '/races/mycelian.png',
    role: 'Growth · Sustained expansion',
    bonusName: 'Proliferation',
    bonusDesc: 'After every 3 occupied enemy territories you conquer, gain 1 army.',
    drawback: 'Start with 13 armies. The bonus happens once per turn, and empty land does not count.',
    summary: 'Rewards a steady offensive without an endless reinforcement snowball.',
    startingArmies: 13,
    isLocked: false,
    color: '#a855f7',
    attributes: { attack: 4, defense: 3, growth: 4, mobility: 3, opening: 2 }
  },
  {
    id: 'vanguard', name: 'Vanguards', emblem: '/races/vanguard.svg', color: '#f5ad50',
    role: 'Offensive · Hold captured ground', bonusName: 'Beachhead',
    bonusDesc: 'The first occupied territory you capture leaves one extra garrison army on the territory you attacked from.',
    drawback: 'Start with 14 armies. Beachhead happens once per match, and only when at least one army can still advance.',
    summary: 'The first breakthrough keeps a stronger hold on the ground you fought through.',
    startingArmies: 14, isLocked: false,
    attributes: { attack: 4, defense: 4, growth: 3, mobility: 3, opening: 3 }
  },
  {
    id: 'warden', name: 'Wardens', emblem: '/races/warden.svg', color: '#73d6ae',
    role: 'Defensive · Frontline support', bonusName: 'Militia Posts',
    bonusDesc: 'Fortify a territory bordering an enemy to add one militia army there.',
    drawback: 'Start with 13 armies. Fortifying behind your front grants no militia.',
    summary: 'Reinforce an exposed front while moving your reserves into position.',
    startingArmies: 13, isLocked: false,
    attributes: { attack: 2, defense: 4, growth: 4, mobility: 3, opening: 2 }
  },
  {
    id: 'seer', name: 'Seers', emblem: '/races/seer.svg', color: '#bc95ff',
    role: 'Offensive · Dice recovery', bonusName: 'Foresight',
    bonusDesc: 'Once per turn, reroll your highest attack die if it shows 1 or 2 and falls below the top defending die. Keep the higher result.',
    drawback: 'Start with 13 armies. Foresight only protects one attack each turn.',
    summary: 'Can salvage one badly rolled attack, especially when committing a small stack.',
    startingArmies: 13, isLocked: false,
    attributes: { attack: 4, defense: 2, growth: 2, mobility: 3, opening: 2 }
  },
  {
    id: 'steward', name: 'Stewards', emblem: '/races/steward.svg', color: '#aacc73',
    role: 'Economic · Separate holdings', bonusName: 'Outpost Network',
    bonusDesc: 'Gain one reinforcement when you hold two or more separate regions of at least two connected territories each.',
    drawback: 'Start with 13 armies. Connecting all your holdings removes the bonus.',
    summary: 'Keep two defensible pockets supplied instead of relying on a single front.',
    startingArmies: 13, isLocked: false,
    attributes: { attack: 3, defense: 3, growth: 4, mobility: 3, opening: 2 }
  }
];

for (const [id, name, startingArmies, bonusName, bonusDesc] of [
  ['admiral', 'Admiral', 15, 'Home Guard', 'Deploy 15 armies. On turn one, add 3 to your HQ or strongest holding.'],
  ['veteran', 'Veteran', 16, 'First Response', 'Deploy 16 armies. On turn one, add 2 to your weakest border or weakest holding.'],
  ['pilot', 'Pilot', 15, 'Air Bridge', 'Deploy 15 armies. On turn one, add 1 to each of your three weakest holdings.']
]) {
  RACES.push({ ...RACES[0], id, name, baseRace: 'human', startingArmies, bonusName, bonusDesc,
    summary: 'Human variant with a different opening deployment.', drawback: 'Part of your militia deploys automatically on turn one.' });
}
