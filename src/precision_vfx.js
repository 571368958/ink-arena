// Strokes are sized in the caller's coordinate space so both renderers can share the seal.
export function drawPrecisionAura(ctx, x, y, rx, ry, strength) {
  ctx.save();
  ctx.globalAlpha *= strength;
  ctx.lineCap = 'round';
  const line = Math.max(1.2, rx * 0.055);

  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0.2, Math.PI * 1.88);
  ctx.strokeStyle = '#2A211B';
  ctx.lineWidth = line * 2.5;
  ctx.stroke();

  ctx.strokeStyle = '#FFD892';
  ctx.lineWidth = line;
  ctx.stroke();

  ctx.globalAlpha *= 0.66;
  ctx.strokeStyle = '#EAB844';
  ctx.lineWidth = line * 0.62;
  ctx.beginPath();
  ctx.ellipse(x, y, rx * 1.13, ry * 1.13, 0, 0.32, Math.PI * 0.92);
  ctx.moveTo(x + Math.cos(3.6) * rx * 1.13, y + Math.sin(3.6) * ry * 1.13);
  ctx.ellipse(x, y, rx * 1.13, ry * 1.13, 0, 3.6, 5.38);
  ctx.stroke();
  ctx.restore();
}
