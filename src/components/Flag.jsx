import React, { useMemo } from 'react';

const Flag = ({ race, color, seed }) => {
  
  // Deterministic random based on seed
  const random = (offset = 0) => {
    const x = Math.sin(seed + offset) * 10000;
    return x - Math.floor(x);
  };

  const shapes = useMemo(() => {
    const s = [];
    const count = 3 + Math.floor(random(1) * 3);
    
    // Human: Geometric, Orderly, Stars/Circles
    if (race === 'human') {
        // Background Strip
        if (random(2) > 0.5) {
            s.push(<rect key="bg" x="30" y="0" width="40" height="100" fill={color} opacity="0.3" />);
        } else {
            s.push(<rect key="bg" x="0" y="30" width="100" height="40" fill={color} opacity="0.3" />);
        }
        // Center Emblem
        s.push(<circle key="c1" cx="50" cy="50" r="25" fill="none" stroke={color} strokeWidth="5" />);
        if (random(3) > 0.5) {
            s.push(<circle key="c2" cx="50" cy="50" r="10" fill={color} />);
        } else {
            s.push(<path key="star" d="M50 20 L60 80 L20 40 L80 40 L40 80 Z" fill={color} opacity="0.8" />);
        }
    }
    
    // Cyborg: Tech, Circuit, Squares, Lines
    else if (race === 'cyborg') {
        // Circuit lines
        for(let i=0; i<3; i++) {
            const y = 20 + i*30;
            s.push(<line key={`l${i}`} x1="0" y1={y} x2="100" y2={y} stroke={color} strokeWidth="2" opacity="0.5" />);
        }
        // Digital Blocks
        s.push(<rect key="b1" x="20" y="20" width="60" height="60" fill="none" stroke={color} strokeWidth="4" />);
        s.push(<rect key="b2" x="35" y="35" width="30" height="30" fill={color} opacity="0.8" />);
        s.push(<circle key="eye" cx="80" cy="20" r="5" fill="red" />);
    }

    // Swarm: Organic, Chaos, Triangles, Blobs
    else if (race === 'swarm') {
        // Spikes
        s.push(<path key="spikes" d="M0 0 L50 40 L100 0 L100 100 L50 60 L0 100 Z" fill={color} opacity="0.2" />);
        // Central Blob
        for(let i=0; i<4; i++) {
             const cx = 30 + random(i)*40;
             const cy = 30 + random(i+1)*40;
             const r = 10 + random(i+2)*15;
             s.push(<circle key={`b${i}`} cx={cx} cy={cy} r={r} fill={color} opacity="0.6" />);
        }
    }

    // Ancient: Mystical, Runes, Diamonds, Eyes
    else if (race === 'ancient') {
        // Diamond background
        s.push(<path key="d1" d="M50 0 L100 50 L50 100 L0 50 Z" fill={color} opacity="0.2" />);
        // Inner Rune
        s.push(<path key="r1" d="M50 20 L80 50 L50 80 L20 50 Z" fill="none" stroke={color} strokeWidth="3" />);
        s.push(<circle key="eye" cx="50" cy="50" r="10" fill="white" opacity="0.9" />);
        s.push(<circle key="pupil" cx="50" cy="50" r="4" fill={color} />);
    }
    
    else if (race === 'infernal') {
        s.push(<path key="flame" d="M50 8 C70 30 88 28 80 55 C74 76 60 88 50 92 C40 88 26 76 20 55 C12 28 30 30 50 8 Z" fill={color} opacity="0.85" />);
        s.push(<path key="core" d="M50 38 C60 52 62 66 50 78 C38 66 40 52 50 38 Z" fill="white" opacity="0.7" />);
    }

    else if (race === 'celestial') {
        s.push(<circle key="halo" cx="50" cy="50" r="34" fill="none" stroke={color} strokeWidth="4" />);
        s.push(<path key="star" d="M50 12 L58 40 L88 40 L64 58 L74 88 L50 70 L26 88 L36 58 L12 40 L42 40 Z" fill={color} opacity="0.9" />);
    }

    // Fallback / Unknown
    else {
         s.push(<rect key="base" x="10" y="10" width="80" height="80" fill={color} opacity="0.5" />);
         s.push(<text key="txt" x="50" y="60" textAnchor="middle" fill="white" fontSize="40">?</text>);
    }

    return s;
  }, [race, color, seed]);

  return (
    <div className="w-full h-full bg-gray-900 rounded-sm overflow-hidden border border-gray-700 shadow-inner relative">
        {/* Fabric Texture Overlay */}
        <div className="absolute inset-0 opacity-20 bg-[url('data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI0IiBoZWlnaHQ9IjQiPgo8cmVjdCB3aWR0aD0iNCIgaGVpZ2h0PSI0IiBmaWxsPSIjZmZmIi8+CjxyZWN0IHdpZHRoPSIxIiBoZWlnaHQ9IjEiIGZpbGw9IiMwMDAiLz4KPC9zdmc+')] pointer-events-none z-10"></div>
        
        <svg viewBox="0 0 100 100" className="w-full h-full">
            {shapes}
        </svg>
    </div>
  );
};

export default Flag;



