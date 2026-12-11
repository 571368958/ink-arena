export function drawChargeLine(ctx, start, end, width, dash) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(start.x, start.y);
  ctx.lineTo(end.x, end.y);
  ctx.setLineDash(dash);
  ctx.strokeStyle = '#23160F';
  ctx.lineWidth = width + 2;
  ctx.stroke();
  ctx.strokeStyle = '#FF5240';
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}
