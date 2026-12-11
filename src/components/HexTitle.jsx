import { drawCelebration } from './celebration';
import React, { useEffect, useRef } from 'react';

import { PLAYER_COLORS } from '../constants/playerColors';

// Point-up hexes interlock when every other row shifts by half a tile.
const rowPitch = Math.sqrt(3) / 2;
const rows = 16;

function hexSprite(color, shade) {
  const sprite = document.createElement('canvas');
  sprite.width = 48;
  sprite.height = 60;
  const ctx = sprite.getContext('2d');
  function hex(y, fill) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(48, y + 14);
    ctx.lineTo(48, y + 41);
    ctx.lineTo(24, y + 55);
    ctx.lineTo(0, y + 41);
    ctx.lineTo(0, y + 14);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }
  hex(5, color);
  const enamel = ctx.createLinearGradient(0, 0, 8, 55);
  enamel.addColorStop(0, '#fff');
  enamel.addColorStop(.18, color);
  enamel.addColorStop(1, color);
  hex(0, enamel);
  hex(0, ['#ffffff22', '#ffffff40', '#ffffff55'][shade]);
  return sprite;
}

const pick = list => list[Math.floor(Math.random() * list.length)];

const celebrationMs = 5000;

function startRound(game, time, opening = false) {
  game.wonAt = null;
  game.leader = null;
  const spawn = opening ? -Infinity : time + 180;
  const colors = Object.values(PLAYER_COLORS).slice(1);
  const seeds = [];
  for (let i = 0; i < game.players; i++) {
    const color = colors.splice(Math.floor(Math.random() * colors.length), 1)[0];
    const distance = tile => Math.min(...seeds.map(seed =>
      Math.hypot(tile.homeX - seed.tile.homeX, tile.homeY - seed.tile.homeY)));
    const tile = i === 0 ? pick(game.tiles) : game.tiles.reduce((a, b) => distance(a) > distance(b) ? a : b);
    seeds.push({ tile, color });
  }
  // Grow connected regions outward from each starting hex.
  const frontier = [];
  for (const tile of game.tiles) {
    tile.color = null;
    tile.captured = -Infinity;
  }
  for (const seed of seeds) {
    seed.tile.color = seed.color;
    seed.tile.appears = spawn;
    frontier.push(seed.tile);
  }
  for (const tile of frontier) {
    for (const neighbor of tile.neighbors) {
      if (neighbor.color) continue;
      neighbor.color = tile.color;
      neighbor.appears = tile.appears + 65 + Math.random() * 55;
      frontier.push(neighbor);
    }
  }
  game.next = time + 300 + Math.random() * 700;
  for (const tile of game.tiles) {
    if (!tile.color) {
      tile.color = pick(seeds).color;
      tile.appears = spawn;
    }
    game.next = Math.max(game.next, tile.appears + 300);
  }
  game.finalPush = game.next + 12000 + Math.random() * 19000;
  game.moves = 0;
}

function advance(game, time) {
  if (time < game.next) return;
  if (game.wonAt !== null) return startRound(game, time);
  // Let the largest faction finish a long round instead of resetting a stalemate.
  if (!game.leader && time >= game.finalPush) {
    const counts = new Map();
    for (const tile of game.tiles) counts.set(tile.color, (counts.get(tile.color) || 0) + 1);
    game.leader = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  }
  const fronts = game.tiles.filter(tile =>
    tile.neighbors.some(other => other.color !== tile.color));
  if (game.leader) {
    game.attacker = game.leader;
    game.moves = Infinity;
  }
  if (!fronts.length) game.attacker = game.leader || pick(game.tiles).color;
  const continuing = fronts.filter(tile => tile.color === game.attacker);
  if (fronts.length && !game.leader && (!game.moves || !continuing.length)) {
    game.attacker = pick(fronts).color;
    game.moves = 6 + Math.floor(Math.random() * 12);
  }
  // A font can leave a detached island with no shared border.
  const source = pick(fronts.filter(tile => tile.color === game.attacker));
  const target = source
    ? pick(source.neighbors.filter(tile => tile.color !== source.color))
    : pick(game.tiles.filter(tile => tile.color !== game.attacker));
  target.color = game.attacker;
  target.captured = time;
  if (game.tiles.every(tile => tile.color === game.attacker)) {
    game.wonAt = time;
    game.next = time + celebrationMs;
    return;
  }
  game.moves--;
  game.next = time + (game.leader ? 65 : game.interval);
}

function makeLetters() {
  const mask = document.createElement('canvas');
  mask.width = 1600;
  mask.height = 180;
  const ctx = mask.getContext('2d');
  ctx.font = '1000 142px "Arial Black", system-ui, sans-serif';
  const games = [];
  const sprites = new Map();
  for (const color of [...Object.values(PLAYER_COLORS), '#fff4db']) {
    sprites.set(color, [0, 1, 2].map(shade => hexSprite(color, shade)));
  }
  const tiles = [];
  let column = 0;
  for (const letter of 'VORTEX WARS') {
    if (letter === ' ') {
      column += 3;
      continue;
    }
    const first = tiles.length;
    const metrics = ctx.measureText(letter);
    const width = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
    const height = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    const columns = Math.round(rows * rowPitch * width / height);
    ctx.clearRect(0, 0, mask.width, mask.height);
    ctx.fillText(letter, metrics.actualBoundingBoxLeft, metrics.actualBoundingBoxAscent);
    const pixels = ctx.getImageData(0, 0, mask.width, mask.height).data;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const x = Math.floor((col + .5) * width / columns);
        const y = Math.floor((row + .5) * height / rows);
        if (pixels[4 * (y * mask.width + x) + 3] < 100) continue;
        tiles.push({
          homeX: column + col + (row % 2) * .5, homeY: row * rowPitch, dx: 0, dy: 0, vx: 0, vy: 0,
          phase: Math.random() * 2 * Math.PI,
          shade: Math.floor(Math.random() * 3)
        });
      }
    }
    const region = tiles.slice(first);
    for (const tile of region) {
      tile.neighbors = region.filter(other => tile !== other &&
        Math.hypot(other.homeX - tile.homeX, other.homeY - tile.homeY) < 1.01);
    }
    const game = {
      tiles: region, center: column + columns / 2,
      players: [2, 3, 2, 4, 2, 3, 4, 3, 3, 2][games.length],
      interval: 115 + Math.random() * 160
    };
    startRound(game, performance.now(), true);
    games.push(game);
    column += columns + 1;
  }
  return { tiles, games, sprites, columns: column - 1 };
}

export default function HexTitle() {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const { tiles, games, sprites, columns } = makeLetters();
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let pointer = null;
    let frame, previous = 0;
    const move = event => {
      const rect = canvas.getBoundingClientRect();
      const pitch = rect.width / (columns + 32);
      pointer = {
        x: (event.clientX - rect.left) / pitch - 16.5,
        y: (event.clientY - rect.top - rect.height / 2) / pitch + (rows - 1) * rowPitch / 2
      };
    };
    const leave = () => { pointer = null; };
    const release = event => { if (event.pointerType !== 'mouse') leave(); };

    function draw(time) {
      const dt = Math.min((time - previous) / 1000, .032);
      previous = time;
      const pitch = canvas.width / (columns + 32);
      if (!motion.matches) for (const game of games) advance(game, time);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const tile of tiles) {
        if (!motion.matches && time < tile.appears) continue;
        const { homeX, homeY, phase } = tile;
        let x = homeX, y = homeY;
        if (!motion.matches) {
          const rx = pointer ? homeX - pointer.x : 0;
          const ry = pointer ? homeY - pointer.y : 0;
          const distance = Math.hypot(rx, ry);
          const push = pointer ? Math.max(0, 1 - distance / 15) ** 2 : 0;
          const force = push * (13 + 3 * Math.cos(phase));
          const targetX = force * (rx / (distance || 1) + .35 * Math.sin(phase));
          const targetY = force * (ry / (distance || 1) + .55 * Math.cos(phase));
          const damping = Math.exp(-13 * dt);
          tile.vx = (tile.vx + (targetX - tile.dx) * 205 * dt) * damping;
          tile.vy = (tile.vy + (targetY - tile.dy) * 205 * dt) * damping;
          tile.dx += tile.vx * dt;
          tile.dy += tile.vy * dt;
          x += tile.dx + .055 * Math.sin(time * .0017 + phase);
          y += tile.dy + .11 * Math.cos(time * .002 + phase) + .23 * Math.sin(time * .0015 + homeX * .09);
        }
        const flash = motion.matches ? 0 : Math.max(0, 1 - (time - tile.captured) / 380);
        const growth = motion.matches ? 1 : Math.min(1, (time - tile.appears) / 140);
        const size = pitch * growth * (1 + flash * .4 + Math.min(.35, Math.hypot(tile.dx, tile.dy) * .035));
        const left = (x + 16.5) * pitch - size / 2;
        const top = canvas.height / 2 + (y - (rows - 1) * rowPitch / 2) * pitch - size * .625;
        ctx.drawImage(sprites.get(tile.color)[tile.shade], left, top, size, size * 1.25);
        if (flash) {
          ctx.globalAlpha = flash;
          ctx.drawImage(sprites.get('#fff4db')[0], left, top, size, size * 1.25);
          ctx.globalAlpha = 1;
        }
      }
      if (!motion.matches) {
        for (const game of games) {
          if (game.wonAt !== null) drawCelebration(ctx, time - game.wonAt, pitch, (game.center + 16) * pitch, ctx.canvas.height / 2 - 7 * pitch, game.attacker);
        }
        frame = requestAnimationFrame(draw);
      }
    }
    function resize() {
      cancelAnimationFrame(frame);
      const scale = Math.min(3, Math.max(2, window.devicePixelRatio));
      canvas.width = Math.round(canvas.clientWidth * scale);
      canvas.height = Math.round(canvas.clientHeight * scale);
      leave();
      for (const tile of tiles) tile.dx = tile.dy = tile.vx = tile.vy = 0;
      draw(performance.now());
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    motion.addEventListener('change', resize);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerdown', move);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('pointercancel', leave);
    canvas.addEventListener('pointerup', release);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener('change', resize);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', move);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('pointercancel', leave);
      canvas.removeEventListener('pointerup', release);
    };
  }, []);

  return <h1 className="hex-title"><span className="sr-only">Vortex Wars</span><canvas ref={ref} aria-hidden="true" /></h1>;
}
