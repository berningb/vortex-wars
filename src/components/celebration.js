export function drawCelebration(ctx, elapsed, pitch, left, top, color) {
  ctx.save();
  ctx.translate(left, top);
  ctx.scale(pitch, pitch);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  for (let burst = 0; burst < 7; burst++) {
    const age = elapsed - burst * 615;
    if (age < 0 || age >= 1300) continue;
    const x = Math.sin(burst * 4) * 4;
    const y = -6 - (burst % 3) * 1.6;
    if (age < 350) {
      const rise = age / 350;
      ctx.lineWidth = .32;
      ctx.strokeStyle = '#fff4bd';
      ctx.beginPath();
      ctx.moveTo(x * rise, y * rise);
      ctx.lineTo(x * (rise - .25), y * (rise - .25));
      ctx.stroke();
      continue;
    }
    const progress = (age - 350) / 950;
    ctx.globalAlpha = 1 - progress ** 2;
    for (let i = 0; i < 28; i++) {
      const angle = burst + i * Math.PI / 14;
      const radius = (i % 2 ? 5 : 3.4) * (1 - (1 - progress) ** 3);
      const dx = Math.cos(angle) * radius;
      const dy = Math.sin(angle) * radius;
      ctx.strokeStyle = i % 3 ? color : '#ffdf90';
      ctx.lineWidth = .38 - progress * .24;
      const fall = y + 3 * progress ** 2;
      ctx.beginPath();
      ctx.moveTo(x + dx * .79, fall + dy * .79);
      ctx.lineTo(x + dx, fall + dy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
