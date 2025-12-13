import { GridGenerator } from 'react-hexgrid';

export const generateHexGrid = (size, shape) => {
  if (shape === 'HEXAGON') {
    return GridGenerator.hexagon(size).map(h => ({...h, id: `${h.q},${h.r},${h.s}`}));
  }
  
  if (shape === 'RECTANGLE') {
    return GridGenerator.rectangle(size, size).map(h => ({...h, id: `${h.q},${h.r},${h.s}`}));
  }

  // IRREGULAR default fallback for blank editor
  return GridGenerator.hexagon(size).map(h => ({...h, id: `${h.q},${h.r},${h.s}`}));
};

export const generateMap = (size = 4, shape = 'IRREGULAR', territoryCount = null, territorySize = null) => {
  // CONFIGURATION
  // ----------------------------------------
  // If territorySize is NOT provided, default to 4.
  const targetSize = territorySize || 4;
  
  // Calculate target territory count.
  // We use the 'size' parameter (radius) to determine roughly how big the map should be.
  // Standard hex grid count = 3n(n+1)+1.
  // For size 4 (~61 hexes) -> ~15 territories of size 4.
  const approximateTotalHexes = 3 * size * (size + 1) + 1;
  const targetCount = territoryCount || Math.max(2, Math.floor(approximateTotalHexes / targetSize));
  
  // STATE
  // ----------------------------------------
  const territories = [];
  const usedHexes = new Set(); // Set<"q,r,s">
  const hexMap = {}; // "q,r,s" -> HexObject
  const placedHexIds = []; // List of all valid hex IDs in the map so far

  // HELPERS
  // ----------------------------------------
  const getNeighbor = (q, r, s, dir) => {
    const directions = [
        { q: 1, r: -1, s: 0 }, { q: 1, r: 0, s: -1 }, { q: 0, r: 1, s: -1 },
        { q: -1, r: 1, s: 0 }, { q: -1, r: 0, s: 1 }, { q: 0, r: -1, s: 1 }
    ];
    const d = directions[dir];
    return { q: q + d.q, r: r + d.r, s: s + d.s };
  };

  const getAllNeighbors = (q, r, s) => {
    const directions = [
        { q: 1, r: -1, s: 0 }, { q: 1, r: 0, s: -1 }, { q: 0, r: 1, s: -1 },
        { q: -1, r: 1, s: 0 }, { q: -1, r: 0, s: 1 }, { q: 0, r: -1, s: 1 }
    ];
    return directions.map(d => ({ q: q + d.q, r: r + d.r, s: s + d.s }));
  };

  const isUsed = (q, r, s) => usedHexes.has(`${q},${r},${s}`);

  // GENERATION LOOP
  // ----------------------------------------
  let territoriesCreated = 0;
  let failedAttempts = 0;
  // Limit total attempts to prevent infinite loops if packing is impossible
  const maxFailedAttempts = 2000; 

  while (territoriesCreated < targetCount && failedAttempts < maxFailedAttempts) {
    let startHex = null;

    if (placedHexIds.length === 0) {
        // FIRST TERRITORY: Start at center
        startHex = { q: 0, r: 0, s: 0 };
    } else {
        // SUBSEQUENT TERRITORIES: Attach to existing map
        // Pick a random existing hex to branch off from
        // We try multiple times to find a valid anchor point
        let foundAnchor = false;
        let anchorAttempts = 0;
        
        while (!foundAnchor && anchorAttempts < 50) {
            const randomId = placedHexIds[Math.floor(Math.random() * placedHexIds.length)];
            const [q, r, s] = randomId.split(',').map(Number);
            
            const neighbors = getAllNeighbors(q, r, s);
            const openNeighbors = neighbors.filter(n => !isUsed(n.q, n.r, n.s));
            
            if (openNeighbors.length > 0) {
                startHex = openNeighbors[Math.floor(Math.random() * openNeighbors.length)];
                foundAnchor = true;
            }
            anchorAttempts++;
        }

        if (!foundAnchor) {
            failedAttempts++;
            continue;
        }
    }

    // GROW TERRITORY
    // ------------------------------------
    const newTerritoryHexes = [startHex];
    const currentGenIds = new Set([`${startHex.q},${startHex.r},${startHex.s}`]); // Local set for this territory

    let success = true;
    while (newTerritoryHexes.length < targetSize) {
        // Find all potential expansion candidates
        // Candidates must be neighbors of the CURRENT growing territory (connectivity)
        // Candidates must NOT be used by other territories or this territory
        const candidates = [];
        const candidateSet = new Set(); // Prevent duplicates in candidate list

        newTerritoryHexes.forEach(h => {
            const ns = getAllNeighbors(h.q, h.r, h.s);
            ns.forEach(n => {
                const nid = `${n.q},${n.r},${n.s}`;
                if (!usedHexes.has(nid) && !currentGenIds.has(nid) && !candidateSet.has(nid)) {
                    
                    // SCORING
                    // Prefer compact shapes: higher score if it touches multiple hexes of current territory
                    let neighborsInGen = 0;
                    getAllNeighbors(n.q, n.r, n.s).forEach(nn => {
                        if (currentGenIds.has(`${nn.q},${nn.r},${nn.s}`)) neighborsInGen++;
                    });
                    
                    candidates.push({ ...n, score: neighborsInGen });
                    candidateSet.add(nid);
                }
            });
        });

        if (candidates.length === 0) {
            // Got stuck! Cannot reach target size.
            success = false;
            break;
        }

        // Selection Strategy
        // Sort by Score (Compactness) + Randomness
        candidates.sort((a, b) => (b.score + Math.random() * 1.5) - (a.score + Math.random() * 1.5));
        
        // Pick the best one
        const pick = candidates[0];
        
        newTerritoryHexes.push(pick);
        currentGenIds.add(`${pick.q},${pick.r},${pick.s}`);
    }

    // COMMIT OR DISCARD
    // ------------------------------------
    if (success) {
        const newTerritoryId = territoriesCreated;
        
        // Add to permanent map
        newTerritoryHexes.forEach(h => {
            const id = `${h.q},${h.r},${h.s}`;
            usedHexes.add(id);
            hexMap[id] = { ...h, id, territoryId: newTerritoryId };
            placedHexIds.push(id);
        });
        
        territories.push({
            id: newTerritoryId,
            hexIds: newTerritoryHexes.map(h => `${h.q},${h.r},${h.s}`),
            owner: 0, // Neutral
            units: 0
        });
        
        territoriesCreated++;
        failedAttempts = 0;
    } else {
        // Discard this attempt
        failedAttempts++;
    }
  }

  // FINALIZE
  // ----------------------------------------
  const visualHexes = Object.values(hexMap);

  return {
    territories,
    visualHexes
  };
};
