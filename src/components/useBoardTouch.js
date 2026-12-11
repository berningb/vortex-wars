import { useEffect, useRef } from 'react';

// Leave taps to the normal territory click handler. Consume the synthetic
// click after dragging, pinching or opening the territory wheel.
export default function useBoardTouch({ zoom, pan, pitch, hexSize, tabletop, baseViewBox, setZoom, setPan, onTerritoryMenu }) {
  const gesture = useRef({ points: new Map() }).current;
  useEffect(() => () => clearTimeout(gesture.timer), [gesture]);

  function anchor(node) {
    const [a,b] = gesture.points.values();
    if (!a) return;
    const center = b ? { x:(a.x+b.x)/2, y:(a.y+b.y)/2 } : a;
    const rect = node.getBoundingClientRect();
    const height = baseViewBox.h + (tabletop ? hexSize*2.2 : 0);
    gesture.start = {
      ...center, pan, zoom,
      distance: b ? Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)) : 0,
      cx:rect.left+rect.width/2, cy:rect.top+rect.height/2,
      scale:Math.max(baseViewBox.w/rect.width,height*pitch/rect.height)
    };
  }

  function down(e) {
    if (!baseViewBox || e.target.closest('button')) return;
    if (!gesture.points.size) gesture.consume = false;
    clearTimeout(gesture.timer);
    gesture.points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    anchor(e.currentTarget);
    if (gesture.points.size > 1) {
      gesture.consume = true;
      return;
    }
    const hex = e.target.closest('[data-menu-territory]');
    if (hex && onTerritoryMenu) {
      const { clientX, clientY } = e;
      gesture.timer = setTimeout(() => {
        gesture.consume = true;
        onTerritoryMenu(Number(hex.dataset.menuTerritory),clientX,clientY);
      },500);
    }
  }

  function move(e) {
    if (!gesture.points.has(e.pointerId)) return;
    gesture.points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    const [a,b] = gesture.points.values();
    const start = gesture.start;
    if (!gesture.consume && Math.hypot(a.x-start.x,a.y-start.y)<8) return;
    clearTimeout(gesture.timer);
    gesture.consume = true;
    const x = b ? (a.x+b.x)/2 : a.x;
    const y = b ? (a.y+b.y)/2 : a.y;
    const ratio = b ? Math.hypot(a.x-b.x,a.y-b.y)/start.distance : 1;
    const next = Math.max(.75,Math.min(5,start.zoom*ratio));
    const shift = (now,origin,center) => start.scale*((now-center)/next-(origin-center)/start.zoom);
    setZoom(next);
    setPan({ x:start.pan.x+shift(x,start.x,start.cx), y:start.pan.y+shift(y,start.y,start.cy)/pitch });
  }

  function end(e) {
    if (!gesture.points.delete(e.pointerId)) return;
    clearTimeout(gesture.timer);
    anchor(e.currentTarget);
  }

  function captureClick(e) {
    if (gesture.consume && e.detail && !e.target.closest('button')) {
      e.preventDefault();
      e.stopPropagation();
    }
  }
  return { down, move, end, captureClick, reset: () => { gesture.consume = false; } };
}
