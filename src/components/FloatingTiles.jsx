const tiles = [
  { id: 'red', x: 14.4, y: 56, width: 23, height: 24, duration: 3, delay: 0 },
  { id: 'blue', x: 29.5, y: 81, width: 34, height: 37, duration: 3.7, delay: -2.4 },
  { id: 'pink', x: 79.5, y: 82, width: 31, height: 35, duration: 2.7, delay: -1.2 },
];

function FloatingTiles() {
  return tiles.map(({ id, x, y, width, height, duration, delay }) => {
    const left = x - width / 2;
    const top = y - height / 2;
    // CSS positions the image relative to the space left after sizing it.
    return (
      <div key={id} className="floating-tile" style={{
        left: `${left}%`,
        top: `${top}%`,
        width: `${width}%`,
        height: `${height}%`,
        backgroundSize: `${10000 / width}% ${10000 / height}%`,
        backgroundPosition: `${100 * left / (100 - width)}% ${100 * top / (100 - height)}%`,
        animationDuration: `${duration}s`,
        animationDelay: `${delay}s`,
      }} />
    );
  });
}

export default function VortexScene() {
  return (
    <div className="vortex-scene" aria-hidden="true">
      <div className="vortex-core" />
      <FloatingTiles />
    </div>
  );
}
