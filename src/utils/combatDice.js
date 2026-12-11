import { TERRAIN } from './terrain.js';
import { TERRITORY_UPGRADES } from './territoryUpgrades.js';

export const hasMountainLastStand = territory =>
  territory.terrain === 'hills' && territory.units === 1;

export function defendingDiceCount(territory) {
  if (hasMountainLastStand(territory)) return 2;
  const terrainThreshold = TERRAIN[territory.terrain]?.defenseThreshold ?? 3;
  const threshold = territory.isHeadquarters ? 2 : terrainThreshold;
  return Math.min(territory.units, territory.units >= threshold ? 2 : 1);
}

function attackingDiceCount(units, race) {
  if (units <= 1) return 0;
  const secondAt = race === 'titan' ? 5 : 4;
  const thirdAt = race === 'titan' ? 9 : 10;
  if (units >= thirdAt) return 3;
  return units >= secondAt ? 2 : 1;
}

export function mountainAttackMinimum(target, race) {
  if (!target.owner || !hasMountainLastStand(target)) return 0;
  return race === 'titan' ? 5 : 4;
}

export const comebackPercent = losses => Math.min(50, Math.max(0, losses - 2) * 10);

export function resolveCombatRoll({
  source, target, attackerRace, defenderRace, losingStreak = 0, foresightAvailable = true, random = Math.random
}) {
  const openDice = attackingDiceCount(source.units, attackerRace);
  const attackCount = Math.min(openDice, TERRAIN[target.terrain]?.incomingDiceLimit ?? openDice);
  const roll = count => Array.from({ length: count }, () => Math.floor(random() * 6) + 1).sort((a, b) => b - a);
  const attackerDice = roll(attackCount);
  const defenderDice = roll(defendingDiceCount(target));
  const rerollIndex = target.watchtowerReady ? defenderDice.findLastIndex(die => die <= (TERRITORY_UPGRADES[target.upgrade]?.reroll ?? 1)) : -1;
  const watchtowerReroll = rerollIndex >= 0;
  if (watchtowerReroll) {
    [defenderDice[rerollIndex]] = roll(1);
    defenderDice.sort((a, b) => b - a);
  }
  const huntingBonus = TERRAIN[source.terrain]?.attackBonus ?? 0;
  const upgradeAttack = source.upgradeAttack ?? 0;
  const attackBonus = huntingBonus + upgradeAttack;
  let foresight = null;
  const highest = attackerDice[0];
  if (attackerRace === 'seer' && foresightAvailable && highest <= 2 && highest + attackBonus < defenderDice[0]) {
    const [rerolled] = roll(1);
    attackerDice[0] = Math.max(highest, rerolled);
    foresight = { original: highest, rerolled, kept: attackerDice[0] };
  }
  const infernalTie = attackerRace === 'infernal' || defenderRace === 'infernal';
  const comparisons = Math.min(attackerDice.length, defenderDice.length);
  const attackerWon = attackerDice.slice(0, comparisons).map((value, index) => {
    const attackValue = value + (index === 0 ? attackBonus : 0);
    const defenseValue = defenderDice[index];
    return attackValue > defenseValue || (attackValue === defenseValue && infernalTie && random() < .2);
  });

  // Comeback only rescues a roll that otherwise won no comparisons.
  const chance = comebackPercent(losingStreak);
  const comebackTriggered = chance > 0 && comparisons > 0 && !attackerWon.includes(true) && random() < chance / 100;
  if (comebackTriggered) attackerWon[0] = true;

  const attackWins = attackerWon.filter(Boolean).length;
  const mountainLastStand = hasMountainLastStand(target);
  let defLoss = mountainLastStand ? Number(attackWins === 2) : attackWins;
  let attLoss = comparisons - attackWins;
  const armorSaved = defenderRace === 'cyborg' && defLoss > 0 && random() < .1;
  const overwhelmSaved = attackerRace === 'swarm' && attLoss > 0 && random() < .1;
  if (armorSaved) defLoss--;
  const militiaSaved = target.upgrade === 'bastion' && target.militiaReady && defLoss > 0;
  if (militiaSaved) defLoss--;
  if (overwhelmSaved) attLoss--;
  const nextLosingStreak = defLoss > 0 ? 0 : losingStreak + Number(attLoss > 0);

  return {
    militiaSaved, attackerDice, defenderDice, attackerWon, attLoss, defLoss, huntingBonus, upgradeAttack, armorSaved, overwhelmSaved, foresight, watchtowerReroll, mountainLastStand,
    marshLimit: attackCount < openDice,
    comebackTriggered, comebackChance: chance, nextLosingStreak, nextComebackChance: comebackPercent(nextLosingStreak)
  };
}
