import React, { useMemo } from 'react';
import { isBarrier, routeKey, seaRoutes } from '../utils/mapRoutes';

const styles = {
  river: { label: 'River', color: '#76d6ff', description: 'Cross at a bridge, ford, or dry trail.' },
  ridge: { label: 'Ridge', color: '#edb88a', description: 'Cross at a mountain pass or valley.' },
  bridge: { label: 'Bridge', color: '#a5ecff', mark: 'B' },
  ford: { label: 'Ford', color: '#a5ecff', mark: 'F' },
  trail: { label: 'Dry trail', color: '#ffe0a0', mark: 'T' },
  pass: { label: 'Mountain pass', color: '#ffe0a0', mark: 'M' },
  valley: { label: 'Valley route', color: '#ffe0a0', mark: 'V' },
  sea: { label: 'Sea lane', color: '#94efd9', mark: 'P', description: 'Attack and move between the marked shores in either direction.' }
};

export function MapRouteKey({ routes }) {
  if (!routes) return null;
  const kinds = new Set(routes.borders?.map(edge => edge.kind));
  if (seaRoutes(routes).length) kinds.add('sea');
  return Object.entries(styles).filter(([kind]) => kinds.has(kind)).map(([kind, style]) => (
    <span key={kind} title={style.description}>
      <b className="route-key-mark" style={{ color: style.color }}>{style.mark || '━'}</b>{style.label}
    </span>
  ));
}

function Marker({ point, kind, radius }) {
  const { label, color, mark } = styles[kind];
  return (
    <g transform={'translate(' + point.x + ' ' + point.y + ')'}>
      <title>{label}</title>
      <circle r={radius} fill="#151c22" stroke={color} strokeWidth="1.3" />
      <text y={radius * .06} fill={color} fontSize={radius * 1.27} textAnchor="middle"
        dominantBaseline="central" fontWeight="700">{mark}</text>
    </g>
  );
}

export default function MapRouteArtwork({ routes, boundaryEdges, hexSize }) {
  const borders = useMemo(() => {
    if (!routes) return [];
    const byPair = new Map(routes.borders?.map(edge => [routeKey(...edge.ids), { kind: edge.kind, segments: [] }]));
    for (const segment of boundaryEdges) {
      const [a, b] = segment.territoryIds;
      if (b != null) byPair.get(routeKey(a, b))?.segments.push(segment);
    }
    return [...byPair.entries()].filter(([, border]) => border.segments.length);
  }, [routes, boundaryEdges]);
  if (!routes) return null;
  const project = ({ q, r }) => ({
    x: hexSize * Math.sqrt(3) * (q + r / 2),
    y: hexSize * 1.5 * r
  });
  const radius = Math.max(3.6, Math.min(9, hexSize * .39));
  return (
    <g pointerEvents="none" aria-hidden="true">
      {seaRoutes(routes).filter(route => route.points?.length >= 3).map(route => {
        const sea = route.points.map(project);
        return (
        <g key={routeKey(...route.ids)}>
          <polyline points={sea.map(({ x, y }) => [x, y].join(',')).join(' ')}
            fill="none" stroke="#94efd9" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />
          <Marker point={sea[1]} kind="sea" radius={radius} />
          <Marker point={sea[sea.length - 2]} kind="sea" radius={radius} />
        </g>
        );
      })}
      {borders.map(([key, { kind, segments }]) => {
        const edge = segments[Math.floor(segments.length / 2)];
        if (!isBarrier(kind)) {
          return <Marker key={key} kind={kind} radius={radius}
            point={{ x: (edge.x1 + edge.x2) / 2, y: (edge.y1 + edge.y2) / 2 }} />;
        }
        return (
          <g key={key} strokeLinecap="round">
            {segments.map(({ x1, x2, y1, y2 }, index) => (
              <g key={index}>
                <line x1={x1} x2={x2} y1={y1} y2={y2} stroke="#151c22" strokeWidth={kind === 'river' ? 6 : 4} />
                <line x1={x1} x2={x2} y1={y1} y2={y2} stroke={styles[kind].color}
                  strokeWidth={kind === 'river' ? 3 : 2} strokeDasharray={kind === 'ridge' ? '4 3' : undefined} />
              </g>
            ))}
          </g>
        );
      })}
    </g>
  );
}
