export function readSetupRules(config) {
  return {
    claimMode: config?.claimMode === 'random' ? 'random' : 'select',
    expansion: config?.expansion === 'anywhere' ? 'anywhere' : 'connected',
    hiddenOpening: config?.hiddenOpening !== false,
    headquarters: config?.headquarters !== false,
    commandPosts: config?.commandPosts !== false
  };
}

export function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const isSetupClaimable = territory => territory?.owner === 0;

export function adjacentNeutralIds(territories, adjacency, player) {
  const found = new Set();
  territories.forEach(t => {
    if (t.owner !== player) return;
    (adjacency[t.id] || []).forEach(nid => {
      const neighbor = territories.find(x => x.id === nid);
      if (isSetupClaimable(neighbor)) found.add(neighbor.id);
    });
  });
  return [...found];
}

export function getClaimOptions({ territories = [], adjacencyMap = {}, setupRules, openingPhase }, player) {
  if (openingPhase !== 'hidden' && setupRules?.expansion !== 'anywhere') {
    const adjacent = adjacentNeutralIds(territories, adjacencyMap, player);
    if (adjacent.length) return { ids: adjacent, adjacentOnly: true };
  }
  return { ids: territories.filter(isSetupClaimable).map(t => t.id), adjacentOnly: false };
}

export function canClaimTerritory(state, player) {
  return getClaimOptions(state, player).ids.length > 0;
}

export function dealTerritories(territories, playerIds) {
  const order = shuffle(territories.filter(isSetupClaimable).map(t => t.id));
  const ownerOf = {};
  order.forEach((id, i) => { ownerOf[id] = playerIds[i % playerIds.length]; });
  return territories.map(t => !isSetupClaimable(t) ? t : ({
    ...t,
    owner: ownerOf[t.id],
    units: 1
  }));
}

export function chooseHeadquarters(territories, adjacency, player) {
  const owners = new Map(territories.map(territory => [territory.id, territory.owner]));
  const candidates = territories.filter(territory => territory.owner === player).map(territory => {
    const neighbors = adjacency[territory.id] || [];
    const friendly = neighbors.filter(id => owners.get(id) === player).length;
    return { id: territory.id, friendly, exposed: neighbors.length - friendly };
  });
  candidates.sort((a, b) => a.exposed - b.exposed || b.friendly - a.friendly || a.id - b.id);
  return candidates[0]?.id;
}

// Unique first picks are kept. A shared pick is given to nobody.
// Each player who collided is placed on a free territory beside that pick.
export function resolveOpeningPicks(picks, territories, adjacency) {
  const groups = new Map();
  Object.entries(picks).forEach(([pid, tid]) => {
    const id = Number(tid);
    const player = Number(pid);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(player);
  });

  const ownerOf = new Map();
  const bumped = [];
  const contestedIds = new Set();
  groups.forEach((players, tid) => {
    if (players.length === 1) ownerOf.set(tid, players[0]);
    else {
      contestedIds.add(tid);
      players.forEach(player => bumped.push({ player, around: tid }));
    }
  });

  const taken = new Set(ownerOf.keys());
  const isFree = (id) => {
    if (contestedIds.has(id) || taken.has(id)) return false;
    const territory = territories.find(t => t.id === id);
    return isSetupClaimable(territory);
  };

  shuffle(bumped).forEach(({ player, around }) => {
    let choice = shuffle((adjacency[around] || []).filter(isFree))[0];
    if (choice === undefined) {
      const seen = new Set([around]);
      const queue = [around];
      while (queue.length > 0 && choice === undefined) {
        const current = queue.shift();
        for (const next of (adjacency[current] || [])) {
          if (seen.has(next)) continue;
          seen.add(next);
          queue.push(next);
          if (isFree(next)) {
            choice = next;
            break;
          }
        }
      }
    }
    if (choice === undefined) {
      const any = shuffle(territories.filter(t => isFree(t.id)));
      choice = any[0]?.id;
    }
    if (choice === undefined) {
      // Only an exactly full opening may need to award a contested space.
      const remaining = territories.filter(t => isSetupClaimable(t) && !taken.has(t.id));
      choice = remaining.find(t => t.id === around)?.id ?? remaining[0]?.id;
    }
    if (choice !== undefined) {
      ownerOf.set(choice, player);
      taken.add(choice);
    }
  });

  const contested = [...groups.entries()].filter(([, players]) => players.length > 1).map(([tid]) => tid);
  return {
    territories: territories.map(t => {
      const owner = ownerOf.get(t.id);
      return owner ? { ...t, owner, units: 1 } : t;
    }),
    contested
  };
}
