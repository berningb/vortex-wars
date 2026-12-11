import useBoardTouch from './useBoardTouch';
import { terrainRender } from '../utils/terrainModels';
import React, { useId, useMemo, useRef, useEffect, useState } from 'react';
import { HexGrid, Layout, Hexagon, Text } from 'react-hexgrid';
import { PLAYER_COLORS } from '../constants/playerColors';
import { TERRAIN } from '../utils/terrain';
import MapRouteArtwork from './MapRouteArtwork';
import { seaRoutes } from '../utils/mapRoutes';
import { TERRITORY_UPGRADES } from '../utils/territoryUpgrades';
import TerrainArtwork from './TerrainArtwork';
import ArmyBadge from './ArmyBadge';

function AttackTrail({ source, target, hexSize }) {
  if (!source || !target) return null;
  const x1 = hexSize * Math.sqrt(3) * (source.q + source.r / 2);
  const y1 = hexSize * 1.5 * source.r;
  const dx = hexSize * Math.sqrt(3) * (target.q - source.q + (target.r - source.r) / 2);
  const dy = hexSize * 1.5 * (target.r - source.r);
  const length = Math.hypot(dx, dy);
  if (!length) return null;
  const inset = Math.min(length * .24, hexSize * .62);
  const end = length - inset;
  const arrow = Math.min(hexSize * .25, (end - inset) * .35);
  const line = 'M' + inset + ' 0H' + end;
  const angle = Math.atan2(dy, dx) * 180 / Math.PI;
  return (
    <g className="territory-attack-trail" transform={'translate(' + x1 + ' ' + y1 + ') rotate(' + angle + ')'}>
      <path d={line} className="attack-route-shadow" pathLength="1" />
      <path d={line} className="attack-route-light" pathLength="1" />
      <path d={'M' + (end - arrow) + ' ' + (-arrow * .62) + 'L' + end + ' 0L' + (end - arrow) + ' ' + (arrow * .62)}
        className="attack-route-tip" />
    </g>
  );
}

function makeTerritoryPaths(edges) {
  const boundaries = new Map();
  const vertex = (x, y) => `${Math.round(x * 1e5) / 1e5},${Math.round(y * 1e5) / 1e5}`;
  const add = (territoryId, from, to) => {
    if (territoryId == null) return;
    if (!boundaries.has(territoryId)) boundaries.set(territoryId, new Map());
    boundaries.get(territoryId).set(from, to);
  };

  for (const { x1, y1, x2, y2, territoryIds: [first, second] } of edges) {
    const from = vertex(x1, y1);
    const to = vertex(x2, y2);
    add(first, from, to);
    add(second, to, from);
  }

  return new Map([...boundaries].map(([territoryId, segments]) => {
    let path = '';
    while (segments.size) {
      const start = segments.keys().next().value;
      let point = start;
      path += 'M' + start;
      while (segments.has(point)) {
        const next = segments.get(point);
        segments.delete(point);
        point = next;
        if (point === start) break;
        path += 'L' + point;
      }
      path += 'Z';
    }
    return [territoryId, path];
  }));
}

const landColor = {
  plains:'#baa981', forest:'#65795a', hills:'#948c7b', farmland:'#b79b61',
  marsh:'#708c7b', badlands:'#a77759', bridge:'#ab9b7e'
};

const GameBoard = ({ gameState, onHexClick, onInspectTerritory, onTerritoryMenu, menuTerritoryId, playerColorMap, mapSize, combatHighlight, combatPreview, decorative = false, raisedBoard = false, onViewChange, showTerrain = false, trainingTargets, trainingHighlight, revealTrainingPost = false, hideTrainingPost = false, fitZoom = 1 }) => {
  const { visualHexes, territories, selectedTerritoryId, playerProfiles, routes, supply } = gameState;
  const shownAttack = combatHighlight || combatPreview;
  const containerRef = useRef(null);
  const boardId = useId().replace(/:/g, '');
  
  // Viewport State
  const [baseViewBox, setBaseViewBox] = useState(null); // { x, y, w, h }
  const [hexSize, setHexSize] = useState(3);
  
  // Zoom & Pan State
  const [raised, setRaised] = useState(raisedBoard);
  const tabletop = decorative || onViewChange ? raisedBoard : raised;
  const scenic = tabletop || !!onViewChange;
  const atlas = scenic && showTerrain && territories.some(t => t.terrain);
  const pitch = tabletop ? (atlas ? .68 : .55) : 1;
  const [zoom, setZoom] = useState(fitZoom);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const drag = useRef(null);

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
        
        patterns.push({ owner, skinId, color });
      });
    }
    return patterns;
  }, [playerProfiles, playerColorMap]);

  const getPatternId = owner => `${boardId}-territory-skin-${owner}`;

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
          const tHexes = visualHexes.filter(h => h.territoryId === t.id && h.passId == null);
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

  const land = useMemo(() => {
    if (!atlas) return [];

    return visualHexes.flatMap(hex => {
      const t = territoryLookup[hex.territoryId];
      if (!t || hex.water || hex.blocked) return [];
      const pos = textPositions[t.id];
      const hash = (Math.imul(hex.q,73856093) ^ Math.imul(hex.r,19349663)) >>> 0;
      const x = Math.sqrt(3)*(hex.q + hex.r/2), y = 1.5*hex.r;
      const dx = x - Math.sqrt(3)*(pos.q + pos.r/2), dy = y - pos.r*1.5;
      const busy = (pos.units || t.isCommandPost || t.upgrade) && Math.hypot(dx,dy) < 1;
      const kind = t.terrain || 'plains';
      if (hex.passId != null || kind === 'bridge') {
        return [{id:hex.id,x,y,visible:false,shade:.1,pass:true}];
      }
      const scale = (kind === 'hills' ? .94 : kind === 'plains' ? .56 : .74) * (.72 + (hash%19)/42);
      const model = kind === 'farmland' && t.hexIds?.[0] !== hex.id ? 'fields' : kind;
      return [{id:hex.id,kind:model,variant:hash%5,x,y,scale,visible:!busy && (kind!=='plains' || hash%4!==0),
        shade: (hex.shade || 0)*.12 + (hash%23-11)*.003}];
    }).sort((a,b) => a.y-b.y);
  },[atlas,visualHexes,textPositions,territoryLookup]);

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
          
          const fitPoints = [...visualHexes, ...seaRoutes(routes).flatMap(route => route.points || [])];
          fitPoints.forEach(hex => {
              const x = calculatedHexSize * sqrt3 * (hex.q + hex.r / 2);
              const y = calculatedHexSize * 1.5 * hex.r;
              minX = Math.min(minX, x);
              maxX = Math.max(maxX, x);
              minY = Math.min(minY, y);
              maxY = Math.max(maxY, y);
          });

          // Add padding
          const paddingX = Math.max(calculatedHexSize * 1.2, (maxX - minX) * 0.1);
          const paddingY = Math.max(calculatedHexSize * 1.2, (maxY - minY) * 0.1);
          const viewBoxX = minX - paddingX;
          const viewBoxY = minY - paddingY;
          const viewBoxWidth = (maxX - minX) + paddingX * 2;
          const viewBoxHeight = (maxY - minY) + paddingY * 2;

          // Ensure valid viewBox values
          if (isFinite(viewBoxX) && isFinite(viewBoxY) && isFinite(viewBoxWidth) && isFinite(viewBoxHeight) &&
              viewBoxWidth > 0 && viewBoxHeight > 0) {
              setBaseViewBox({ x: viewBoxX, y: viewBoxY, w: viewBoxWidth, h: viewBoxHeight });
          }
      };

      setZoom(fitZoom);
      setPan({ x: 0, y: 0 });
      updateViewBox();
      const observer = new ResizeObserver(updateViewBox);
      observer.observe(containerRef.current);
      return () => observer.disconnect();
  }, [visualHexes, routes, fitZoom]);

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
                      edges.push({ x1, y1, x2, y2, territoryIds: [myTid, nTid] });
                  }
              }
          });
      });
      
      return edges;
  }, [visualHexes, hexMap, hexSize]);

  const territoryPaths = useMemo(() => makeTerritoryPaths(boundaryEdges), [boundaryEdges]);
  // Assign neighboring territories different lightness levels, even for one owner.
  const tones = useMemo(() => {
    const neighbors = new Map();
    for (const {territoryIds:[a,b]} of boundaryEdges) {
      if (a == null || b == null) continue;
      if (!neighbors.has(a)) neighbors.set(a,new Set());
      if (!neighbors.has(b)) neighbors.set(b,new Set());
      neighbors.get(a).add(b);
      neighbors.get(b).add(a);
    }
    const result = new Map();
    for (const [id, adjacent] of neighbors) {
      const used = new Set([...adjacent].map(other => result.get(other)));
      result.set(id, [0,1,2,3].find(n => !used.has(n)) ?? 2);
    }
    return result;
  }, [boundaryEdges]);
  // Only the two forward-facing perimeter edges need vertical faces.
  const boardSides = useMemo(() => {
    if (!tabletop) return null;
    const depth = hexSize * (atlas ? .84 : 1.95);
    // Project the stone along each face. Its vertical origin follows the coastline.
    return boundaryEdges.filter(e => e.territoryIds[1] == null && e.x2 - e.x1 > hexSize * .1)
      .sort((a,b) => a.y1 + a.y2 - b.y1 - b.y2)
      .map(({x1,y1,x2,y2},i) => {
        const slope = (y2-y1)/(x2-x1);
        const width = x2-x1;
        return <g key={i} transform={['matrix(1',slope,0,1,0,y1-slope*x1,')'].join(' ')}>
          <rect x={x1-.25} width={width+.5} height={depth} fill={atlas ? '#584e40' : 'url(#'+boardId+'-cliff)'}/>
          <rect x={x1-.25} width={width+.5} height={depth} fill={'url(#'+boardId+'-rockShade)'}/>
          {slope < 0 && <rect x={x1} width={width} height={depth} fill="#000819" opacity=".29"/>}
          <rect x={x1} width={width} height={hexSize*.17} fill="#06112b"/>
          <path d={'M'+x1+' '+hexSize*.17+'H'+x2} stroke={atlas ? "#735f48" : "#468ad4"} strokeWidth={hexSize*.035}/>
          <path d={'M'+x1+' '+depth+'H'+x2} stroke={atlas ? "#6a8990" : "#40d9ff"} strokeWidth={hexSize*.045}/>
        </g>;
      });
  }, [boundaryEdges, hexSize, tabletop, boardId, atlas]);
  const outlinePath = territoryId => territoryPaths.get(territoryId) || '';

  // ZOOM & PAN HANDLERS
  // ------------------------------------------------------------
  const handleWheel = (e) => {
    e.preventDefault();
    const zoomSensitivity = 0.001;
    const newZoom = Math.min(Math.max(0.5, zoom - e.deltaY * zoomSensitivity), 5);
    setZoom(newZoom);
  };

  const touch = useBoardTouch({ zoom, pan, pitch, hexSize, tabletop, baseViewBox, setZoom, setPan, onTerritoryMenu });
  const startPan = (event) => {
    if (event.pointerType === 'touch') return touch.down(event);
    touch.reset();
    if ((event.button !== 1 && event.button !== 2) || drag.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const hex = event.target.closest('[data-menu-territory]');
    drag.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
      territoryId: event.button === 2 && hex ? Number(hex.dataset.menuTerritory) : null
    };
  };

  const movePan = (event) => {
    if (event.pointerType === 'touch') return touch.move(event);
    const start = drag.current;
    if (start?.id !== event.pointerId || !baseViewBox) return;
    if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 5) return;
    setIsDragging(true);
    const { clientWidth, clientHeight } = event.currentTarget;
    if (!clientWidth || !clientHeight) return;
    const scale = Math.max(baseViewBox.w / clientWidth, baseViewBox.h * pitch / clientHeight) / zoom;
    const dx = (event.clientX - start.x) * scale;
    const dy = (event.clientY - start.y) * scale / pitch;
    drag.current = { ...start, x: event.clientX, y: event.clientY, moved: true };
    setPan(previous => ({ x: previous.x + dx, y: previous.y + dy }));
  };

  const endPan = (event) => {
    if (event.pointerType === 'touch') return touch.end(event);
    const start = drag.current;
    if (start?.id !== event.pointerId) return;
    drag.current = null;
    if (event.type === 'pointerup' && !start.moved && start.territoryId != null) {
      onTerritoryMenu?.(start.territoryId, event.clientX, event.clientY);
    }
    setIsDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  // CALCULATE CURRENT VIEWBOX
  // ------------------------------------------------------------
  const currentViewBox = useMemo(() => {
    if (!baseViewBox) return "0 0 100 100";
    
    // Zoom Logic: Center Zoom
    const currentW = baseViewBox.w / zoom;
    const currentH = (baseViewBox.h + (tabletop ? hexSize * 2.2 : 0)) / zoom;
    
    // Pan Logic
    const currentX = baseViewBox.x + (baseViewBox.w - currentW) / 2 - pan.x;
    const currentY = baseViewBox.y + (tabletop ? hexSize * 1.1 : 0) + (baseViewBox.h - currentH) / 2 - pan.y;

    return `${currentX} ${currentY * pitch} ${currentW} ${currentH * pitch}`;
  }, [baseViewBox, zoom, pan, pitch, tabletop, hexSize]);


  return (
    <div 
        ref={containerRef} 
        className={'w-full h-full flex justify-center items-center overflow-hidden game-board-preview relative group' +
          (isDragging ? ' is-panning' : '')}
        style={decorative ? undefined : { touchAction:'none', WebkitTouchCallout:'none', userSelect:'none' }}
        onClickCapture={decorative ? undefined : touch.captureClick}
        onWheel={decorative ? undefined : handleWheel}
        onContextMenu={decorative ? undefined : event => event.preventDefault()}
        onPointerDown={decorative ? undefined : startPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
        onLostPointerCapture={endPan}
    >
      {/* Zoom Controls Overlay */}
      {!decorative && <div className="board-controls">
        {!onViewChange && <button aria-pressed={raised} onClick={() => setRaised(value => !value)}>Raised</button>}
        <button aria-label="Zoom in" onClick={() => setZoom(z => Math.min(z + 0.5, 5))}>+</button>
        <button aria-label="Zoom out" onClick={() => setZoom(z => Math.max(z - 0.5, 0.5))}>−</button>
        <button onClick={() => { setZoom(fitZoom); setPan({x:0,y:0}); }}>Fit</button>
      </div>}

      <HexGrid width="100%" height="100%" viewBox={currentViewBox}>
        <g transform={`scale(1 ${pitch})`}>
        <Layout size={{ x: hexSize, y: hexSize }} flat={false} spacing={1.0} origin={{ x: 0, y: 0 }}>
          {/* 0. Territory Skin Patterns */}
          <defs>
            {territoryPatterns.map(({ owner, skinId, color }) => {
              const id = getPatternId(owner);
              if (skinId === 'territory-mosaic' || skinId === 'territory-beacons') {
                const mosaic = skinId === 'territory-mosaic';
                return (
                  <pattern key={id} id={id} patternUnits="userSpaceOnUse" width="24" height="24">
                    <rect width="24" height="24" fill="#101a25" />
                    {mosaic ? (
                      <>
                        <path d="M0 0H24L0 24ZM24 12V24H12Z" fill={color} opacity=".52" />
                        <path d="M0 12 12 0M12 24 24 12M0 24 24 0" stroke={color} strokeOpacity=".6" strokeWidth="1" />
                      </>
                    ) : (
                      <>
                        <path d="M0 6H12V18H24M6 0V24M18 0V24" stroke={color} strokeOpacity=".36" strokeWidth="1" />
                        <circle cx="6" cy="6" r="2" fill={color} />
                        <circle cx="18" cy="18" r="2" fill={color} />
                      </>
                    )}
                  </pattern>
                );
              }
              if (skinId === 'territory-solid') {
                return (
                  <pattern key={id} id={id} patternUnits="userSpaceOnUse" width="12" height="12">
                    <rect width="12" height="12" fill={color} />
                  </pattern>
                );
              }
              if (skinId === 'territory-chevron' || skinId === 'territory-contours') {
                const chevron = skinId === 'territory-chevron';
                return (
                  <pattern key={id} id={id} patternUnits="userSpaceOnUse" width="26" height="20">
                    <rect width="26" height="20" fill="#0f172a" />
                    <rect width="26" height="20" fill={color} opacity=".17" />
                    <path d={chevron ? 'M5 5l8 4 8-4M5 11l8 4 8-4' : 'M0 4C6 4 7 1 13 1S20 4 26 4M0 11C6 11 7 8 13 8S20 11 26 11M0 18C6 18 7 15 13 15S20 18 26 18'}
                      stroke={color} strokeWidth={chevron ? 2 : 1.3} fill="none" opacity=".8" />
                  </pattern>
                );
              }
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

          {atlas && <g pointerEvents="none" transform={'scale('+hexSize+')'}>
            {visualHexes.filter(h => h.water).map(h =>
              <path key={h.id} transform={'translate('+Math.sqrt(3)*(h.q+h.r/2)+' '+1.5*h.r+')'}
                d="M0 -1L.866 -.5V.5L0 1L-.866 .5V-.5Z" fill="#3f6c7d" fillOpacity=".74" stroke="#3f6c7d" strokeWidth=".035"/>
            )}
          </g>}
          {scenic && <g pointerEvents="none" opacity=".3">
            {visualHexes.filter(hex => hex.water).map(hex =>
              <ellipse key={hex.id} cx={hexSize*Math.sqrt(3)*(hex.q+hex.r/2)}
                cy={hexSize*1.5*hex.r} rx={hexSize*1.4} ry={hexSize*1.4} fill={'url(#'+boardId+'-water)'}/>)}
          </g>}
          {scenic && <defs>
            <radialGradient id={boardId+'-water'}>
              <stop stopColor="#00cbff"/><stop offset="1" stopColor="#029cff" stopOpacity="0"/>
            </radialGradient>
            <linearGradient id={boardId+'-rockShade'} x2="0" y2="1">
              <stop stopColor="#010614" stopOpacity=".84"/>
              <stop offset=".42" stopColor="#081127" stopOpacity=".26"/>
              <stop offset=".86" stopColor="#011e3a" stopOpacity=".56"/>
              <stop offset="1" stopColor={atlas ? "#47717c" : "#009eff"} stopOpacity=".72"/>
            </linearGradient>
            {/* Fit a single uninterrupted material crop to each face. Mirroring
                in world coordinates creates visible axes across unrelated tiles. */}
            {['slate','stone','cliff'].map(name => (
              <pattern key={name} id={boardId+'-'+name} width="1" height="1"
                patternUnits="objectBoundingBox" viewBox="0 0 100 100"
                preserveAspectRatio="xMidYMid slice" overflow="hidden">
                <image href="/materials.png" width="204" height="204"
                  x={name === 'cliff' ? -1 : -103} y={name === 'slate' ? -1 : -103}/>
              </pattern>
            ))}
          </defs>}
          {tabletop && (
            <g pointerEvents="none" aria-hidden="true">
              <defs>
                <linearGradient id={boardId + '-bevel'} x2="0" y2="1">
                  <stop stopColor="#adeaff" stopOpacity=".18" />
                  <stop offset=".5" stopColor="#457acd" stopOpacity=".04" />
                  <stop offset="1" stopColor="#010a22" stopOpacity=".23" />
                </linearGradient>
              </defs>
              <g style={{ filter:atlas ? 'drop-shadow(0 3px 3px #01091599)' : 'drop-shadow(0 4px 5px #079effaa)' }}>{boardSides}</g>
            </g>
          )}
          <g className="territory-fills" pointerEvents="none">
            {territories.map(territory => {
              const path = territoryPaths.get(territory.id);
              if (!path) return null;
              const terrain = showTerrain ? TERRAIN[territory.terrain] : null;
              const color = getPlayerColor(territory.owner);
              const pattern = territoryPatterns.find(entry => entry.owner === territory.owner);
              const paint = pattern ? `url(#${getPatternId(territory.owner)})` : color;
              const overlay = pattern?.skinId === 'territory-default' ? color : paint;
              return (
                <g key={territory.id}>
                  <path d={path} fill={atlas ? landColor[territory.terrain] || landColor.plains : scenic ? 'url(#'+boardId+'-slate)' : terrain?.color || paint} fillRule="evenodd" />
                  {atlas && <path d={path} fill={"url(#"+boardId+"-stone)"} fillOpacity=".28" fillRule="evenodd"/>}
                  {scenic && !atlas && territory.owner > 0 && <>
                    <path d={path} fill={'url(#'+boardId+'-stone)'} fillRule="evenodd"/>
                    <path d={path} fill={overlay} style={{mixBlendMode:"multiply"}} fillOpacity=".94" fillRule="evenodd"/>
                  </>}
                  {atlas && pattern && pattern.skinId !== "territory-default" && <path d={path} fill={overlay} fillOpacity=".22" fillRule="evenodd"/>}
                  {tabletop && !atlas && <path d={path} fill={`url(#${boardId}-bevel)`} fillRule="evenodd" />}
                  {!scenic && terrain && territory.owner > 0 && (
                    <path d={path} fill={overlay} fillOpacity=".56" fillRule="evenodd" />
                  )}
                </g>
              );
            })}
          </g>

          {atlas && <g pointerEvents="none" transform={'scale('+hexSize+')'}>
            {land.map(cell => <path key={cell.id} transform={'translate('+cell.x+' '+cell.y+')'}
              d="M0 -1L.866 -.5V.5L0 1L-.866 .5V-.5Z" stroke="#493f29" strokeOpacity=".22" strokeWidth=".032"
              fill={cell.pass ? "#ccb994" : cell.shade>0 ? '#fff8cc' : '#43311b'} fillOpacity={cell.pass ? .6 : Math.abs(cell.shade)}/>)}
          </g>}
          {/* Hit targets stay on the individual hexes. The artwork uses the territory outline. */}
          {visualHexes.map((hex, i) => {
            if (hex.water) {
              if (scenic) return null;
              const waterColor = hex.water === 'lake' ? '#234557' : '#23485a';
              return <Hexagon key={hex.id} q={hex.q} r={hex.r} s={hex.s}
                className="water-hex" style={{ fill: waterColor, stroke: waterColor, strokeWidth: '.5px', pointerEvents: 'none' }} />;
            }
            if (hex.blocked) return null;
            const territory = territoryLookup[hex.territoryId];
            if (!territory) return null;
            const practiceTarget = trainingTargets?.includes(territory.id) && territory.hexIds?.[0] === hex.id;
            
            return (
              <Hexagon 
                key={i} 
                q={hex.q} r={hex.r} s={hex.s} 
                className="cursor-pointer"
                data-menu-territory={territory.id}
                style={{ fill: 'transparent', stroke: 'none' }}
                onClick={onHexClick ? () => onHexClick(hex.territoryId) : undefined}
                role={practiceTarget ? 'button' : undefined}
                tabIndex={practiceTarget ? 0 : undefined}
                aria-label={practiceTarget ? territory.name : undefined}
                onKeyDown={practiceTarget ? event => {
                  if (event.key !== 'Enter' && event.key !== ' ') return;
                  event.preventDefault();
                  onHexClick(hex.territoryId);
                } : undefined}
                onMouseEnter={decorative ? undefined : () => {
                  setHoveredTerritoryId(territory?.id ?? null);
                  onInspectTerritory?.(territory?.id ?? null);
                }}
                onMouseLeave={decorative ? undefined : () => {
                  setHoveredTerritoryId(null);
                  onInspectTerritory?.(null);
                }}
              />
            );
          })}
          
          {!scenic && showTerrain && hexSize * zoom >= (tabletop ? 5 : 7) && <TerrainArtwork visualHexes={visualHexes} hexSize={hexSize} />}

          {showTerrain && (
            <g className="terrain-ownership" pointerEvents="none">
              {territories.filter(t => atlas || (t.owner > 0 && TERRAIN[t.terrain])).map(territory => {
                const path = territoryPaths.get(territory.id);
                if (!path) return null;
                const clipId = `${boardId}-ownership-${territory.id}`;
                const color = getPlayerColor(territory.owner);
                const tone = tones.get(territory.id) ?? 2;
                return (
                  <g key={territory.id}>
                    <clipPath id={clipId}>
                      <path d={path} clipRule="evenodd" />
                    </clipPath>
                    {territory.owner > 0 && <path d={path} fill={color} fillRule="evenodd" fillOpacity={atlas ? .39 : .13} />}
                    {atlas && <path d={path} fill={tone % 2 ? '#fff6ca' : '#0c1724'} fillRule="evenodd"
                      fillOpacity={[.18,.18,.035,.065][tone]}/>}

                    <path d={path} className="terrain-owner-edge" clipPath={`url(#${clipId})`}
                      style={{ "--territory-owner": territory.owner ? color : "#fff0b7", strokeWidth: atlas ? (territory.owner ? 6 : 3) : undefined, opacity: territory.owner ? .8 : .46 }} />
                  </g>
                );
              })}
            </g>
          )}

          {!trainingTargets && gameState.openingPhase !== 'hidden' && gameState.claimableIds?.map(id => (
            <path key={id} d={outlinePath(id)} fill="#ffffff" fillOpacity=".16" fillRule="evenodd" pointerEvents="none" />
          ))}

          {gameState.transferIds?.map(id => (
            <path key={id} d={outlinePath(id)} className="territory-outline"
              stroke="#97e5c5" strokeWidth="2" strokeDasharray="4 3" />
          ))}

          {/* 2. Render Territory Perimeter Borders */}
          <g stroke={atlas ? "#39352c" : scenic ? '#04102b' : '#374151'} strokeWidth={atlas ? Math.min(2.3,Math.max(1.35,hexSize*.1)) : scenic ? hexSize * .11 : 2} strokeLinecap="round" fill="none">
              {boundaryEdges.map((edge, i) => (
                  <line key={`edge-${i}`} vectorEffect={atlas ? "non-scaling-stroke" : undefined} x1={edge.x1} y1={edge.y1} x2={edge.x2} y2={edge.y2} className="pointer-events-none" />
              ))}
          </g>
          
          {tabletop && !atlas && <g fill="none" stroke="#89d9ff" strokeOpacity=".58" strokeWidth={hexSize * .045}
            transform={`translate(0 ${hexSize * .06})`} pointerEvents="none">
            {territories.map(t => <path key={t.id} d={outlinePath(t.id)} />)}
          </g>}
          {atlas && <g pointerEvents="none" aria-hidden="true">
            <defs>
              <radialGradient id={boardId+'-contact'}>
                <stop stopColor="#020917" stopOpacity=".53"/>
                <stop offset=".57" stopColor="#020917" stopOpacity=".22"/>
                <stop offset="1" stopColor="#020917" stopOpacity="0"/>
              </radialGradient>
            </defs>
            <defs>
              {Array.from(new Set(land.filter(c=>c.visible).map(c=>c.kind+'-'+c.variant))).map(key=>{
                const [kind,v] = key.split('-');
                return <image key={key} id={boardId+key} href={terrainRender(kind,Number(v),tabletop)}
                  width="3" height="3" x="-1.5" y="-1.65"/>;
              })}
            </defs>
            {land.filter(c=>c.visible).map(({id,kind,variant,x,y,scale}) => {
              const size = hexSize * scale;
              const height = size / pitch;
              return <g key={id} transform={'translate('+x*hexSize+' '+y*hexSize+')'}>
                <ellipse cx={size*.12} cy={size*.08} rx={size*.9} ry={size*.59} opacity={kind==="plains" ? .46 : .86} fill={'url(#'+boardId+'-contact)'}/>
                <use href={'#'+boardId+kind+'-'+variant} transform={'scale('+size+' '+height+')'}/>
              </g>;
            })}
          </g>}
          <MapRouteArtwork routes={routes} boundaryEdges={boundaryEdges} hexSize={hexSize} />

          {territories.filter(territory => territory.isCommandPost && (!trainingTargets || (gameState.openingPhase === 'done' && !hideTrainingPost))).map(territory => (
            <path key={`post-${territory.id}`} d={outlinePath(territory.id)} className="territory-outline"
              stroke="#ffdc84" style={{filter:"drop-shadow(0 0 3px #ffab16)"}} strokeWidth="2.5" strokeDasharray="5 4" />
          ))}

          {(trainingTargets?.length ? trainingTargets : [trainingHighlight]).filter(id => id != null).map(id => (
            <path key={id} d={outlinePath(id)} fillRule="evenodd"
              className={'territory-outline training-outline' + (trainingTargets?.includes(id) ? ' training-target-glow' : '')}
              stroke="#ffe6a4" strokeWidth="4" />
          ))}
          <path d={outlinePath(menuTerritoryId ?? hoveredTerritoryId)} className="territory-outline" stroke="#ffe6a4" opacity={menuTerritoryId == null ? .65 : 1} strokeWidth="2" />
          <path d={outlinePath(selectedTerritoryId)} className="territory-outline" stroke="#ffdb76" style={{filter:"drop-shadow(0 0 4px #ff971c)"}} strokeWidth="3" />
          {shownAttack && (
            <g key={shownAttack.rollId ?? 'preview'} className="territory-combat" data-preview={!combatHighlight}
              pointerEvents="none" aria-hidden="true">
              <path d={outlinePath(shownAttack.sourceId)} className="territory-outline territory-attack"
                stroke={getPlayerColor(shownAttack.attacker ?? territoryLookup[shownAttack.sourceId]?.owner)} strokeWidth="3" />
              <path d={outlinePath(shownAttack.targetId)} className="territory-outline territory-defense"
                stroke={getPlayerColor(shownAttack.defender ?? territoryLookup[shownAttack.targetId]?.owner)} strokeWidth="3" />
              <path d={outlinePath(shownAttack.sourceId)} className="territory-outline attack-origin-pulse" stroke="#fff0ad" strokeWidth="5" />
              <path d={outlinePath(shownAttack.targetId)} className="territory-outline attack-impact-pulse" stroke="#ffad85" strokeWidth="6" />
              <AttackTrail source={textPositions[shownAttack.sourceId]} target={textPositions[shownAttack.targetId]} hexSize={hexSize} />
            </g>
          )}

          {supply?.drops.map(drop => {
            const pos = textPositions[drop.territoryId];
            if (!pos) return null;
            const x = hexSize * (Math.sqrt(3) * (pos.q + pos.r / 2) + .52);
            const y = hexSize * (1.5 * pos.r - .56);
            const scale = Math.max(.68, hexSize / 20);
            const crateColor = drop.commander == null ? '#ffcf74' : '#8fdbff';
            return (
              <g key={drop.territoryId} transform={'translate(' + x + ' ' + y + ') scale(' + scale + ')'}
                pointerEvents="none" aria-hidden="true">
                {(trainingTargets?.includes(drop.territoryId) || trainingHighlight === drop.territoryId) && (
                  <circle r="11" className="training-crate-halo" fill="none" stroke="#ffe6a4" strokeWidth="2" />
                )}
                <rect x="-7" y="-6" width="14" height="12" rx="2" fill="#17232b" stroke={crateColor} strokeWidth="1.7" />
                <path d="M-6 0H6 M0-5V5" stroke={crateColor} strokeWidth="1.5" />
              </g>
            );
          })}
          {/* 4. Render Unit Counts */}
          {Object.entries(textPositions).map(([tId, pos]) => {
            if (!territoryLookup[tId]?.isCommandPost || (trainingTargets && (gameState.openingPhase !== 'done' || hideTrainingPost))) return null;
            const scale = hexSize / (scenic ? 10 : 22);
            const shiftX = pos.units > 0 ? -hexSize * 0.62 : 0;
            const shiftY = pos.units > 0 ? -hexSize * (scenic ? 1.52 : .58) : -hexSize * .05;
            return (
              <Hexagon key={`post-flag-${tId}`} q={pos.q} r={pos.r} s={pos.s} className="pointer-events-none fill-transparent stroke-none">
                {revealTrainingPost && <circle className="training-post-impact" r={hexSize * .7}
                  fill="none" stroke="#ffe39a" strokeWidth="3" />}
                <g transform={`translate(${shiftX} ${shiftY}) scale(${scale})`}>
                  <g className={revealTrainingPost ? 'training-post-land' : undefined}>
                    <title>Capture point</title>
                    <path d="M0-8V8" stroke="#1a1408" strokeWidth="2.4" />
                    <path d="M0-8H10L6.5-3.5H0Z" fill="#e9c682" stroke="#1a1408" strokeWidth="1.2" />
                  </g>
                </g>
              </Hexagon>
            );
          })}

          {Object.entries(textPositions).map(([tId, pos]) => {
              if (pos.units <= 0) return null;
              
              const profile = playerProfiles && playerProfiles[pos.owner];
              const upgrade = TERRITORY_UPGRADES[territoryLookup[Number(tId)]?.upgrade];
              const emblem = profile?.race?.emblem;
              const size = hexSize * (atlas ? 1.24 : scenic ? 1.5 : 1.15);
              const shape = profile?.selectedSkins?.shape;

              return (
                  <Hexagon key={`text-${tId}`} q={pos.q} r={pos.r} s={pos.s} className="pointer-events-none fill-transparent stroke-none">
                      <g transform={tabletop ? "scale(1 1.28)" : undefined}>
                      {scenic && <ellipse cy={size*.19} rx={size*.54} ry={size*.49} fill="#010618" stroke="#98713a" strokeWidth={size*.04}/>}
                      {emblem ? (
                        <ArmyBadge emblem={emblem} raceId={profile.race.id} count={pos.units} shape={shape}
                          color={getPlayerColor(pos.owner)} size={size} x={-size / 2} y={-size / 2} />
                      ) : (
                        <circle
                          cx="0"
                          cy="0"
                          r={hexSize * 0.45}
                          fill={getPlayerColor(pos.owner)}
                          stroke="white"
                          strokeWidth={hexSize * 0.05}
                        />
                      )}

                      </g>
                      {upgrade && (
                        <g>
                          <title>{upgrade.name + ' / ' + upgrade.description}</title>
                          <ellipse cx={size * .91} cy={-size * .22} rx={size * .33} ry={size * .12} fill="#0c1116" opacity=".36" />
                          <image href={'/board-pieces/' + upgrade.art + '.png'}
                            x={size * .48} y={-size * 1.05} width={size * .86} height={size * .86}
                            preserveAspectRatio="xMidYMax meet" />
                          <text x={size * .91} y={-size * 1.12} textAnchor="middle"
                            fill="#ffdc88" stroke="#171510" strokeWidth={size * .045} paintOrder="stroke"
                            fontSize={size * .24} fontWeight="800">{upgrade.label}</text>
                        </g>
                      )}

                      {!emblem && <text
                        x="0"
                        y="0"
                        className="fill-white font-black drop-shadow-sm pointer-events-none select-none"
                        textAnchor="middle"
                        dominantBaseline="central"
                        style={{
                            fontSize: `${hexSize * 0.38}px`,
                            paintOrder: 'stroke',
                            stroke: 'black',
                            strokeWidth: `${hexSize * 0.08}px`,
                            pointerEvents: 'none',
                            fontWeight: '900',
                            fontFamily: 'monospace'
                        }}
                      >
                        {pos.units}
                      </text>}
                      {territoryLookup[tId]?.isHeadquarters && (
                        <g transform={`translate(${hexSize * 0.59} ${-hexSize * 0.50}) scale(${hexSize / 24})`}>
                          <title>Headquarters</title>
                          <path d="M-7-7H7V1L0 7-7 1Z" fill="#e9c682" stroke="#171b1e" strokeWidth="2" />
                          <path d="M-4 2V-3H-2V-1H2V-3H4V2Z" fill="#171b1e" />
                        </g>
                      )}
                  </Hexagon>
              );
          })}

        </Layout>
        </g>
      </HexGrid>
      <style>{`
        .game-board-preview.is-panning, .game-board-preview.is-panning * { cursor: grabbing; }
        .territory-outline { fill: none; pointer-events: none; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
        .terrain-owner-edge {
          fill: none;
          stroke: var(--territory-owner);
          stroke: color-mix(in srgb, var(--territory-owner) 82%, #f7fffc);
          stroke-width: 7px;
          stroke-linejoin: round;
          vector-effect: non-scaling-stroke;
        }
        .territory-combat .territory-outline { filter: drop-shadow(0 0 3px currentColor); }
        .attack-origin-pulse { animation: attack-outline-pulse .58s ease-out both; }
        .attack-impact-pulse { animation: attack-outline-pulse .64s .25s ease-out both; }
        .territory-attack-trail { animation: attack-trail-fade 1.05s ease-out both; }
        .territory-attack-trail path { fill: none; stroke-linecap: round; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
        .attack-route-shadow, .attack-route-light { stroke-dasharray: 1; animation: attack-trail-draw .29s ease-out both; }
        .attack-route-shadow { stroke: #1c130d; stroke-width: 7; }
        .attack-route-light, .attack-route-tip { stroke: #ffecad; stroke-width: 3; }
        .attack-route-tip { animation: attack-tip-in .15s .22s ease-out both; }
        @keyframes attack-outline-pulse { 0%, 100% { opacity: 0; } 23%, 58% { opacity: .95; } }
        @keyframes attack-trail-fade { 0%, 65% { opacity: 1; } 100% { opacity: 0; } }
        @keyframes attack-trail-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
        @keyframes attack-tip-in { from { opacity: 0; } to { opacity: 1; } }
        .territory-combat[data-preview="true"] .territory-attack-trail { animation: attack-trail-fade 1.65s ease-out infinite; }
        .territory-combat[data-preview="true"] :is(.attack-route-shadow, .attack-route-light) {
          animation: attack-preview-draw 1.65s ease-out infinite;
        }
        .territory-combat[data-preview="true"] .attack-route-tip { animation: attack-preview-tip 1.65s ease-out infinite; }
        .territory-combat[data-preview="true"] .attack-origin-pulse { animation: attack-preview-origin 1.65s ease-out infinite; }
        .territory-combat[data-preview="true"] .attack-impact-pulse { animation: attack-preview-impact 1.65s ease-out infinite; }
        @keyframes attack-preview-draw { 0% { stroke-dashoffset: 1; } 31%, 100% { stroke-dashoffset: 0; } }
        @keyframes attack-preview-tip { 0%, 25% { opacity: 0; } 36%, 100% { opacity: 1; } }
        @keyframes attack-preview-origin { 0%, 48%, 100% { opacity: 0; } 16% { opacity: .9; } }
        @keyframes attack-preview-impact { 0%, 22%, 72%, 100% { opacity: 0; } 38% { opacity: .95; } }
        @media (prefers-reduced-motion: reduce) {
          .territory-combat[data-preview="true"] :is(.territory-attack-trail, .territory-attack-trail path) { animation: none; }
          .territory-attack-trail, .territory-attack-trail path { animation: none; }
          .attack-origin-pulse, .attack-impact-pulse { display: none; }
        }
        .game-board-preview svg g polygon,
        .game-board-preview svg g path {
            shape-rendering: geometricPrecision;
        }
      `}</style>
    </div>
  );
};

export default GameBoard;
