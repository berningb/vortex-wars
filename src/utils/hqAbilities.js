export const HQ_AIRDROP = 'hq-airdrop';
export const HQ_MUSTER = 'hq-muster';
export const HQ_ABILITY_COOLDOWN = 5;

export const HQ_ABILITIES = [
  { id: HQ_AIRDROP, name: 'Airdrop', price: 0, armies: 10, glyph: '+10', color: '#87cbf0',
    description: 'Drop 10 armies on a random frontline territory. Whoever holds it at the end of the next round gets the armies. Ready again in five rounds.' },
  { id: HQ_MUSTER, name: 'Muster', price: 180, armies: 3, glyph: '+3', color: '#addbb5',
    description: 'Immediately add 3 armies to your HQ. Ready again in five rounds.' }
];

export const getHQAbility = id => HQ_ABILITIES.find(ability => ability.id === id) || HQ_ABILITIES[0];
