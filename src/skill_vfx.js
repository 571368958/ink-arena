export function drawSkillWard(ctx, x, y, rx, ry, remaining) {
  const fade = Math.min(1, remaining / 0.36);
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(34, 100, 76, 0.13)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(23, 55, 48, 0.85)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.strokeStyle = '#93DCC0';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(x, y, rx * 0.89, ry * 0.89, 0, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(147, 220, 192, 0.64)';
  ctx.setLineDash([5, 7]);
  ctx.stroke();
  ctx.restore();
}
