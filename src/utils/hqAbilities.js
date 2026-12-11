export const HQ_AIRDROP = 'hq-airdrop';
export const HQ_MUSTER = 'hq-muster';
export const HQ_ABILITY_COOLDOWN = 5;

export const HQ_ABILITIES = [
  { id: HQ_AIRDROP, name: 'Airdrop', price: 0, armies: 10, glyph: '+10', color: '#87cbf0',
    description: 'Drop 10 armies on a random frontline territory. Whoever holds it at the end of the next round gets the armies. Ready again in five rounds.' },
  { id: HQ_MUSTER, name: 'Muster', price: 180, armies: 3, glyph: '+3', color: '#addbb5',
    description: 'Immediately add 3 armies to your HQ. Ready again in five rounds.' },
  { id: 'hq-relief', name: 'Relief', price: 160, armies: 2, glyph: '+2', color: '#79fada',
    description: 'Add 2 armies to your weakest border, or your weakest holding if isolated. Ready again in five rounds.' },
  { id: 'hq-network', name: 'Supply Network', price: 220, armies: 1, glyph: '3 x 1', color: '#ad99ff',
    description: 'Add 1 army to each of your three weakest holdings. Ready again in five rounds.' },
  { id: 'hq-reserve', name: 'Reserve', price: 140, armies: 2, glyph: '+2', color: '#ffbb77',
    description: 'Add 2 armies to your strongest territory. Ready again in five rounds.' }
];

export const getHQAbility = id => HQ_ABILITIES.find(ability => ability.id === id) || HQ_ABILITIES[0];
