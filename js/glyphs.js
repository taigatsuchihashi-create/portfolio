// Sample points from a kanji drawn on a 2D canvas. Points come back in [-0.5, 0.5] (y up).

const FONT = '"Shippori Mincho", "Yu Mincho", "YuMincho", "Hiragino Mincho ProN", "Noto Serif JP", serif';

function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }

function collect(ctx, size, step, rand) {
  const data = ctx.getImageData(0, 0, size, size).data;
  const pts = [];
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      if (data[(y * size + x) * 4 + 3] > 120) {
        pts.push([(x + rand() * step) / size - 0.5, 0.5 - (y + rand() * step) / size]);
      }
    }
  }
  return pts;
}

function pick(pts, n, rand) {
  for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i % Math.max(1, pts.length)] || [0, 0];
    out.push(i < pts.length ? p : [p[0] + (rand() - 0.5) * 0.01, p[1] + (rand() - 0.5) * 0.01]);
  }
  return out;
}

// Seal (rakkan): square border + two characters stacked vertically.
// Returns points plus a draw order in 0..1: the border runs first, then the characters top to bottom.
export function sampleSeal(text, n, seed = 7) {
  const size = 320, rand = rng(seed);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `600 ${size * 0.38}px ${FONT}`;
  const chars = [...text];
  chars.forEach((ch, i) => g.fillText(ch, size / 2, size * (0.3 + i * 0.4)));
  const nBorder = Math.floor(n * 0.22), nChars = n - nBorder;
  const chPts = pick(collect(g, size, 2, rand), nChars, rand)
    .sort((a, b) => (b[1] - a[1]) * 1.6 + (a[0] - b[0]) * 0.4);
  const out = [];
  // Border: a slightly wobbling brush square, drawn clockwise from the top-left corner.
  const h = 0.47;
  for (let i = 0; i < nBorder; i++) {
    const s = i / nBorder, side = Math.floor(s * 4), f = s * 4 - side;
    const w = (rand() - 0.5) * 0.022 + Math.sin(s * 37) * 0.006;
    let x, y;
    if (side === 0) { x = -h + 2 * h * f; y = h + w; }
    else if (side === 1) { x = h + w; y = h - 2 * h * f; }
    else if (side === 2) { x = h - 2 * h * f; y = -h + w; }
    else { x = -h + w; y = -h + 2 * h * f; }
    out.push([x, y, s * 0.42]);
  }
  chPts.forEach((p, i) => out.push([p[0], p[1], 0.42 + 0.58 * (i / chPts.length)]));
  return out;
}
