export const RACES = [
  { 
    id: 'human', 
    name: 'Humans', 
    icon: '👤', 
    description: 'Versatile and numerous.',
    bonusName: 'Militia',
    bonusDesc: 'Start with +5 extra armies.',
    isLocked: false,
    color: '#3b82f6' // Blue-ish
  },
  { 
    id: 'cyborg', 
    name: 'Cyborgs', 
    icon: '🤖', 
    description: 'Augmented defenders.',
    bonusName: 'Iron Plating',
    bonusDesc: '+1 to Defense rolls.',
    isLocked: false,
    color: '#ef4444' // Red-ish
  },
  { 
    id: 'swarm', 
    name: 'Swarm', 
    icon: '👾', 
    description: 'Relentless biological tide.',
    bonusName: 'Frenzy',
    bonusDesc: '+1 to Attack rolls.',
    isLocked: false,
    color: '#a855f7' // Purple-ish
  },
  { 
    id: 'ancient', 
    name: 'Ancients', 
    icon: '🔮', 
    description: 'Masters of old magic.',
    bonusName: 'Leylines',
    bonusDesc: '+1 Reinforcement per turn.',
    isLocked: false,
    color: '#22c55e' // Green-ish
  },
  { 
    id: 'infernal', 
    name: 'Infernals', 
    icon: '🔥', 
    description: 'Demons from the void.',
    bonusName: 'Hellfire',
    bonusDesc: 'Attacks deal +1 damage on tie.',
    isLocked: true,
    price: 500,
    color: '#f97316' // Orange
  },
  { 
    id: 'celestial', 
    name: 'Celestials', 
    icon: '✨', 
    description: 'Divine energy beings.',
    bonusName: 'Divinity',
    bonusDesc: 'Start with +15 extra armies.',
    isLocked: true,
    price: 1000,
    color: '#eab308' // Yellow
  }
];



