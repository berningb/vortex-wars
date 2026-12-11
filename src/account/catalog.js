export const FREE_RACES = ['admiral', 'veteran', 'pilot', 'human', 'celestial', 'swarm', 'cyborg', 'vanguard'];

export const TITLES = [
  { id: 'title-recruit', name: 'Recruit', price: 0, description: 'The title every commander starts with.' },
  { id: 'title-scout', name: 'Scout', price: 80, description: 'Shown under your name in the roster.' },
  { id: 'title-cartographer', name: 'Cartographer', price: 110, description: 'A commander title for players who read the land.' },
  { id: 'title-warden', name: 'Warden', price: 160, description: 'A steadier name for longer campaigns.' },
  { id: 'title-warlord', name: 'Warlord', price: 280, description: 'For commanders who keep winning.' },
  { id: 'title-standard-bearer', name: 'Standard-bearer', price: 300, description: 'Carry this title into every skirmish.' },
  { id: 'title-sovereign', name: 'Sovereign', price: 450, description: 'The highest title in the store.' }
];

export const SHAPES = [
  { id: 'shape-circle', name: 'Circle', price: 0, description: 'The standard ring around each army count.' },
  { id: 'shape-square', name: 'Square', price: 100, description: 'Frames your army emblem in a square badge.' },
  { id: 'shape-hex', name: 'Hex', price: 140, description: 'A six-sided badge that matches the map.' },
  { id: 'shape-diamond', name: 'Diamond', price: 140, description: 'A pointed badge for your armies.' },
  { id: 'shape-octagon', name: 'Octagon', price: 160, description: 'An eight-sided frame with bevelled corners.' },
  { id: 'shape-keystone', name: 'Keystone', price: 200, description: 'A flared crest for your army emblem.' },
  { id: 'shape-shield', name: 'Shield', price: 220, description: 'A crest behind every stack you own.' }
];

export const BACKGROUNDS = [
  { id: 'bg-standard', name: 'Standard', price: 0, description: 'The default night map.' },
  { id: 'bg-night', name: 'Night Sea', price: 140, description: 'A deeper blue behind the territories.' },
  { id: 'bg-ember', name: 'Ember', price: 180, description: 'Warm light along the bottom of the board.' },
  { id: 'bg-canopy', name: 'Canopy', price: 180, description: 'A green dusk behind the map.' },
  { id: 'bg-parchment', name: 'Parchment', price: 200, description: 'A pale field, closer to an old chart.' },
  { id: 'bg-ion-storm', name: 'Ion Storm', price: 230, description: 'Violet and blue light behind the map.' },
  { id: 'bg-dust-basin', name: 'Dust Basin', price: 190, description: 'A sandstone glow against a slate horizon.' },
  { id: 'bg-aurora', name: 'Aurora', price: 320, description: 'Soft bands of color at the edges of the board.' }
];

export const RACE_PRICES = {
  ancient: 220,
  infernal: 240,
  specter: 240,
  nomad: 220,
  mycelian: 260,
  titan: 280,
  warden: 210,
  seer: 240,
  steward: 200
};

export function victoryGold(config) {
  const bots = Number(config?.botCount) || 1;
  const size = Number(config?.mapSize) || 12;
  return 50 + bots * 25 + Math.max(0, size - 10) * 4;
}

export function titleName(id) {
  return TITLES.find(item => item.id === id)?.name || 'Recruit';
}

export function racePrice(raceId) {
  return RACE_PRICES[raceId] || 0;
}

export const AVATARS = [
  { id: 'default', name: 'Profile', price: 0, description: 'Use your original profile picture.' },
  ...['Phoenix', 'Frost Wolf', 'Night Owl', 'Jade Dragon', 'Neon Cat', 'Sun Panther'].map((name,i) => ({
    id: 'avatar-' + (i+3), cell: i+3, name, price: 60 + 20 * (i % 3),
    description: 'Commander portrait for your profile and match roster. Cosmetic only.'
  }))
];
