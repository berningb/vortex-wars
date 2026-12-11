import { TERRAIN } from './terrain.js';

// Rank only legal choices supplied by the game. No changes to dice or income.
export function campaignStrategy(state, player, index) {
  const byId = new Map(state.territories.map(t => [t.id, t]));
  const neighbors = t => (state.adjacencyMap[t.id] || []).map(id => byId.get(id)).filter(Boolean);
  const value = t => {
    let score = (TERRAIN[t.terrain]?.supply ?? 1) + (TERRAIN[t.terrain]?.attackBonus || 0);
    if (t.isCommandPost) score += 6 + index;
    if (index >= 4 && t.isHeadquarters) score += 8;
    if (index >= 6 && t.isCommandPost && t.owner !== player) score += (state.commandScore?.[t.owner] || 0) * 3;
    return score;
  };
  const approach = t => index < 5 ? 0 : Math.max(0, ...neighbors(t)
    .filter(n => n.owner !== player && (n.isCommandPost || n.isHeadquarters))
    .map(n => value(n) * .4));
  const claim = id => {
    const t = byId.get(id);
    const near = neighbors(t);
    return value(t) + near.filter(n => n.owner === player).length * 1.5 + approach(t)
      + (index >= 3 ? near.filter(n => !n.owner).length * .45 : 0);
  };
  const reinforce = t => {
    const threats = neighbors(t).filter(n => n.owner !== player);
    const pressure = Math.max(0, ...threats.map(n => n.units - t.units + 1));
    const attack = index < 4 ? 0 : Math.max(0, ...threats.map(n => value(n) + approach(n) - Math.abs(n.units + 2 - t.units)));
    return (threats.length ? 4 : 0) + Math.min(5, pressure) + attack - t.units * .45
      + (pressure > 0 || t.units < 3 ? value(t) : 0);
  };
  const attack = (source, target) => {
    const margin = source.units - target.units;
    const risk = target.terrain === 'hills' && target.owner ? 3 : 0;
    const exposed = index >= 7 && (source.isCommandPost || source.isHeadquarters)
      && neighbors(source).some(n => n.id !== target.id && n.owner && n.owner !== player && n.units >= source.units - 2);
    const followUp = index >= 8 ? neighbors(target).filter(n => n.owner !== player && n.units < margin - 2).length : 0;
    return value(target) + approach(target) + Math.min(margin, 6) - risk + followUp
      - (exposed ? 14 : 0) - (index >= 9 && margin < 4 ? 2 : 0);
  };
  return { claim, reinforce, attack };
}
