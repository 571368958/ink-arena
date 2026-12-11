export function drawCourtyardBell(ctx, x, y, size, rung) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 36, size / 36);
  ctx.fillStyle = '#1A2928';
  ctx.strokeStyle = rung ? '#A69876' : '#F2CB72';
  ctx.lineWidth = 2.4;
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.ellipse(0, 0, 25, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-14, -8);
  ctx.quadraticCurveTo(-9, -17, -9, -26);
  ctx.quadraticCurveTo(-9, -33, 0, -33);
  ctx.quadraticCurveTo(9, -33, 9, -26);
  ctx.quadraticCurveTo(9, -17, 14, -8);
  ctx.closePath();
  ctx.fillStyle = rung ? '#414139' : '#304D46';
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-12, -13);
  ctx.lineTo(12, -13);
  ctx.moveTo(0, -33);
  ctx.lineTo(0, -38);
  ctx.stroke();
  ctx.fillStyle = rung ? '#E4D8B9' : '#FBE6A6';
  ctx.font = 'bold 13px serif';
  ctx.textAlign = 'center';
  ctx.fillText(rung ? '已鸣' : '古钟', 0, -45);
  ctx.restore();
}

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
