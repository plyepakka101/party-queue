export function computePartyRecap(code, history = [], playing = null) {
  const all = [
    ...(playing ? [playing] : []),
    ...(Array.isArray(history) ? history : []),
  ];
  const counts = new Map();
  for (const item of all) {
    if (!item?.nickname || item.user_id === 'auto-dj') continue;
    counts.set(item.nickname, (counts.get(item.nickname) ?? 0) + 1);
  }
  let mvp = null;
  for (const [nickname, count] of counts.entries()) {
    if (!mvp || count > mvp.count) mvp = { nickname, count };
  }
  return {
    code: String(code ?? '').toUpperCase(),
    totalSongs: all.length,
    uniqueSingers: counts.size,
    mvp,
    highlights: all.slice(0, 5).map((i) => ({ title: i.title, nickname: i.nickname })),
  };
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text ?? '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

export function renderRecapPng(recap) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext('2d');

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, '#102a33');
  bg.addColorStop(0.5, '#131722');
  bg.addColorStop(1, '#3b1c2a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1350);

  // Decorative glow circles
  ctx.fillStyle = 'rgba(255, 196, 92, 0.12)';
  ctx.beginPath();
  ctx.arc(900, 180, 240, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(63, 208, 192, 0.10)';
  ctx.beginPath();
  ctx.arc(160, 1150, 260, 0, Math.PI * 2);
  ctx.fill();

  // Header
  ctx.fillStyle = '#3fd0c0';
  ctx.font = '700 34px system-ui, sans-serif';
  ctx.fillText('🎉 PARTY QUEUE RECAP', 76, 120);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 72px system-ui, sans-serif';
  ctx.fillText(`ห้อง ${recap.code}`, 76, 210);

  // Stats box
  ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
  ctx.fillRect(76, 265, 928, 220);

  ctx.fillStyle = '#ffc45c';
  ctx.font = '800 68px system-ui, sans-serif';
  ctx.fillText(String(recap.totalSongs), 120, 365);
  ctx.fillStyle = '#b9c3d3';
  ctx.font = '500 30px system-ui, sans-serif';
  ctx.fillText('เพลงที่เปิดทั้งหมด', 120, 420);

  ctx.fillStyle = '#3fd0c0';
  ctx.font = '800 68px system-ui, sans-serif';
  ctx.fillText(String(recap.uniqueSingers), 470, 365);
  ctx.fillStyle = '#b9c3d3';
  ctx.font = '500 30px system-ui, sans-serif';
  ctx.fillText('นักร้องร่วมสนุก', 470, 420);

  // MVP banner
  if (recap.mvp) {
    ctx.fillStyle = 'rgba(255, 196, 92, 0.16)';
    ctx.fillRect(76, 520, 928, 130);
    ctx.fillStyle = '#ffc45c';
    ctx.font = '700 32px system-ui, sans-serif';
    ctx.fillText('🏆 นักร้อง MVP ของคืนนี้', 116, 575);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 40px system-ui, sans-serif';
    ctx.fillText(truncateText(ctx, `${recap.mvp.nickname} (${recap.mvp.count} เพลง)`, 840), 116, 628);
  }

  // Highlights list
  let y = recap.mvp ? 720 : 570;
  ctx.fillStyle = '#9aa4b5';
  ctx.font = '700 32px system-ui, sans-serif';
  ctx.fillText('🎵 เพลงไฮไลต์ของคืนนี้', 76, y);
  y += 58;

  ctx.font = '600 32px system-ui, sans-serif';
  recap.highlights.forEach((h, idx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillText(truncateText(ctx, `${idx + 1}. ${h.title}`, 920), 76, y);
    ctx.fillStyle = '#9aa4b5';
    ctx.font = '400 24px system-ui, sans-serif';
    ctx.fillText(`ขอโดย ${h.nickname}`, 114, y + 34);
    ctx.font = '600 32px system-ui, sans-serif';
    y += 96;
  });

  // Footer
  ctx.fillStyle = '#9aa4b5';
  ctx.font = '500 26px system-ui, sans-serif';
  ctx.fillText('Party Queue · สแกน QR ต่อคิวเพลงร่วมกัน', 76, 1280);

  return canvas.toDataURL('image/png');
}
