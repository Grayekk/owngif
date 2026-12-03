/*
  OwnGIF – lib/samples.js: przykładowe grafiki rysowane kodem (własne – bez cudzych obrazków i postaci)
  i przykładowe animacje do wypróbowania w pustym stanie.
*/
export const SAMPLES = [
  { id: 'smile', name: ['Buźka', 'Smiley'], file: ['buzka.png', 'smiley.png'], preset: 'emote-bounce' },
  { id: 'star', name: ['Gwiazdka', 'Star'], file: ['gwiazdka.png', 'star.png'], preset: 'spin' },
  { id: 'heart', name: ['Serce', 'Heart'], file: ['serce.png', 'heart.png'], preset: 'heartbeat' },
  { id: 'angry', name: ['Wściekła buźka', 'Angry face'], file: ['zlosc.png', 'angry.png'], preset: 'rage' },
  { id: 'disco', name: ['Kula disco', 'Disco ball'], file: ['disco.png', 'disco.png'], preset: 'party' }
];

function face(c, s, mood) {
  const r = s * 0.44, cx = s / 2, cy = s / 2;
  const g = c.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  if (mood === 'angry') { g.addColorStop(0, '#ff8a6a'); g.addColorStop(1, '#e0321f'); } else { g.addColorStop(0, '#ffe680'); g.addColorStop(1, '#ffb800'); }
  c.fillStyle = g;
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
  c.lineWidth = s * 0.03; c.strokeStyle = mood === 'angry' ? '#7a1408' : '#a86a00'; c.stroke();
  c.fillStyle = '#2a0716';
  for (const dx of [-1, 1]) {
    c.beginPath(); c.ellipse(cx + dx * r * 0.36, cy - r * 0.12, r * 0.1, r * 0.15, 0, 0, Math.PI * 2); c.fill();
  }
  c.lineCap = 'round'; c.lineWidth = s * 0.045; c.strokeStyle = '#2a0716';
  c.beginPath();
  if (mood === 'angry') {
    for (const dx of [-1, 1]) { c.moveTo(cx + dx * r * 0.62, cy - r * 0.48); c.lineTo(cx + dx * r * 0.18, cy - r * 0.3); }
    c.moveTo(cx - r * 0.35, cy + r * 0.48); c.quadraticCurveTo(cx, cy + r * 0.2, cx + r * 0.35, cy + r * 0.48);
  } else {
    c.moveTo(cx - r * 0.45, cy + r * 0.22); c.quadraticCurveTo(cx, cy + r * 0.72, cx + r * 0.45, cy + r * 0.22);
  }
  c.stroke();
  if (mood !== 'angry') {
    c.fillStyle = 'rgba(255,79,163,.35)';
    for (const dx of [-1, 1]) { c.beginPath(); c.ellipse(cx + dx * r * 0.62, cy + r * 0.2, r * 0.13, r * 0.08, 0, 0, Math.PI * 2); c.fill(); }
  }
}

function star(c, s) {
  const cx = s / 2, cy = s * 0.52, R = s * 0.46, r = R * 0.48;
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r : R;
    c.lineTo(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
  }
  c.closePath();
  const g = c.createLinearGradient(0, s * 0.1, 0, s * 0.95);
  g.addColorStop(0, '#fff09a'); g.addColorStop(1, '#ffb000');
  c.fillStyle = g; c.fill();
  c.lineJoin = 'round'; c.lineWidth = s * 0.03; c.strokeStyle = '#c27a00'; c.stroke();
  c.fillStyle = '#2a0716';
  for (const dx of [-1, 1]) { c.beginPath(); c.ellipse(cx + dx * s * 0.07, cy - s * 0.01, s * 0.025, s * 0.04, 0, 0, Math.PI * 2); c.fill(); }
}

function heart(c, s) {
  const x = s / 2, y = s * 0.3, w = s * 0.86, h = s * 0.8;
  c.beginPath();
  c.moveTo(x, y + h * 0.15);
  c.bezierCurveTo(x, y - h * 0.15, x - w / 2, y - h * 0.15, x - w / 2, y + h * 0.18);
  c.bezierCurveTo(x - w / 2, y + h * 0.45, x - w * 0.2, y + h * 0.6, x, y + h * 0.82);
  c.bezierCurveTo(x + w * 0.2, y + h * 0.6, x + w / 2, y + h * 0.45, x + w / 2, y + h * 0.18);
  c.bezierCurveTo(x + w / 2, y - h * 0.15, x, y - h * 0.15, x, y + h * 0.15);
  const g = c.createLinearGradient(0, s * 0.1, 0, s);
  g.addColorStop(0, '#ff7cc0'); g.addColorStop(1, '#e0145f');
  c.fillStyle = g; c.fill();
  c.lineWidth = s * 0.025; c.strokeStyle = '#a00d45'; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.55)';
  c.beginPath(); c.ellipse(x - w * 0.24, y + h * 0.12, s * 0.07, s * 0.04, -0.6, 0, Math.PI * 2); c.fill();
}

function disco(c, s) {
  const cx = s / 2, cy = s / 2, r = s * 0.44;
  c.save();
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
  const n = 10, cell = (2 * r) / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const h = (i * 37 + j * 53) % 360, l = 55 + ((i + j) % 3) * 10;
    c.fillStyle = `hsl(${h} 85% ${l}%)`;
    c.fillRect(cx - r + i * cell + 1, cy - r + j * cell + 1, cell - 2, cell - 2);
  }
  const g = c.createRadialGradient(cx - r * 0.4, cy - r * 0.45, r * 0.05, cx, cy, r);
  g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.4, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.35)');
  c.fillStyle = g; c.fillRect(0, 0, s, s);
  c.restore();
  c.lineWidth = s * 0.025; c.strokeStyle = '#3a2d34';
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
}

/** Rysuje przykładową grafikę na ctx o rozmiarze s × s (przezroczyste tło). */
export function drawSample(ctx, id, s) {
  ctx.clearRect(0, 0, s, s);
  if (id === 'smile') face(ctx, s, 'happy');
  else if (id === 'angry') face(ctx, s, 'angry');
  else if (id === 'star') star(ctx, s);
  else if (id === 'heart') heart(ctx, s);
  else if (id === 'disco') disco(ctx, s);
}
