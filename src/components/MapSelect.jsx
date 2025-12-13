import React, { useState, useEffect, useRef, useMemo } from 'react';
import { HexGrid, Layout, Hexagon } from 'react-hexgrid';
import { generateMap, generateHexGrid } from '../utils/mapGenerator';
import { RACES } from '../constants/races';

const MapSelect = ({ onStartGame, onBack, isMultiplayer = false, userProfile }) => {
  const [config, setConfig] = useState({
    mapSize: 12, 
    mapShape: 'IRREGULAR', 
    playerColor: userProfile?.preferredColor || 1,
    botCount: isMultiplayer ? 0 : 3,
    territorySize: 4,
    playerRace: 'human',
    maxPlayers: 4,
    selectedSkins: userProfile?.selectedSkins || null,
    reserveMode: 'TURN' // TURN or BLIND
  });

  const [previewData, setPreviewData] = useState({ territories: [], visualHexes: [] });
  const containerRef = useRef(null);
  const [viewBox, setViewBox] = useState("-50 -50 100 100");
  const [hexSize, setHexSize] = useState(3);

 

  const regenerateMap = () => {
    // size, shape, territoryCount, territorySize
    const data = generateMap(config.mapSize, config.mapShape, null, config.territorySize);
    setPreviewData(data);
  };

  // Initialize with map
  useEffect(() => {
    regenerateMap();
  }, [config.mapSize, config.mapShape, config.territorySize]);

  // Calculate viewBox and hexSize to fit entire map
  useEffect(() => {
      if (!containerRef.current || previewData.visualHexes.length === 0) return;

      const updateViewBox = () => {
          const { clientWidth, clientHeight } = containerRef.current;
          if (clientWidth === 0 || clientHeight === 0) return;

          // Find bounds of all hexes in hex coordinates
          const qValues = previewData.visualHexes.map(h => h.q);
          const rValues = previewData.visualHexes.map(h => h.r);
          const minQ = Math.min(...qValues);
          const maxQ = Math.max(...qValues);
          const minR = Math.min(...rValues);
          const maxR = Math.max(...rValues);

          // Calculate hex grid dimensions
          const hexWidth = maxQ - minQ + 1;
          const hexHeight = maxR - minR + 1;
          
          // For pointy-top hexes (flat=false), approximate pixel dimensions
          // Width: sqrt(3) * size per hex horizontally
          // Height: 1.5 * size per hex vertically
          const sqrt3 = Math.sqrt(3);
          
          // Start with a reasonable base size
          const baseSize = 20;
          const estimatedWidth = hexWidth * sqrt3 * baseSize;
          const estimatedHeight = hexHeight * 1.5 * baseSize;
          
          // Calculate scale to fit container with padding
          const padding = 0.1; // 10% padding
          const scaleX = (clientWidth * (1 - padding * 2)) / estimatedWidth;
          const scaleY = (clientHeight * (1 - padding * 2)) / estimatedHeight;
          const scale = Math.min(scaleX, scaleY);
          
          // Calculate hex size that fits
          const calculatedHexSize = Math.max(2, baseSize * scale);
          setHexSize(calculatedHexSize);
          
          // Calculate actual pixel bounds for pointy-top hexes
          // x = size * sqrt(3) * (q + r/2)
          // y = size * 3/2 * r
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          
          previewData.visualHexes.forEach(hex => {
              const x = calculatedHexSize * sqrt3 * (hex.q + hex.r / 2);
              const y = calculatedHexSize * 1.5 * hex.r;
              minX = Math.min(minX, x);
              maxX = Math.max(maxX, x);
              minY = Math.min(minY, y);
              maxY = Math.max(maxY, y);
          });

          // Add padding
          const paddingX = (maxX - minX) * 0.1;
          const paddingY = (maxY - minY) * 0.1;
          const viewBoxX = minX - paddingX;
          const viewBoxY = minY - paddingY;
          const viewBoxWidth = (maxX - minX) + paddingX * 2;
          const viewBoxHeight = (maxY - minY) + paddingY * 2;

          // Ensure valid viewBox values
          if (isFinite(viewBoxX) && isFinite(viewBoxY) && isFinite(viewBoxWidth) && isFinite(viewBoxHeight) &&
              viewBoxWidth > 0 && viewBoxHeight > 0) {
              setViewBox(`${viewBoxX} ${viewBoxY} ${viewBoxWidth} ${viewBoxHeight}`);
          }
      };

      updateViewBox();
      window.addEventListener('resize', updateViewBox);
      return () => window.removeEventListener('resize', updateViewBox);
  }, [previewData.visualHexes]);

  const handleStart = () => {
    // Pass the actual generated territories and hexes
    onStartGame({ ...config, initialMapData: previewData });
  }; 

 
  // Create a map for quick hex lookup by coordinates
  const hexMap = useMemo(() => {
      const map = {};
      previewData.visualHexes.forEach(hex => {
          const key = `${hex.q},${hex.r},${hex.s}`;
          map[key] = hex;
      });
      return map;
  }, [previewData.visualHexes]);

  // Calculate boundary edges
  const boundaryEdges = useMemo(() => {
      const edges = [];
      const edgeSet = new Set();
      const sqrt3 = Math.sqrt(3);
      
      previewData.visualHexes.forEach(hex => {
          // If hex has no territory, it doesn't contribute to a territory border
          if (hex.territoryId === null || hex.territoryId === undefined) return;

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
              
              const myTid = hex.territoryId;
              const nTid = neighborHex ? neighborHex.territoryId : null;
              
              // Draw edge if neighbor is different territory (including null or map edge)
              if (!neighborHex || nTid !== myTid) {
                  const edgeIndex = neighbor.edgeIndex;
                  
                  // Create a unique key for this edge to avoid duplicates
                  const edgeKey1 = `${hex.q},${hex.r},${hex.s}-${edgeIndex}`;
                  const edgeKey2 = neighborHex ? `${neighborHex.q},${neighborHex.r},${neighborHex.s}-${(edgeIndex + 3) % 6}` : '';
                  
                  // Only add if we haven't seen this edge from the other side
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
  }, [previewData.visualHexes, hexMap, hexSize]);

  

  return (
    <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white relative">
        <div className="w-full max-w-6xl bg-gray-800/90 backdrop-blur-lg border border-gray-700 p-8 rounded-3xl shadow-2xl flex gap-8 h-[80vh]">
            
            {/* LEFT: Config Controls */}
            <div className="w-80 flex flex-col space-y-8 overflow-y-auto pr-2">
                <h2 className="text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500">
                    MISSION SETUP
                </h2>
                
                {/* ... existing controls ... */}
                <div className="space-y-6 flex-1">
                     {/* Race Selection */}
                    <div className="space-y-2">
                        <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Faction</label>
                        <div className="grid grid-cols-2 gap-2">
                            {RACES.map(race => (
                                <button
                                    key={race.id}
                                    onClick={() => !race.isLocked && setConfig(c => ({...c, playerRace: race.id}))}
                                    className={`
                                        relative p-2 rounded-lg border text-left transition-all group overflow-hidden
                                        ${config.playerRace === race.id 
                                            ? 'bg-gray-800 border-green-500 shadow-[0_0_10px_rgba(34,197,94,0.3)]' 
                                            : race.isLocked 
                                                ? 'bg-gray-800/50 border-gray-700 opacity-50 cursor-not-allowed'
                                                : 'bg-gray-800 border-gray-700 hover:bg-gray-750 hover:border-gray-500'
                                        }
                                    `}
                                >
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="text-xl">{race.icon}</span>
                                        <span className={`font-bold text-xs ${config.playerRace === race.id ? 'text-green-400' : 'text-gray-300'}`}>
                                            {race.name}
                                        </span>
                                    </div>
                                    <div className="text-[9px] text-gray-500 leading-tight mb-1">
                                        {race.description}
                                    </div>
                                    
                                    {/* Bonus Badge */}
                                    <div className="inline-block bg-gray-900/80 px-1.5 py-0.5 rounded text-[8px] font-mono text-yellow-500/80 border border-yellow-500/20">
                                        {race.bonusName}
                                    </div>

                                    {/* Hover Details Overlay */}
                                    {!race.isLocked && (
                                        <div className="absolute inset-0 bg-gray-900/95 flex flex-col items-center justify-center p-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-10 text-center">
                                            <span className="text-green-400 font-bold text-[10px] uppercase mb-1">{race.bonusName}</span>
                                            <span className="text-[9px] text-gray-300 leading-tight">{race.bonusDesc}</span>
                                        </div>
                                    )}

                                    {/* Lock Overlay */}
                                    {race.isLocked && (
                                        <div className="absolute inset-0 bg-black/60 rounded-lg flex flex-col items-center justify-center backdrop-blur-[1px]">
                                            <svg className="w-5 h-5 text-gray-400 mb-1" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"></path></svg>
                                            <span className="text-[9px] font-bold text-yellow-500">{race.price} G</span>
                                        </div>
                                    )}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Shape */}
                    <div className="space-y-2">
                        <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Sector Topology</label>
                        <div className="flex gap-2">
                            {['IRREGULAR', 'HEXAGON', 'RECTANGLE'].map(shape => (
                                <button
                                    key={shape}
                                    onClick={() => setConfig(c => ({...c, mapShape: shape}))}
                                    className={`flex-1 py-2 text-[10px] font-bold rounded border transition-all ${config.mapShape === shape ? 'bg-blue-600 border-blue-400 text-white shadow-lg shadow-blue-900/50' : 'bg-gray-700 border-gray-600 text-gray-400 hover:bg-gray-600'}`}
                                >
                                    {shape}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Size */}
                    <div className="space-y-2">
                         <div className="flex justify-between">
                            <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Sector Size (Zoom)</label>
                            <span className="text-blue-400 text-xs font-mono">{config.mapSize}</span>
                         </div>
                         <input 
                            type="range" min="4" max="15" step="1"
                            value={config.mapSize}
                            onChange={(e) => setConfig(c => ({...c, mapSize: parseInt(e.target.value)}))}
                            className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                         />
                         <p className="text-[10px] text-gray-500">
                             Regions: ~{previewData.territories.length}
                         </p>
                    </div>

                    {/* Territory Size */}
                    <div className="space-y-2">
                         <div className="flex justify-between">
                            <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Region Density (Hexes)</label>
                            <span className="text-blue-400 text-xs font-mono">{config.territorySize}</span>
                         </div>
                         <input 
                            type="range" min="3" max="10" step="1"
                            value={config.territorySize}
                            onChange={(e) => setConfig(c => ({...c, territorySize: parseInt(e.target.value)}))}
                            className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                         />
                    </div>

                    {/* Bots - Only show for single player */}
                    {!isMultiplayer && (
                        <div className="space-y-2">
                            <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Hostiles</label>
                            <div className="flex items-center gap-4 bg-gray-900/50 p-2 rounded-lg border border-gray-700">
                                <button 
                                    onClick={() => setConfig(c => ({...c, botCount: Math.max(1, c.botCount - 1)}))}
                                    className="w-8 h-8 rounded bg-gray-700 hover:bg-gray-600 font-bold"
                                >-</button>
                                <span className="font-mono text-xl w-full text-center text-red-400">{config.botCount}</span>
                                <button 
                                        onClick={() => setConfig(c => ({...c, botCount: Math.min(5, c.botCount + 1)}))}
                                        className="w-8 h-8 rounded bg-gray-700 hover:bg-gray-600 font-bold"
                                >+</button>
                            </div>
                        </div>
                    )}

                    {/* Max Players - Only show for multiplayer */}
                    {isMultiplayer && (
                        <div className="space-y-2">
                            <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Max Players</label>
                            <div className="flex items-center gap-4 bg-gray-900/50 p-2 rounded-lg border border-gray-700">
                                <button 
                                    onClick={() => setConfig(c => ({...c, maxPlayers: Math.max(2, c.maxPlayers - 1)}))}
                                    className="w-8 h-8 rounded bg-gray-700 hover:bg-gray-600 font-bold"
                                >-</button>
                                <span className="font-mono text-xl w-full text-center text-blue-400">{config.maxPlayers}</span>
                                <button 
                                        onClick={() => setConfig(c => ({...c, maxPlayers: Math.min(4, c.maxPlayers + 1)}))}
                                        className="w-8 h-8 rounded bg-gray-700 hover:bg-gray-600 font-bold"
                                >+</button>
                            </div>
                        </div>
                    )}

                    {/* Bots for multiplayer (optional) */}
                    {isMultiplayer && (
                        <div className="space-y-2">
                            <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Bots (Optional)</label>
                            <div className="flex items-center gap-4 bg-gray-900/50 p-2 rounded-lg border border-gray-700">
                                <button 
                                    onClick={() => setConfig(c => ({...c, botCount: Math.max(0, c.botCount - 1)}))}
                                    className="w-8 h-8 rounded bg-gray-700 hover:bg-gray-600 font-bold"
                                >-</button>
                                <span className="font-mono text-xl w-full text-center text-gray-400">{config.botCount}</span>
                                <button 
                                        onClick={() => setConfig(c => ({...c, botCount: Math.min(3, c.botCount + 1)}))}
                                        className="w-8 h-8 rounded bg-gray-700 hover:bg-gray-600 font-bold"
                                >+</button>
                            </div>
                        </div>
                    )}

                    {/* Reserve Mode */}
                    <div className="space-y-2 md:col-span-2">
                        <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Reserve Mode</label>
                        <div className="flex flex-col gap-2">
                          <div className="flex gap-2">
                            {[
                              { id: 'TURN', label: 'Turn-based (strict turns)' },
                              { id: 'BLIND', label: 'Blind (anyone can place)' }
                            ].map(opt => (
                              <button
                                key={opt.id}
                                onClick={() => setConfig(c => ({ ...c, reserveMode: opt.id }))}
                                className={`
                                  flex-1 px-4 py-2 rounded-lg border text-sm font-bold
                                  ${config.reserveMode === opt.id
                                    ? 'bg-blue-600 border-blue-400 text-white'
                                    : 'bg-gray-800 border-gray-700 text-gray-300 hover:border-blue-500/50 hover:text-white'}
                                `}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                          <p className="text-xs text-gray-500">
                            TURN: only the active player can place reserves. BLIND: anyone can place during reserves.
                          </p>
                        </div>
                    </div>

                    {/* Player Color */}
                    <div className="space-y-2">
                        <label className="text-gray-400 text-xs uppercase font-bold tracking-wider">Signal Frequency</label>
                        <div className="flex gap-3 justify-start">
                            {[1, 2, 3, 4].map(colorId => (
                                <button
                                    key={colorId}
                                    onClick={() => setConfig(c => ({...c, playerColor: colorId}))}
                                    className={`w-10 h-10 rounded-xl border-2 transition-all transform hover:scale-110 ${
                                        config.playerColor === colorId ? 'border-white scale-110 shadow-lg' : 'border-gray-700 opacity-50 hover:opacity-100'
                                    }`}
                                    style={{
                                        backgroundColor: colorId === 1 ? '#2563eb' : colorId === 2 ? '#dc2626' : colorId === 3 ? '#16a34a' : '#9333ea'
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                </div>

                <div className="flex gap-4 pt-4 mt-auto">
                    <button onClick={onBack} className="px-6 py-3 rounded-xl font-bold text-gray-400 hover:text-white hover:bg-gray-700 transition-colors">
                        ABORT
                    </button>
                    <button onClick={handleStart} className="flex-1 py-3 rounded-xl font-black bg-gradient-to-r from-green-600 to-emerald-600 hover:from-green-500 hover:to-emerald-500 text-white shadow-lg shadow-green-900/50 transform active:scale-95 transition-all">
                        DEPLOY
                    </button>
                </div>
            </div>

            {/* RIGHT: Map Preview */}
            <div className="flex-1 bg-gray-900 rounded-2xl border border-gray-700 relative overflow-hidden flex flex-col group">
                <div className="absolute top-4 right-4 z-10">
                     <button 
                        onClick={regenerateMap}
                        className="bg-gray-800 hover:bg-gray-700 text-white p-2 rounded-lg border border-gray-600 shadow-lg text-xs font-bold flex items-center gap-2"
                     >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path></svg>
                        REGENERATE
                     </button>
                </div>
                
                <div ref={containerRef} className="flex-1 flex items-center justify-center p-8 opacity-80 group-hover:opacity-100 transition-opacity overflow-hidden">
                    <div className="w-full h-full map-select-preview">
                        <HexGrid width="100%" height="100%" viewBox={viewBox}>
                            <Layout size={{ x: hexSize, y: hexSize }} flat={false} spacing={1.0} origin={{ x: 0, y: 0 }}>
                                {/* Render all hexagons - light gray fill, no internal borders */}
                                {previewData.visualHexes.map((hex, i) => {
                                    return (
                                        <Hexagon 
                                            key={i} 
                                            q={hex.q} r={hex.r} s={hex.s} 
                                            className="fill-gray-200"
                                            style={{
                                                fill: '#e5e7eb', // gray-200
                                                stroke: '#e5e7eb', // Same as fill to hide seams
                                                strokeWidth: '1px' // Slight overlap
                                            }}
                                        />
                                    );
                                })}
                                
                                {/* Render territory boundary edges */}
                                <g stroke="black" strokeWidth="2" strokeLinecap="round" fill="none">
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
                            .map-select-preview svg g polygon,
                            .map-select-preview svg g path {
                                shape-rendering: geometricPrecision;
                            }
                            .map-select-preview svg g line {
                                stroke: #374151; /* gray-700 */
                                stroke-width: 2;
                            }
                        `}</style>
                    </div>
                </div>
                
                <div className="absolute bottom-4 left-0 w-full text-center text-xs text-gray-500 font-mono pointer-events-none">
                    SECTOR PREVIEW // {previewData.territories.length} REGIONS
                </div>
            </div>
        </div>
    </div>
  );
};

export default MapSelect;
