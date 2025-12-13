import React, { useState, useEffect, useRef, useMemo } from 'react';
import { HexGrid, Layout, Hexagon } from 'react-hexgrid';
import { generateHexGrid } from '../utils/mapGenerator';

const MapEditor = ({ onBack }) => {
  const [mapSize, setMapSize] = useState(12);
  const [mapShape, setMapShape] = useState('IRREGULAR');
  const [visualHexes, setVisualHexes] = useState([]);
  const [territories, setTerritories] = useState([]);
  const [selectedTerritoryId, setSelectedTerritoryId] = useState(null);
  const [nextTerritoryId, setNextTerritoryId] = useState(0);
  const containerRef = useRef(null);
  const [viewBox, setViewBox] = useState("-50 -50 100 100");
  const [hexSize, setHexSize] = useState(3);

  // Initialize with blank map
  useEffect(() => {
    const hexes = generateHexGrid(mapSize, mapShape);
    const newVisualHexes = hexes.map(h => ({
      ...h,
      territoryId: null
    }));
    setVisualHexes(newVisualHexes);
    setTerritories([]);
    setNextTerritoryId(0);
    setSelectedTerritoryId(null);
  }, [mapSize, mapShape]);

  // Calculate viewBox and hexSize to fit entire map
  useEffect(() => {
    if (!containerRef.current || visualHexes.length === 0) return;

    const updateViewBox = () => {
      const { clientWidth, clientHeight } = containerRef.current;
      if (clientWidth === 0 || clientHeight === 0) return;

      const qValues = visualHexes.map(h => h.q);
      const rValues = visualHexes.map(h => h.r);
      const minQ = Math.min(...qValues);
      const maxQ = Math.max(...qValues);
      const minR = Math.min(...rValues);
      const maxR = Math.max(...rValues);

      const hexWidth = maxQ - minQ + 1;
      const hexHeight = maxR - minR + 1;
      const sqrt3 = Math.sqrt(3);
      const baseSize = 20;
      const estimatedWidth = hexWidth * sqrt3 * baseSize;
      const estimatedHeight = hexHeight * 1.5 * baseSize;
      
      const padding = 0.1;
      const scaleX = (clientWidth * (1 - padding * 2)) / estimatedWidth;
      const scaleY = (clientHeight * (1 - padding * 2)) / estimatedHeight;
      const scale = Math.min(scaleX, scaleY);
      const calculatedHexSize = Math.max(2, baseSize * scale);
      setHexSize(calculatedHexSize);
      
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      visualHexes.forEach(hex => {
        const x = calculatedHexSize * sqrt3 * (hex.q + hex.r / 2);
        const y = calculatedHexSize * 1.5 * hex.r;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      });

      const paddingX = (maxX - minX) * 0.1;
      const paddingY = (maxY - minY) * 0.1;
      const viewBoxX = minX - paddingX;
      const viewBoxY = minY - paddingY;
      const viewBoxWidth = (maxX - minX) + paddingX * 2;
      const viewBoxHeight = (maxY - minY) + paddingY * 2;

      if (isFinite(viewBoxX) && isFinite(viewBoxY) && isFinite(viewBoxWidth) && isFinite(viewBoxHeight) &&
          viewBoxWidth > 0 && viewBoxHeight > 0) {
        setViewBox(`${viewBoxX} ${viewBoxY} ${viewBoxWidth} ${viewBoxHeight}`);
      }
    };

    updateViewBox();
    window.addEventListener('resize', updateViewBox);
    return () => window.removeEventListener('resize', updateViewBox);
  }, [visualHexes]);

  // Handle hex click - assign to territory
  const handleHexClick = (hex) => {
    if (selectedTerritoryId === null) {
      // Create new territory
      const newTerritoryId = nextTerritoryId;
      setNextTerritoryId(newTerritoryId + 1);
      setSelectedTerritoryId(newTerritoryId);
      
      setVisualHexes(prev => prev.map(h => 
        h.id === hex.id ? { ...h, territoryId: newTerritoryId } : h
      ));
      
      setTerritories(prev => [...prev, {
        id: newTerritoryId,
        hexIds: [hex.id],
        owner: 0,
        units: 0,
        type: 'normal'
      }]);
    } else {
      // Assign to selected territory
      const currentTerritory = territories.find(t => t.id === selectedTerritoryId);
      if (currentTerritory && currentTerritory.hexIds.includes(hex.id)) {
        // Remove from territory
        setVisualHexes(prev => prev.map(h => 
          h.id === hex.id ? { ...h, territoryId: null } : h
        ));
        
        setTerritories(prev => prev.map(t => 
          t.id === selectedTerritoryId 
            ? { ...t, hexIds: t.hexIds.filter(id => id !== hex.id) }
            : t
        ));
      } else {
        // Add to territory
        setVisualHexes(prev => prev.map(h => 
          h.id === hex.id ? { ...h, territoryId: selectedTerritoryId } : h
        ));
        
        setTerritories(prev => prev.map(t => 
          t.id === selectedTerritoryId 
            ? { ...t, hexIds: [...t.hexIds, hex.id] }
            : t
        ));
      }
    }
  };

  // Create new territory
  const createNewTerritory = () => {
    const newTerritoryId = nextTerritoryId;
    setNextTerritoryId(newTerritoryId + 1);
    setSelectedTerritoryId(newTerritoryId);
    setTerritories(prev => [...prev, {
      id: newTerritoryId,
      hexIds: [],
      owner: 0,
      units: 0,
      type: 'normal'
    }]);
  };

  // Delete selected territory
  const deleteSelectedTerritory = () => {
    if (selectedTerritoryId === null) return;
    
    setVisualHexes(prev => prev.map(h => 
      h.territoryId === selectedTerritoryId ? { ...h, territoryId: null } : h
    ));
    
    setTerritories(prev => prev.filter(t => t.id !== selectedTerritoryId));
    setSelectedTerritoryId(null);
  };

  // Clear all territories
  const clearAll = () => {
    setVisualHexes(prev => prev.map(h => ({ ...h, territoryId: null })));
    setTerritories([]);
    setNextTerritoryId(0);
    setSelectedTerritoryId(null);
  };

  // Get territory color
  const getTerritoryColor = (territoryId) => {
    if (territoryId === null) return '#ffffff';
    const colors = [
      '#22c55e', '#3b82f6', '#eab308', '#ef4444', '#a855f7',
      '#06b6d4', '#f97316', '#ec4899', '#84cc16', '#14b8a6',
      '#6366f1', '#f59e0b'
    ];
    return colors[territoryId % colors.length];
  };

  // Create a map for quick hex lookup by coordinates
  const hexMap = useMemo(() => {
    const map = {};
    visualHexes.forEach(hex => {
      const key = `${hex.q},${hex.r},${hex.s}`;
      map[key] = hex;
    });
    return map;
  }, [visualHexes]);

  // Calculate boundary edges
  const boundaryEdges = useMemo(() => {
    const edges = [];
    const edgeSet = new Set();
    const sqrt3 = Math.sqrt(3);
    
      visualHexes.forEach(hex => {
      // If hex has no territory, it doesn't contribute to a territory border
      if (hex.territoryId === null) return;

      const neighbors = [
        { q: hex.q + 1, r: hex.r - 1, s: hex.s, edgeIndex: 1 }, // NE - Top Right Edge
        { q: hex.q, r: hex.r - 1, s: hex.s + 1, edgeIndex: 2 }, // NW - Top Left Edge
        { q: hex.q - 1, r: hex.r, s: hex.s + 1, edgeIndex: 3 }, // W - Left Edge
        { q: hex.q - 1, r: hex.r + 1, s: hex.s, edgeIndex: 4 }, // SW - Bottom Left Edge
        { q: hex.q, r: hex.r + 1, s: hex.s - 1, edgeIndex: 5 }, // SE - Bottom Right Edge
        { q: hex.q + 1, r: hex.r, s: hex.s - 1, edgeIndex: 0 }  // E - Right Edge
      ];
      
      const centerX = hexSize * sqrt3 * (hex.q + hex.r / 2);
      const centerY = hexSize * 1.5 * hex.r;
      const angles = [Math.PI / 6, -Math.PI / 6, -Math.PI / 2, -5 * Math.PI / 6, 5 * Math.PI / 6, Math.PI / 2];
      
      neighbors.forEach(neighbor => {
        const key = `${neighbor.q},${neighbor.r},${neighbor.s}`;
        const neighborHex = hexMap[key];
        
        // Draw edge if neighbor is different territory (including null or map edge)
        if (!neighborHex || neighborHex.territoryId !== hex.territoryId) {
          const edgeIndex = neighbor.edgeIndex;
          
          // Unique key for edge
          const edgeKey1 = `${hex.q},${hex.r},${hex.s}-${edgeIndex}`;
          // The shared edge from neighbor's perspective would be (edgeIndex + 3) % 6
          // Only check neighbor if it exists. If it doesn't, this edge is definitely a border.
          const edgeKey2 = neighborHex ? `${neighborHex.q},${neighborHex.r},${neighborHex.s}-${(edgeIndex + 3) % 6}` : '';
          
          if (!edgeSet.has(edgeKey1) && (!edgeKey2 || !edgeSet.has(edgeKey2))) {
            edgeSet.add(edgeKey1);
            
            const startAngle = angles[edgeIndex];
            const endAngle = angles[(edgeIndex + 1) % 6];
            
            const x1 = centerX + hexSize * Math.cos(startAngle);
            const y1 = centerY + hexSize * Math.sin(startAngle);
            const x2 = centerX + hexSize * Math.cos(endAngle);
            const y2 = centerY + hexSize * Math.sin(endAngle);
            
            edges.push({ x1, y1, x2, y2 });
          }
        }
      });
    });
    return edges;
  }, [visualHexes, hexMap, hexSize]);


  return (
    <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white relative">
      <div className="w-full max-w-6xl bg-gray-800/90 backdrop-blur-lg border border-gray-700 p-8 rounded-3xl shadow-2xl flex gap-8 h-[80vh]">
        
        {/* LEFT: Editor Controls */}
        <div className="w-80 flex flex-col space-y-6 overflow-y-auto pr-2">
          <h2 className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-green-400 to-emerald-500">
            MAP EDITOR
          </h2>
          
          {/* Map Shape */}
          <div className="space-y-2">
            <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Map Shape</label>
            <div className="flex gap-2">
              {['IRREGULAR', 'HEXAGON', 'RECTANGLE'].map(shape => (
                <button
                  key={shape}
                  onClick={() => setMapShape(shape)}
                  className={`flex-1 py-2 text-[10px] font-bold rounded border transition-all ${
                    mapShape === shape 
                      ? 'bg-green-600 border-green-400 text-white shadow-lg shadow-green-900/50' 
                      : 'bg-gray-700 border-gray-600 text-gray-400 hover:bg-gray-600'
                  }`}
                >
                  {shape}
                </button>
              ))}
            </div>
          </div>

          {/* Map Size */}
          <div className="space-y-2">
            <div className="flex justify-between">
              <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Map Size</label>
              <span className="text-green-400 text-xs font-mono">{mapSize}</span>
            </div>
            <input 
              type="range" min="6" max="25" step="1"
              value={mapSize}
              onChange={(e) => setMapSize(parseInt(e.target.value))}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-green-500"
            />
          </div>

          {/* Territory Tools */}
          <div className="space-y-2">
            <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Territories</label>
            <div className="space-y-2">
              <button
                onClick={createNewTerritory}
                className="w-full py-2 bg-green-600 hover:bg-green-500 text-white rounded font-bold text-sm"
              >
                + New Territory
              </button>
              {selectedTerritoryId !== null && (
                <button
                  onClick={deleteSelectedTerritory}
                  className="w-full py-2 bg-red-600 hover:bg-red-500 text-white rounded font-bold text-sm"
                >
                  Delete Selected
                </button>
              )}
              <button
                onClick={clearAll}
                className="w-full py-2 bg-gray-700 hover:bg-gray-600 text-white rounded font-bold text-sm"
              >
                Clear All
              </button>
            </div>
          </div>

          {/* Territory List */}
          {territories.length > 0 && (
            <div className="space-y-2">
              <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">
                Territory List ({territories.length})
              </label>
              <div className="space-y-1 max-h-48 overflow-y-auto">
                {territories.map(territory => (
                  <button
                    key={territory.id}
                    onClick={() => setSelectedTerritoryId(territory.id)}
                    className={`w-full py-2 px-3 rounded text-left text-sm flex items-center gap-2 ${
                      selectedTerritoryId === territory.id
                        ? 'bg-green-600 border-2 border-green-400'
                        : 'bg-gray-700 hover:bg-gray-600 border-2 border-transparent'
                    }`}
                  >
                    <div 
                      className="w-4 h-4 rounded"
                      style={{ backgroundColor: getTerritoryColor(territory.id) }}
                    />
                    <span>Territory {territory.id}</span>
                    <span className="ml-auto text-xs text-gray-400">({territory.hexIds.length})</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Instructions */}
          <div className="mt-auto pt-4 border-t border-gray-700">
            <p className="text-xs text-gray-500">
              Click hexes to assign them to the selected territory. Click a territory to select it.
            </p>
          </div>

          {/* Back Button */}
          <button 
            onClick={onBack} 
            className="px-6 py-3 rounded-xl font-bold text-gray-400 hover:text-white hover:bg-gray-700 transition-colors"
          >
            BACK
          </button>
        </div>

        {/* RIGHT: Map Canvas */}
        <div className="flex-1 bg-gray-900 rounded-2xl border border-gray-700 relative overflow-hidden flex flex-col group">
          <div ref={containerRef} className="flex-1 flex items-center justify-center p-8 opacity-80 group-hover:opacity-100 transition-opacity overflow-hidden">
            <div className="w-full h-full map-editor-preview">
              <HexGrid width="100%" height="100%" viewBox={viewBox}>
                <Layout size={{ x: hexSize, y: hexSize }} flat={false} spacing={1.0} origin={{ x: 0, y: 0 }}>
                  {visualHexes.map((hex, i) => {
                    // Force white/gray fill for all hexes, ignoring territory color for fill
                    const fillColor = '#e5e7eb'; // gray-200 like
                    const isSelected = hex.territoryId === selectedTerritoryId;
                    
                    return (
                      <Hexagon 
                        key={i} 
                        q={hex.q} 
                        r={hex.r} 
                        s={hex.s}
                        onClick={() => handleHexClick(hex)}
                        className={`cursor-pointer transition-all ${
                          isSelected ? 'brightness-95' : 'hover:brightness-95'
                        }`}
                        style={{
                          fill: fillColor,
                          stroke: fillColor, // Match fill to hide seams
                          strokeWidth: '1px'
                        }}
                      />
                    );
                  })}

                  {/* Render Territory Borders */}
                  <g stroke="black" strokeWidth="1.5" strokeLinecap="round" fill="none">
                    {boundaryEdges.map((edge, i) => (
                      <line
                        key={`edge-${i}`}
                        x1={edge.x1}
                        y1={edge.y1}
                        x2={edge.x2}
                        y2={edge.y2}
                        className="pointer-events-none"
                      />
                    ))}
                  </g>
                  
                </Layout>
              </HexGrid>
              <style>{`
                .map-editor-preview svg g polygon,
                .map-editor-preview svg g path {
                  shape-rendering: geometricPrecision;
                }
                .map-editor-preview svg g line {
                  stroke: #374151; /* gray-700 */
                  stroke-width: 2;
                }
              `}</style>
            </div>
          </div>
          
          <div className="absolute bottom-4 left-0 w-full text-center text-xs text-gray-500 font-mono pointer-events-none">
            MAP EDITOR // {territories.length} TERRITORIES // {visualHexes.filter(h => h.territoryId !== null).length} HEXES ASSIGNED
          </div>
        </div>
      </div>
    </div>
  );
};

export default MapEditor;

