// End-of-round armies. Occupied conquests pay. A fight that takes nothing pays a rebuild pile.
// Empty land does not count. The total cannot pass 3.
export function roundSpoils({ battles = 0, conquests = 0 } = {}) {
  const captures = Math.min(Math.max(0, conquests), 2);
  const fought = battles > 0 ? 1 : 0;
  const consolation = battles > 0 && conquests <= 0 ? 1 : 0;
  return {
    captures,
    fought,
    consolation,
    amount: Math.min(3, captures + fought + consolation)
  };
}
