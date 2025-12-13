import React, { useMemo, useRef, useEffect, useState } from 'react';
import { HexGrid, Layout, Hexagon, Text } from 'react-hexgrid';

const PLAYER_COLORS = {
  0: '#4b5563', // gray-600
  1: '#2563eb', // blue-600
  2: '#dc2626', // red-600
  3: '#16a34a', // green-600
  4: '#9333ea'  // purple-600
};

const GameBoard = ({ gameState, onHexClick, playerColorMap, mapSize, combatHighlight }) => {
  const { visualHexes, territories, selectedTerritoryId, playerProfiles } = gameState;
  const containerRef = useRef(null);
  
  // Viewport State
  const [baseViewBox, setBaseViewBox] = useState(null); // { x, y, w, h }
  const [hexSize, setHexSize] = useState(3);
  
  // Zoom & Pan State
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  // Helper to get color hex code for a player
  const getPlayerColor = (owner) => {
      if (playerColorMap && playerColorMap[owner]) {
          const visualId = playerColorMap[owner];
          return PLAYER_COLORS[visualId] || PLAYER_COLORS[owner];
      }
      return PLAYER_COLORS[owner] || PLAYER_COLORS[0];
  };

  // Build territory skin patterns per player (uses selectedSkins from playerProfiles if present)
  const territoryPatterns = useMemo(() => {
    const patterns = [];
    if (playerProfiles) {
      Object.entries(playerProfiles).forEach(([pid, profile]) => {
        const owner = parseInt(pid, 10);
        if (!owner || owner <= 0) return;
        const skinId = profile.selectedSkins?.territory || 'territory-default';
        const color = getPlayerColor(owner);
        
        // Determine background color for seamless stitching
        let bg = '#0f172a'; // Default slate-900
        if (skinId === 'territory-dots') bg = '#0b1220';
        if (skinId === 'territory-bats') bg = '#0a0f1a';
        
        patterns.push({ owner, skinId, color, bg });
      });
    }
    return patterns;
  }, [playerProfiles, playerColorMap]);

  const getPatternId = (owner) => `territory-skin-${owner}`;

  // Map territory data for easy lookup
  const territoryLookup = useMemo(() => {
      if (!territories) return {};
      const map = {};
      territories.forEach(t => map[t.id] = t);
      return map;
  }, [territories]);

  // Calculate Centers for each territory to place text
  // We only want to draw text once per territory, ideally at the "center of mass"
  const textPositions = useMemo(() => {
      if (!territories) return {};
      const positions = {};
      territories.forEach(t => {
          // Find all hexes for this territory
          const tHexes = visualHexes.filter(h => h.territoryId === t.id);
          if (tHexes.length === 0) return;
          
          // 1. Calculate Geometric Centroid (Axial)
          const avgQ = tHexes.reduce((sum, h) => sum + h.q, 0) / tHexes.length;
          const avgR = tHexes.reduce((sum, h) => sum + h.r, 0) / tHexes.length;
          
          // 2. Convert centroid to pixel space to validation
          const cx = Math.sqrt(3) * (avgQ + avgR / 2);
          const cy = 1.5 * avgR;

          // 3. Check if this centroid is valid (visually inside the territory)
          // It is valid if it is within 'size' distance of any constituent hex center.
          // (Distance to a vertex is exactly 1.0 radii. Distance to edge midpoint is sqrt(3)/2 radii)
          let minDstSq = Infinity;
          let bestHex = tHexes[0];

          // We work in "normalized" pixel space where hexSize = 1
          for (const h of tHexes) {
              const hx = Math.sqrt(3) * (h.q + h.r / 2);
              const hy = 1.5 * h.r;
              const dstSq = (hx - cx) ** 2 + (hy - cy) ** 2;
              
              if (dstSq < minDstSq) {
                  minDstSq = dstSq;
                  bestHex = h;
              }
          }

          // If the centroid is within ~1 hex radius of a hex center, it's "inside" the territory mass.
          // (Allowing slightly > 1.0 for floating point fuzziness at vertices)
          // If it's further (e.g. in the hole of a donut), we snap to the nearest hex.
          const isInside = minDstSq <= (1.05 * 1.05);

          const finalQ = isInside ? avgQ : bestHex.q;
          const finalR = isInside ? avgR : bestHex.r;
          const finalS = -finalQ - finalR;

          positions[t.id] = { q: finalQ, r: finalR, s: finalS, units: t.units, owner: t.owner };
      });
      return positions;
  }, [visualHexes, territories]);

  // Calculate baseViewBox and hexSize to fit entire map
  useEffect(() => {
      if (!containerRef.current || visualHexes.length === 0) return;

      const updateViewBox = () => {
          const { clientWidth, clientHeight } = containerRef.current;
          if (clientWidth === 0 || clientHeight === 0) return;

          // Find bounds of all hexes in hex coordinates
          const qValues = visualHexes.map(h => h.q);
          const rValues = visualHexes.map(h => h.r);
          const minQ = Math.min(...qValues);
          const maxQ = Math.max(...qValues);
          const minR = Math.min(...rValues);
          const maxR = Math.max(...rValues);

          // Calculate hex grid dimensions
          const hexWidth = maxQ - minQ + 1;
          const hexHeight = maxR - minR + 1;
          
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
          let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
          
          visualHexes.forEach(hex => {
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
              setBaseViewBox({ x: viewBoxX, y: viewBoxY, w: viewBoxWidth, h: viewBoxHeight });
              // Reset zoom/pan on map change
              setZoom(1);
              setPan({ x: 0, y: 0 });
          }
      };

      updateViewBox();
      window.addEventListener('resize', updateViewBox);
      return () => window.removeEventListener('resize', updateViewBox);
  }, [visualHexes]);

  // Track hovered territory for highlighting
  const [hoveredTerritoryId, setHoveredTerritoryId] = useState(null);

  // Create a map for quick hex lookup by coordinates
  const hexMap = useMemo(() => {
      const map = {};
      visualHexes.forEach(hex => {
          const key = `${hex.q},${hex.r},${hex.s}`;
          map[key] = hex;
      });
      return map;
  }, [visualHexes]);

  // Calculate boundary edges (edges between different territories or map edges)
  const boundaryEdges = useMemo(() => {
      const edges = [];
      const edgeSet = new Set(); // To avoid drawing the same edge twice
      const sqrt3 = Math.sqrt(3);
      
      visualHexes.forEach(hex => {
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
          
          // Calculate hexagon center in pixels
          const centerX = hexSize * sqrt3 * (hex.q + hex.r / 2);
          const centerY = hexSize * 1.5 * hex.r;
          
          const angles = [Math.PI / 6, -Math.PI / 6, -Math.PI / 2, -5 * Math.PI / 6, 5 * Math.PI / 6, Math.PI / 2];
          
          neighbors.forEach(neighbor => {
              const key = `${neighbor.q},${neighbor.r},${neighbor.s}`;
              const neighborHex = hexMap[key];
              
              const myTid = hex.territoryId;
              const nTid = neighborHex ? neighborHex.territoryId : null;
              
              // Draw edge if neighbor doesn't exist (map edge) or has different territory
              if (!neighborHex || nTid !== myTid) {
                  const edgeIndex = neighbor.edgeIndex;
                  const edgeKey1 = `${hex.q},${hex.r},${hex.s}-${edgeIndex}`;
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

  // Calculate perimeter edges ONLY for the hovered territory
  const hoveredBoundaryEdges = useMemo(() => {
      if (hoveredTerritoryId === null) return [];
      
      const edges = [];
      const edgeSet = new Set();
      const sqrt3 = Math.sqrt(3);
      
      const territoryHexes = visualHexes.filter(h => h.territoryId === hoveredTerritoryId);
      
      territoryHexes.forEach(hex => {
          const neighbors = [
            { q: hex.q + 1, r: hex.r - 1, s: hex.s, edgeIndex: 1 }, 
            { q: hex.q, r: hex.r - 1, s: hex.s + 1, edgeIndex: 2 }, 
            { q: hex.q - 1, r: hex.r, s: hex.s + 1, edgeIndex: 3 }, 
            { q: hex.q - 1, r: hex.r + 1, s: hex.s, edgeIndex: 4 }, 
            { q: hex.q, r: hex.r + 1, s: hex.s - 1, edgeIndex: 5 }, 
            { q: hex.q + 1, r: hex.r, s: hex.s - 1, edgeIndex: 0 }  
          ];
          
          const centerX = hexSize * sqrt3 * (hex.q + hex.r / 2);
          const centerY = hexSize * 1.5 * hex.r;
          const angles = [Math.PI / 6, -Math.PI / 6, -Math.PI / 2, -5 * Math.PI / 6, 5 * Math.PI / 6, Math.PI / 2];
          
          neighbors.forEach(neighbor => {
              const key = `${neighbor.q},${neighbor.r},${neighbor.s}`;
              const neighborHex = hexMap[key];
              
              // Only draw edges where neighbor is NOT in the same territory
              if (!neighborHex || neighborHex.territoryId !== hoveredTerritoryId) {
                  const edgeIndex = neighbor.edgeIndex;
                  const edgeKey1 = `${hex.q},${hex.r},${hex.s}-${edgeIndex}`;
                  // We don't check edgeKey2 because we only care about this territory's perspective
                  
                  if (!edgeSet.has(edgeKey1)) {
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
  }, [hoveredTerritoryId, visualHexes, hexMap, hexSize]);


  // ZOOM & PAN HANDLERS
  // ------------------------------------------------------------
  const handleWheel = (e) => {
    e.preventDefault();
    const zoomSensitivity = 0.001;
    const newZoom = Math.min(Math.max(0.5, zoom - e.deltaY * zoomSensitivity), 5);
    setZoom(newZoom);
  };

  const handleMouseDown = (e) => {
    // Only drag with left mouse button (0) or middle (1)
    if (e.button !== 0 && e.button !== 1) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX, y: e.clientY });
  };

  const handleMouseMove = (e) => {
    if (!isDragging || !baseViewBox) return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    
    // Scale drag by current zoom level to match SVG coordinate space
    // If viewBox width is 1000 and container width is 500, dragging 1px pixel moves 2 units in SVG space
    const containerWidth = containerRef.current.clientWidth;
    const svgScale = (baseViewBox.w / zoom) / containerWidth;
    
    setPan(prev => ({
        x: prev.x + dx * svgScale,
        y: prev.y + dy * svgScale
    }));
    setDragStart({ x: e.clientX, y: e.clientY });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  // CALCULATE CURRENT VIEWBOX
  // ------------------------------------------------------------
  const currentViewBox = useMemo(() => {
    if (!baseViewBox) return "0 0 100 100";
    
    // Zoom Logic: Center Zoom
    const currentW = baseViewBox.w / zoom;
    const currentH = baseViewBox.h / zoom;
    
    // Pan Logic
    const currentX = baseViewBox.x + (baseViewBox.w - currentW) / 2 - pan.x;
    const currentY = baseViewBox.y + (baseViewBox.h - currentH) / 2 - pan.y;

    return `${currentX} ${currentY} ${currentW} ${currentH}`;
  }, [baseViewBox, zoom, pan]);


  return (
    <div 
        ref={containerRef} 
        className="w-full h-full flex justify-center items-center overflow-hidden game-board-preview cursor-move relative group"
        onWheel={handleWheel}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
    >
      {/* Zoom Controls Overlay */}
      <div className="absolute bottom-4 right-4 flex flex-col gap-2 z-10 opacity-50 group-hover:opacity-100 transition-opacity">
        <button onClick={() => setZoom(z => Math.min(z + 0.5, 5))} className="bg-gray-800 text-white w-8 h-8 rounded flex items-center justify-center border border-gray-600 hover:bg-gray-700 font-bold">+</button>
        <button onClick={() => setZoom(z => Math.max(z - 0.5, 0.5))} className="bg-gray-800 text-white w-8 h-8 rounded flex items-center justify-center border border-gray-600 hover:bg-gray-700 font-bold">-</button>
        <button onClick={() => { setZoom(1); setPan({x:0,y:0}); }} className="bg-gray-800 text-white px-2 h-8 rounded flex items-center justify-center border border-gray-600 hover:bg-gray-700 text-xs">Reset</button>
      </div>

      <HexGrid width="100%" height="100%" viewBox={currentViewBox}>
        <Layout size={{ x: hexSize, y: hexSize }} flat={false} spacing={1.0} origin={{ x: 0, y: 0 }}>
          {/* 0. Territory Skin Patterns */}
          <defs>
            {territoryPatterns.map(({ owner, skinId, color }) => {
              const id = getPatternId(owner);
              if (skinId === 'territory-lines') {
                return (
                  <pattern key={id} id={id} patternUnits="userSpaceOnUse" width="12" height="12">
                    <rect width="12" height="12" fill="#0f172a" />
                    <path d="M-4 4 L4 -4 M0 12 L12 0 M8 16 L16 8" stroke={color} strokeWidth="3" strokeLinecap="round" opacity="0.4" />
                  </pattern>
                );
              }
              if (skinId === 'territory-dots') {
                return (
                  <pattern key={id} id={id} patternUnits="userSpaceOnUse" width="14" height="14">
                    <rect width="14" height="14" fill="#0b1220" />
                    <circle cx="4" cy="4" r="2" fill={color} opacity="0.7" />
                    <circle cx="10" cy="8" r="1.5" fill={color} opacity="0.5" />
                    <circle cx="7" cy="12" r="1.6" fill={color} opacity="0.6" />
                  </pattern>
                );
              }
              if (skinId === 'territory-bats') {
                return (
                  <pattern key={id} id={id} patternUnits="userSpaceOnUse" width="16" height="16">
                    <rect width="16" height="16" fill="#0a0f1a" />
                    <path d="M3 9 L5 6 L7 9 L6 9 L5 11 L4 9 Z" fill={color} opacity="0.45" />
                    <path d="M11 5 L13 2 L15 5 L14 5 L13 7 L12 5 Z" fill={color} opacity="0.35" />
                  </pattern>
                );
              }
              // default
              return (
                <pattern key={id} id={id} patternUnits="userSpaceOnUse" width="12" height="12">
                  <rect width="12" height="12" fill="#0f172a" />
                  <path d="M0 6 H12 M6 0 V12" stroke={color} strokeWidth="0.6" opacity="0.25" />
                  <rect width="12" height="12" fill={color} opacity="0.08" />
                </pattern>
              );
            })}
          </defs>

          {/* 1. Render All Hexes (Background) - Seamless Territories */}
          {visualHexes.map((hex, i) => {
            const territory = territoryLookup[hex.territoryId];
            if (!territory) return null;

            const isSelected = selectedTerritoryId === territory.id;
            const color = getPlayerColor(territory.owner);
            const patternId = territory.owner > 0 ? getPatternId(territory.owner) : null;
            
            // Find pattern background color to hide seams
            const patternDef = territoryPatterns.find(p => p.owner === territory.owner);
            const strokeColor = patternId && patternDef ? patternDef.bg : color;
            
            return (
              <Hexagon 
                key={i} 
                q={hex.q} r={hex.r} s={hex.s} 
                className={`transition-all duration-200 cursor-pointer ${isSelected ? 'brightness-110' : ''}`}
                style={{ fill: patternId ? `url(#${patternId})` : color, stroke: strokeColor, strokeWidth: '1px' }}
                onClick={() => onHexClick(hex.territoryId)}
                onMouseEnter={() => setHoveredTerritoryId(territory.id)}
                onMouseLeave={() => setHoveredTerritoryId(null)}
              />
            );
          })}
          
          {/* 2. Render Territory Perimeter Borders */}
          <g stroke="#374151" strokeWidth="2" strokeLinecap="round" fill="none">
              {boundaryEdges.map((edge, i) => (
                  <line key={`edge-${i}`} x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} className="pointer-events-none" />
              ))}
          </g>
          
          {/* 2.5. Render Hover Highlight - SEAMLESS FILL + PERIMETER */}
          {/* A. Seamless Fill: Render filled hexes with NO stroke or matching stroke */}
          {hoveredTerritoryId !== null && visualHexes
             .filter(h => h.territoryId === hoveredTerritoryId)
             .map((hex, i) => (
                <Hexagon
                  key={`hover-fill-${i}`}
                  q={hex.q} r={hex.r} s={hex.s}
                  className="fill-yellow-400/20 stroke-yellow-400/20 pointer-events-none"
                  style={{ strokeWidth: '1px' }} // Match fill to hide seams
                />
             ))
          }
          
          {/* B. Perimeter Outline: Render calculated boundary edges */}
          {hoveredTerritoryId !== null && (
              <g stroke="#facc15" strokeWidth="3" strokeLinecap="round" fill="none" className="pointer-events-none drop-shadow-[0_0_6px_rgba(250,204,21,0.8)]">
                  {hoveredBoundaryEdges.map((edge, i) => (
                      <line key={`hover-edge-${i}`} x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} />
                  ))}
              </g>
          )}
          
          {/* 3. Render Selection Outline */}
          {selectedTerritoryId !== null && visualHexes
             .filter(h => h.territoryId === selectedTerritoryId)
             .map((hex, i) => (
                <Hexagon
                  key={`sel-${i}`}
                  q={hex.q} r={hex.r} s={hex.s}
                  className="fill-white/20 stroke-white stroke-[0.5px] pointer-events-none drop-shadow-[0_0_2px_rgba(255,255,255,0.8)]"
                />
             ))
          }

          {/* 3.5 Combat highlight for other players */}
          {combatHighlight && (
            <>
              {visualHexes
                .filter(h => h.territoryId === combatHighlight.sourceId)
                .map((hex, i) => {
                  const t = territoryLookup[hex.territoryId];
                  const c = getPlayerColor(t?.owner || 0);
                  return (
                    <Hexagon
                      key={`comb-src-${i}`}
                      q={hex.q} r={hex.r} s={hex.s}
                      className="pointer-events-none"
                      style={{ fill: 'transparent', stroke: c, strokeWidth: '3px', filter: 'drop-shadow(0 0 6px rgba(59,130,246,0.6))' }}
                    />
                  );
                })}
              {visualHexes
                .filter(h => h.territoryId === combatHighlight.targetId)
                .map((hex, i) => {
                  const t = territoryLookup[hex.territoryId];
                  const c = getPlayerColor(t?.owner || 0);
                  return (
                    <Hexagon
                      key={`comb-tgt-${i}`}
                      q={hex.q} r={hex.r} s={hex.s}
                      className="pointer-events-none"
                      style={{ fill: 'transparent', stroke: c, strokeWidth: '3px', filter: 'drop-shadow(0 0 6px rgba(248,113,113,0.7))' }}
                    />
                  );
                })}
            </>
          )}

          {/* 4. Render Unit Counts */}
          {Object.entries(textPositions).map(([tId, pos]) => {
              if (pos.units <= 0) return null;
              
              const profile = playerProfiles && playerProfiles[pos.owner];
              const race = profile?.race?.id || 'human';
              
              // Use PLAYER COLOR for the badge so it matches the territory and the sidebar flag.
              // (Previously we used race.color which caused the "random color" confusion)
              const badgeColor = getPlayerColor(pos.owner);
              const radius = hexSize * 0.45;

              // Generate Race-Specific Icon Shapes (Simplified from Flag.jsx)
              const renderRaceShapes = () => {
                 switch(race) {
                    case 'human': // Geometric/Star
                        return (
                           <g opacity="0.8">
                              <circle cx="0" cy="0" r={radius * 0.7} fill="none" stroke="white" strokeWidth={hexSize * 0.03} opacity="0.5" />
                              <path d={`M0 ${-radius*0.6} L${radius*0.2} ${radius*0.6} L${-radius*0.5} ${-radius*0.2} L${radius*0.5} ${-radius*0.2} L${-radius*0.2} ${radius*0.6} Z`} fill="white" opacity="0.3" />
                           </g>
                        );
                    case 'cyborg': // Tech/Circuit
                        return (
                           <g opacity="0.8">
                              <rect x={-radius*0.5} y={-radius*0.5} width={radius} height={radius} fill="none" stroke="white" strokeWidth={hexSize * 0.04} opacity="0.5" />
                              <circle cx={radius*0.4} cy={-radius*0.4} r={radius*0.15} fill="red" />
                              <line x1={-radius} y1="0" x2={radius} y2="0" stroke="white" strokeWidth={hexSize*0.02} opacity="0.3" />
                           </g>
                        );
                    case 'swarm': // Organic/Spikes
                        return (
                           <g opacity="0.8">
                               <circle cx={-radius*0.3} cy={-radius*0.3} r={radius*0.3} fill="white" opacity="0.3" />
                               <circle cx={radius*0.3} cy={radius*0.3} r={radius*0.2} fill="white" opacity="0.3" />
                               <path d={`M0 0 L${radius} 0 L${radius*0.5} ${radius} Z`} fill="white" opacity="0.2" />
                           </g>
                        );
                    case 'ancient': // Rune/Eye
                        return (
                           <g opacity="0.8">
                               <path d={`M0 ${-radius*0.8} L${radius*0.6} 0 L0 ${radius*0.8} L${-radius*0.6} 0 Z`} fill="none" stroke="white" strokeWidth={hexSize*0.03} opacity="0.5" />
                               <circle cx="0" cy="0" r={radius*0.2} fill="white" opacity="0.8" />
                           </g>
                        );
                    default:
                        return null;
                 }
              };

              return (
                  <Hexagon key={`text-${tId}`} q={pos.q} r={pos.r} s={pos.s} className="pointer-events-none fill-transparent stroke-none">
                      {/* Unit Badge Background Circle */}
                      <circle 
                        cx="0" cy="0" 
                        r={radius} 
                        fill={badgeColor} 
                        stroke="white" 
                        strokeWidth={hexSize * 0.05}
                        className="drop-shadow-md"
                      />
                      
                      {/* Race Icon Pattern */}
                      {renderRaceShapes()}

                      {/* Unit Count */}
                      <text 
                        x="0"
                        y="0"
                        className="fill-white font-black drop-shadow-sm pointer-events-none select-none"
                        textAnchor="middle"
                        dominantBaseline="central"
                        style={{ 
                            fontSize: `${hexSize * 0.5}px`, 
                            paintOrder: 'stroke',
                            stroke: 'black',
                            strokeWidth: `${hexSize * 0.08}px`,
                            pointerEvents: 'none',
                            fontWeight: '900',
                            fontFamily: 'monospace',
                            textShadow: '0px 0px 4px rgba(0,0,0,0.8)'
                        }}
                      >
                        {pos.units}
                      </text>
                  </Hexagon>
              );
          })}

        </Layout>
      </HexGrid>
      <style>{`
        .game-board-preview svg g polygon,
        .game-board-preview svg g path {
            shape-rendering: geometricPrecision;
        }
      `}</style>
    </div>
  );
};

export default GameBoard;
