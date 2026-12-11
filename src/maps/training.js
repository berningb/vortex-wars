const PRACTICE_WINGS = [[0, 1, 3, 7], [4, 5, 6, 8]];
const groups = [
  { name: 'Western camp', center: [-3, 0], terrain: 'plains' },
  { name: 'Woods to the southwest', center: [-3, 2], terrain: 'forest' },
  { name: 'Center capture point', center: [0, 0], terrain: 'plains', isCommandPost: true },
  { name: 'Mountains to the north', center: [0, -3], terrain: 'hills' },
  { name: 'Eastern camp', center: [3, 0], terrain: 'plains' },
  { name: 'Woods to the northeast', center: [3, -2], terrain: 'forest' },
  { name: 'Mountains to the south', center: [0, 3], terrain: 'hills' },
  { name: 'Fields to the south', center: [-1, 3], terrain: 'farmland' },
  { name: 'Fields to the north', center: [1, -3], terrain: 'farmland' }
];
const key = (q, r) => [q, r, -q - r].join(',');
const distance = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

const territories = groups.map(({ center, ...territory }, id) => ({
  owner: 0, units: 0, ...territory, id, hexIds: []
}));
const visualHexes = [];
for (let q = -4; q <= 4; q++) {
  for (let r = -4; r <= 4; r++) {
    if (distance(q, r) > 4) continue;
    const territoryId = groups.reduce((best, { center: [x, y] }, index) => {
      const [bx, by] = groups[best].center;
      return distance(q - x, r - y) < distance(q - bx, r - by) ? index : best;
    }, 0);
    const id = key(q, r);
    territories[territoryId].hexIds.push(id);
    visualHexes.push({ q, r, s: -q - r, id, territoryId, terrain: territories[territoryId].terrain });
  }
}

function practiceWing(territories, player) {
  return PRACTICE_WINGS.find(([id]) => territories.some(t => t.id === id && t.owner === player));
}

export function practiceClaimTargets(territories, player) {
  if (territories.every(t => t.owner === 0)) return [];
  const wing = practiceWing(territories, player);
  const available = id => territories.some(t => t.id === id && t.owner === 0);
  const next = (wing || PRACTICE_WINGS.map(([id]) => id)).find(available);
  return next == null ? [] : [next];
}

export function practiceRivalTarget(territories, openingCamp) {
  const wing = PRACTICE_WINGS.find(([id]) => id === openingCamp);
  return [...wing, 2].find(id => territories.some(t => t.id === id && t.owner === 0));
}

export const TRAINING_CONFIG = {
  training: true,
  botCount: 1,
  playerRace: 'human',
  playerColor: 2,
  commandPosts: true,
  supplyDrops: true,
  hiddenOpening: false,
  headquarters: true,
  initialMapData: { territories, visualHexes }
};

const OPENING_VOICES = {
  human: "We need a foothold. Take that highlighted camp across the map.",
  celestial: "Let the light take root. Claim the camp glowing across the map.",
  cyborg: "Opening analyzed. Acquire the highlighted camp across the map.",
  swarm: "The brood needs ground! Claim the glowing camp across the map."
};

export const PRACTICE_RACE_IDS = Object.keys(OPENING_VOICES);

export function practiceLesson(state, started, postSeen = true) {
  if (!started || !state.territories.length) return {
    step: 0, title: 'Welcome, commander!',
    text: 'You are Player 2 in red. Player 1 is blue. The first commander to control the board wins. With capture points enabled, you can also win by reaching five points.'
  };
  const voice = OPENING_VOICES[state.playerProfiles?.[state.humanPlayerId]?.race.id] || OPENING_VOICES.human;
  const wing = practiceWing(state.territories, state.humanPlayerId);
  const [campId, woodsId] = wing || [];
  const camp = state.territories.find(t => t.id === campId);
  const woods = state.territories.find(t => t.id === woodsId);
  const score = state.commandScore[state.humanPlayerId] || 0;
  const notice = state.trainingNotice;
  if (notice?.kind === 'blue-claim') {
    const claimed = state.territories.find(t => t.id === notice.id);
    const firstClaim = state.territories.filter(t => t.owner > 0).length === 1;
    const terrainLine = {
      hills: 'I will take the mountains. Let us see you climb after me.',
      forest: 'To the trees! We will strike from cover.',
      farmland: 'Secure those fields. We will need the supplies.',
      plains: 'Raise our banner over that camp.'
    }[claimed.terrain];
    const next = practiceLesson({ ...state, trainingNotice: null }, true, postSeen);
    return {
      ...next,
      rivalName: claimed.name,
      rivalLine: notice.final ? 'The center is mine!' : firstClaim ? 'I go first. Home-field advantage!' : terrainLine
    };

  }
  if (notice?.kind === 'hq-muster') return {
    step: 3, title: 'Blue used Muster', highlight: notice.id, action: 'acknowledge',
    rivalLine: 'Call up the reserves. Three more armies at HQ.',
    text: 'HQs can have different abilities. Blue used Muster to add three armies directly to its HQ. Your HQ has Airdrop. You can unlock and equip HQ abilities in the store.'
  };
  if (notice?.kind === 'hq-drop') return {
    step: 6, title: 'Your HQ airdrop landed', highlight: notice.id, action: 'acknowledge',
    text: 'The blue crate is your HQ airdrop. Whoever holds that territory at the end of next round gets ten armies.'
  };
  if (notice?.kind === 'blue-reinforce') return {
    step: 3, title: 'Blue reinforces first', highlight: 2, action: 'acknowledge',
    text: 'Blue will add armies to its territories before attacking. Look for the numbers to rise at the center.'
  };
  if (notice?.kind === 'blue-spoils') return {
    step: 3, title: 'Blue rebuilds at the center', highlight: 2, action: 'acknowledge',
    rivalLine: 'Rebuild the center garrison. We are still in this.',
    text: 'Blue captured nothing, so it earned two rebuild armies as spoils. It will place both on the center capture point.'
  };
  if (notice?.kind === 'defense-result') return {
    step: 3, title: 'Your HQ held!', highlight: notice.hqId, action: 'acknowledge',
    text: notice.enemyUnits === 1
      ? 'Blue lost both attacks. The center capture point is down to one blue army, and your HQ still has four.'
      : 'Your highest defense die beat the attack. Blue lost one army and will try again.'
  };
  if (state.gamePhase === 'GAME_OVER') return {
    step: 10, title: 'Victory! You held the center capture point', highlight: 2,
    text: 'You defended your camp, captured the center and held it long enough to earn five points. That wins a skirmish with capture points.'
  };
  if (state.supply.round >= 3) return {
    step: 9, title: 'Hold the center capture point to win', highlight: 2, action: 'hold-post',
    text: 'Score: ' + score + ' of 5. The HQ crate has paid out. Keep the capture point through the remaining practice rounds. Each turn you start with it adds one point.'
  };
  if (state.supply.round === 2) {
    const drop = state.supply.drops.find(crate => crate.commander === state.humanPlayerId);
    const target = state.territories.find(t => t.id === drop?.territoryId);
    return {
      step: 9, title: 'Your post is paying off', highlight: 2, payoutTarget: target?.id, action: 'next-payout',
      text: 'Your spoils strengthened the center capture point. You earned your first point. The HQ crate on ' +
        (target?.name || 'the marked territory') + ' pays ten armies at the end of this round.'
    };
  }
  if (state.gamePhase === 'GAME_LOOP' && state.currentPlayer !== state.humanPlayerId) {
    if (state.turnSubPhase === 'REINFORCE') return {
      step: 3, title: 'Blue is reinforcing', highlight: 2,
      text: 'Watch the blue garrisons grow.'
    };
    if (state.turnSubPhase === 'SPOILS') return {
      step: 3, title: 'Blue is placing spoils', highlight: 2,
      text: 'Watch the center garrison grow.'
    };
    return state.lastCombatResult ? {
      step: 3, title: 'Blue is finishing its attack', highlight: campId, text: 'Watch the board.'
    } : {
      step: 3, title: 'Defend your HQ', highlight: campId, action: 'roll-defense',
      rivalLine: 'My forces are moving on your headquarters.',
      attackPreview: { sourceId: 2, targetId: campId },
      text: 'Blue is attacking ' + camp.name + ' from the center capture point. Your HQ rolls two defense dice when it has at least two armies. Roll to see what happens.'
    };
  }
  if (state.gamePhase === 'SETUP_SELECTION') {
    if (state.currentPlayer !== state.humanPlayerId) {
      const highlight = practiceRivalTarget(state.territories, state.trainingOpeningCamp);
      return { step: 1, title: 'Blue is choosing', highlight, action: 'blue-claim', text: 'Blue is taking its turn.' };
    }
    if (!wing) return {
      step: 1, title: 'Select a starting spot', terrain: 'plains', targets: practiceClaimTargets(state.territories, state.humanPlayerId),
      text: voice
    };
    const [target] = practiceClaimTargets(state.territories, state.humanPlayerId);
    const empty = state.territories.find(t => t.id === target);
    return {
      step: 1, title: 'Take the ' + empty.name.toLowerCase(), target: empty.id, terrain: empty.terrain,
      text: {
        forest: 'These woods are worth taking. When we attack from here, we get +1 on our highest die. Claim the highlighted woods.',
        hills: 'Let us take those mountains. Even one army up there rolls two defense dice. An attacker has to beat both to take it.',
        farmland: 'Take the highlighted fields. They count double toward our connected supply, so holding them helps us bring in more troops.'
      }[empty.terrain]
    };
  }
  if (state.gamePhase === 'SETUP_HQ' && !postSeen) return {
    step: 2, title: 'Heads up! A capture point landed', highlight: 2, action: 'reveal-post',
    text: 'Every territory is claimed. The center is now a capture point. Hold it at the start of five of your turns to earn five points and win. Blue holds it now, so build up your troops to take it.'
  };
  if (state.gamePhase === 'SETUP_HQ') return {
    step: 2, title: 'Set up headquarters', target: campId,
    text: 'Hold or right-click ' + camp.name + ' and choose Set HQ. With two armies there, it can roll two defense dice.'
  };
  if (state.gamePhase === 'SETUP_DISTRIBUTION') return {
    step: 2, title: 'Build up your garrison', target: campId,
    text: 'Click ' + camp.name + ' to add one army at a time. Watch the number on the badge rise. Starting armies left: ' + state.playerArmies[state.humanPlayerId] + '.'
  };
  if (state.turnSubPhase === 'REINFORCE' && woods && !woods.upgrade) return {
    step: 3, title: 'Upgrade the woods', highlight: woodsId, action: 'practice-upgrade',
    text: 'Hold or right-click the highlighted woods and choose a Depot for troops, a Watchtower for defense, or a Timber Road for supply.'
  };
  if (state.turnSubPhase === 'REINFORCE') return {
    step: 3, title: 'Your turn to reinforce', target: campId,
    text: (woods?.upgrade
      ? 'Your ' + (woods.upgrade === 'depot' ? 'Depot will send one army here next turn. ' : woods.upgrade === 'watchtower' ? 'Watchtower activates next turn. ' : 'Timber Road adds supply starting next turn. ')
      : '')
      + 'Place your reinforcements on ' + camp.name + '. You get 3 per turn plus 1 for every 3 supply in your best connected group. Armies left: ' + state.reinforcementsAvailable + '.'
  };
  if (state.turnSubPhase === 'SPOILS') return {
    step: 8, title: 'Put those spoils to work', target: 2,
    text: 'You earned one army for fighting and one for this capture. Click the center capture point to place them. Armies left: ' + state.reinforcementsAvailable + '.'
  };
  if (state.pendingTransfer) return state.pendingTransfer.kind === 'fortify'
    ? { step: 7, title: 'Leave a garrison', text: 'Choose how many troops to send. The slider shows how many will stay behind.' }
    : { step: 5, title: 'Move troops in', text: 'Use the slider to choose how many troops move into the territory and how many stay behind.' };
  if (state.lastCombatResult?.conquest) {
    if (!state.supply.drops.some(crate => crate.commander === state.humanPlayerId)) return {
      step: 6, title: 'Call an HQ airdrop', highlight: campId, action: 'call-drop',
      text: 'Hold or right-click your HQ and choose Call airdrop. It lands on a random contested territory, pays ten armies at the end of next round, and has a five-round cooldown.'
    };
    const crown = state.territories.find(t => t.id === 2);
    const source = camp.units >= crown.units ? campId : crown.id;
    const selected = state.selectedTerritoryId === source;
    const destination = state.territories.find(t => t.id === woodsId);
    return {
      step: 7, title: 'Fortify before you finish',
      text: selected
        ? 'Click ' + destination.name + ' to move troops to that neighboring friendly territory.'
        : 'Select the highlighted territory with spare troops. The blue crate marks the HQ airdrop.',
      target: selected ? destination.id : source
    };
  }
  return {
    step: 4, title: 'Take the center capture point',
    text: state.selectedTerritoryId === campId
      ? (state.roundStats.battles ? 'Attack the center capture point again. The defending garrison is smaller now. Keep attacking to take it.' : 'Click the center capture point to attack. You can lose troops even when you win one of the dice comparisons.')
      : 'Select ' + camp.name + ' to attack the center. The number on each territory shows how many armies it holds.',
    target: state.selectedTerritoryId === campId ? 2 : campId
  };
}
