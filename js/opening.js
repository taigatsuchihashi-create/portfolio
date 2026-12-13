// sho-proto opening: a brush writes 遊 the moment the page opens, stamps the seal, then the written ink lifts off the
// paper as particles, flows on curl noise into the water of the dragon room (the paper soaks through and becomes that
// water) and gathers into the 3D dragon's body. No dark frame, no fade: something moves on screen the whole way.
// Work notes in English. Brush rules from research_unpitsu.md (V = sourced, D = design):
//  - 蔵鋒 entry: tip goes in against the direction (逆入), presses hard, then turns flat (V: S1, S2, S3)
//  - fast = thin, slow = thick (V: S4); press at turns (D)
//  - とめ: decelerate to a stop, hold, lift (V: S6); はらい: accelerate while lifting, taper over last ~25% (V: S6, S4; % is D)
//  - かすれ: ink runs low -> tuft splits -> white streaks along travel, strongest in fast lifting ends (V: S9, S4, S10)
//  - にじみ: heaviest at the stroke start where the brush holds most ink, slight seep past the edge (V: S4)
// 2026-12-09 rebuild after the checks (owner decisions in SPEC 3の3):
//  - each stroke is one filled shape redrawn every frame while it is written (no stamps, no seams), kasure are streaks
//    cut out along the stroke, a faint bleed band rings the edge, harai run out to one point with a few thin hairs
//  - splatter: smooth blots, single-path teardrops, clustered mist, all thrown within ±35° of the stroke, on the hit frame
//  - run speed >= 4x the entry speed on every stroke; 溜め >= 0.25 s only before strokes that leave the paper
//  - the room loads behind while the brush writes (main.js), and the ink flows into it (no 2D dragon)
(() => {
  'use strict';
  const D = window.YU_STROKES;
  const cv = document.getElementById('sho');
  if (!D || !cv || !cv.getContext) { if (cv) cv.remove(); return; }

  const INK = '22,20,18';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches || matchMedia('(hover: none)').matches;
  const small = Math.min(innerWidth, innerHeight) < 600 || coarse;
  const DPR = Math.min(2, devicePixelRatio || 1);
  let seen = false;
  // (w87f, owner 2026-12-13: a reload went back to the old short opening) every visit plays the full first-visit opening
  // try { seen = !!localStorage.getItem('shoSeen'); } catch (_) { /* storage off */ }
  const PACE = seen ? 1.6 : 1;                          // second visit: the same writing, quicker (condition 8)
  window.__shoHoldRoom = true;                          // no room frames under the paper while the brush writes
  // the room starts building at the held pause before the first lifted stroke, so its first heavy slices (DOM, WebGL
  // context) land while the brush is still, not on the first strokes (resolved in frame(); main.js waits on it)
  let bootGo = null;
  window.__shoBoot = new Promise((r) => { bootGo = r; setTimeout(r, 2500); });   // the timeout covers the reduce / skip paths

  // ---------------------------------------------------------------- tunables (D unless noted)
  const T = {
    startDelay: 0.05,          // s before the first touch (condition 16: first ink < 0.5 s from navigation)
    vmax: 2300,                // glyph units / s at full travel speed (1000 units = glyph box)
    airSpeed: 2600,            // brush in the air between strokes
    pause: 0.3,                // 溜め before a stroke that starts off the paper (>= 0.25 s)
    pauseBig: 0.3,             // the gather before the final 辶 (w87f, owner 2026-12-13: the 辶 took too long; was 0.6)
    zohoDwell: 0.22,           // 蔵鋒: back-step + press (research: ~0.15-0.3 s)
    tomeDwell: 0.12,
    harai: 0.27,               // share of stroke that tapers (research: 20-30%)
    dep: 0.00042,              // ink used per unit length at full pressure
  };
  // per stroke: entry / end / speed scale / width scale / re-dip before
  const PLAN = [
    { entry: 'roho', end: 'tome', v: 0.85, w: 1.0, dip: 1 },
    { entry: 'link', end: 'link', v: 0.5, w: 0.42 },
    { entry: 'zoho', end: 'lift', v: 1.0, w: 1.0, dip: 1 },
    { entry: 'flow', end: 'harai', v: 1.1, w: 1.0 },
    { entry: 'flow', end: 'lift', v: 0.95, w: 0.9 },
    { entry: 'zoho', end: 'harai', v: 1.8, w: 1.05, dip: 0.72, big: true },   // (w87f) quicker 辶 (was v 1.25)
  ];

  // ---------------------------------------------------------------- helpers
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const sm = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
  function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }
  const rand = rng(20261209);
  function hash(i, s) { let h = Math.imul(i, 374761393) + Math.imul(s, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function vn(x, s) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); const a = hash(i, s); return a + (hash(i + 1, s) - a) * u; }
  function vn2(x, y, s) {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const h = (a, b) => hash(Math.imul(a, 73856093) ^ Math.imul(b, 19349663), s);
    const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }

  // ---------------------------------------------------------------- motion: samples (t, x, y, p, v, stroke)
  const DS = 2;
  function resample(pts) {
    const out = [[pts[0][0], pts[0][1]]]; let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
      const L = Math.hypot(bx - ax, by - ay); let d = DS - carry;
      while (d <= L) { out.push([ax + (bx - ax) * d / L, ay + (by - ay) * d / L]); d += DS; }
      carry = L - (d - DS);
    }
    const last = pts[pts.length - 1]; out.push([last[0], last[1]]);
    return out;
  }
  const S = [];            // all samples; kind: 'b' body, 'h' head blob (蔵鋒), 'c' tome cap blob, 'x' timing only
  const strokeInfo = [];   // speed table for the check log
  const events = [];       // {t, kind, x, y, dx, dy, s}
  const ST = [];           // per stroke: sample range and geometry
  let t = T.startDelay;
  let prevEnd = null;
  D.strokes.forEach((st, si) => {
    const pl = PLAN[si];
    const P = resample(st.p);
    const n = P.length, L = (n - 1) * DS;
    const Wmax = st.w * 1.28 * pl.w * 1.22;              // press width; the run sits near 0.58 of it (1.8x swell)
    const ang = P.map((q, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); });
    const curv = ang.map((_, i) => { const a = ang[Math.max(0, i - 8)], b = ang[Math.min(n - 1, i + 8)]; let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d) / (16 * DS); });
    // air move + 溜め (connected strokes keep their 筆脈 and do not stop)
    let gather = 0;
    if (prevEnd) {
      const gap = Math.hypot(P[0][0] - prevEnd[0], P[0][1] - prevEnd[1]);
      gather = pl.big ? T.pauseBig : (pl.entry === 'flow' || pl.entry === 'link' ? 0.03 : T.pause);
      t += gather + gap / T.airSpeed;
    }
    const dir0 = Math.atan2(P[Math.min(6, n - 1)][1] - P[0][1], P[Math.min(6, n - 1)][0] - P[0][0]);
    const t0 = t, i0 = S.length;
    const push = (x, y, p, v, f, dx, dy, kind, sl = 0) => S.push({ t, x, y, p, v, si, f, W: Wmax, dx, dy, kind, s: sl });
    if (pl.entry === 'zoho') {
      const k = 10, back = Wmax * 0.34, bx = -Math.cos(dir0), by = -Math.sin(dir0);
      for (let j = 0; j <= k; j++) {
        const u = j / k, a = dir0 + Math.PI * 0.75;
        const x = P[0][0] + Math.cos(a) * back * (1 - u) + bx * back * 0.5 * Math.sin(Math.PI * u);
        const y = P[0][1] + Math.sin(a) * back * (1 - u) + by * back * 0.5 * Math.sin(Math.PI * u);
        push(x, y, 0.3 + 0.8 * sm(u), 120, 0, Math.cos(dir0), Math.sin(dir0), 'h');
        t += T.zohoDwell / k;
      }
      events.push({ t, kind: 'press', x: P[0][0], y: P[0][1], dx: Math.cos(dir0), dy: Math.sin(dir0), s: si, W: Wmax, big: !!pl.big });
    } else if (pl.entry === 'roho') {
      events.push({ t, kind: 'touch', x: P[0][0], y: P[0][1], dx: Math.cos(dir0), dy: Math.sin(dir0), s: si, W: Wmax });
    }
    const vtop = T.vmax * pl.v;
    const ib = S.length;
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1), s = i * DS;
      let v = vtop * clamp(Math.pow(curv[i] * 55 + 1e-4, -1 / 3), 0.3, 1);       // slower in tight turns (D)
      let p = 0.56 + 0.04 * Math.sin(s / 90 + si) + clamp(curv[i] * 8, 0, 0.12);
      // entries start slow and build to the run (condition: run >= 4x entry on every stroke)
      if (pl.entry === 'zoho') { v *= 0.07 + 0.93 * sm(s / (Wmax * 2.0)); p = Math.max(p, 1.08 - 0.5 * sm(s / (Wmax * 1.4))); }
      if (pl.entry === 'roho') { v *= 0.08 + 0.92 * sm(s / (Wmax * 1.3)); p = Math.min(p, 0.08 + 0.9 * sm(s / (Wmax * 0.8))); }
      if (pl.entry === 'flow') { v *= 0.09 + 0.91 * sm(s / (Wmax * 1.5)); p *= 0.72 + 0.28 * sm(s / Wmax); }
      if (pl.entry === 'link') { v *= 0.12 + 0.88 * sm(s / (L * 0.5)); p = 0.42 * (0.45 + 0.55 * sm(f / 0.25)) * (1 - 0.55 * sm((f - 0.7) / 0.3)); }
      if (pl.end === 'tome') { v *= 1 - 0.85 * sm((f - 0.8) / 0.2); p = Math.max(p, 0.95 * sm((f - 0.82) / 0.18)); }
      if (pl.end === 'lift') { v *= 1 - 0.45 * sm((f - 0.85) / 0.15); p *= 1 - 0.72 * sm((f - 0.88) / 0.12); }
      if (pl.end === 'harai') {
        const h = sm((f - (1 - T.harai)) / T.harai);
        v *= 1 + 0.7 * h;                                    // すぅ: accelerate out
        p = p * Math.pow(1 - h, 1.1);
      }
      p *= 1 - 0.12 * clamp((v - vtop * 0.8) / (vtop * 0.6));
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
      const dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      push(P[i][0], P[i][1], p, v, f, (b[0] - a[0]) / dl, (b[1] - a[1]) / dl, 'b', s);
      if (i < n - 1) t += DS / v;
    }
    const ie = S.length;
    const E = P[n - 1], last = S[S.length - 1];
    if (pl.end === 'tome') {
      for (let j = 1; j <= 6; j++) { t += T.tomeDwell / 6; push(E[0], E[1], 0.95, 0, 1, last.dx, last.dy, 'c'); }
      for (let j = 1; j <= 5; j++) { t += 0.012; push(E[0], E[1], 0, 0, 1, last.dx, last.dy, 'x'); }
      events.push({ t, kind: 'tome', x: E[0], y: E[1], dx: last.dx, dy: last.dy, s: si, W: Wmax });
    }
    if (pl.end === 'harai') events.push({ t, kind: 'flick', x: E[0], y: E[1], dx: last.dx, dy: last.dy, s: si, W: Wmax, big: !!pl.big });
    S[S.length - 1].lift = true;
    // speed table: entry = mean speed over the first 12% of the length (at least 10 units), run = the fastest point
    let vs = 0, vc = 0, vPeak = 0;
    for (let j = ib; j < ie; j++) { const q = S[j]; if (q.s <= Math.max(10, L * 0.12)) { vs += q.v; vc++; } vPeak = Math.max(vPeak, q.v); }
    const vIn = vs / vc;
    strokeInfo.push({ i: si + 1, entry: pl.entry, end: pl.end, t0: +t0.toFixed(3), t1: +t.toFixed(3), dur: +(t - t0).toFixed(3), len: Math.round(L), gather: +gather.toFixed(3), vIn: Math.round(vIn), vPeak: Math.round(vPeak), ratio: +(vPeak / vIn).toFixed(2) });
    ST.push({ si, i0, ib, ie, i1: S.length, W: Wmax, pl, L });
    prevEnd = E;
  });
  const T_WRITE = t;
  let tSeal = T_WRITE + 0.45;
  const bootAt = (() => { const q = strokeInfo.find((x, k) => k > 0 && x.gather >= 0.25); return q ? strokeInfo[q.i - 2].t1 + 0.02 : 0; })();
  // the room may take its one warm-up frame (main.js, ~180 ms of first-draw work) only while the brush is held still before
  // a lifted stroke, or after the last stroke before the seal, so the stall never lands on a moving stroke (SPEC 15)
  const warmWins = strokeInfo.filter((q, k) => k > 0 && q.gather >= 0.25).map((q) => [strokeInfo[q.i - 2].t1 + 0.12, q.t0 - 0.1])
    .concat([[T_WRITE + 0.05, T_WRITE + 0.3]]).filter((w) => w[1] - w[0] >= 0.24);   // (w87j16, owner "まだかくついてる") only a hold long enough to hide the ~0.1 s frame (the short one before the third stroke showed it)
  let tGo = tSeal + 0.32;                     // the ink starts to lift (motion never stops in between)

  // ---------------------------------------------------------------- stroke geometry (precomputed once)
  // half width from pressure (1.8x swell from run to press), smoothed travel direction, ink left in the brush, dryness
  {
    let ink = 1;
    for (const G of ST) {
      if (G.pl.dip) ink = G.pl.dip * 1 + (1 - G.pl.dip) * ink;
      let dx = S[G.ib].dx, dy = S[G.ib].dy;
      for (let j = G.i0; j < G.i1; j++) {
        const s = S[j];
        if (s.kind === 'b') {
          const k = 1 - Math.exp(-DS / (0.22 * s.W));
          dx += (s.dx - dx) * k; dy += (s.dy - dy) * k;
        } else { dx = s.dx; dy = s.dy; }
        const l = Math.hypot(dx, dy) || 1;
        s.nx = -dy / l; s.ny = dx / l; s.tx = dx / l; s.ty = dy / l;
        let hw = (s.W / 2) * (0.06 + 0.94 * Math.min(1.1, s.p));
        if (G.pl.end === 'harai' && s.kind === 'b') hw = (s.W / 2) * (0.94 * Math.min(1.1, s.p) + 0.06 * (1 - sm((s.f - 0.7) / 0.3))) * Math.pow(clamp((1 - s.f) / 0.05), 0.7);
        s.hw = hw;
        if (s.kind === 'b') ink = Math.max(0, ink - DS * s.p * T.dep * (0.8 + 0.4 * s.v / T.vmax));
        s.ink = ink;
        const h = G.pl.end === 'harai' ? sm((s.f - (1 - T.harai)) / T.harai) : 0;
        s.dry = 1.25 * (1 - ink) + 0.5 * clamp(s.v / T.vmax - 0.7) + (s.p < 0.3 ? 0.22 : 0) + 0.3 * h - 0.42;
        // bleed band, CSS px at the final scale: ~0 where the brush ran fast, wide only where it lingered with ink
        // (reviewer 2026-12-10 #4: one even grey band read as an outline)
        s.bl = 6 * Math.sqrt(clamp(ink)) * Math.pow(clamp(1 - s.v / T.vmax), 2.2);
      }
    }
  }

  // ---------------------------------------------------------------- layout: the whole glyph keeps >= 16 px clear (condition 19)
  const SEAL = { x: 48, y: 852, w: 108, h: 108 };       // (w87i2) square, its foot where the old one's was      // lower left, away from the 辶 flick tip (861,643)
  const box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
  const grow = (b, x, y, r) => { b.x0 = Math.min(b.x0, x - r); b.x1 = Math.max(b.x1, x + r); b.y0 = Math.min(b.y0, y - r); b.y1 = Math.max(b.y1, y + r); };
  for (const s of S) if (s.kind !== 'x') grow(box, s.x, s.y, s.hw * 1.12 + 8);
  grow(box, SEAL.x + SEAL.w / 2, SEAL.y + SEAL.h / 2, 0); grow(box, SEAL.x, SEAL.y, 0); grow(box, SEAL.x + SEAL.w, SEAL.y + SEAL.h, 0);
  const C0 = { x: (box.x0 + box.x1) / 2, y: (box.y0 + box.y1) / 2 };
  const MARGIN = 16;
  const ctx = cv.getContext('2d');
  let scaleCv = null, scaleCtx = null;            // (F4) the first visit's scales behind the gashes, drawn off-screen
  let RK = 1;                                    // backing-store scale: drops to 1/DPR once the room is entered (see enterRoom)
  const tf = (a, b, c, d, e, f) => ctx.setTransform(a * RK, b * RK, c * RK, d * RK, e * RK, f * RK);
  let W = 0, H = 0, fit = 1;
  function layout() {
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    fit = Math.min(W * 0.9 / bw, H * 0.86 / bh, (W - 2 * (MARGIN + 6)) / bw, (H - 2 * (MARGIN + 6)) / bh);
  }
  layout();
  const R = clamp(fit * DPR * 1.6, 0.8, 2.4);
  const G = Math.round(1000 * R);
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
  const ink = mk(G, G), ictx = ink.getContext('2d');          // finished strokes
  const cur = mk(G, G), cctx = cur.getContext('2d');          // the stroke being written, redrawn each frame
  ictx.scale(R, R); cctx.scale(R, R);
  // splatter covers what the screen shows at the end (the drops are kept on screen)
  const VR = { x0: C0.x - W / 2 / fit, y0: C0.y - H / 2 / fit, x1: C0.x + W / 2 / fit, y1: C0.y + H / 2 / fit };
  const RS = Math.min(R, Math.sqrt(9e6 / ((VR.x1 - VR.x0) * (VR.y1 - VR.y0))));
  const spl = mk(Math.round((VR.x1 - VR.x0) * RS), Math.round((VR.y1 - VR.y0) * RS)), sctx = spl.getContext('2d');
  sctx.scale(RS, RS); sctx.translate(-VR.x0, -VR.y0);
  const sealCv = mk(Math.round(SEAL.w * 3), Math.round(SEAL.h * 3));
  const px = (n) => n / fit;                                   // CSS px at the final scale -> glyph units

  // (w88, owner 2026-12-13 "最初の紙もっと紙にしてほしい。板に見える") the old ground's noise ran along x only, so it showed
  // as vertical stripes, a wood grain. Washi instead: a seamless 1024 tile with the cloudy unevenness of hand-laid sheets
  // (漉きムラ, 2-D and soft, from a small tileable noise drawn up), a fine grain in both directions, long kozo fibres
  // lying every way (pale ones that catch the light, a few faint warm ones), and a scatter of specks (ちり).
  const PT = 1024;
  const paper = mk(PT, PT);
  {
    const p = paper.getContext('2d');
    const prand = rng(4271);   // its own sequence; the shared rand is stepped by what the old 512 tile drew (512*512 grain + 260
    // fibres x 11), so the splatter and drops later in the opening keep the layout they had before w88 (kenshou 2026-12-13)
    for (let i = 0; i < 512 * 512 + 260 * 11; i++) rand();
    const pn = (x, y, n, s) => {   // value noise that wraps every n cells
      const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const h = (a, b) => hash(Math.imul(((a % n) + n) % n, 73856093) ^ Math.imul(((b % n) + n) % n, 19349663), s);
      const a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    // a light/dark noise layer on a small canvas, drawn up over the tile as a repeating pattern (smoothing keeps it soft and
    // seamless): cheap, where the same noise per pixel of the 1024 tile cost ~0.25 s before the first frame
    const layer = (n, alpha, f) => {
      const c = mk(n, n), cc = c.getContext('2d'), ci = cc.createImageData(n, n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const k = (y * n + x) * 4, g = (f(x, y) - 0.5) * 2;
        ci.data[k] = ci.data[k + 1] = ci.data[k + 2] = g > 0 ? 255 : 0; ci.data[k + 3] = Math.min(255, Math.abs(g) * 255);
      }
      cc.putImageData(ci, 0, 0);
      // filled as a repeating pattern scaled up, so the smoothing wraps across the tile's edge (a plain drawImage clamps
      // there and left a seam line; kenshou 2026-12-13 #3-a)
      const pat = p.createPattern(c, 'repeat'); pat.setTransform(new DOMMatrix().scale(PT / n));
      p.globalAlpha = alpha; p.fillStyle = pat; p.fillRect(0, 0, PT, PT); p.globalAlpha = 1;
    };
    p.fillStyle = '#f1eadc'; p.fillRect(0, 0, PT, PT);
    p.imageSmoothingEnabled = true;
    layer(128, 0.12, (x, y) => 0.55 * pn(x / 32, y / 32, 4, 11) + 0.3 * pn(x / 128 * 9, y / 128 * 9, 9, 12) + 0.15 * pn(x / 128 * 21, y / 128 * 21, 21, 13));   // 漉きムラ
    layer(256, 0.05, (x, y) => pn(x / 1.6, y / 1.6, 160, 14));   // a mid grain, ~6 px across on the tile
    const img = p.getImageData(0, 0, PT, PT), d = img.data;
    for (let i = 0, q = 0; i < d.length; i += 4, q++) {
      // per-pixel grain from the hash, not prand(): rand is an LCG and its draws a power of two apart (one row) are
      // correlated, which is what laid the old grain out in vertical stripes
      const g = (hash(q, 16) - 0.5) * 8;
      d[i] += g; d[i + 1] += g; d[i + 2] += g * 0.92;
    }
    p.putImageData(img, 0, 0);
    p.lineCap = 'round';
    const fib = (n, col, w0, w1, l0, l1) => {
      for (let k = 0; k < n; k++) {
        const x0 = prand() * PT, y0 = prand() * PT, a0 = prand() * Math.PI * 2, seg = l0 + prand() * (l1 - l0), lw = w0 + prand() * (w1 - w0), bend = (prand() - 0.5) * 0.5;
        p.strokeStyle = col(); p.lineWidth = lw;
        const da = []; for (let s = 0; s < 8; s++) da.push(bend + (prand() - 0.5) * 0.25);
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {   // drawn wrapped so a fibre crossing an edge comes back on the other side
          let x = x0 + ox * PT, y = y0 + oy * PT, a = a0;
          if (x < -l1 * 8 || x > PT + l1 * 8 || y < -l1 * 8 || y > PT + l1 * 8) continue;
          p.beginPath(); p.moveTo(x, y);
          for (let s = 0; s < 8; s++) { a += da[s]; x += Math.cos(a) * seg; y += Math.sin(a) * seg; p.lineTo(x, y); }
          p.stroke();
        }
      }
    };
    fib(700, () => `rgba(255,253,245,${0.28 + prand() * 0.3})`, 0.5, 1.4, 4, 12);   // pale kozo fibres
    fib(260, () => `rgba(150,128,96,${0.05 + prand() * 0.07})`, 0.4, 0.9, 3, 9);     // faint warm ones lying deeper
    for (let k = 0; k < 70; k++) {   // specks of bark and grit
      const r = 0.4 + prand() * prand() * 1.6;
      p.fillStyle = `rgba(${90 + prand() * 40},${75 + prand() * 30},${55 + prand() * 20},${0.18 + prand() * 0.3})`;
      p.beginPath(); p.ellipse(6 + prand() * (PT - 12), 6 + prand() * (PT - 12), r * (1 + prand() * 1.5), r, prand() * 3.2, 0, Math.PI * 2); p.fill();
    }
  }
  const paperPat = ctx.createPattern(paper, 'repeat');

  // ---------------------------------------------------------------- sound (only after the corner button: autoplay policy)
  const A = { ctx: null, on: false, master: null, sg: null, sf: null, an: null, buf: null, peak: -120, peakMax: -120, fx: [] };
  function noiseBuf(c) {
    const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = b.getChannelData(0);
    let br = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; br = (br + 0.04 * w) / 1.04; d[i] = w * 0.55 + br * 3.2; }
    return b;
  }
  function audioOn() {
    if (!A.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
      const c = A.ctx = new AC();
      A.master = c.createGain(); A.master.gain.value = 0;
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 8; comp.attack.value = 0.002; comp.release.value = 0.15;
      A.an = c.createAnalyser(); A.an.fftSize = 1024; A._b = new Float32Array(1024);
      A.master.connect(comp); comp.connect(A.an); A.an.connect(c.destination);
      A.buf = noiseBuf(c);
      // the brush on the paper: looping noise through a band that rises with speed
      const src = c.createBufferSource(); src.buffer = A.buf; src.loop = true;
      A.sf = c.createBiquadFilter(); A.sf.type = 'bandpass'; A.sf.Q.value = 0.9; A.sf.frequency.value = 1400;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 350;
      A.sg = c.createGain(); A.sg.gain.value = 0;
      src.connect(hp); hp.connect(A.sf); A.sf.connect(A.sg); A.sg.connect(A.master); src.start();
    }
    A.on = true;
    A.ctx.resume().catch(() => {});
    const n = A.ctx.currentTime; A.master.gain.cancelScheduledValues(n); A.master.gain.setTargetAtTime(0.42, n, 0.05);
    return true;
  }
  function audioOff() {
    A.on = false; if (!A.ctx) return;
    const n = A.ctx.currentTime; A.master.gain.cancelScheduledValues(n); A.master.gain.setTargetAtTime(0, n, 0.05);
  }
  function noiseHit(type, f0, f1, dur, gain, q = 1, at = 0) {
    const c = A.ctx, n = c.currentTime + at;
    const s = c.createBufferSource(); s.buffer = A.buf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, n); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), n + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(gain, n + Math.min(0.03, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, n + dur);
    s.connect(f); f.connect(g); g.connect(A.master); s.start(n, Math.random()); s.stop(n + dur + 0.05);
  }
  function tone(f0, f1, dur, gain, at = 0) {
    const c = A.ctx, n = c.currentTime + at;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(f1, n + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(gain, n + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, n + dur);
    o.connect(g); g.connect(A.master); o.start(n); o.stop(n + dur + 0.05);
  }
  function sfx(kind, big) {
    if (!A.on || !A.ctx) return;
    A.fx.push(kind);
    if (kind === 'press') { tone(big ? 95 : 120, 38, big ? 0.55 : 0.32, big ? 0.7 : 0.5); noiseHit('lowpass', 900, 120, big ? 0.4 : 0.22, big ? 0.5 : 0.35); }
    else if (kind === 'touch' || kind === 'tome') { noiseHit('lowpass', 700, 150, 0.16, 0.3); tone(140, 70, 0.18, 0.25); }
    else if (kind === 'flick') { noiseHit('bandpass', 500, big ? 5200 : 3800, big ? 0.55 : 0.3, big ? 0.75 : 0.45, 1.4); }
    else if (kind === 'seal') { tone(180, 90, 0.22, 0.6); noiseHit('highpass', 2400, 1800, 0.04, 0.35); }
    else if (kind === 'rise') { noiseHit('bandpass', 200, 2600, 1.2, 0.4, 0.7); tone(55, 70, 1.3, 0.3); }
    // (5の7) the claw: four quick rips of paper, one per finger, on a dull thump
    else if (kind === 'rip') { tone(105, 42, 0.35, 0.55); for (let i = 0; i < 4; i++) noiseHit('bandpass', 1500 + 300 * i, 4800, 0.13, 0.55, 1.3, 0.034 * i); }
    // the eyes: a bright metallic glint
    else if (kind === 'kiran') { tone(2100, 3000, 0.4, 0.09); tone(4200, 5600, 0.28, 0.045, 0.02); }
    // (5の7 追記) the first visit: one big rip (longer, tearing), and the huge eye's glint, low and short (ぎらん), not a sparkle
    else if (kind === 'rip2') { tone(90, 38, 0.45, 0.5); for (let i = 0; i < 4; i++) noiseHit('bandpass', 1300 + 260 * i, 4200, 0.22, 0.5, 1.2, 0.03 * i); }
    else if (kind === 'giran') { tone(900, 1400, 0.25, 0.07); tone(180, 120, 0.5, 0.25); }
  }
  function audioFrame(drawing, v, p) {
    if (!A.ctx) return;
    const n = A.ctx.currentTime, vn01 = clamp(v / T.vmax);
    const g = A.on && drawing ? 0.08 * p + 0.5 * vn01 * (0.4 + 0.6 * p) : 0;
    A.sg.gain.setTargetAtTime(g, n, 0.025);
    A.sf.frequency.setTargetAtTime(700 + 2600 * vn01, n, 0.03);
    A.an.getFloatTimeDomainData(A._b);
    let m = 0; for (let i = 0; i < A._b.length; i++) m = Math.max(m, Math.abs(A._b[i]));
    A.peak = m > 0 ? 20 * Math.log10(m) : -120; A.peakMax = Math.max(A.peakMax, A.peak);
  }
  // corner button (not inside the canvas, so pressing it never skips)
  const sndBtn = document.createElement('button');
  sndBtn.type = 'button'; sndBtn.className = 'sho-snd'; sndBtn.setAttribute('aria-pressed', 'false');
  sndBtn.innerHTML = '<span class="ic" aria-hidden="true">音</span><span class="lb">音を出す</span>';
  document.body.appendChild(sndBtn);
  sndBtn.addEventListener('click', (e) => {
    if (A.on) { audioOff(); sndBtn.setAttribute('aria-pressed', 'false'); sndBtn.querySelector('.lb').textContent = '音を出す'; }
    else if (audioOn()) { sndBtn.setAttribute('aria-pressed', 'true'); sndBtn.querySelector('.lb').textContent = '音を消す'; }
    // a mouse or touch press gives the focus back, so Enter / Space keep meaning "go on" (condition 20)
    if (e.detail > 0) sndBtn.blur();
  });

  // ---------------------------------------------------------------- brush: one stroke = one filled shape
  // Triangles are all wound the same way and filled in one path, so overlaps join without seams (nonzero rule).
  function tri(c, ax, ay, bx, by, qx, qy) {
    c.moveTo(ax, ay);
    if ((bx - ax) * (qy - ay) - (by - ay) * (qx - ax) >= 0) { c.lineTo(bx, by); c.lineTo(qx, qy); } else { c.lineTo(qx, qy); c.lineTo(bx, by); }
    c.closePath();
  }
  function quad(c, a, b) {      // a, b: [lx, ly, rx, ry]
    tri(c, a[0], a[1], b[0], b[1], b[2], b[3]);
    tri(c, a[0], a[1], b[2], b[3], a[2], a[3]);
  }
  // a thin band as one polygon (left edge out, right edge back); the run is emptied
  function ribbon(c, run) {
    if (run.length > 1) {
      c.moveTo(run[0][0], run[0][1]);
      for (let i = 1; i < run.length; i++) c.lineTo(run[i][0], run[i][1]);
      for (let i = run.length - 1; i >= 0; i--) c.lineTo(run[i][2], run[i][3]);
      c.closePath();
    }
    run.length = 0;
  }
  // a press is a lumpy pad, not a circle: an ellipse whose rim is pushed in and out by a few low lobes (stable per spot)
  const blob = (c, x, y, rx, ry, rot) => {
    if (rx <= 0.05) return;
    ry = Math.max(0.05, ry);
    const sd = Math.round(x * 7.3 + y * 13.1), K = 22, cr = Math.cos(rot), sr = Math.sin(rot);
    const a1 = 0.07 + 0.08 * hash(sd, 21), a2 = 0.05 * hash(sd, 22), p1 = hash(sd, 23) * 6.283, p2 = hash(sd, 24) * 6.283;
    for (let k = 0; k <= K; k++) {
      const th = k / K * 6.283;
      const m = 1 + a1 * Math.sin(th * 2 + p1) + a2 * Math.sin(th * 3 + p2) + 0.03 * (hash(sd + k % K, 25) - 0.5);
      const ex = Math.cos(th) * rx * m, ey = Math.sin(th) * ry * m;
      const px = x + ex * cr - ey * sr, py = y + ex * sr + ey * cr;
      k ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.closePath();
  };
  const edgeN = (s, side) => 1 + 0.09 * (vn(s.s * 0.07, 40 + side + s.si * 7) - 0.5) + 0.05 * (vn(s.s * 0.3, 60 + side + s.si * 7) - 0.5);
  const LANES = small ? 12 : 18;
  const laneU = [];
  for (let k = 0; k < LANES; k++) laneU.push(-1 + (k + 0.5) * 2 / LANES + (hash(k, 5) - 0.5) * 0.6 / LANES);
  const drawnBox = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };

  // draw stroke G from its start up to sample index `upto` (exclusive) into context c
  function paintStroke(c, G, upto) {
    const end = Math.min(upto, G.i1);
    if (end <= G.i0) return;
    const bb = px(1);
    // caps: the end of a body segment rounds off along an uneven half-ellipse (the brush tip leaves at a slight tilt)
    const cap = (s, dir, out, k) => {
      const pts = [], L = s.hw * k, bias = 0.18 * (hash(s.si, 9) - 0.5) * 2;
      for (let j = 0; j <= 6; j++) {
        const u = j / 6, w = Math.sqrt(Math.max(0, 1 - u * u)) * (s.hw + out), d = u * (L + out) * dir;
        const cx = s.x + s.tx * d + s.nx * bias * s.hw * u, cy = s.y + s.ty * d + s.ny * bias * s.hw * u;
        pts.push([cx + s.nx * w, cy + s.ny * w, cx - s.nx * w, cy - s.ny * w]);
      }
      for (let j = 0; j < 6; j++) quad(c, pts[j], pts[j + 1]);
    };
    // the body as one outline: left edge out, right edge back. Points that would run backwards (the inner side of a tight
    // turn) are dropped so the outline never folds over itself; it is wound the same way as the blobs (nonzero union).
    const outline = (outFn, wl0, minHw) => {
      const Lp = [], Rp = [];
      let first = null, lastB = null;
      for (let j = G.i0; j < end; j++) {
        const s = S[j];
        if (s.kind !== 'b') continue;
        if (s.hw < minHw) { if (Lp.length) break; continue; }
        const out = outFn(s, j), wl = s.hw * (wl0 ? edgeN(s, 0) : 1) + out, wr = s.hw * (wl0 ? edgeN(s, 1) : 1) + out;
        const l = [s.x + s.nx * wl, s.y + s.ny * wl], r = [s.x - s.nx * wr, s.y - s.ny * wr];
        const pl = Lp[Lp.length - 1], pr = Rp[Rp.length - 1];
        if (!pl || (l[0] - pl[0]) * s.tx + (l[1] - pl[1]) * s.ty > 0) Lp.push(l);
        if (!pr || (r[0] - pr[0]) * s.tx + (r[1] - pr[1]) * s.ty > 0) Rp.push(r);
        if (!first) first = s;
        lastB = s;
      }
      if (Lp.length > 1 && Rp.length > 1) {
        const P = Lp.concat(Rp.reverse());
        let A = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; }
        if (A < 0) P.reverse();
        c.moveTo(P[0][0], P[0][1]);
        for (let i = 1; i < P.length; i++) c.lineTo(P[i][0], P[i][1]);
        c.closePath();
      }
      return [first, lastB];
    };
    const blobs = (outFn) => {
      for (let j = G.i0; j < end; j++) {
        const s = S[j];
        if (s.kind === 'h') { const o = outFn(s, j); blob(c, s.x, s.y, s.hw * 0.98 + o, s.hw * 0.8 + o, Math.atan2(s.ty, s.tx) + Math.PI / 4); }
        else if (s.kind === 'c') { const o = outFn(s, j); blob(c, s.x + s.tx * s.hw * 0.12, s.y + s.ty * s.hw * 0.12, s.hw * 1.04 + o, s.hw * 0.9 + o, Math.atan2(s.ty, s.tx) + 0.5); }
      }
    };
    // にじみ: a faint band just outside the edge, drawn as one shape so it never doubles up. Its width follows how long
    // the brush lingered (bl grows where it was slow; squared so a pause clearly spreads further) and the paper's
    // fibres (short uneven runs where the ink creeps out), not one even grey rim (reviewer 2026-12-09 #6).
    // (reviewer 2026-12-10 #4) feathered: four nested shells of very low alpha, so the bleed fades out with no hard
    // outer rim, and it is ~0 along fast runs (s.bl above)
    const bleedOut = (s, j) => {
      const b = s.bl || 0, d = b / 4.6, fib = vn(s.s * 0.45, 95 + s.si);
      return b * bb * d * (0.45 + 0.7 * vn(s.s * 0.05 + j * 0.001, 90 + s.si) + 0.9 * fib * fib * fib);
    };
    c.fillStyle = `rgba(${INK},0.06)`;
    for (const k of [1, 0.68, 0.42, 0.2]) {
      const bo = (s, j) => bleedOut(s, j) * k;
      c.beginPath();
      blobs(bo);
      const [f0, l0] = outline(bo, false, 0.6);
      if (f0 && G.pl.entry !== 'zoho') cap(f0, -1, bo(f0, 0), 0.7);
      if (l0 && G.pl.end !== 'harai') cap(l0, 1, bo(l0, 0), l0.f > 0.99 ? 0.75 : 0.35);
      c.fill();
    }
    // body
    c.fillStyle = `rgb(${INK})`;
    c.beginPath();
    blobs(() => 0);
    {
      const [f0, l0] = outline(() => 0, true, 0);
      if (f0 && G.pl.entry !== 'zoho') cap(f0, -1, 0, 0.7);
      if (l0 && !(G.pl.end === 'harai' && l0.f > 0.97)) cap(l0, 1, 0, l0.f > 0.99 ? 0.75 : 0.35);
    }
    c.fill();
    // かすれ: streaks cut out along the travel; each lane opens and closes smoothly, so streaks start and end in points
    c.globalCompositeOperation = 'destination-out';
    for (const [lvl, alpha, thr] of [[0, 0.6, 0], [1, 0.55, 0.14]]) {
      c.fillStyle = `rgba(0,0,0,${alpha})`;
      c.beginPath();
      for (let k = 0; k < LANES; k++) {
        const u0 = laneU[k], seed = 700 + k * 13 + G.si * 101 + lvl * 3;
        const run = [];
        for (let j = G.ib; j < Math.min(end, G.ie); j++) {
          const s = S[j];
          const nz = vn(s.s * 0.011, seed) * 0.8 + vn(s.s * 0.034, seed + 1) * 0.2;
          let e = (nz - (1 - s.dry - 0.32 * u0 * u0 + thr)) / 0.16;
          if (G.pl.end === 'harai') e *= 1 - sm((s.f - 0.9) / 0.06);     // the very tip stays one solid point
          e = clamp(e);
          if (e <= 0.01) { ribbon(c, run); continue; }
          const half = s.hw / LANES * 1.25 * sm(e), cx = s.x + s.nx * u0 * s.hw, cy = s.y + s.ny * u0 * s.hw;
          run.push([cx + s.nx * half, cy + s.ny * half, cx - s.nx * half, cy - s.ny * half]);
        }
        ribbon(c, run);
      }
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    // はらい: a few hairs part from the tip and thin out before it, so the stroke still ends in one point
    if (G.pl.end === 'harai') {
      c.fillStyle = `rgba(${INK},0.8)`;
      c.beginPath();
      const nH = G.pl.big ? 4 : 3;
      for (let h = 0; h < nH; h++) {
        const side = h % 2 ? 1 : -1, f0 = 0.8 + 0.06 * hash(h, G.si), f1 = 0.9 + 0.07 * hash(h + 9, G.si), off = 0.55 + 0.35 * hash(h + 3, G.si);
        const run = [];
        for (let j = G.ib; j < Math.min(end, G.ie); j++) {
          const s = S[j]; if (s.f < f0 || s.f > f1) continue;
          const u = (s.f - f0) / (f1 - f0);
          const d = s.hw * off * side + side * px(1.5) * u * u * 4;
          const half = px(0.75) * (1 - u) + 0.02;
          const cx = s.x + s.nx * d, cy = s.y + s.ny * d;
          run.push([cx + s.nx * half, cy + s.ny * half, cx - s.nx * half, cy - s.ny * half]);
        }
        ribbon(c, run);
      }
      c.fill();
    }
  }
  const sb = (G) => {   // stroke bounds in glyph units, for clearing the scratch layer
    const b = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    for (let j = G.i0; j < G.i1; j++) grow(b, S[j].x, S[j].y, S[j].hw * 1.3 + px(10));
    return b;
  };
  for (const G of ST) G.bb = sb(G);

  // ---------------------------------------------------------------- splatter
  // On every hit: 1-3 large blots with smooth uneven edges, about 10 drops that fly as teardrops stretched by speed and
  // land as one-path teardrops, and mist thrown in clusters (never lone specks). All within ±35° of the stroke.
  const drops = [];
  const landed = [];                                  // kept for the lift-off (each big drop becomes a particle)
  const stat = { hits: 0, blots: 0, drops: 0, mist: 0, clusters: 0, spikes: 0, farthest: 0, late: 0 };
  const CONE = 35 * Math.PI / 180;
  const BOXG = { x0: 85, y0: 55, x1: 935, y1: 940 };
  function blotPath(c, x, y, r, a, st, seed) {
    // smooth closed curve through 12 points on a wobbly radius (low harmonics only: no corners)
    const K = 12, pts = [];
    const ph = [hash(seed, 1), hash(seed, 2), hash(seed, 3), hash(seed, 4)].map((q) => q * Math.PI * 2);
    for (let k = 0; k < K; k++) {
      const th = k / K * Math.PI * 2;
      const rr = r * (1 + 0.16 * Math.cos(2 * th + ph[0]) + 0.1 * Math.cos(3 * th + ph[1]) + 0.07 * Math.cos(5 * th + ph[2]) + 0.05 * Math.cos(7 * th + ph[3]));
      const lx = Math.cos(th) * rr * st, ly = Math.sin(th) * rr;
      pts.push([x + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a)]);
    }
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    let m = mid(pts[K - 1], pts[0]);
    c.moveTo(m[0], m[1]);
    for (let k = 0; k < K; k++) { const q = pts[k], m2 = mid(q, pts[(k + 1) % K]); c.quadraticCurveTo(q[0], q[1], m2[0], m2[1]); }
    c.closePath();
  }
  function tearPath(c, x, y, r, L, a) {
    // one closed path: round head at (x, y), tail of length L pointing along angle a
    const ca = Math.cos(a), sa = Math.sin(a);
    const P = (u, v) => [x + u * ca - v * sa, y + u * sa + v * ca];
    const k = 0.5523;
    let p = P(L, 0); c.moveTo(p[0], p[1]);
    const cb = (a1, a2, b1, b2, e1, e2) => { const A1 = P(a1, a2), B1 = P(b1, b2), E1 = P(e1, e2); c.bezierCurveTo(A1[0], A1[1], B1[0], B1[1], E1[0], E1[1]); };
    cb(L * 0.5, -r * 0.18, r * 0.7, -r, 0, -r);
    cb(-r * k, -r, -r, -r * k, -r, 0);
    cb(-r, r * k, -r * k, r, 0, r);
    cb(r * 0.7, r, L * 0.5, r * 0.18, L, 0);
    c.closePath();
  }
  // how far a drop may go along angle a before it would leave the screen (16 px inset), in glyph units
  function reach(x, y, a) {
    const ix0 = VR.x0 + px(MARGIN), iy0 = VR.y0 + px(MARGIN), ix1 = VR.x1 - px(MARGIN), iy1 = VR.y1 - px(MARGIN);
    const ca = Math.cos(a), sa = Math.sin(a); let d = 1e9;
    if (ca > 1e-6) d = Math.min(d, (ix1 - x) / ca); if (ca < -1e-6) d = Math.min(d, (ix0 - x) / ca);
    if (sa > 1e-6) d = Math.min(d, (iy1 - y) / sa); if (sa < -1e-6) d = Math.min(d, (iy0 - y) / sa);
    return Math.max(0, d);
  }
  const DRAG = 7;
  function launch(x, y, a, dist, r, kind, cl) {
    // a drop that would pass the 16 px inset lands somewhere short of it (not on it), so clipped drops never line up
    // along the screen edge (a mist cluster is shortened as a whole in splash, so it keeps its shape)
    const lim = reach(x, y, a) * 0.96;
    if (dist > lim) dist = cl ? lim : lim * (0.45 + 0.5 * rand());
    const v0 = dist * DRAG + 60;                       // with drag k the drop coasts v0 / k
    const d = { x, y, x0: x, y0: y, vx: Math.cos(a) * v0, vy: Math.sin(a) * v0, r, kind, cl, sp0: v0, age: 0, seed: (rand() * 1e6) | 0 };
    drops.push(d);
    if (kind === 'mist') stat.mist++; else stat.drops++;
    return d;
  }
  function splash(e, real) {
    stat.hits++;
    const big = !!e.big, Wd = e.W, a0 = Math.atan2(e.dy, e.dx);
    const cx = clamp(e.x, BOXG.x0, BOXG.x1), cy = clamp(e.y, BOXG.y0, BOXG.y1);
    const ang = () => a0 + (rand() * 2 - 1) * CONE * (rand() < 0.6 ? 0.6 : 1);
    const scale = e.kind === 'touch' ? 0.55 : e.kind === 'tome' ? 0.75 : 1;
    // blots: land at once, just ahead of the hit
    const nb = big ? 3 : e.kind === 'touch' ? 1 : 1 + (rand() < 0.5 ? 1 : 0);
    sctx.fillStyle = `rgb(${INK})`;
    sctx.beginPath();
    const mine = [];
    for (let k = 0; k < nb; k++) {
      // (kenshou 2026-12-10) blots of one hit keep apart (fused blots read as lumpy stacks): retry, else skip
      let a, d, r, bx, by, ok = false;
      for (let t = 0; t < 8 && !ok; t++) {
        a = ang(); d = Wd * (0.32 + 0.5 * rand()) * scale; r = Wd * (0.07 + 0.08 * rand()) * scale * (big ? 1.25 : 1);
        bx = cx + Math.cos(a) * d; by = cy + Math.sin(a) * d;
        // (kenshou 2026-12-10 r4) blots stay inside the splash canvas with the screen inset: a blot at its edge was cut straight
        const e = r * 2.2 + px(MARGIN);
        ok = bx - e > VR.x0 && bx + e < VR.x1 && by - e > VR.y0 && by + e < VR.y1
          && mine.every((m) => Math.hypot(bx - m.x, by - m.y) > (r + m.r) * 1.15 * 1.1);
      }
      if (!ok) continue;
      mine.push({ x: bx, y: by, r: r * 1.15 });
      const st = 1.15 + 0.3 * rand(), sd = (rand() * 1e6) | 0, ba = a, br = r;
      blotPath(sctx, bx, by, br, ba, st, sd);
      landed.push({ x: bx, y: by, r: r * 1.15, shape: (c) => blotPath(c, bx, by, br, ba, st, sd) });
      grow(drawnBox, bx, by, r * 1.5);
      stat.blots++;
    }
    sctx.fill();
    // drops: about 10, a few long ones reach far on the big hits; at most 2 of them land as spikes (<= 20 %)
    const nd = (e.kind === 'touch' ? 6 : 9) + Math.floor(rand() * 3) + (big ? 2 : 0);
    let spikes = 0;
    // (kenshou 2026-12-10, 17) drops of one hit must not cross head-on-tail in flight. Cause: they were born without
    // looking at each other, and the start offset had nothing to do with the flight length (far ones overtook).
    // Now: angles are split evenly over the cone (then jittered inside their slot), the start offset grows with the
    // flight length (no overtaking), and each new drop's whole flight is checked against the ones already thrown.
    const flight = [];
    const slots = []; for (let k = 0; k < nd; k++) slots.push(k);
    for (let k = nd - 1; k > 0; k--) { const j = Math.floor(rand() * (k + 1)); const t = slots[k]; slots[k] = slots[j]; slots[j] = t; }
    for (let k = 0; k < nd; k++) {
      const far = big && rand() < 0.35;
      const r0 = px(2.6 + 3.6 * Math.pow(rand(), 1.6)) * (big ? 1.15 : 1);
      const kind = spikes < Math.floor(nd * 0.2) && rand() < 0.25 ? 'spike' : 'drop';
      const r = kind === 'spike' ? r0 * 0.8 : r0;
      // (reviewer 2026-12-10 #5) no row of parallel tadpoles: most drops fly as uneven lumps or stretched smears, and every
      // tail leans its own way (>= 25 deg off the flight line for teardrops)
      const hs = rand(), shape = kind === 'spike' ? 'tear' : hs < 0.3 ? 'tear' : hs < 0.72 ? 'smear' : 'lump';
      const sg = rand() < 0.5 ? -1 : 1;
      const wob = shape === 'tear' ? sg * (25 + 15 * rand()) * Math.PI / 180 : shape === 'smear' ? sg * (8 + 30 * rand()) * Math.PI / 180 : 0;
      let ok = null;
      for (let t = 0; t < 10 && !ok; t++) {
        const s = 2 * (slots[k] + 0.15 + 0.7 * rand()) / nd - 1;        // -1..1, evenly spread, a little denser at the centre
        const a = a0 + CONE * (0.65 * s + 0.35 * s * s * s);
        const q = Math.pow(rand(), 1.3);
        let dist = Wd * (0.6 + 2.2 * q) * scale * (far ? 4 : 1);
        // the start offset still grows with the flight, but with its own jitter so the heads never sit on one line
        const off = Wd * (0.5 + 0.35 * clamp(dist / (Wd * scale * 2.8)) + 0.18 * rand()) * scale;
        const side = (rand() - 0.5) * Wd * 0.1;                          // sideways only: along the ray it would undo the order
        const x = cx + Math.cos(a) * off - Math.sin(a) * side, y = cy + Math.sin(a) * off + Math.cos(a) * side;
        const lim = reach(x, y, a) * 0.96;
        if (dist > lim) dist = lim * (0.45 + 0.5 * rand());
        const f = { x, y, a, v0: dist * DRAG + 60, r, shape, wob };
        if (flight.every((g) => apart(f, g))) ok = f;
      }
      if (!ok) continue;                                                  // no room left in the fan: one drop fewer
      flight.push(ok);
      if (kind === 'spike') { spikes++; stat.spikes++; }
      const dd = launch(ok.x, ok.y, ok.a, (ok.v0 - 60) / DRAG, r, kind);
      dd.shape = shape; dd.wob = wob;
    }
    // mist: clusters of fine dots that fly together and land together
    // (kenshou 2026-12-10, 17) dots packed in a tight cluster fused into a spiky lump: the cluster now grows with its dot
    // count, dots keep a small gap at birth, each flies a touch differently, and mist flies round (no tail)
    const nc = (big ? 5 : e.kind === 'touch' ? 1 : 3);
    for (let k = 0; k < nc; k++) {
      const a = ang(); let dist = Wd * (0.8 + 2.4 * rand()) * scale * (big ? 1.6 : 1), m = 9 + Math.floor(rand() * 8);
      const spread = px(2.4 * Math.sqrt(m) * (0.9 + 0.4 * rand()));
      const cl = { id: stat.clusters++ };
      const climit = Math.max(0, reach(cx, cy, a) * 0.96 - spread * 2) / 1.08;
      if (dist > climit) dist = climit * (0.45 + 0.45 * rand());
      const dots = [];
      for (let j = 0; j < m; j++) {
        const r = px(0.65 + 1.0 * rand());
        let p = null;
        for (let t = 0; t < 8 && !p; t++) {
          const g = Math.sqrt(-2 * Math.log(1 - rand() * 0.999)) * spread * 0.5, ga = rand() * Math.PI * 2;
          const x = cx + Math.cos(ga) * g, y = cy + Math.sin(ga) * g;
          if (dots.every((o) => Math.hypot(x - o.x, y - o.y) > r + o.r + px(1.5))) p = { x, y, r };
        }
        if (!p) continue;
        dots.push(p);
        // (kenshou 2026-12-10 r4) the per-dot jitter is sized to the cluster, not to the flight: a % of a long flight scattered
        // the dots into lone specks
        launch(p.x, p.y, a + (rand() - 0.5) * Math.min(0.06, spread / Math.max(1, dist)), dist + (rand() - 0.5) * spread * 1.2, r, 'mist', cl);
      }
    }
  }
  // true when two drops of one hit stay clear of each other (head and tail, as drawFlying draws them) over their flight
  const FLY_T = [0, 0.017, 0.033, 0.05, 0.07, 0.09, 0.12, 0.16, 0.22, 0.3];
  function apart(f, g) {
    for (const t of FLY_T) {
      const A = flyAt(f, t), B = flyAt(g, t);
      if (segDist(A, B) < f.r + g.r + px(1)) return false;
    }
    return true;
  }
  function flyAt(f, t) {
    // position, speed and tail end at time t (same drag, landing and tail rules as flyDrops / drawFlying)
    const ca = Math.cos(f.a), sa = Math.sin(f.a);
    const tl = Math.min(t, Math.log(f.v0 / 70) / DRAG, 0.7);              // stops where flyDrops lands it
    const s = f.v0 * (1 - Math.exp(-DRAG * tl)) / DRAG, sp = t > tl ? 0 : f.v0 * Math.exp(-DRAG * t);
    const L = tailLen(f.shape, f.r, sp, t), at = f.a + (f.wob || 0);
    const x = f.x + ca * s, y = f.y + sa * s;
    return [x, y, x - Math.cos(at) * L, y - Math.sin(at) * L];
  }
  // how far behind the head the drop's body reaches (centre of its back end), per shape; drawFlying draws exactly this
  function tailLen(shape, r, sp, age) {
    const g = Math.min(1, age / 0.07);                                    // born round, then stretches
    if (shape === 'lump') return 0;
    if (shape === 'smear') return 2 * r * Math.min(1.4, sp * 0.0012) * g;
    return r * (1 + Math.min(6, sp * 0.0035) * g);                        // teardrop: distance to the tail tip
  }
  function segDist(A, B) {
    // shortest distance between segments A and B ([x0, y0, x1, y1])
    const ps = (px0, py0, s) => {
      const dx = s[2] - s[0], dy = s[3] - s[1], l2 = dx * dx + dy * dy;
      const u = l2 ? clamp(((px0 - s[0]) * dx + (py0 - s[1]) * dy) / l2) : 0;
      return Math.hypot(px0 - s[0] - u * dx, py0 - s[1] - u * dy);
    };
    const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const p1 = [A[0], A[1]], p2 = [A[2], A[3]], q1 = [B[0], B[1]], q2 = [B[2], B[3]];
    if (cr(p1, p2, q1) * cr(p1, p2, q2) < 0 && cr(q1, q2, p1) * cr(q1, q2, p2) < 0) return 0;
    return Math.min(ps(p1[0], p1[1], B), ps(p2[0], p2[1], B), ps(q1[0], q1[1], A), ps(q2[0], q2[1], A));
  }
  function flyDrops(dt) {
    const k = Math.exp(-dt * DRAG);
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += dt;
      d.x += d.vx * (1 - k) / DRAG; d.y += d.vy * (1 - k) / DRAG;  // exact under drag
      d.vx *= k; d.vy *= k;
      if (Math.hypot(d.vx, d.vy) < 70 || d.age > 0.7) { landDrop(d); drops.splice(i, 1); }
    }
  }
  function drawFlying(c) {
    if (!drops.length) return;
    c.fillStyle = `rgb(${INK})`;
    c.beginPath();
    for (const d of drops) {
      const sp = Math.hypot(d.vx, d.vy), a = Math.atan2(-d.vy, -d.vx) + (d.wob || 0);   // tail streams behind, leaning its own way
      // the tail grows over the first ~70 ms (a drop is born round, then stretches), so a fresh burst is not a fringe of spikes
      if (d.kind === 'mist') { c.moveTo(d.x + d.r, d.y); c.arc(d.x, d.y, d.r, 0, Math.PI * 2); continue; }   // mist flies round (kenshou 2026-12-10)
      const L = tailLen(d.shape, d.r, sp, d.age);
      if (d.shape === 'lump') blotPath(c, d.x, d.y, d.r * 0.95, a, 1.12, d.seed);
      else if (d.shape === 'smear') { const st = 1 + L / (2 * d.r); blotPath(c, d.x + Math.cos(a) * L * 0.5, d.y + Math.sin(a) * L * 0.5, d.r, a, st, d.seed); }
      else tearPath(c, d.x, d.y, d.r, L, a);
    }
    c.fill();
  }
  function landDrop(d) {
    stat.farthest = Math.max(stat.farthest, Math.hypot(d.x - d.x0, d.y - d.y0));
    const a = Math.atan2(d.vy, d.vx) || Math.atan2(d.y - d.y0, d.x - d.x0), fast = clamp(d.sp0 / 2600);
    // the path is kept with the landed drop, so the lift-off can take the whole drop off the paper exactly (F1 below)
    const shape = (sctx) => {
    if (d.kind === 'mist') sctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
    else if (d.kind === 'spike') tearPath(sctx, d.x, d.y, d.r, d.r * (3 + 1.5 * fast), a + (hash(d.seed, 2) - 0.5) * 0.2);
    else {
      // each drop lands its own way (reviewer 2026-12-09 #5): about half as tail-less lumpy dots, the rest as teardrops
      // of uneven head size and tail, and many leave a small satellite dot just past or short of them
      // (reviewer 2026-12-10 #5) it lands as the shape it flew as, leaning its own way: smears stay stretched lumps
      const ad = a - (d.wob || 0) * 0.8 + (hash(d.seed, 2) - 0.5) * 0.5;
      if (d.shape === 'smear') blotPath(sctx, d.x, d.y, d.r * (0.75 + 0.35 * hash(d.seed, 4)), ad, 1.35 + 0.6 * hash(d.seed, 5) + 0.4 * fast, d.seed);
      else if (d.shape === 'lump') blotPath(sctx, d.x, d.y, d.r * (0.7 + 0.5 * hash(d.seed, 4)), ad, 1 + 0.4 * hash(d.seed, 5), d.seed);
      else tearPath(sctx, d.x, d.y, d.r * (0.75 + 0.45 * hash(d.seed, 4)), d.r * (1.05 + 0.9 * fast + 1.2 * hash(d.seed, 1) * hash(d.seed, 5)), ad);
      const ns = hash(d.seed, 6) < 0.3 ? 0 : hash(d.seed, 6) < 0.75 ? 1 : 2;
      for (let j = 0; j < ns; j++) {
        const sa = ad + (hash(d.seed, 7 + j) - 0.5) * 0.9, sdist = d.r * (1.6 + 0.9 * hash(d.seed, 9 + j)) * (hash(d.seed, 11 + j) < 0.7 ? 1 : -0.7);
        const sx = d.x + Math.cos(sa) * sdist, sy = d.y + Math.sin(sa) * sdist, sr = d.r * (0.18 + 0.25 * hash(d.seed, 13 + j));
        sctx.moveTo(sx + sr, sy); sctx.arc(sx, sy, sr, 0, Math.PI * 2);
      }
    }
    };
    sctx.fillStyle = `rgb(${INK})`;
    sctx.beginPath(); shape(sctx); sctx.fill();
    if (d.kind !== 'mist') landed.push({ x: d.x, y: d.y, r: d.r, shape });
  }

  // ---------------------------------------------------------------- impact: hit-stop, slow-mo, shake, zoom kick
  let sim = 0;                     // opening clock (s); everything above is timed on it
  let holdUntil = -1, slowUntil = -1, slowRate = 1;
  let shake = 0, shakeT = -1, kick = 0, kickT = -1;
  const shakeK = clamp(W / 1100, 0.35, 1);
  function punch(sh, kz, real) { sh *= shakeK; kz *= shakeK; shake = Math.max(sh, shake * Math.exp(-(real - shakeT) * 14)); shakeT = real; kick = kz; kickT = real; }
  let fast = false;
  function fireEvent(e, real) {
    splash(e, real);
    if (e.kind === 'press') {
      if (e.big && !fast) holdUntil = real + 0.12;
      punch(e.big ? 16 : 7, e.big ? 0.12 : 0.05, real);
      sfx('press', e.big);
    } else if (e.kind === 'tome') { punch(3, 0.02, real); sfx('tome'); }
    else if (e.kind === 'touch') sfx('touch');
    else if (e.kind === 'flick') {
      if (e.big && !fast) { slowUntil = real + 0.4; slowRate = 0.3; }
      punch(e.big ? 11 : 4, e.big ? 0.08 : 0.03, real);
      sfx('flick', e.big);
    }
  }

  // seal 泰雅 (same as the gate), lower left, on its own layer
  // (w87i, owner 2026-12-13 "泰雅のはんこもっとかっこよく…読めなくてもいいくらいのかっこいいやつ") a carved seal, not a
  // typed one: 泰 and 雅 cut as seal-script lines (even width, square turns, filling the face), white on vermilion; the
  // face's edge chipped, the cinnabar uneven (pressed harder in places, starved in others), a few strokes run into the rim
  // (w87i2, owner 2026-12-13 "はんこ正方形のかっこいいやつあるやん国のハンコみたいなあんな感じ") a square state seal
  // after 御璽/国璽: red lines on the paper (朱文) inside a heavy rim, 泰 on the right and 雅 on the left, cut in 九畳篆,
  // the official seal script whose strokes fold back and forth until they fill the face (legibility is not the point)
  // glyph parts are in one character's box (0..1 each way); {f:[x0,x1,y,n]} is a stroke folded n times downward
  const SEAL_GLYPH = [
    // 泰
    [{ f: [0.06, 0.94, 0.03, 3] }, [[0.5, 0.18], [0.5, 0.31]], { f: [0.04, 0.96, 0.31, 2] },
     [[0.06, 0.44], [0.06, 0.56], [0.36, 0.56], [0.36, 0.48]], [[0.94, 0.44], [0.94, 0.56], [0.64, 0.56], [0.64, 0.48]],
     [[0.5, 0.42], [0.5, 0.97], [0.36, 0.97], [0.36, 0.9]],
     [[0.04, 0.66], [0.36, 0.66], [0.36, 0.78], [0.04, 0.78], [0.04, 0.97], [0.22, 0.97]],
     [[0.96, 0.66], [0.64, 0.66], [0.64, 0.78], [0.96, 0.78], [0.96, 0.97], [0.66, 0.97]]],
    // 雅
    [{ f: [0.03, 0.42, 0.03, 2] }, [[0.3, 0.17], [0.3, 0.97], [0.16, 0.97], [0.16, 0.89]],
     [[0.04, 0.23], [0.04, 0.42], [0.42, 0.42]], [[0.04, 0.56], [0.18, 0.56], [0.18, 0.82], [0.04, 0.82]],
     [[0.62, 0.03], [0.54, 0.03], [0.54, 0.97]], [[0.78, 0.03], [0.78, 0.12], [0.97, 0.12]],
     { f: [0.62, 0.97, 0.24, 2] }, { f: [0.62, 0.97, 0.46, 2] }, { f: [0.62, 0.97, 0.68, 2] }, [[0.62, 0.92], [0.97, 0.92]],
     [[0.8, 0.24], [0.8, 0.86]]]
  ];
  function stampSeal() { paintSeal(); grow(drawnBox, SEAL.x, SEAL.y, 0); grow(drawnBox, SEAL.x + SEAL.w, SEAL.y + SEAL.h, 0); }
  function paintSeal() {
    const t2 = sealCv.getContext('2d'), K = 3, Wc = sealCv.width, Hc = sealCv.height, sr = rng(9150);
    t2.setTransform(1, 0, 0, 1, 0, 0); t2.clearRect(0, 0, Wc, Hc);
    t2.save(); t2.translate(Wc / 2, Hc / 2); t2.rotate(-0.018); t2.translate(-Wc / 2, -Hc / 2);
    t2.strokeStyle = t2.fillStyle = 'rgb(176,36,28)'; t2.lineJoin = 'miter'; t2.lineCap = 'square';
    // the rim: a heavy square whose sides waver a little, the corners barely softened
    const pad = 1.5 * K, rw = 7 * K, edge = [];
    const side = (x0, y0, x1, y1, n) => { for (let i = 0; i < n; i++) { const u = i / n, j = (sr() - 0.5) * 1.1 * K; edge.push([x0 + (x1 - x0) * u + (y1 - y0 ? j : 0), y0 + (y1 - y0) * u + (x1 - x0 ? j : 0)]); } };
    const o = pad + rw / 2;
    side(o, o, Wc - o, o, 16); side(Wc - o, o, Wc - o, Hc - o, 16); side(Wc - o, Hc - o, o, Hc - o, 16); side(o, Hc - o, o, o, 16);
    t2.lineWidth = rw; t2.beginPath(); edge.forEach((q, i) => (i ? t2.lineTo(q[0], q[1]) : t2.moveTo(q[0], q[1]))); t2.closePath(); t2.stroke();
    // the script: even lines, square turns, a knife's small waver; two tall cells, 泰 on the right
    const m = pad + rw + 3.4 * K, gap = 4 * K, cw = (Wc - 2 * m - gap) / 2, ch = Hc - 2 * m, lw = 3.9 * K, fg = 0.075;
    t2.lineWidth = lw;
    SEAL_GLYPH.forEach((G, ci) => {
      const ox = ci === 0 ? m + cw + gap : m, P = (x, y) => [ox + x * cw + (sr() - 0.5) * 0.5 * K, m + y * ch + (sr() - 0.5) * 0.5 * K];
      for (const L of G) {
        let pts = L;
        if (L.f) {     // fold: across, down, back, down, across...
          const [x0, x1, y, n] = L.f; pts = [];
          for (let r = 0; r < n; r++) { const yy = y + r * fg, a0 = r % 2 ? x1 : x0, a1 = r % 2 ? x0 : x1; pts.push([a0, yy], [a1, yy]); }
        }
        t2.beginPath(); pts.forEach((q, i) => { const [x, y] = P(q[0], q[1]); i ? t2.lineTo(x, y) : t2.moveTo(x, y); }); t2.stroke();
      }
    });
    t2.restore();
    // the cinnabar: uneven pressure (a soft blotchy field), chips off the rim, starved specks inside
    const im = t2.getImageData(0, 0, Wc, Hc), d = im.data;
    for (let y = 0; y < Hc; y++) for (let x = 0; x < Wc; x++) {
      const i = (y * Wc + x) * 4; if (!d[i + 3]) continue;
      const blot = vn2(x / 26, y / 26, 9151) * 0.65 + vn2(x / 7, y / 7, 9152) * 0.35, fine = vn2(x / 2.2, y / 2.2, 9153);
      const rim = Math.min(x, y, Wc - 1 - x, Hc - 1 - y) / K;
      let a = 0.7 + 0.32 * blot;
      if (fine > 0.9 - 0.12 * Math.max(0, 1 - rim / 6) * blot) a = 0;
      if (rim < 2.5 && vn2(x / 6, y / 6, 9154) > 0.7) a = 0;
      d[i + 3] = Math.round(d[i + 3] * clamp(a));
    }
    t2.putImageData(im, 0, 0);
  }
  // (w87j11, owner 2026-12-13 "左上の泰のハンコださい…ハンコとかオープニングのやつにしてや") the room's header carries the
  // same carved seal the opening stamps (painted once here, the same seed, so it is the very same impression)
  try {
    paintSeal();
    const hs = document.querySelector('.head .seal');
    if (hs) { hs.style.backgroundImage = `url(${sealCv.toDataURL('image/png')})`; hs.classList.add('carved'); }
  } catch (e) { /* the typed seal stays */ }

  // ---------------------------------------------------------------- writing: commit finished strokes, redraw the live one
  let cursor = 0, liveG = -1;
  const log = { samples: [], frames: [] };
  let lastV = 0, lastP = 0;
  const strokeFrames = ST.map(() => 0);           // frames that show a stroke part-way (>= 2 per stroke)
  function clearCur(G) { const b = G.bb; cctx.clearRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); }
  function advance(upto) {
    if (upto <= cursor) return;
    for (let j = cursor; j < upto; j++) {
      const s = S[j];
      if (s.kind !== 'x') grow(drawnBox, s.x, s.y, s.hw + px(s.bl || 4));
      log.samples.push([+s.t.toFixed(3), s.si + 1, +s.f.toFixed(3), Math.round(s.v), +s.p.toFixed(3)]);
      lastV = s.lift ? 0 : s.v; lastP = s.lift ? 0 : s.p;
    }
    cursor = upto;
    // strokes finished by now go onto the ink layer at once; the live one is redrawn whole
    for (const G of ST) {
      if (G.done || cursor <= G.i0) continue;
      if (cursor >= G.i1) {
        if (liveG === G.si) clearCur(G);
        paintStroke(ictx, G, G.i1); G.done = true;
        if (liveG === G.si) liveG = -1;
      } else {
        if (liveG !== G.si) liveG = G.si;
        clearCur(G); paintStroke(cctx, G, cursor);
      }
    }
  }

  // ---------------------------------------------------------------- camera
  const cam = { x: S[0].x, y: S[0].y, z: 1.6 };
  window.__shoCam = cam;
  const T6 = S.find((s) => s.si === 5).t;
  function camTarget(now) {
    const p = clamp(now / T6);
    const s = S[Math.min(cursor, S.length - 1)];
    const z = 1.6 - 0.6 * sm(p);
    const wB = 0.55 * (1 - sm(p));
    return { x: s.x * wB + C0.x * (1 - wB), y: s.y * wB + C0.y * (1 - wB), z };
  }

  // ---------------------------------------------------------------- the lift-off: ink particles flow into the room's water
  let parts = null, flow = null;                 // flow: { goSim, enterSim, B, aim, kind } once the room has been entered
  const NP = small ? 700 : 1000;                 // count is bounded by the GPU budget shared with the room's WebGL intro (SPEC 15)
  function buildParts() {
    parts = [];
    let area = 0;
    const src = [];
    for (const G of ST) for (let j = G.i0; j < G.i1; j++) { const s = S[j]; if (s.kind === 'b' || s.kind === 'h' || s.kind === 'c') { const a = (s.kind === 'b' ? DS : s.hw * 0.25) * 2 * s.hw; area += a; src.push([s, a, j]); } }
    let dropA = 0; for (const d of landed) dropA += Math.PI * d.r * d.r;
    const per = (area + dropA) / NP, rp = Math.sqrt(per / Math.PI);
    let acc = 0;
    const N = S.length;
    for (const [s, a, j] of src) {
      acc += a / per;
      while (acc >= 1) {
        acc -= 1;
        const u = rand() * 2 - 1, x = s.x + s.nx * u * s.hw * 0.92, y = s.y + s.ny * u * s.hw * 0.92;
        parts.push({ x, y, px: x, py: y, sx: x, sy: y, ta: Math.atan2(s.ty, s.tx), eu: u, ex: s.x, ey: s.y, nx: s.nx, ny: s.ny, hw: s.hw, reach: s.hw + (s.bl || 0) * (s.bl || 0) / 4.6 * px(1) * 2.1, er: Math.max(rp * 1.9, s.hw * 0.35), w: rp * 1.35 * (0.7 + 0.8 * rand()), order: 1 - j / N, layer: 0, vx: 0, vy: 0, out: false, gone: false, fade: 0, k: (rand() * 1e6) | 0, off: [rand() * 2 - 1, rand() * 2 - 1], j2: rand() });
      }
    }
    for (const d of landed) {
      const m = Math.max(1, Math.round(Math.PI * d.r * d.r / per));
      for (let k = 0; k < m; k++) {
        const x = d.x + (rand() - 0.5) * d.r, y = d.y + (rand() - 0.5) * d.r;
        parts.push({ x, y, px: x, py: y, sx: x, sy: y, d, er: d.r * 1.7, w: rp * 1.35 * (0.6 + 0.6 * rand()), order: rand(), layer: 1, vx: 0, vy: 0, out: false, gone: false, fade: 0, k: (rand() * 1e6) | 0, off: [rand() * 2 - 1, rand() * 2 - 1], j2: rand() });
      }
    }
  }
  const WIN = seen ? 0.4 : 0.55;                  // how long the glyph takes to lift away
  // (5の5, owner 2026-12-10) no vortex. The lifted ink sags and runs (it melts) and gathers as ink masses into one dragon
  // lying round its own head, like a dragon seen from the front on a scroll; its vermilion eye opens in profile, the head
  // turns to face the viewer, opens its jaws and charges, and the black of its mouth becomes the room's night water (the
  // mouth replaces the round hole in the paper). VORTEX keeps its name: sim seconds from the lift to entering the room
  // (a skip makes it 0: the old round hole)
  // (5の7 追記) the first visit runs the claw (0..2.2) and the eye (2.2..4.5) before the room comes in; later visits keep 1.2
  // (w87h, owner 2026-12-13 "目のパートちょっとながいかも") the eye holds 0.7 s less: the room comes in at 3.8, not 4.5
  let VORTEX = seen ? 1.2 : 3.8;
  let vortexC = null, quakeAt = -1, lastHead = null;
  const VORTEX_R = 340;                          // glyph units: the body's reach from the head
  // the body's line from the head (s = 0) to the tail (s = 1), in VORTEX_R units, y down: the head faces right, the neck
  // runs back and down, the body sweeps under and round behind the head, and the tail flicks out at the left
  const CP = [[0, 0], [-0.32, 0.14], [-0.5, 0.48], [-0.25, 0.8], [0.28, 0.86], [0.74, 0.56], [0.92, 0.1], [0.72, -0.36], [0.26, -0.62], [-0.3, -0.64], [-0.78, -0.42], [-1.05, -0.06], [-1.2, 0.3]];
  const crPt = (s) => {
    const n = CP.length - 1, x = clamp(s) * n, i = Math.min(n - 1, Math.floor(x)), t = x - i;
    const P0 = CP[Math.max(0, i - 1)], P1 = CP[i], P2 = CP[i + 1], P3 = CP[Math.min(n, i + 2)];
    const f = (a, b, c, d) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    return [f(P0[0], P1[0], P2[0], P3[0]), f(P0[1], P1[1], P2[1], P3[1])];
  };
  // full body width (glyph units): thick at the neck, a dry tapering tail
  const vW = (s) => VORTEX_R * 0.23 * (s < 0.06 ? 0.85 + 0.15 * s / 0.06 : Math.max(0.05, Math.pow(1 - (s - 0.06) / 0.94, 0.8)));
  // a point of the body (glyph units): [x, y, nx, ny, width, tx, ty]; it breathes (a slow wave runs down it) and draws
  // back behind the head as the head charges, so the head reads as coming forward out of it
  function bodyPt(s, vt) {
    const c = vortexC || provW || [C0.x, C0.y], u = clamp(vt / Math.max(0.01, VORTEX));
    const back = 1 - 0.2 * sm(clamp((u - 0.7) / 0.3));
    const a = crPt(s), b = crPt(Math.min(1, s + 0.01)), a0 = crPt(Math.max(0, s - 0.01));
    let tx = b[0] - a0[0], ty = b[1] - a0[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    const nx = -ty, ny = tx, R = VORTEX_R * back;
    const wav = Math.sin(s * 13 - vt * 5.5) * VORTEX_R * 0.04 * sm(clamp(s / 0.2));
    return [c[0] + a[0] * R + nx * wav, c[1] + a[1] * R + ny * wav, nx, ny, vW(s) * back, tx, ty];
  }
  let frozen = null;                              // the composite transform at lift-off: { sc, e, f } in device px
  const toWorld = (sx, sy) => [(sx * DPR - frozen.e) / frozen.sc, (sy * DPR - frozen.f) / frozen.sc];
  const toScreen = (x, y) => [(x * frozen.sc + frozen.e) / DPR, (y * frozen.sc + frozen.f) / DPR];
  let aimW = null, spineW = [], provW = null, inBody = false, vU = 0;
  function curl(x, y, tt) {
    const f = 1 / 230, e = 0.02, X = x * f, Y = y * f + tt * 0.22;
    const dx = (vn2(X, Y + e, 31) - vn2(X, Y - e, 31)) / (2 * e), dy = (vn2(X + e, Y, 31) - vn2(X - e, Y, 31)) / (2 * e);
    return [dx, -dy];
  }
  function moveParts(now, dt) {
    if (!parts || dt <= 0) return;
    const go = tGo;
    const A0 = 520;
    const B = flow ? flow.enterSim + flow.B : null;
    inBody = B !== null && now >= B;
    vU = clamp((now - tGo) / Math.max(0.01, VORTEX));
    let lifted = 0;
    // (reviewer 2026-12-10 r5 F1, root cause) the lift-off used to rub each particle's spot out with a soft round brush.
    // Its falloff only half-erased the ink, so a drop or a stroke kept its crisp outline with a radial grey inside: a hole
    // with a pale rim and a shadow (a stencil, leopard print). Now nothing is half-erased: a landed drop goes in one piece
    // (its own path, full strength, a hair wider for the anti-aliased edge), and a stroke is taken off by hard dry-brush
    // streaks laid along its own direction, so what is left for a moment is solid ink slivers, never a grey shading
    ictx.save(); ictx.globalCompositeOperation = 'destination-out'; ictx.fillStyle = '#000';
    sctx.save(); sctx.globalCompositeOperation = 'destination-out'; sctx.fillStyle = sctx.strokeStyle = '#000';
    sctx.lineWidth = px(1.5); sctx.lineJoin = 'round';
    // (kenshou6 P1) all of a frame's stroke cuts go in one path and one fill after the loop: one fill per particle was
    // ~1000 destination-out fills in 0.55 s. Every sub-path starts with its own moveTo and all ellipses wind the same way,
    // so the nonzero union is the same area as the separate fills
    ictx.beginPath(); let cuts = 0;
    for (const p of parts) {
      const dep = go + p.order * WIN + p.j2 * 0.05;
      if (now < dep) continue;
      if (!p.out) {
        p.out = true; lifted++;
        if (p.layer) {
          if (!p.d.cut) { p.d.cut = true; sctx.beginPath(); p.d.shape(sctx); sctx.fill(); sctx.stroke(); }
        } else {
          const ca = Math.cos(p.ta), sa = Math.sin(p.ta), e = p.er, h = hash01(p.k, 3);
          const rx = e * (1.2 + 0.4 * h); cuts++;
          ictx.moveTo(p.sx + ca * rx, p.sy + sa * rx);
          ictx.ellipse(p.sx, p.sy, rx, e * 0.55, p.ta, 0, Math.PI * 2);
          for (const sd of [-1, 1]) {   // two thin streaks to the sides, a little ahead or behind: the dry brush's lanes
            const o = e * (0.62 + 0.2 * hash01(p.k, 4 + sd)), g = e * 0.5 * (hash01(p.k, 6 + sd) - 0.5);
            const cx = p.sx - sa * o * sd + ca * g, cy = p.sy + ca * o * sd + sa * g;
            ictx.moveTo(cx + ca * e * 1.1, cy + sa * e * 1.1);
            ictx.ellipse(cx, cy, e * 1.1, e * 0.16, p.ta, 0, Math.PI * 2);
          }
          // a particle near the edge also takes the faint にじみ band outside it, out to its widest (paintStroke's bleedOut),
          // or the band stays as a grey outline around paper (the stencil again)
          if (Math.abs(p.eu) > 0.45) {
            const sd = Math.sign(p.eu), a0 = p.hw * 0.7, b0 = p.reach + px(2), m = (a0 + b0) / 2;
            const cx = p.ex + p.nx * m * sd, cy = p.ey + p.ny * m * sd;
            ictx.moveTo(cx + ca * e * 1.3, cy + sa * e * 1.3);
            ictx.ellipse(cx, cy, e * 1.3, (b0 - a0) / 2 + px(1), p.ta, 0, Math.PI * 2);
          }
        }
        const c0 = curl(p.x, p.y, now); p.vx = c0[0] * A0 * 0.5; p.vy = c0[1] * A0 * 0.5 + (VORTEX > 0.3 ? 40 : -60);   // the dragon's way: it sags first (melts)
      }
      if (p.gone) continue;
      p.px = p.x; p.py = p.y;
      const c = curl(p.x, p.y, now);
      let tx, ty, arrive;
      let melt = false;
      if (!flow || !aimW || flow.mouth) {
        // (5の5) every particle has its place in the dragon's body (head first: order 0 lifts first); it sags, then runs
        // there through the curl field, and settles inside the drawn body's width. In the room it fades: the drawn body
        // and head carry the shape
        const q = bodyPt(p.order, now - tGo), o = p.off[0] * q[4] * 0.38;
        tx = q[0] + q[2] * o; ty = q[1] + q[3] * o;
        p.dT = Math.hypot(tx - p.x, ty - p.y);   // far from its place: drawn as an ink mass (wash), not a thread (drawParts)
        arrive = now + 0.1; melt = VORTEX > 0.3 || !!(flow && flow.mouth);
        if (flow) p.fade = Math.min(1, p.fade + dt / 0.3);
      } else if (now < B) {
        p.dT = -1;
        // into the water: a whirl that tightens on the point where the dragon breaks the surface
        const u = clamp((now - dep) / Math.max(0.2, B - dep));
        const rr = (1 - 0.8 * u) * flow.unit * (0.5 + 0.9 * Math.abs(p.off[0])), ang = now * 5 + p.k % 628 / 100;
        tx = aimW[0] + Math.cos(ang) * rr; ty = aimW[1] + Math.sin(ang) * rr * 0.45;
        arrive = B + p.j2 * 0.06;
      } else {
        // into the dragon's body
        const sp = spineW.length ? spineW[p.k % spineW.length] : [aimW[0], aimW[1], flow.unit * 0.2];
        tx = sp[0] + p.off[0] * sp[2] * 0.6; ty = sp[1] + p.off[1] * sp[2] * 0.6;
        arrive = B + 0.2 + p.j2 * 0.25;
        if (now > arrive) p.fade = Math.min(1, p.fade + dt / 0.14);
      }
      const rem = Math.max(arrive - now, 0.05);
      const w = melt ? 0.08 + 0.87 * sm(clamp((now - dep - 0.12) / 0.5)) : flow && aimW ? sm(clamp((now - dep) / Math.max(0.15, arrive - dep)) * 1.25) : 0.35 + 0.6 * clamp((now - dep) / 0.35);
      const dvx = (tx - p.x) / rem, dvy = (ty - p.y) / rem;
      const vx = c[0] * A0 * (1 - w) + dvx * w, vy = c[1] * A0 * (1 - w) + dvy * w + (melt ? 240 * (1 - w) : 0);   // melting ink runs down first
      const kk = 1 - Math.exp(-dt * 9);
      p.vx += (vx - p.vx) * kk; p.vy += (vy - p.vy) * kk;
      // (reviewer 2026-12-10 #1, root cause) in the water every particle flew nearly straight at the same point at up to
      // ~1900 px/s, so the per-frame threads lined up into a radial fan of bristles (a broom). Each one now weaves across
      // its own line (its own rate and phase) and the speed is capped, so neighbours cross instead of running parallel
      let mx = p.vx, my = p.vy;
      if (flow && aimW && !melt) {
        const sp = Math.hypot(mx, my) || 1, cap = 700 * DPR / frozen.sc;
        const wv = Math.sin(now * (5 + 6 * p.j2) + p.k % 628 / 100) * (0.25 + 0.45 * Math.abs(p.off[1]));
        mx += -p.vy / sp * Math.min(sp, cap) * wv; my += p.vx / sp * Math.min(sp, cap) * wv;
        const s2 = Math.hypot(mx, my);
        if (s2 > cap) { mx *= cap / s2; my *= cap / s2; }
      }
      p.x += mx * dt; p.y += my * dt;
      if (p.fade >= 1) p.gone = true;
    }
    if (cuts) ictx.fill();
    ictx.restore(); sctx.restore();
    stat.lifted = (stat.lifted || 0) + lifted;
  }
  // (reviewer 2026-12-10 #1, #2) a particle is no longer a sprite of its own (they read as leaves and scales): each one
  // lays a short segment of thread into a trail layer every frame, and the layer fades, so what shows is the path it
  // drew, a thread of ink that thins out behind its head. Under it, a quarter-resolution wash of ink dissolving into the
  // water (dark on the paper; over the water a pale bloom, so the black threads still read on the dark water). Black is
  // the lead; about one thread in eight catches the light in gold, only over the water.
  // (Thousands of stroked round-capped segments tessellate on the GPU every frame and cost 100+ ms; textured quads batch.)
  const sprite = (w, h, draw) => {
    const k = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    draw(k.getContext('2d'));
    return k.transferToImageBitmap ? k.transferToImageBitmap() : k;
  };
  // a soft-ended bar: consecutive segments overlap into one continuous thread
  const bar = (rgb, a) => sprite(64, 16, (g) => {
    g.lineCap = 'round'; g.strokeStyle = `rgba(${rgb},${a})`;
    for (const lw of [14, 10, 6]) { g.lineWidth = lw; g.beginPath(); g.moveTo(9, 8); g.lineTo(55, 8); g.stroke(); }
  });
  const puff = (rgb, a) => sprite(32, 32, (g) => {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, `rgba(${rgb},${a})`); r.addColorStop(0.5, `rgba(${rgb},${a * 0.55})`); r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r; g.fillRect(0, 0, 32, 32);
  });
  const SEG_INK = bar(INK, 0.5), SEG_GOLD = bar('230,196,120', 0.26);
  // (reviewer 2026-12-10 #1, root cause) over the dark water a black thread had no contrast, so only the beige wash and the
  // gold read. Over the water a thread is a black core with a faint cool sheen at its edge, and the wash under it is a dark
  // ink stain, not a beige bloom
  const SEG_WATER = sprite(64, 16, (g) => {
    g.lineCap = 'round';
    for (const [lw, col] of [[14, `rgba(${INK},0.2)`], [9, `rgba(${INK},0.45)`], [5, `rgba(${INK},0.6)`]]) {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(9, 8); g.lineTo(55, 8); g.stroke();
    }
  });
  const WASH_INK = puff(INK, 0.16), WASH_PALE = puff('14,12,11', 0.2), WASH_GOLD = puff('240,206,140', 0.07);
  const WASH_INK2 = puff(INK, 0.24), WASH_PALE2 = puff('14,12,11', 0.28);   // for half the particles carrying the wash
  const hash01 = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
  const BQ = 0.25;                                 // wash layer resolution (of CSS px): the upscale is the blur
  let tcv = null, tcx = null, bcv = null, bcx = null, tQ = 1;
  const Q = [];                                    // per-frame draw list: i, x0, y0, x1, y1, core, mode (0 paper, 1 water, 2 gold)
  const fadeAcc = new Map();
  const fadeLayer = (g, cvs, a) => {
    // (5の5) a per-frame fade of a few percent never takes off the last ~5-25% of alpha (8-bit rounding: 10 x 0.95 rounds
    // back to 10), so the trails left a grey ghost of the glyph. The fade is saved up and applied once it is >= 12%
    const k = 1 - (1 - (fadeAcc.get(g) || 0)) * (1 - a);
    if (k < 0.12) { fadeAcc.set(g, k); return; }
    fadeAcc.set(g, 0); a = k;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out';
    g.fillStyle = `rgba(0,0,0,${a})`; g.fillRect(0, 0, cvs.width, cvs.height);
    g.globalCompositeOperation = 'source-over';
  };
  const segAt = (g, spr, k, x0, y0, x1, y1, bw, extra) => {
    // segment (x0, y0) -> (x1, y1) in CSS px, width bw, drawn on layer g at scale k
    let dx = x1 - x0, dy = y1 - y0; const l = Math.hypot(dx, dy);
    if (l > 0.01) { dx /= l; dy /= l; } else { dx = 1; dy = 0; }
    const L = (l + bw * (extra || 1.3)) * 64 / 46;  // the bar's opaque part is 46 of its 64 px
    g.setTransform(k * L * dx, k * L * dy, -k * bw * 16 / 14 * dy, k * bw * 16 / 14 * dx, k * (x0 + x1) / 2, k * (y0 + y1) / 2);
    g.drawImage(spr, -0.5, -0.5, 1, 1);
  };
  function drawParts(c, holeR, aimS, dt) {
    if (!parts || !frozen) return;
    const wantQ = DPR * RK;                        // follow the backing store: once the room is entered it is 1x
    if (!tcv || tQ !== wantQ) {
      const old = tcv;
      tQ = wantQ; tcv = mk(Math.ceil(W * tQ), Math.ceil(H * tQ)); tcx = tcv.getContext('2d');
      if (old) tcx.drawImage(old, 0, 0, tcv.width, tcv.height);   // keep the trails across the switch
      if (!bcv) { bcv = mk(Math.ceil(W * BQ), Math.ceil(H * BQ)); bcx = bcv.getContext('2d'); }
    }
    // threads thin out behind the head over ~0.1 s; the wash lingers ~0.3 s
    fadeLayer(tcx, tcv, 1 - Math.exp(-dt / 0.11));   // shorter trails: long straight streaks read as bristles
    fadeLayer(bcx, bcv, 1 - Math.exp(-dt / 0.3));
    const K = frozen.sc / DPR, E = frozen.e / DPR, F = frozen.f / DPR;     // world -> CSS px
    let gold = 0, shown = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (!p.out || p.gone) continue;
      const w = p.w * (1 - p.fade);
      if (w <= 0.05) continue;
      const x0 = p.px * K + E, y0 = p.py * K + F, x1 = p.x * K + E, y1 = p.y * K + F;
      const ws = w * K, core = Math.min(2.4, Math.max(0.8, ws * 0.3)) * (0.75 + 0.5 * hash01(i, 1));
      const inWater = holeR > 0 && Math.hypot(x1 - aimS[0], y1 - aimS[1]) < holeR * 0.9;
      const isGold = false;   // (2026-12-10 r5) lit strands over the dark water read as straw: no gold, no sheen there
      shown++; if (isGold) gold++;
      // (reviewer 2026-12-10b F2) on its way into the vortex body a particle is ink mist (a soft spot, mode 3), not a
      // thread: the threads of the whole cloud flying in read as radial spokes (a feather duster, fireworks)
      Q.push(i, x0, y0, x1, y1, core, inWater ? (isGold ? 2 : 1) : (p.dT > 70 ? 3 : p.dT >= 0 ? 4 : 0));
    }
    // each layer in one run (kenshou 2026-12-10 r4: switching the target canvas per particle broke batching, ~12 ms a frame
    // with ~1000 particles in the transition). Wash first (quarter res): over the water ink clouding the backlit water
    // the wash is a quarter-res blur, so when the particles are many half of them carry it, a little wider and darker
    const half = Q.length > 7 * 400;
    for (let j = 0; j < Q.length; j += 7) {
      const i = Q[j], x0 = Q[j + 1], y0 = Q[j + 2], x1 = Q[j + 3], y1 = Q[j + 4], core = Q[j + 5], m = Q[j + 6];
      if (half && m === 0 && hash01(i, 7) < 0.5) continue;
      // the mist of stragglers thins out as the body forms, or it rings the coil in a dark blur (an oval blot)
      if (m === 3 && hash01(i, 8) < (vU - 0.35) / 0.3) continue;
      if (m === 4) continue;   // settled in the vortex body (mode 4): the drawn body is its ink, a wash would ring it in grey
      const hv = half && m === 0;
      // (r5 C1) once the water behind is lit, a stain stretched along each particle's path read as a tuft of grass rising
      // up the spine: over the water the stain is laid as a round soft spot where the particle is, so the ink reads as a cloud
      const sx0 = m ? x1 : x0, sy0 = m ? y1 : y0;
      segAt(bcx, m === 2 ? WASH_GOLD : m === 1 ? (hv ? WASH_PALE2 : WASH_PALE) : (hv ? WASH_INK2 : WASH_INK), BQ, sx0, sy0, x1, y1, (m ? Math.max(9, core * 7) : Math.max(5, core * 4.5)) * (hv ? 1.2 : 1), 1);
    }
    // then the threads: black on the light (the pale halo on a quarter of them is gone: it cost draws and read as an
    // elliptical ring on slow particles)
    // over the water only about a third of the particles lay a thread; the rest are carried by the ink stain alone, so the
    // ink reads as a cloud being drawn in with a few threads through it, not a tuft of parallel stalks (grass, a broom)
    for (let j = 0; j < Q.length; j += 7) {
      const i = Q[j], x0 = Q[j + 1], y0 = Q[j + 2], x1 = Q[j + 3], y1 = Q[j + 4], core = Q[j + 5], m = Q[j + 6];
      // once they are drawn into the dragon (a vertical spine) every thread runs up the same way and the bunch reads as a
      // tuft of grass: from then on the water ink is carried by the stain only
      if (m && inBody) continue;
      if (m === 3) continue;
      if (m === 1 && hash01(i, 9) > 0.33) continue;
      segAt(tcx, m === 2 ? SEG_GOLD : m === 1 ? SEG_WATER : SEG_INK, tQ, x0, y0, x1, y1, m === 2 ? core * 0.7 : core);
    }
    Q.length = 0;
    stat.goldShare = shown ? +(gold / shown).toFixed(3) : 0;
    const M = c.getTransform();
    c.setTransform(RK, 0, 0, RK, 0, 0);
    c.drawImage(bcv, 0, 0, W * DPR, H * DPR);
    c.drawImage(tcv, 0, 0, W * DPR, H * DPR);
    c.setTransform(M);
  }
  // (5の5) the dragon's pose for this frame, in CSS px. u runs 0..1 over VORTEX: the body grows from the head as the ink
  // arrives, the eye opens (u 0.36), the head turns to the viewer (0.52..0.7: the profile squeezes away as the front face
  // widens in, a turn), then it opens its jaws and charges (0.7..1). In the room the head keeps coming: its size follows
  // the share of the screen it has to cover (as the round hole did, so the darkening is even), then it rushes past the lens
  function headPose(vt, tau) {
    const u = clamp(vt / Math.max(0.01, VORTEX)), K = frozen.sc / DPR;
    const turn = sm(clamp((u - 0.52) / 0.18)), charge = sm(clamp((u - 0.7) / 0.3));
    const h0 = vW(0) * K / 2, HL = h0 * 4.4;
    let [cx, cy] = toScreen(vortexC[0], vortexC[1]);
    let hu = HL * 0.8 * (1 + 1.4 * charge), open = 0.3 * turn + 0.7 * charge, rush = 0;
    if (flow && flow.mouth && tau >= 0) {
      const k = sm(clamp(tau / 0.25)); cx += (flow.aimS[0] - cx) * k; cy += (flow.aimS[1] - cy) * k;
      const T1 = flow.B + 0.65, D = flow.covD;
      const g = tau <= T1 ? D[Math.min(D.length - 1, Math.floor((flow.c0 + (1 - flow.c0) * tau / T1) * (D.length - 1)))] / 1.15
        : flow.far / 1.15 * (1 + 6 * Math.pow((tau - T1) / 0.4, 1.3));
      hu = Math.max(flow.hu0, g); open = 1; rush = sm(clamp((tau - T1 + 0.12) / 0.22));
    }
    return { u, cx, cy, h0, HL, hu, open, turn, rush, grow: 0.08 + 0.92 * sm(clamp((u - 0.04) / 0.42)), appear: sm(clamp((u - 0.04) / 0.14)),
      eye: sm(clamp((u - 0.36) / 0.1)), pS: Math.max(0, 1 - turn / 0.6), fS: sm(clamp((turn - 0.4) / 0.6)) };
  }
  // the open mouth, in CSS px: a wide upper lip and a deeper lower one, fangs dipping in from both
  const FANG_UP = [[-0.56, 0.78, 0.1], [0.56, 0.78, 0.1], [-0.13, 0.2, 0.05], [0.13, 0.2, 0.05], [-0.33, 0.28, 0.055], [0.33, 0.28, 0.055]];
  const FANG_LO = [[-0.4, 0.62, 0.085], [0.4, 0.62, 0.085], [-0.18, 0.18, 0.05], [0.18, 0.18, 0.05]];
  const lipY = (x, top, teeth) => {
    const e = Math.sqrt(Math.max(0, 1 - x * x)); let y = top ? -0.6 * e : e;
    if (teeth) for (const [xf, l, w] of top ? FANG_UP : FANG_LO) y += (top ? 1 : -1) * l * Math.max(0, 1 - Math.abs(x - xf) / w);
    return y;
  };
  // (5の5) the teeth are drawn over the open mouth after the paper is clipped (the clip is the plain lip line), so a fang
  // reads over the throat and over the water alike
  function drawFangs(mouth, hu, rush) {
    if (rush >= 0.999) return;
    tf(DPR, 0, 0, DPR, 0, 0);
    ctx.save(); ctx.globalAlpha = 1 - rush;
    // the teeth: ivory, darker at the root, each curving a little toward the middle, with an ink edge
    for (const [L, top] of [[FANG_UP, true], [FANG_LO, false]]) for (const [xf, l, w] of L) {
      const xa = xf - w, xb = xf + w, bend = -Math.sign(xf) * w * 0.5 * mouth.rx;
      const ya = mouth.cy + lipY(xa, top, false) * mouth.ry, yb = mouth.cy + lipY(xb, top, false) * mouth.ry;
      const tx = mouth.cx + xf * mouth.rx + bend, ty = mouth.cy + (lipY(xf, top, false) + (top ? l : -l)) * mouth.ry;
      const g = ctx.createLinearGradient(0, (ya + yb) / 2, 0, ty);
      g.addColorStop(0, 'rgb(150,132,104)'); g.addColorStop(0.35, 'rgb(226,214,188)'); g.addColorStop(1, 'rgb(246,238,220)');
      ctx.fillStyle = g; ctx.beginPath();
      ctx.moveTo(mouth.cx + xa * mouth.rx, ya);
      ctx.quadraticCurveTo(mouth.cx + xa * mouth.rx + bend * 0.3, (ya + ty) / 2, tx, ty);
      ctx.quadraticCurveTo(mouth.cx + xb * mouth.rx + bend * 0.9, (yb + ty) / 2, mouth.cx + xb * mouth.rx, yb);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = `rgba(${INK},0.45)`; ctx.lineWidth = Math.min(2, Math.max(0.8, hu * 0.004)); ctx.stroke();
    }
    ctx.restore();
  }
  // (5の6) where the head breaks through: a jagged star of torn paper whose points stay put as it grows; r is in R units,
  // the inner points at >= 0.7 (so the hole covers at least 0.7 R all round)
  // (5の7) torn, not cut: uneven steps round, points of very different lengths, and the tear runs further along the
  // claw marks (direction 2.3) than across them
  const TEAR = (() => {
    const n = 22, st = Array.from({ length: n }, (_, i) => 0.55 + hash01(i, 77)), sum = st.reduce((a, b) => a + b, 0);
    let acc = 0;
    return st.map((v, i) => { const a = acc / sum * Math.PI * 2; acc += v; const out = i % 2 === 0;
      const r = out ? 0.9 + 0.65 * hash01(i, 73) ** 1.6 : 0.7 + 0.18 * hash01(i, 72);
      return [a, r * (1 + 0.32 * Math.max(0, Math.cos(2 * (a - 2.3)))), r]; });
  })();
  // (w87) the tear runs along the claw marks as they were actually struck (the first visit's lean with the screen's diagonal)
  const tearAim = (dir) => { for (const e of TEAR) e[1] = e[2] * (1 + 0.32 * Math.max(0, Math.cos(2 * (e[0] - dir)))); };
  const tearPt = (m, i, g = 1) => { const [a, r] = TEAR[(i + TEAR.length) % TEAR.length]; return [m.cx + Math.cos(a) * r * m.R * g, m.cy + Math.sin(a) * r * m.R * g]; };
  function tearPath(c, m) {
    for (let i = 0; i < TEAR.length; i++) {
      const p = tearPt(m, i), q = tearPt(m, i + 1);
      i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]);
      // the torn fibre edge between the points: small zigzags
      for (let k = 1; k < 4; k++) {
        const t = k / 4, o = (hash01(i * 4 + k, 74) - 0.5) * 0.06 * m.R;
        const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1;
        c.lineTo(p[0] + dx * t - dy / l * o, p[1] + dy * t + dx / l * o);
      }
    }
    c.closePath();
  }
  // a tapered horn or whisker: a quadratic from base to tip, width w at the base (head units)
  const taper = (X, Y, b, q, t, w) => {
    const L = [], R = [];
    for (let i = 0; i <= 16; i++) {
      const k = i / 16, a = (1 - k) * (1 - k), m = 2 * k * (1 - k), z = k * k;
      const x = a * b[0] + m * q[0] + z * t[0], y = a * b[1] + m * q[1] + z * t[1];
      const dx = 2 * (1 - k) * (q[0] - b[0]) + 2 * k * (t[0] - q[0]), dy = 2 * (1 - k) * (q[1] - b[1]) + 2 * k * (t[1] - q[1]);
      const l = Math.hypot(dx, dy) || 1, hw = w / 2 * Math.pow(1 - k, 0.8);
      L.push([x - dy / l * hw, y + dx / l * hw]); R.push([x + dy / l * hw, y - dx / l * hw]);
    }
    ctx.beginPath(); ctx.moveTo(X(L[0][0]), Y(L[0][1]));
    for (const p of L) ctx.lineTo(X(p[0]), Y(p[1]));
    for (let i = R.length - 1; i >= 0; i--) ctx.lineTo(X(R[i][0]), Y(R[i][1]));
    ctx.closePath(); ctx.fill();
  };
  // (5の6) a point on the quadratic b-q-t at k
  const qpt = (b, q, t, k) => [(1 - k) * (1 - k) * b[0] + 2 * k * (1 - k) * q[0] + k * k * t[0], (1 - k) * (1 - k) * b[1] + 2 * k * (1 - k) * q[1] + k * k * t[1]];
  // (5の6) a brush tuft: one loaded stroke whose tip splits into two or three hairs, as a dry brush does
  const brushTuft = (X, Y, b, q, t, w, seed) => {
    taper(X, Y, b, q, t, w);
    const nk = 1 + Math.floor(hash01(seed, 7) * 2.2);
    for (let k = 0; k < nk; k++) {
      const f = 0.5 + 0.16 * k + 0.1 * hash01(seed + k, 8), m = qpt(b, q, t, f), s = (k % 2 ? 1 : -1) * (0.1 + 0.14 * hash01(seed + k, 9));
      const dx = t[0] - m[0], dy = t[1] - m[1];
      const tip = [t[0] + dx * (0.1 + 0.3 * hash01(seed + k, 10)) - dy * s, t[1] + dy * (0.1 + 0.3 * hash01(seed + k, 10)) + dx * s];
      taper(X, Y, m, [(m[0] + tip[0]) / 2 - dy * s * 0.4, (m[1] + tip[1]) / 2 + dx * s * 0.4], tip, w * (0.32 - 0.08 * k));
    }
  };
  // (5の6) a brush-edged fill: every edge split in three and pushed in or out a little (fixed per seed), so the outline
  // reads as a loaded brush rather than a cut shape
  const brushPoly = (X, Y, pts, seed, jit) => {
    ctx.beginPath();
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      for (let k = 0; k < 3; k++) {
        const t = k / 3, o = k ? (hash01(i * 3 + k, seed) - 0.5) * jit * l : 0;
        const x = a[0] + dx * t - dy / l * o, y = a[1] + dy * t + dx / l * o;
        (i || k) ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y));
      }
    }
    ctx.closePath();
  };
  // (5の6) a small, sharp gold eye: an almond with hard corners, a slit pupil, a glint, an ink rim; a faint warm glow only
  const goldEye = (x, y, rx, ry, rot, a) => {
    if (a <= 0.01 || rx < 0.3) return;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(rot);
    const almond = () => { ctx.beginPath(); ctx.moveTo(-rx, ry * 0.15); ctx.quadraticCurveTo(-rx * 0.1, -ry * 2.1, rx, -ry * 0.2); ctx.quadraticCurveTo(rx * 0.1, ry * 1.5, -rx, ry * 0.15); ctx.closePath(); };
    ctx.shadowColor = 'rgba(255,170,50,0.55)'; ctx.shadowBlur = Math.max(3, rx * 0.5) * DPR * RK;
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, 'rgb(255,230,140)'); g.addColorStop(0.55, 'rgb(228,166,52)'); g.addColorStop(1, 'rgb(140,66,16)');
    ctx.fillStyle = g; almond(); ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgb(10,6,4)'; ctx.beginPath(); ctx.ellipse(0, -ry * 0.1, Math.max(0.6, ry * 0.2), ry * 0.85, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,250,232,0.95)'; ctx.beginPath(); ctx.arc(-rx * 0.32, -ry * 0.42, Math.max(0.7, ry * 0.16), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgb(${INK})`; ctx.lineWidth = Math.max(1.2, ry * 0.32); almond(); ctx.stroke();
    ctx.restore();
  };
  // (5の6) one tooth from a lip at (x, y), l px long (down if l > 0), w px wide at the root, the tip bent by bend px
  const tooth = (x, y, w, l, bend, lw) => {
    const g = ctx.createLinearGradient(0, y, 0, y + l);
    g.addColorStop(0, 'rgb(140,122,96)'); g.addColorStop(0.4, 'rgb(220,208,182)'); g.addColorStop(1, 'rgb(242,234,214)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x - w * 0.55 + bend * 0.3, y + l * 0.6, x + bend, y + l);
    ctx.quadraticCurveTo(x + w * 0.75 + bend * 0.6, y + l * 0.45, x + w, y);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(${INK},0.6)`; ctx.lineWidth = lw; ctx.stroke();
  };
  // (5の6) the torn edge, drawn on the paper inside the clip: the paper darkens just round the tear (its shadow) and the
  // broken fibres stand out white along it
  function drawTearRim(tear) {
    tf(DPR, 0, 0, DPR, 0, 0);
    ctx.save();
    // (5の7) a thin damp edge, not a thick grey band (it read as a cut-out star)
    ctx.strokeStyle = `rgba(${INK},0.2)`; ctx.lineWidth = tear.R * 0.025; ctx.lineJoin = 'round';
    ctx.beginPath(); tearPath(ctx, tear); ctx.stroke();
    ctx.strokeStyle = 'rgba(250,245,232,0.85)'; ctx.lineWidth = Math.max(1, tear.R * 0.008); ctx.beginPath();
    for (let i = 0; i < TEAR.length * 3; i++) {
      const k = i / 3, j = Math.floor(k), f = k - j, p = tearPt(tear, j), q = tearPt(tear, j + 1);
      const x = p[0] + (q[0] - p[0]) * f, y = p[1] + (q[1] - p[1]) * f, dx = x - tear.cx, dy = y - tear.cy, l = Math.hypot(dx, dy) || 1;
      const len = tear.R * (0.015 + 0.04 * hash01(i, 75)), a = (hash01(i, 76) - 0.5) * 0.9;
      ctx.moveTo(x, y); ctx.lineTo(x + (dx * Math.cos(a) - dy * Math.sin(a)) / l * len, y + (dx * Math.sin(a) + dy * Math.cos(a)) / l * len);
    }
    ctx.stroke();
    ctx.restore();
  }
  // (5の6) bits of paper and drops of ink thrown out of the tear toward the viewer: they spread from the centre and grow
  // as they come (a perspective scale), spinning, and are gone in about a second
  function drawDebris(tau) {
    if (!flow || !flow.debris || tau < 0 || tau > 1.3) return;
    const D = flow.debris, c = D.c, U = Math.min(W, H);
    tf(DPR, 0, 0, DPR, 0, 0);
    ctx.save();
    for (const d of D.list) {
      const t = tau - d.t0; if (t < 0 || t > d.life) continue;
      const z = 1 / Math.max(0.12, 1 - t * d.vz), r = (d.r0 + d.v * U * t) * z;
      const x = c[0] + Math.cos(d.a) * r, y = c[1] + Math.sin(d.a) * r + 0.25 * U * t * t, s = d.s * U * z;
      if (x < -s || x > W + s || y < -s || y > H + s) continue;
      ctx.globalAlpha = 1 - sm(clamp((t - d.life * 0.6) / (d.life * 0.4)));
      ctx.save(); ctx.translate(x, y); ctx.rotate(d.rot + d.vr * t);
      if (d.ink) {
        ctx.fillStyle = `rgb(${INK})`; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.5, s * 0.32, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(s * 0.75, s * 0.2, s * 0.12, 0, Math.PI * 2); ctx.arc(-s * 0.6, -s * 0.3, s * 0.08, 0, Math.PI * 2); ctx.fill();
      } else {
        const sh = Math.abs(Math.cos(d.rot + d.vr * t * 1.3));   // the bit turns over as it flies: lit face, then edge on
        ctx.scale(1, 0.25 + 0.75 * sh);
        ctx.fillStyle = sh > 0.5 ? 'rgb(236,228,212)' : 'rgb(196,188,172)';
        ctx.beginPath(); d.pts.forEach(([px, py], k) => k ? ctx.lineTo(px * s, py * s) : ctx.moveTo(px * s, py * s)); ctx.closePath(); ctx.fill();
        // (2026-12-10h, reviewer 10) no ink spot on the bits: a round dot on a small white polygon read as a die or a bug
        ctx.strokeStyle = `rgba(${INK},0.35)`; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  function makeDebris(c, R) {
    const list = [];
    for (let i = 0; i < 46; i++) {
      const ink = i % 3 === 0, n = 4 + (i % 3);
      list.push({ ink, t0: 0.02 * hash01(i, 90) + (i > 30 ? 0.12 : 0), a: hash01(i, 91) * Math.PI * 2, r0: R * (0.5 + 0.5 * hash01(i, 92)), v: 0.12 + 0.3 * hash01(i, 93),
        vz: 0.7 + 0.5 * hash01(i, 94), s: (ink ? 0.008 : 0.012) + 0.02 * hash01(i, 95), rot: hash01(i, 96) * 6.3, vr: (hash01(i, 97) - 0.5) * 14, life: 0.8 + 0.4 * hash01(i, 98),
        pts: Array.from({ length: n }, (_, k) => { const a = k / n * Math.PI * 2 + hash01(i * 7 + k, 100) * 0.8; const r = 0.5 + 0.5 * hash01(i * 7 + k, 101); return [Math.cos(a) * r, Math.sin(a) * r]; }) });
    }
    return { c, list };
  }
  // ---------------------------------------------------------------- (5の7, owner 2026-12-10) the claw
  // Once the glyph is written, a claw tears the paper from behind: three or four parallel gashes, slightly bowed, thin at
  // the start, widest just before the middle, running out to a sharp point. They stay open. The torn paper along them
  // curls up and flutters. Only through the gashes: a dark body behind (scales catching a slow light), two gold eyes that
  // flare and narrow, and lightning that lights the scales for an instant. Then the room's 3D head breaks through the middle
  // of the claw marks (the tear below). Everything here is in CSS px on the frozen screen; times are sim seconds from the
  // lift (vt) or from entering the room (tau). No 2D face or body is ever drawn.
  let claw = null;
  const CLAW_N = 4, CLAW_K = 44;
  function makeClaw(cx, cy, s) {
    // (5の7 追記, owner 2026-12-10) the first visit: wind-up (the claws dig in, the paper goes taut, 0..0.6), one hard rip
    // (0.6..0.85), then a long settle (the flaps swing wide and slow down, torn bits fall); then one huge eye fills the gashes
    const first = !seen;
    // (owner 2026-12-10: tear it much bigger) the first visit's gashes are sized on the long side too, so a portrait phone
    // gets them past the glyph as well
    // (w87, owner 2026-12-12: the slashes are too small) the first visit's stroke leans toward the screen's own diagonal and
    // is sized on the chord through the middle of the screen along it, so the four slashes run nearly edge to edge
    const a = first ? 2.3 + 0.6 * (Math.PI - Math.atan2(H, W) - 2.3) : 2.3, d = [Math.cos(a), Math.sin(a)], n = [-d[1], d[0]];
    tearAim(a);
    const chord = 2 * Math.min(W / 2 / Math.abs(d[0]), H / 2 / Math.abs(d[1]));
    const U = first ? chord * 0.78 : Math.min(W, H);
    const sp = U * (first ? 0.165 : 0.088), gs = [];   // (owner 2026-12-10: tear it much bigger) the first visit spans the screen
    for (let i = 0; i < CLAW_N; i++) {
      const m = (CLAW_N - 1) / 2, o = (i - m) * sp, mid = 1 - Math.abs(i - m) / m;
      const L = U * (first ? 1.0 + 0.27 * mid : 0.46 + 0.16 * mid) * (0.94 + 0.12 * hash01(i, 120));
      const sh = (hash01(i, 121) - 0.5) * 0.08 * U - (i - m) * 0.035 * U;    // the fingers are staggered along the stroke
      const b = [cx + n[0] * o * 0.8 + d[0] * (sh - L / 2), cy + n[1] * o * 0.8 + d[1] * (sh - L / 2)];
      const t = [cx + n[0] * o * 1.2 + d[0] * (sh + L / 2), cy + n[1] * o * 1.2 + d[1] * (sh + L / 2)];
      const bow = -0.075 * L, q = [(b[0] + t[0]) / 2 + n[0] * bow, (b[1] + t[1]) / 2 + n[1] * bow];
      const P = [], N = [], jl = [], jr = [];
      for (let k = 0; k <= CLAW_K; k++) {
        const f = k / CLAW_K, p = qpt(b, q, t, f);
        const dx = 2 * (1 - f) * (q[0] - b[0]) + 2 * f * (t[0] - q[0]), dy = 2 * (1 - f) * (q[1] - b[1]) + 2 * f * (t[1] - q[1]), l = Math.hypot(dx, dy) || 1;
        P.push(p); N.push([-dy / l, dx / l]);
        // the torn edges: a coarse wander and a fine fibre break, fixed per gash, different on each side
        jl.push((vn2(f * 7, i * 3.1, 131) - 0.5) * 0.55 + (hash01(k + i * 97, 132) - 0.5) * 0.35);
        jr.push((vn2(f * 7, i * 3.1 + 40, 133) - 0.5) * 0.55 + (hash01(k + i * 97, 134) - 0.5) * 0.35);
      }
      gs.push({ i, P, N, jl, jr, wm: U * (0.042 + 0.016 * mid) * (first ? 2.3 : 1), t0: first ? 0.6 + 0.022 * i : s * 0.12 + 0.034 * i, dur: 0.13 });   // (w87) first visit: a faster strike (was 0.2 s per slash)
    }
    // the eyes: level with each other, on the two middle gashes a little above the centre
    const ey = cy - U * 0.05, eyes = [];
    for (const g of [gs[1], gs[2]]) {
      let best = 0; for (let k = 0; k <= CLAW_K; k++) if (Math.abs(g.P[k][1] - ey) < Math.abs(g.P[best][1] - ey)) best = k;
      eyes.push({ g, k: best, x: g.P[best][0], y: g.P[best][1] });
    }
    eyes.sort((p, q) => p.x - q.x);
    // the flaps: two or three curled lips of torn paper per gash, on alternating sides
    const flaps = [];
    for (const g of gs) {
      const nf = first ? 2 : 1 + (hash01(g.i, 140) < 0.6 ? 1 : 0);
      for (let j = 0; j < nf; j++) {
        const ka = 0.15 + 0.7 * (j / nf) + 0.12 * hash01(g.i * 5 + j, 141), kb = Math.min(0.9, ka + (first ? 0.18 : 0.12) + 0.08 * hash01(g.i * 5 + j, 142));
        flaps.push({ g, ka, kb, side: (g.i + j) % 2 ? 1 : -1, len: (first ? 0.8 : 0.35) + 0.3 * hash01(g.i * 5 + j, 143), seed: g.i * 11 + j * 3 + 150,
          fly: { a: 0, v: 0.25 + 0.35 * hash01(g.i * 5 + j, 144), vr: (hash01(g.i * 5 + j, 145) - 0.5) * 9, vz: 0.6 + 0.5 * hash01(g.i * 5 + j, 146) } });
      }
    }
    // (5の7 追記) the lightning is gone (owner: no thunder). The first visit's torn bits: small scraps knocked off the edges
    // as each claw passes, falling and fluttering down over the paper
    const chips = [];
    if (first) for (const g of gs) for (let j = 0; j < 10; j++) {
      const h = (q) => hash01(g.i * 17 + j, q), f = 0.12 + 0.76 * h(210), k = Math.round(f * CLAW_K), sd = h(211) < 0.5 ? 1 : -1;
      chips.push({ g, k, sd, t0: g.t0 + g.dur * (1 - Math.pow(1 - f, 1 / 2.2)), r: U * (0.006 + 0.017 * h(212) * h(212)), ar: 0.5 + 0.8 * h(213),
        v: [(h(214) - 0.5) * U * 0.5, -U * (0.08 + 0.2 * h(215))], spin: (h(216) - 0.5) * 14, tum: 4 + 6 * h(217), ph: h(218) * 6.3 });
    }
    // (w87) the ink the claws throw (first visit): a blot where each claw digs in, dry-brush streaks running on past each
    // slash's end, barbs raked off its sides, and drops flung ahead and out. All fixed here; drawInkHit shows each once the
    // claw's point has passed its place. an: direction, l: length, w: width, t: when (claw clock)
    const inkHit = [];
    if (first) for (const g of gs) {
      const h = (j, q) => hash01(g.i * 53 + j, q), tanAt = (k) => { const nn = g.N[k]; return Math.atan2(-nn[0], nn[1]); };
      const tAt = (f) => g.t0 + g.dur * (1 - Math.pow(1 - f, 1 / 2.2));
      const P0 = g.P[0], PE = g.P[CLAW_K], aE = tanAt(CLAW_K);
      inkHit.push({ kind: 'blot', x: P0[0], y: P0[1], r: U * (0.02 + 0.012 * h(0, 300)), t: g.t0 - 0.02, seed: g.i * 7 + 301 });
      for (let j = 0; j < 7; j++) {
        const an = aE + (h(j, 302) - 0.5) * 0.3, off = (h(j, 303) - 0.5) * g.wm * 0.22;
        inkHit.push({ kind: 'streak', x: PE[0] - Math.sin(aE) * off - Math.cos(aE) * U * 0.05, y: PE[1] + Math.cos(aE) * off - Math.sin(aE) * U * 0.05, an,
          l: U * (0.1 + 0.3 * h(j, 304) * h(j, 304)), w: U * (0.004 + 0.012 * h(j, 305)), t: tAt(1) - 0.02, al: 0.6 + 0.4 * h(j, 306) });
      }
      for (let j = 0; j < 18; j++) {
        const f = 0.05 + 0.9 * (j + h(j, 310)) / 18, k = Math.round(f * CLAW_K), sd = j % 2 ? 1 : -1, nn = g.N[k], hw = 0.5 * g.wm * gashW(f) * 1.3;
        const an = tanAt(k) + sd * (0.22 + 0.4 * h(j, 311));
        inkHit.push({ kind: 'streak', x: g.P[k][0] + nn[0] * hw * sd, y: g.P[k][1] + nn[1] * hw * sd, an,
          l: U * (0.03 + 0.1 * h(j, 312) * h(j, 312)), w: U * (0.003 + 0.009 * h(j, 313)), t: tAt(f), al: 0.55 + 0.45 * h(j, 314) });
      }
      for (let j = 0; j < 30; j++) {
        const f = Math.pow(h(j, 320), 0.6), k = Math.round(f * CLAW_K), sd = h(j, 321) < 0.5 ? 1 : -1;
        const an = tanAt(k) + sd * (0.12 + 0.95 * h(j, 322) * h(j, 322)), dist = U * (0.07 + 0.36 * h(j, 323) * h(j, 323)) * (0.6 + 0.8 * f);
        inkHit.push({ kind: 'drop', x: g.P[k][0], y: g.P[k][1], an, dist, r: U * (0.0022 + 0.011 * Math.pow(h(j, 324), 3)), st: 1.3 + 2.2 * h(j, 325), t: tAt(f), seed: g.i * 97 + j });
      }
    }
    // the eye: one, across the middle of the gashes (only the eye, its lids and the scales round it show through)
    const eye1 = first ? { x: cx + n[0] * U * 0.005, y: cy - U * 0.01, R: U * 0.3 } : null;
    // (F4) the box round all gashes (with room for their widest opening), so the scales behind are drawn only there
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const g of gs) for (const p of g.P) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const pad = U * 0.12;
    return { cx, cy, U, d, n, sp, gs, eyes: first ? [] : eyes, flaps, s, first, chips, eye1, inkHit,
      bx: (x0 + x1) / 2, by: (y0 + y1) / 2, bw: x1 - x0 + pad * 2, bh: y1 - y0 + pad * 2,
      eyeAt: first ? 2.2 : s * 0.8, sounds: {}, jolts: [] };
  }
  const easeBack = (x) => { x = clamp(x) - 1; return 1 + 2.5 * x * x * x + 1.5 * x * x; };
  const gashW = (f) => f <= 0 || f >= 1 ? 0 : Math.pow(f, 0.6) * (1 - f) / 0.347;
  // the half-width of gash g at sample k (0 until the claw's point has passed it), and how far the point has run
  function gashHW(g, k, vt, press) {
    const f = k / CLAW_K, tk = g.t0 + g.dur * (1 - Math.pow(1 - f, 1 / 2.2));
    if (vt < tk) return 0;
    // (5の7 追記) the gashes give a little more as the face comes up behind them
    const gape = claw && claw.first ? 1 + 0.2 * sm(clamp((vt - claw.eyeAt) / 0.6)) : 1;
    return 0.5 * g.wm * gashW(f) * easeBack((vt - tk) / 0.2) * (1 + 0.38 * press) * gape;
  }
  // the outline of one gash at time vt (both torn edges), added to the current path
  function gashPath(c, g, vt, press, grow = 0) {
    const L = [], R = [];
    for (let k = 0; k <= CLAW_K; k++) {
      const h = gashHW(g, k, vt, press); if (h <= 0 && k) break;
      const p = g.P[k], nn = g.N[k], hl = h > 0 ? h * (1 + g.jl[k]) + grow : 0, hr = h > 0 ? h * (1 + g.jr[k]) + grow : 0;
      L.push([p[0] + nn[0] * hl, p[1] + nn[1] * hl]); R.push([p[0] - nn[0] * hr, p[1] - nn[1] * hr]);
    }
    if (L.length < 2) return false;
    c.moveTo(L[0][0], L[0][1]); for (const q of L) c.lineTo(q[0], q[1]);
    for (let k = R.length - 1; k >= 0; k--) c.lineTo(R[k][0], R[k][1]);
    c.closePath();
    return true;
  }
  // the eyes' state. Later visits: { I, ry, star } for the two small eyes (they flare, narrow, widen as the head comes).
  // (5の7 追記) the first visit's one huge eye, t from eyeAt: 0..0.6 something stirs (the face comes up, still shut);
  // 0.6 the lid opens and the eye darts round to look straight out (ぎょろ); 0.95 the slit pupil snaps thin (きゅっ);
  // 1.2 the glint (ぎらん); then it holds and stares, and draws back as the head behind winds up to charge (tau)
  function clawEye(vt, press, tau) {
    const t = vt - claw.eyeAt;
    if (t < 0) return null;
    if (claw.first) {
      // (w87, owner 2026-12-12: the eye must really go ぎょろり) 0..0.45 the face comes up, shut; 0.5 the lids snap open
      // wide (in 0.07 s, past full, then settle) on an eye looking off to one side; 0.66..0.8 the eyeball rolls over the top
      // to the far side (ぎょろ) and stops there; 1.06..1.17 it snaps round to the viewer, overshooting (ぎろり); 1.2 the
      // pupil snaps to a slit, the lids lower into a glare and the glint runs (ぎらん); then it stares
      const near = sm(clamp(t / 0.45));
      const wide = t < 0.57 ? 0 : 0.3 * Math.exp(-(t - 0.57) / 0.2), glare = sm(clamp((t - 1.2) / 0.12));
      const open = (sm(clamp((t - 0.5) / 0.07)) * (1 + wide) - 0.2 * glare) * (1 - 0.85 * sm(clamp((tau - 0.15) / 0.3)));
      const r1 = sm(clamp((t - 0.66) / 0.14)), r2 = t > 1.06 ? easeBack((t - 1.06) / 0.11) : 0, still = sm(clamp((t - 1.35) / 0.3));
      const look = (-0.62 + 1.24 * r1) * (1 - r2) + 0.02 * Math.sin(t * 1.7) * still;
      const lookY = (0.3 - 0.75 * Math.sin(Math.PI * r1) - 0.5 * r1) * (1 - r2) + 0.012 * Math.sin(t * 2.9) * still;
      // the pupil: a wide lens while it searches, a thin slit in 0.1 s as it locks on, then it breathes a little
      const pw = 0.42 - (t > 1.18 ? 0.35 * easeBack((t - 1.18) / 0.1) : 0) + 0.012 * Math.sin(t * 2.3) * sm(clamp((t - 1.5) / 0.5)) + 0.02 * press;
      const glint = t < 1.2 ? 0 : Math.exp(-(t - 1.2) / 0.3) * sm(clamp((t - 1.2) / 0.04));
      const lock = t < 1.2 ? 0 : Math.exp(-(t - 1.2) / 0.22);
      const back = tau >= 0 ? sm(clamp(tau / 0.45)) : 0;
      return { near, open, look, lookY, pw, glint, lock, I: (0.75 + 0.25 * Math.min(1, open) + 0.35 * glint) * (1 - 0.7 * back), z: 1 + 0.5 * near - 0.25 * back + 0.07 * lock };
    }
    const on = sm(clamp(t / 0.05));
    return { I: on * (0.6 + 0.4 * Math.exp(-Math.max(0, t - 0.05) / 0.14) + 0.3 * press), ry: 1 - 0.5 * sm(clamp((t - 0.1) / 0.3)) + 0.28 * press,
      star: on * Math.exp(-Math.max(0, t - 0.04) / 0.11) };
  }
  // (w87) the hit-stop: the claw's own clock holds for 0.085 s just as the four slashes land (vt 0.80), then runs a little
  // fast and is level with the opening's clock again by 1.2, so nothing else is delayed and the total length is unchanged
  const CLAW_HIT = 0.80, CLAW_HOLD = 0.085, CLAW_BACK = 1.2;
  // (w87h, owner 2026-12-13 "龍がこっちにつっこむとこいらへん" "トランジションは墨つかってなんかかっこいいつなぎに")
  // the first visit: no head bursting the paper and no charge. As the eye shuts, the black inside the claw marks
  // bleeds out into the paper (each gash swells, its edge soft, with capillary runs splaying out ahead of it) until
  // the sheet is solid ink; the room then sweeps that ink away with one big dry brush stroke (main.js inkWipe)
  const FLOOD = [0.28, 0.85];
  let floodCv = null, floodG = null, floodN = null, floodT = null;
  const fh = (a) => { const v = Math.sin(a * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
  function drawFlood(tau) {
    const k = clamp((tau - FLOOD[0]) / (FLOOD[1] - FLOOD[0]));
    if (k <= 0) return;
    const C = claw, U = C.U, far = Math.hypot(W, H), e = Math.pow(k, 1.7), bk = DPR * RK;
    tf(DPR, 0, 0, DPR, 0, 0);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = ctx.shadowColor = 'rgb(12,10,9)';   // (w87i2) warm ink black, not navy
    const half = U * 0.012 + far * 0.62 * e;          // the swollen gash's half width
    // the capillary runs: many fine threads that taper as they run ahead of the front into the fibres
    for (let gi = 0; gi < C.gs.length; gi++) {
      const P = C.gs[gi].P, n = 44;
      for (let j = 0; j < n; j++) {
        const a = fh(gi * 131 + j), ia = Math.min(P.length - 2, Math.floor(a * (P.length - 1))), q = P[ia], q2 = P[ia + 1];
        let tx = q2[0] - q[0], ty = q2[1] - q[1]; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const sd = fh(gi * 173 + j * 7 + 1) < 0.5 ? -1 : 1, sp = (fh(gi * 29 + j * 3 + 2) - 0.5) * 1.1;
        let dx = -ty * sd + tx * sp, dy = tx * sd + ty * sp; const dl = Math.hypot(dx, dy); dx /= dl; dy /= dl;
        const L = half * 0.9 + U * (0.03 + 0.2 * Math.pow(fh(gi * 57 + j * 11 + 3), 2)) * Math.min(1, k * 4);
        const w0 = U * (0.0012 + 0.004 * fh(gi * 67 + j * 5 + 4)) * (1 + 2 * e);
        // a thin wedge: wide where it leaves the front, a point at its end, a little crooked
        const x0 = q[0] + dx * half * 0.85, y0 = q[1] + dy * half * 0.85, x1 = q[0] + dx * L, y1 = q[1] + dy * L;
        if (L <= half * 0.85) continue;
        const wob = (L - half * 0.85) * 0.25 * (fh(gi * 41 + j) - 0.5), mx = (x0 + x1) / 2 - dy * wob, my = (y0 + y1) / 2 + dx * wob;
        ctx.globalAlpha = 0.75;
        ctx.beginPath(); ctx.moveTo(x0 - dy * w0, y0 + dx * w0); ctx.quadraticCurveTo(mx - dy * w0 * 0.4, my + dx * w0 * 0.4, x1, y1);
        ctx.quadraticCurveTo(mx + dy * w0 * 0.4, my - dx * w0 * 0.4, x0 + dy * w0, y0 - dx * w0); ctx.closePath(); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // (w87i, owner 2026-12-13 "その前の画面暗くなるやつはもっと墨感だしてほしい") the gashes swell into the paper as ink
    // soaking along its fibres, not a blurred shadow: a soft mask of the swollen gashes (half resolution), cut against a
    // fibre noise so the front is ragged and grainy, a pale-ink halo ahead of it (淡墨), the ink inside uneven
    // (濃淡, blotches where it pooled) and darkest in a tide line just behind the front
    {
      const sc = 2, fw = Math.ceil(W / sc), fhh = Math.ceil(H / sc);
      if (!floodCv || floodCv.width !== fw || floodCv.height !== fhh) {
        floodCv = mk(fw, fhh); floodG = floodCv.getContext('2d', { willReadFrequently: true });
        floodN = new Float32Array(fw * fhh); floodT = new Float32Array(fw * fhh);
        for (let y = 0; y < fhh; y++) for (let x = 0; x < fw; x++) {
          const X = x * sc, Y = y * sc, i = y * fw + x;
          // fibres: streaks in two crossing directions plus a fine grain
          const f1 = vn2((X * 0.8 + Y * 0.6) / 3, (Y * 0.8 - X * 0.6) / 16, 9301), f2 = vn2((X * 0.5 - Y * 0.87) / 3, (Y * 0.5 + X * 0.87) / 14, 9302);
          floodN[i] = 0.45 * Math.max(f1, f2) + 0.3 * vn2(X / 1.6, Y / 1.6, 9303) + 0.25 * vn2(X / 7, Y / 7, 9304);
          floodT[i] = 0.6 * vn2(X / 60, Y / 60, 9305) + 0.4 * vn2(X / 18, Y / 18, 9306);
        }
      }
      const g = floodG;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, fw, fhh);
      g.setTransform(1 / sc, 0, 0, 1 / sc, 0, 0); g.lineCap = g.lineJoin = 'round';
      g.strokeStyle = g.fillStyle = g.shadowColor = '#fff'; g.shadowBlur = (U * 0.03 + far * 0.05 * e) / sc;
      g.beginPath();   // one path, one blur (a blur per disc cost the frame rate)
      for (let gi = 0; gi < C.gs.length; gi++) {
        const P = C.gs[gi].P;
        // (w87i2: the swollen gashes kept straight ruled edges) each gash is subdivided and pushed sideways by a slow noise,
        // and drawn as a run of discs whose radius swells and shrinks, so the front bulges and pinches like soaking ink
        for (let i = 0; i + 1 < P.length; i++) {
          const a = P[i], b = P[i + 1], sl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / sl, ny = (b[0] - a[0]) / sl;
          const ns = Math.max(2, Math.ceil(sl / Math.max(4, half * 0.25)));
          for (let k2 = 0; k2 < ns; k2++) {
            const u = (k2 + 0.5) / ns, x = a[0] + (b[0] - a[0]) * u, y = a[1] + (b[1] - a[1]) * u, sd = (i + u) * 0.9;
            const off = (vn2(sd, gi * 7.3, 9311) - 0.5) * (half * 0.5 + U * 0.02);
            const r = half * (0.7 + 0.6 * vn2(sd * 1.7, gi * 3.1, 9312));
            const cx = x + nx * off, cy = y + ny * off, rr = Math.max(1, r); g.moveTo(cx + rr, cy); g.arc(cx, cy, rr, 0, Math.PI * 2);
          }
        }
      }
      g.fill('nonzero');
      g.shadowBlur = 0;
      const im = g.getImageData(0, 0, fw, fhh), d = im.data, N = floodN, T = floodT;
      const ss = (a0, a1, x) => { x = (x - a0) / (a1 - a0); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
      for (let i = 0, j = 0; i < N.length; i++, j += 4) {
        const v = d[j + 3] / 255;
        if (v < 0.04) { d[j + 3] = 0; continue; }
        // (w87i2, the first pass read as flat navy bands with clean edges) the front wanders in lobes (T) and frays
        // along the fibres (N); ahead of it only the fibres take the ink (a feathered 滲み, not a grey haze)
        const vv = v + (N[i] - 0.5) * 0.5 + (T[i] - 0.5) * 0.34;
        const core = ss(0.5, 0.54, vv), fib = ss(0.28, 0.5, vv) * ss(0.56, 0.72, N[i]) * 0.85;
        const tide = core * (1 - ss(0.54, 0.7, vv));          // the pooled line just behind the front
        const tone = core * (1 - tide) * (0.35 + 0.65 * T[i]) * (0.8 + 0.4 * N[i]);   // 濃淡: greyer where the ink thinned
        const a = Math.max(core, fib);
        d[j] = 10 + 22 * tone; d[j + 1] = 9 + 20 * tone; d[j + 2] = 8 + 18 * tone; d[j + 3] = 255 * a;
      }
      g.setTransform(1, 0, 0, 1, 0, 0); g.putImageData(im, 0, 0);
      ctx.drawImage(floodCv, 0, 0, W, H);
    }
    // the last of the white goes at once: the sheet is solid ink by k = 0.9
    const all = sm(clamp((k - 0.62) / 0.28));
    if (all > 0) { ctx.fillStyle = 'rgb(7,6,10)'; ctx.globalAlpha = all; ctx.fillRect(-20, -20, W + 40, H + 40); }   // (the black the room's wipe starts from)
    ctx.restore();
    if (k >= 0.92 && !window.__shoBlack) window.__shoBlack = performance.now();
  }
  function clawClock(vt) {
    if (!claw || !claw.first || vt <= CLAW_HIT || vt >= CLAW_BACK) return vt;
    if (vt < CLAW_HIT + CLAW_HOLD) return CLAW_HIT;
    return CLAW_HIT + (vt - CLAW_HIT - CLAW_HOLD) * (CLAW_BACK - CLAW_HIT) / (CLAW_BACK - CLAW_HIT - CLAW_HOLD);
  }
  // (w87) the thrown ink, on the paper under the slashes
  function drawInkHit(vt) {
    const C = claw;
    ctx.fillStyle = `rgb(${INK})`;
    for (const q of C.inkHit) {
      const t = vt - q.t; if (t <= 0) continue;
      if (q.kind === 'streak') {
        // a dry-brush stroke: full at the root, running out to a point; it shoots out in 0.06 s
        const k = 1 - Math.pow(1 - clamp(t / 0.06), 3), l = q.l * k, ca = Math.cos(q.an), sa = Math.sin(q.an), w = q.w * 0.5;
        ctx.globalAlpha = q.al;
        ctx.beginPath(); ctx.moveTo(q.x - sa * w, q.y + ca * w); ctx.quadraticCurveTo(q.x + ca * l * 0.5 - sa * w * 0.7, q.y + sa * l * 0.5 + ca * w * 0.7, q.x + ca * l, q.y + sa * l);
        ctx.quadraticCurveTo(q.x + ca * l * 0.5 + sa * w * 0.7, q.y + sa * l * 0.5 - ca * w * 0.7, q.x + sa * w, q.y - ca * w); ctx.closePath(); ctx.fill();
      } else if (q.kind === 'drop') {
        // flung out fast, slowed, then it lies where it lands: stretched along its flight, rounder once it has landed
        const k = 1 - Math.pow(1 - clamp(t / 0.16), 3), x = q.x + Math.cos(q.an) * q.dist * k, y = q.y + Math.sin(q.an) * q.dist * k;
        const st = q.st * (1 + 1.5 * (1 - k));
        ctx.globalAlpha = 0.92;
        ctx.save(); ctx.translate(x, y); ctx.rotate(q.an); ctx.beginPath(); ctx.ellipse(0, 0, q.r * st, q.r, 0, 0, Math.PI * 2); ctx.fill();
        if (q.r > C.U * 0.006) { ctx.beginPath(); ctx.moveTo(-q.r * st * 0.6, -q.r * 0.7); ctx.lineTo(-q.r * st * (1.8 + hash01(q.seed, 330)), 0); ctx.lineTo(-q.r * st * 0.6, q.r * 0.7); ctx.closePath(); ctx.fill(); }
        ctx.restore();
      } else {
        const k = sm(clamp(t / 0.08));
        ctx.globalAlpha = 0.95;
        ctx.beginPath();
        for (let j = 0; j < 7; j++) {
          const an = j / 7 * Math.PI * 2 + hash01(q.seed + j, 331), rr = q.r * k * (0.35 + 0.5 * hash01(q.seed + j, 332)), o = q.r * k * 0.55 * hash01(q.seed + j, 333);
          ctx.moveTo(q.x + Math.cos(an) * o + rr, q.y + Math.sin(an) * o); ctx.arc(q.x + Math.cos(an) * o, q.y + Math.sin(an) * o, rr, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  // (5の7 追記) the wind-up: before the rip each claw tip digs into the paper (a dark pit) and the paper goes taut ahead
  // of it (fine creases fanning out along the stroke)
  function drawTension(vt) {
    const C = claw, U = C.U, t0 = C.gs[0].t0;
    if (vt < 0.02 || vt > t0 + 0.1) return;
    const k = sm(clamp((vt - 0.02) / (t0 - 0.08))) * (1 - sm(clamp((vt - t0) / 0.1)));
    if (k < 0.01) return;
    for (const g of C.gs) {
      const p = g.P[1], q = g.P[6], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, ux = (q[0] - p[0]) / l, uy = (q[1] - p[1]) / l;
      const r = U * 0.016 * (0.4 + 0.6 * k), pg = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], r);
      pg.addColorStop(0, `rgba(${INK},${0.75 * k})`); pg.addColorStop(0.45, `rgba(${INK},${0.25 * k})`); pg.addColorStop(1, `rgba(${INK},0)`);
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = Math.max(0.7, U * 0.0012);
      for (let j = -2; j <= 2; j++) {
        const an = j * 0.13 + (hash01(g.i * 9 + j, 220) - 0.5) * 0.08, ca = Math.cos(an), sa = Math.sin(an);
        const dx = ux * ca - uy * sa, dy = uy * ca + ux * sa, L = U * (0.05 + 0.06 * hash01(g.i * 9 + j, 221)) * k;
        const x0 = p[0] + dx * r * 0.5, y0 = p[1] + dy * r * 0.5;
        ctx.strokeStyle = `rgba(${INK},${0.22 * k})`; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + dx * L, y0 + dy * L); ctx.stroke();
        ctx.strokeStyle = `rgba(255,252,242,${0.5 * k})`; ctx.beginPath(); ctx.moveTo(x0 - dy * 1.2, y0 + dx * 1.2); ctx.lineTo(x0 + dx * L * 0.8 - dy * 1.2, y0 + dy * L * 0.8 + dx * 1.2); ctx.stroke();
      }
    }
  }
  // (5の7 追記) the torn scraps falling from the edges (on the paper, under the flaps)
  function drawChips(vt) {
    const C = claw, U = C.U;
    for (const c of C.chips) {
      const t = vt - c.t0; if (t < 0 || t > 2.2) continue;
      const a = 1 - sm(clamp((t - 1.5) / 0.7)); if (a < 0.01) continue;
      const g = c.g, p = g.P[c.k], nn = g.N[c.k], h0 = 0.5 * g.wm * gashW(c.k / CLAW_K) * c.sd;
      // knocked out sideways, slowed by the air, then drifting down with a sway
      const dr = 1 - Math.exp(-t * 3);
      const x = p[0] + nn[0] * h0 + c.v[0] * dr / 3 + Math.sin(t * 5 + c.ph) * U * 0.012 * Math.min(1, t * 2);
      const y = p[1] + nn[1] * h0 + c.v[1] * dr / 3 + U * 0.16 * t * t / (1 + 0.35 * t);
      ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(c.spin * t * 0.3 + c.ph);
      ctx.scale(1, Math.max(0.12, Math.abs(Math.cos(c.tum * t + c.ph))));
      const r = c.r, sh = Math.cos(c.tum * t + c.ph) < 0 ? 196 : 238;
      ctx.beginPath(); ctx.moveTo(-r, -r * c.ar * 0.6); ctx.lineTo(r * 0.7, -r * c.ar); ctx.lineTo(r, r * c.ar * 0.5); ctx.lineTo(-r * 0.4, r * c.ar); ctx.closePath();
      ctx.fillStyle = `rgb(${sh},${Math.round(sh * 0.965)},${Math.round(sh * 0.9)})`; ctx.fill();
      ctx.strokeStyle = `rgba(${INK},0.45)`; ctx.lineWidth = Math.max(0.6, r * 0.12); ctx.stroke();
      ctx.restore();
    }
  }
  // the scales of what is behind: crescents on a grid in the head's frame; lit by a slow band of light (b) or flat
  function scaleGrid(C, S2, ox, oy, nu, nv, aBase, aBand, sweep, rgb) {
    const ang = Math.atan2(C.d[1], C.d[0]);
    ctx.lineWidth = Math.max(1, S2 * 0.09);
    if (!aBand) {
      ctx.strokeStyle = `rgba(${rgb},${aBase})`; ctx.beginPath();
      for (let iv = -nv; iv <= nv; iv++) for (let iu = -nu; iu <= nu; iu++) {
        const uu = iu * S2 + (iv & 1 ? S2 / 2 : 0), vv = iv * S2 * 0.62;
        const x = ox + C.d[0] * uu + C.n[0] * vv, y = oy + C.d[1] * uu + C.n[1] * vv;
        ctx.moveTo(x + Math.cos(ang + 0.5) * S2 * 0.6, y + Math.sin(ang + 0.5) * S2 * 0.6); ctx.arc(x, y, S2 * 0.6, ang + 0.5, ang + Math.PI - 0.5);
      }
      ctx.stroke(); return;
    }
    for (let iv = -nv; iv <= nv; iv++) for (let iu = -nu; iu <= nu; iu++) {
      const uu = iu * S2 + (iv & 1 ? S2 / 2 : 0), vv = iv * S2 * 0.62;
      const x = ox + C.d[0] * uu + C.n[0] * vv, y = oy + C.d[1] * uu + C.n[1] * vv;
      const a = aBase + aBand * Math.exp(-Math.pow((uu - sweep) / (C.U * 0.12), 2));
      if (a < 0.03) continue;
      ctx.strokeStyle = `rgba(${rgb},${a})`;
      ctx.beginPath(); ctx.arc(x, y, S2 * 0.6, ang + 0.5, ang + Math.PI - 0.5); ctx.stroke();
    }
  }
  // (F4 2026-12-10) the first visit's dark behind the gashes: overlapping scales of a body, drawn back to front so each
  // row's rounded edge lies over the next row's root, almost black, caught only where light reaches them (the eye's own
  // glow and one slow dim band). The whole layer slides slowly along the body and ripples as it breathes; scales keep
  // their own jitter as they slide (indexed by their place on the body, not on the screen), so nothing pops.
  // light(x, y, uu) -> 0..1. far: a cheap layer of rim strokes only.
  // each scale is stamped from a small pre-drawn picture (one per light level; the body's angle is fixed for the stage),
  // so the hundreds of scales per frame cost a drawImage each instead of a path of ellipses
  const scaleSpr = { far: null, near: null };
  function scaleSprites(far, S, ang, px) {
    const old = scaleSpr[far ? 'far' : 'near'], sp = S * px;
    if (old && old.ang === ang && sp > old.sp * 0.8 && sp < old.sp * 1.25) return old;
    const w = S * 0.56, hh = S * 0.5, lw = far ? Math.max(0.8 / px, S * 0.07) : S * 0.12;
    const R = Math.hypot(w * 1.12 + lw, Math.max(hh, w * 0.86 + S * 0.15) + lw) + 2 / px, n = Math.ceil(2 * R * px);
    const draw = (fn) => { const cvs = mk(n, n), g = cvs.getContext('2d'); g.setTransform(px, 0, 0, px, n / 2, n / 2); g.rotate(ang);
      g.lineJoin = 'round'; g.lineCap = 'round'; fn(g); return cvs; };
    const ca = Math.cos(Math.PI * 0.85), sa = Math.sin(Math.PI * 0.85), cb = Math.cos(Math.PI * 0.95), sb = Math.sin(Math.PI * 0.95);
    const out = { ang, sp, R, w, lv: [], shadow: null };
    if (far) {
      for (let j = 0; j < 4; j++) out.lv.push(draw((g) => {
        g.strokeStyle = `rgba(150,112,66,${0.12 * (j + 0.5) / 4})`; g.lineWidth = lw; g.beginPath();
        g.moveTo(ca * w, sa * 0.78 * w); g.ellipse(0, 0, w, w * 0.78, 0, Math.PI * 0.85, Math.PI * 0.15, true); g.stroke();
      }));
    } else {
      out.shadow = draw((g) => {
        g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = S * 0.12; g.beginPath();
        g.moveTo(cb * w, sb * 0.78 * w + S * 0.07); g.ellipse(0, S * 0.07, w, w * 0.78, 0, Math.PI * 0.95, Math.PI * 0.05, true); g.stroke();
      });
      // (w87f, owner "もっと墨龍にして") ink scales: a flat sumi fill (neutral, not reptile brown) and the rim as one
      // tapered brush crescent (thick in the middle, thin at the ends), pale washi-grey
      // (w87g, owner 2026-12-13 "まだ墨龍感たりひん") no cut-out crescent: the scale's rim is a dry brush (kasure), a
      // dozen broken hair strokes of grey ink of uneven length and weight, over a cool sumi body
      for (let j = 0; j < 6; j++) out.lv.push(draw((g) => {
        const L = (j + 0.5) / 6;
        g.fillStyle = `rgb(${Math.round(7 + 16 * L)},${Math.round(7 + 15 * L)},${Math.round(8 + 15 * L)})`; g.beginPath();
        g.moveTo(-w, -hh); g.lineTo(-w, 0); g.ellipse(0, 0, w, w * 0.78, 0, Math.PI, 0, true); g.lineTo(w, -hh); g.closePath(); g.fill();
        for (let k = 0; k < 12; k++) {
          const h1 = hash01(k + j * 17, 260), h2 = hash01(k + j * 17, 261), h3 = hash01(k + j * 17, 262), rk = 0.8 + 0.2 * h1;
          g.strokeStyle = `rgba(${Math.round(150 + 60 * L)},${Math.round(146 + 56 * L)},${Math.round(136 + 48 * L)},${(0.15 + 0.6 * h3) * L})`;
          g.lineWidth = S * (0.008 + 0.03 * h2 * h2);
          g.beginPath(); g.ellipse(0, -S * 0.05 * (1 - rk), w * rk, w * 0.78 * rk, 0, Math.PI * (0.94 - 0.3 * h2), Math.PI * (0.06 + 0.3 * h1), true); g.stroke();
        }
      }));
    }
    return (scaleSpr[far ? 'far' : 'near'] = out);
  }
  function bodyScales(c, C, S, ox, oy, vt, speed, light, far, px) {
    const d0 = C.d[0], d1 = C.d[1], p0 = -d1, p1 = d0, ang = Math.atan2(d1, d0), NL = far ? 4 : 6;
    const rowH = S * 0.55, spr = scaleSprites(far, S, ang, px), f = S / (spr.sp / px);
    // only as far out as light can reach (the far layer is lit round the middle only)
    const ext = Math.min(Math.hypot(C.bw, C.bh) * 0.5, far ? C.U * 0.5 : Infinity) + S * 2, nu = Math.ceil(ext / S), nv = Math.ceil(ext / rowH);
    const tot = vt * S * speed, k0 = Math.floor(tot / S), fr = tot - k0 * S;
    const bx = C.bx + ox, by = C.by + oy, row = [];
    // back to front, one row at a time: the row's shadows, then its scales; the next row up then lies over this one
    for (let iv = nv; iv >= -nv; iv--) {
      row.length = 0;
      for (let iu = -nu; iu <= nu; iu++) {
        const id = iu - k0, sd = id * 37 + iv * 101;
        const uu = iu * S + fr + (iv & 1 ? S / 2 : 0) + (hash01(sd, 240) - 0.5) * S * (far ? 0.22 : 0.5);
        const vv = iv * rowH + (hash01(sd, 241) - 0.5) * S * (far ? 0.12 : 0.34) + Math.sin(vt * 1.1 + uu / C.U * 7 + iv * 0.4) * S * 0.05;
        const x = bx + d0 * uu + p0 * vv, y = by + d1 * uu + p1 * vv;
        if (x < -S * 2 || y < -S * 2 || x > W + S * 2 || y > H + S * 2) continue;   // (w87) off the screen: not drawn
        const L = light(x, y, uu) * (0.75 + 0.5 * hash01(sd, 242));
        if (L < 0.03) continue;
        const r = spr.R * f * (far ? 0.9 + 0.2 * hash01(sd, 243) : 0.7 + 0.6 * hash01(sd, 243));   // (w87i) near scales loose, not a grid
        row.push(x, y, r, Math.min(NL - 1, Math.floor(L * NL)));
      }
      if (!far) for (let i = 0; i < row.length; i += 4) c.drawImage(spr.shadow, row[i] - row[i + 2], row[i + 1] - row[i + 2], row[i + 2] * 2, row[i + 2] * 2);
      for (let i = 0; i < row.length; i += 4) c.drawImage(spr.lv[row[i + 3]], row[i] - row[i + 2], row[i + 1] - row[i + 2], row[i + 2] * 2, row[i + 2] * 2);
    }
  }
  // (F5 2026-12-10) the huge eye seen through the gashes: it sits in a dark socket among the scales; a deep amber iris
  // with soft mottling (no drawn fibres), a slit pupil shaped like a lens that narrows, and a wet sheen (a broad soft
  // reflection under the upper lid, one small window highlight, a wet line on the lower lid). The glint (ぎらん) is the
  // sheen running across the eye and the window brightening; no rays, no star, no flare beyond the eye.
  function bigEye(C, E, ox, oy) {
    // (w87f, owner 2026-12-12 "だいぶほんものの爬虫類みたい…もっと墨龍にして") the eye is painted, not modelled: washi-white
    // ground washed with ink toward the corners, a flat vermilion iris with a ragged brush ring, a solid ink slit,
    // tapered brush lids and dry-brush hairs; no gloss, no wet sheen, no window highlight. The glint (E.glint) is a
    // gold stroke running along the upper lid.
    const R = C.eye1.R * E.z, ry = R * 0.44, x = C.eye1.x + ox, y = C.eye1.y + oy, I = E.I;
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.06);
    const so = ctx.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 1.45);
    so.addColorStop(0, 'rgba(3,2,2,0.92)'); so.addColorStop(1, 'rgba(3,2,2,0)');
    ctx.save(); ctx.scale(1, 0.62); ctx.fillStyle = so; ctx.beginPath(); ctx.arc(0, 0, R * 1.45, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    const top = ry * Math.max(0.02, E.open), bot = ry * 0.82 * Math.max(0.02, E.open);
    const upper = () => { ctx.moveTo(-R, ry * 0.06); ctx.bezierCurveTo(-R * 0.5, -top * 1.3, R * 0.45, -top * 1.32, R, -ry * 0.1); };
    const almond = () => {
      ctx.beginPath(); upper();
      ctx.bezierCurveTo(R * 0.5, bot * 1.25, -R * 0.45, bot * 1.28, -R, ry * 0.06); ctx.closePath();
    };
    const ragged = (cx, cy, r, n, amp, seed) => {   // a circle with a brush-torn edge
      const pt = (j) => { const a = j / n * Math.PI * 2, rr = r * (1 + amp * (hash01(j % n, seed) - 0.5)); return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]; };
      ctx.beginPath();
      for (let j = 0; j <= n; j++) {   // (w87i) through the midpoints: a soft brush edge, not a polygon
        const A = pt(j), B = pt(j + 1), mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
        if (j) ctx.quadraticCurveTo(A[0], A[1], mx, my); else ctx.moveTo(mx, my);
      }
      ctx.closePath();
    };
    if (E.open > 0.02) {
      ctx.save(); almond(); ctx.clip();
      const lx = E.look * R * 0.62, ly = (E.lookY || 0) * ry * 0.42, Ri = ry * 1.08, lk = E.lock || 0;
      // washi ground, the ink wash pooling toward the corners (flat tones, not a shaded ball)
      // (w87i, owner 2026-12-13 "目とかその周辺のもまだリアルすぎるから墨龍によせて") the white of the eye is the paper
      // left bare; the corners are dry brush strokes dragged in from the lids (no rounded, ball-like shading)
      ctx.fillStyle = 'rgb(214,203,180)'; ctx.fillRect(-R, -ry * 1.5, R * 2, ry * 3);
      ctx.lineCap = 'round';
      for (const sd of [-1, 1]) for (let j = 0; j < 16; j++) {
        const h1 = hash01(j + (sd > 0 ? 40 : 0), 270), h2 = hash01(j + (sd > 0 ? 40 : 0), 271), yy = (j / 15 - 0.5) * ry * 2.2;
        ctx.strokeStyle = `rgba(16,12,10,${0.2 + 0.45 * h2})`; ctx.lineWidth = ry * (0.04 + 0.1 * h1);
        ctx.beginPath(); ctx.moveTo(sd * R * 1.02, yy); ctx.lineTo(sd * R * (0.62 - 0.3 * h1 * h2), yy + ry * 0.12 * (h2 - 0.5)); ctx.stroke();
      }
      ctx.save(); ctx.translate(0, ly);
      // the ink ring (ragged), the flat vermilion, and a paler wash of vermilion off-centre
      // (w87g, owner 2026-12-13 "まだ墨龍感たりひん") the vermilion is a wash, not a flat fill: deep at the ink ring and
      // paling to the middle, its edge bled soft into the ink, mottled with a few darker blots where the pigment pooled
      ctx.fillStyle = 'rgb(12,8,7)'; ragged(lx, 0, Ri * 1.06, 26, 0.14, 250); ctx.fill();
      const vr = Math.round(186 + 30 * lk), vg = Math.round(40 + 24 * Math.min(1, I) + 30 * lk);
      for (let j = 0; j < 5; j++) {   // the bleed: each wash a little off, the edges where they overlap darker
        const a = hash01(j, 272) * 6.283, o = Ri * 0.06 * hash01(j, 273);
        ctx.fillStyle = `rgba(${vr},${vg},26,${j ? 0.42 : 0.9})`; ragged(lx + Math.cos(a) * o, Math.sin(a) * o, Ri * (0.86 - 0.08 * j), 18, 0.18, 251 + j * 3); ctx.fill();
      }
      // an inner ink ring, as in the eyes of painted dragons: one broken brush circle, not a closed line
      ctx.strokeStyle = 'rgba(26,8,6,0.8)'; ctx.lineWidth = Ri * 0.07; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(lx, 0, Ri * 0.6, 3.6, 3.6 + 4.6); ctx.stroke();
      for (let j = 0; j < 6; j++) {
        const a = hash01(j, 257) * Math.PI * 2, rr = Ri * (0.35 + 0.4 * hash01(j, 258));
        ctx.fillStyle = `rgba(110,18,12,${0.12 + 0.14 * hash01(j, 259)})`;
        ragged(lx + Math.cos(a) * rr, Math.sin(a) * rr, Ri * (0.12 + 0.14 * hash01(j, 263)), 14, 0.5, 264 + j); ctx.fill();
      }
      // (w87g) a round ink pupil, as in a painted dragon (a slit reads as a real reptile); it tightens with E.pw
      const pr = Ri * (0.2 + 0.5 * Math.max(0.045, E.pw));
      ctx.fillStyle = 'rgb(6,4,4)'; ragged(lx, 0, pr, 14, 0.24, 266); ctx.fill();
      ctx.restore();
      // a flat ink shadow under the upper lid (one tone, hard edge)
      ctx.save(); ctx.translate(0, top * 0.28); ctx.fillStyle = 'rgba(12,8,7,0.5)';
      ctx.beginPath(); upper(); ctx.lineTo(R, -ry * 1.6); ctx.lineTo(-R, -ry * 1.6); ctx.closePath(); ctx.fill(); ctx.restore();
      ctx.restore();
    }
    // the lids: brush strokes, thick in the middle and tapering to the corners
    ctx.globalAlpha = 0.15 + 0.85 * sm(clamp(E.open * 4));
    const lw = Math.max(2, R * 0.1);
    ctx.fillStyle = 'rgb(6,4,4)';
    ctx.beginPath(); ctx.moveTo(-R * 1.08, ry * 0.1);
    ctx.bezierCurveTo(-R * 0.5, -top * 1.3 - lw, R * 0.45, -top * 1.32 - lw * 1.1, R * 1.1, -ry * 0.16);
    ctx.bezierCurveTo(R * 0.45, -top * 1.32 + lw * 0.2, -R * 0.5, -top * 1.3 + lw * 0.2, -R * 1.08, ry * 0.1); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-R * 0.98, ry * 0.08);
    ctx.bezierCurveTo(-R * 0.45, bot * 1.28 + lw * 0.45, R * 0.5, bot * 1.25 + lw * 0.4, R * 0.98, -ry * 0.1);
    ctx.bezierCurveTo(R * 0.5, bot * 1.25 - lw * 0.05, -R * 0.45, bot * 1.28 - lw * 0.05, -R * 0.98, ry * 0.08); ctx.fill();
    // (w87i) kasure along the lids: broken hair strokes that leave paper showing through at the lid's edge
    ctx.lineCap = 'round';
    for (let j = 0; j < 22; j++) {
      const h1 = hash01(j, 274), h2 = hash01(j, 275), up = j < 13, u0 = -0.95 + 1.9 * h1, u1 = Math.min(1.05, u0 + 0.25 + 0.5 * h2);
      const yOf = (u) => up ? -(top * 1.3 + lw * (0.6 + 0.9 * h2)) * (1 - u * u) - ry * 0.05 * u : (bot * 1.25 + lw * (0.5 + 0.7 * h2)) * (1 - u * u);
      ctx.strokeStyle = `rgba(8,6,5,${0.35 + 0.5 * h2})`; ctx.lineWidth = Math.max(1, lw * (0.12 + 0.3 * h1));
      ctx.beginPath(); ctx.moveTo(R * u0, yOf(u0)); ctx.quadraticCurveTo(R * (u0 + u1) / 2, yOf((u0 + u1) / 2) * 1.04, R * u1, yOf(u1)); ctx.stroke();
    }
    // dry-brush hairs off the outer corner
    ctx.strokeStyle = 'rgba(8,6,5,0.8)'; ctx.lineCap = 'round';
    for (let j = 0; j < 7; j++) {
      const t0 = hash01(j, 256);
      ctx.lineWidth = Math.max(1, R * (0.012 + 0.018 * t0));
      ctx.beginPath(); ctx.moveTo(R * (0.95 + 0.05 * t0), -ry * (0.1 + 0.15 * j / 7));
      ctx.quadraticCurveTo(R * (1.2 + 0.1 * t0), -ry * (0.3 + 0.2 * j / 7), R * (1.32 + 0.18 * t0), -ry * (0.25 + 0.45 * j / 7)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    // the glint: a gold stroke running along the upper lid; at rest only a faint old-gold edge
    const gl = E.glint || 0;
    ctx.save(); ctx.translate(0, -R * 0.06);
    ctx.strokeStyle = `rgba(206,160,80,${(0.25 * I) * E.open})`; ctx.lineWidth = Math.max(1, R * 0.012);
    ctx.beginPath(); upper(); ctx.stroke();
    if (gl > 0.02) {
      const run = -R + R * 2 * clamp(1 - gl), g2 = ctx.createLinearGradient(run - R * 0.5, 0, run + R * 0.5, 0);
      g2.addColorStop(0, 'rgba(230,186,96,0)'); g2.addColorStop(0.5, `rgba(240,200,110,${0.9 * gl * E.open})`); g2.addColorStop(1, 'rgba(230,186,96,0)');
      ctx.strokeStyle = g2; ctx.lineWidth = Math.max(1.5, R * 0.03); ctx.beginPath(); upper(); ctx.stroke();
    }
    ctx.restore();
    ctx.restore();
  }
  // the paper's reaction is driven from frame(): jolts (real s, px) on the rip, the glint and the breakthrough
  function drawClaw(vt, tau, press) {
    const C = claw, U = C.U;
    tf(DPR, 0, 0, DPR, 0, 0);
    ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (C.first) { drawTension(vt); drawInkHit(vt); }
    // 1. the paper sinks a little round each gash (a soft shadow on the paper, from the depth behind)
    ctx.beginPath(); let any = false;
    for (const g of C.gs) any = gashPath(ctx, g, vt, press) || any;
    if (!any) { ctx.restore(); return; }
    ctx.shadowColor = `rgba(${INK},0.5)`; ctx.shadowBlur = Math.max(4, U * 0.012) * DPR * RK;
    ctx.fillStyle = 'rgb(10,7,6)'; ctx.fill(); ctx.shadowBlur = 0;
    // 2. inside the gashes only
    ctx.save(); ctx.clip();
    const E = clawEye(vt, press, tau);
    const drift = [(vn2(vt * 0.5, 1, 171) - 0.5) * U * 0.008, (vn2(vt * 0.5, 2, 172) - 0.5) * U * 0.008];
    const sweep = ((vt * 0.22) % 1.4 - 0.2) * U - U * 0.5;
    if (C.first) {
      // (5の7 追記) the dark goes back a long way: near-black, a small warm glow far off, a fine far layer of scales that
      // barely moves, then the near scales of the face; the face comes up to the gashes as the eye stirs
      // (F4 2026-12-10) no brown glow and no regular crescent grid: near-black, a far layer of fine scales that barely
      // moves, the near scales of the body overlapping and breathing, lit only by the eye and one slow dim band, and
      // the dark closing in toward the edges
      const near = E ? E.near : 0, z = (E ? E.z : 1) + 0.1 * press;
      // drawn on a canvas of its own (no clip, so hundreds of small fills stay cheap), then laid in through the gashes
      const k = DPR * RK, q = k >= 1.5 ? 0.5 : 1;
      if (!scaleCv || scaleCv.width !== Math.ceil(cv.width * q) || scaleCv.height !== Math.ceil(cv.height * q)) {
        scaleCv = mk(Math.ceil(cv.width * q), Math.ceil(cv.height * q)); scaleCtx = scaleCv.getContext('2d');
      }
      const c = scaleCtx;
      c.setTransform(k * q, 0, 0, k * q, 0, 0); c.lineJoin = 'round'; c.lineCap = 'round';
      c.fillStyle = 'rgb(4,3,4)'; c.fillRect(C.bx - C.bw * 0.5, C.by - C.bh * 0.5, C.bw, C.bh);
      const ox = drift[0] * (1 + near), oy = drift[1] * (1 + near);
      const eo = E ? E.open * Math.min(1.2, E.I) : 0, ex = C.eye1.x + ox, ey = C.eye1.y + oy, eR = C.eye1.R * (E ? E.z : 1);
      const band = (uu) => Math.exp(-Math.pow((uu - sweep) / (U * 0.16), 2));
      const lightNear = (x, y, uu) => {
        const dc = Math.hypot(x - C.cx, y - C.cy) / U, de = Math.hypot((x - ex) / 1.4, y - ey) / eR;
        return (0.14 + 0.08 * near) * Math.exp(-dc * dc / 0.12) + 0.32 * band(uu) * Math.exp(-dc * dc / 0.2) + 0.75 * eo * Math.exp(-de * de / 1.6);
      };
      // (w87j, owner "まだ最初鱗見えてる…もっと抽象的でええよ") no scales: the body is only big soft pools of grey ink,
      // overlapping and drifting slowly along it, lit like before; the dry-brush sweeps below give it its grain
      {
        const d0 = C.d[0], d1 = C.d[1], p0 = -d1, p1 = d0, roll = (vt * 0.012 * U) % (U * 1.6);
        for (let i = 0; i < 16; i++) {
          const h1 = hash01(i, 280), h2 = hash01(i, 281), h3 = hash01(i, 282);
          let u0 = (h2 - 0.5) * U * 1.6 + roll; if (u0 > U * 0.8) u0 -= U * 1.6;
          const vv = (h1 - 0.5) * U * 0.8 + Math.sin(vt * 0.6 + i) * U * 0.01;
          const x = C.bx + ox + d0 * u0 + p0 * vv, y = C.by + oy + d1 * u0 + p1 * vv, r = U * (0.08 + 0.12 * h3) * z;
          const Lt = Math.min(1, lightNear(x, y, u0) * 1.3);
          if (Lt < 0.03) continue;
          const v = Math.round(10 + 34 * Lt), gw = c.createRadialGradient(x, y, 0, x, y, r);
          gw.addColorStop(0, `rgba(${v},${v},${v + 2},${0.75 * Lt + 0.1})`); gw.addColorStop(0.6, `rgba(${v},${v},${v + 2},${0.35 * Lt})`); gw.addColorStop(1, `rgba(${v},${v},${v + 2},0)`);
          c.save(); c.translate(x, y); c.rotate(Math.atan2(d1, d0)); c.scale(1.8, 1); c.translate(-x, -y);
          c.fillStyle = gw; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore();
        }
      }
      // (w87g, owner "まだ墨龍感たりひん") the body painted over: long dry-brush sweeps along the body, each a bundle of
      // broken bristle lines in grey ink, lit like the scales
      {
        const d0 = C.d[0], d1 = C.d[1], p0 = -d1, p1 = d0, Sb = U * 0.05 * z, roll = (vt * 0.22 * Sb) % (U * 0.5);
        for (let i = 0; i < 14; i++) {
          const h1 = hash01(i, 270), h2 = hash01(i, 271), h3 = hash01(i, 272);
          const vv = (h1 - 0.5) * U * 0.9, u0 = (h2 - 0.5) * U * 1.2 + roll - U * 0.25, len = U * (0.25 + 0.35 * h3), bend = (h3 - 0.5) * U * 0.12;
          const x0 = C.bx + ox + d0 * u0 + p0 * vv, y0 = C.by + oy + d1 * u0 + p1 * vv;
          const Lt = lightNear(x0 + d0 * len * 0.5, y0 + d1 * len * 0.5, u0);
          if (Lt < 0.04) continue;
          for (let k2 = 0; k2 < 9; k2++) {
            const hb = hash01(i * 13 + k2, 273), off = (k2 - 4) * Sb * 0.09, cut = 0.55 + 0.45 * hb;
            c.strokeStyle = `rgba(178,172,160,${Math.min(0.55, Lt * (0.25 + 0.5 * hb))})`; c.lineWidth = Sb * (0.02 + 0.05 * hb);
            c.beginPath(); c.moveTo(x0 + p0 * off, y0 + p1 * off);
            c.quadraticCurveTo(x0 + d0 * len * 0.5 * cut + p0 * (off + bend), y0 + d1 * len * 0.5 * cut + p1 * (off + bend), x0 + d0 * len * cut + p0 * off * 0.4, y0 + d1 * len * cut + p1 * off * 0.4);
            c.stroke();
          }
        }
      }
      // the dark closes in: depth falls away from the middle
      const vg = c.createRadialGradient(C.cx, C.cy, U * 0.12, C.cx, C.cy, U * 0.62);
      vg.addColorStop(0, 'rgba(3,2,3,0)'); vg.addColorStop(1, 'rgba(3,2,3,0.85)');
      c.fillStyle = vg; c.fillRect(C.bx - C.bw * 0.5, C.by - C.bh * 0.5, C.bw, C.bh);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(scaleCv, 0, 0, scaleCv.width / q, scaleCv.height / q); ctx.restore();
      if (E) bigEye(C, E, ox, oy);
      // the slits are deep: their torn edges throw a soft shadow inward
      ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.lineWidth = U * 0.014;
      ctx.shadowColor = 'rgba(0,0,0,1)'; ctx.shadowBlur = U * 0.025 * DPR * RK;
      ctx.beginPath(); for (const g of C.gs) gashPath(ctx, g, vt, press); ctx.stroke(); ctx.restore();
    } else {
      // the dark behind: deep at the edges, a warm depth toward the middle that breathes as the head comes
      const z = 1 + 0.1 * press, br = 0.5 + 0.5 * vn2(vt * 0.7, 3, 170);
      const dg = ctx.createRadialGradient(C.cx, C.cy, 0, C.cx, C.cy, U * 0.45);
      dg.addColorStop(0, `rgba(78,30,16,${0.45 + 0.25 * br + 0.3 * press})`); dg.addColorStop(1, 'rgba(10,7,6,0)');
      ctx.fillStyle = dg; ctx.fillRect(C.cx - U * 0.5, C.cy - U * 0.5, U, U);
      scaleGrid(C, U * 0.034 * z, C.cx + drift[0], C.cy + drift[1], 11, 9, 0.05, 0.22, sweep, '214,170,96');
      // the eyes: a wide gold glow first (it runs along the slits), then the almond eyes themselves, then the glint
      if (E) {
        for (const e of C.eyes) {
          const x = e.x + drift[0], y = e.y + drift[1], rx = U * 0.05 * z;
          const gg = ctx.createRadialGradient(x, y, 0, x, y, U * 0.16);
          gg.addColorStop(0, `rgba(255,214,120,${0.75 * E.I})`); gg.addColorStop(0.35, `rgba(240,150,50,${0.35 * E.I})`); gg.addColorStop(1, 'rgba(200,90,20,0)');
          ctx.fillStyle = gg; ctx.fillRect(x - U * 0.16, y - U * 0.16, U * 0.32, U * 0.32);
          goldEye(x, y, rx, rx * 0.42 * E.ry, (e === C.eyes[0] ? 0.22 : -0.22), Math.min(1, E.I));
        }
        if (E.star > 0.02) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          for (const e of C.eyes) {
            const x = e.x + drift[0], y = e.y + drift[1];
            for (const [ax, ay, L] of [[C.d[0], C.d[1], 0.2], [C.n[0], C.n[1], 0.07], [1, 0, 0.09]]) {
              const l = U * L * (0.6 + 0.4 * E.star), g2 = ctx.createLinearGradient(x - ax * l, y - ay * l, x + ax * l, y + ay * l);
              g2.addColorStop(0, 'rgba(255,240,200,0)'); g2.addColorStop(0.5, `rgba(255,246,220,${0.95 * E.star})`); g2.addColorStop(1, 'rgba(255,240,200,0)');
              ctx.strokeStyle = g2; ctx.lineWidth = Math.max(1.5, U * 0.004);
              ctx.beginPath(); ctx.moveTo(x - ax * l, y - ay * l); ctx.lineTo(x + ax * l, y + ay * l); ctx.stroke();
            }
          }
          ctx.restore();
        }
      }
    }
    ctx.restore();
    // 3. the torn edges on the paper: a soaked dark lip and white fibres standing out
    // (w87) first visit: a heavier soaked lip of ink along the torn edges
    ctx.strokeStyle = `rgba(${INK},${C.first ? 0.9 : 0.55})`; ctx.lineWidth = Math.max(1, U * (C.first ? 0.0055 : 0.0022));
    ctx.beginPath(); for (const g of C.gs) gashPath(ctx, g, vt, press); ctx.stroke();
    ctx.strokeStyle = 'rgba(252,248,236,0.6)'; ctx.lineWidth = Math.max(0.6, U * 0.0008); ctx.beginPath();
    for (const g of C.gs) for (let k = 1; k < CLAW_K; k++) {
      const h = gashHW(g, k, vt, press); if (h <= 0) break;
      for (const sd of [1, -1]) {
        if (hash01(k * 3 + (sd > 0 ? 1 : 2) + g.i * 71, 182) < 0.55) continue;
        const p = g.P[k], nn = g.N[k], j = sd > 0 ? g.jl[k] : g.jr[k], hh = h * (1 + j) * sd;
        const x = p[0] + nn[0] * hh, y = p[1] + nn[1] * hh, len = (1 + 3 * hash01(k * 2 + (sd > 0 ? 1 : 0) + g.i * 131, 180) ** 2) * Math.min(1, h / 3);
        const tw = (hash01(k + g.i * 53 + (sd > 0 ? 7 : 0), 181) - 0.5) * 1.4;
        ctx.moveTo(x, y); ctx.lineTo(x - (nn[0] * sd * Math.cos(tw) - nn[1] * sd * Math.sin(tw)) * len, y - (nn[1] * sd * Math.cos(tw) + nn[0] * sd * Math.sin(tw)) * len);
      }
    }
    ctx.stroke();
    if (C.first) drawChips(vt);
    ctx.restore();
  }
  // one flap's outline (its root on the torn edge, its free edge curled over the gash, fluttering); returns its tilt for shading
  function flapShape(F, vt, tau, press) {
    const g = F.g, k0 = Math.round(F.ka * CLAW_K), k1 = Math.round(F.kb * CLAW_K), base = [], free = [];
    // the flutter: the curl's tilt wanders (smooth noise, faster and wider while the head pushes and as the lightning hits)
    // (5の7 追記) first visit: right after the rip the flaps swing wide and slow, then settle (a damped swing per flap)
    const sp = 2.2 + 3 * press;
    let swing = 0;
    if (claw.first) { const ts = vt - (g.t0 + g.dur); if (ts > 0) swing = 0.55 * Math.exp(-ts / 0.55) * Math.sin(ts * 7 + F.seed); }
    const phi = 0.55 + 0.45 * (vn2(vt * sp, F.seed, 190) - 0.5) * 2 * (0.6 + 0.8 * press) + swing;
    for (let k = k0; k <= k1; k++) {
      const h = gashHW(g, k, vt, press); if (h <= 0) return null;
      const p = g.P[k], nn = g.N[k], j = F.side > 0 ? g.jl[k] : g.jr[k], hh = h * (1 + j) * F.side;
      const bx = p[0] + nn[0] * hh, by = p[1] + nn[1] * hh;
      const f = (k - k0) / Math.max(1, k1 - k0), bell = Math.pow(Math.sin(Math.PI * f), 0.7);
      const wob = (vn2(f * 3 + vt * sp * 0.7, F.seed + 5, 191) - 0.5) * 0.5;
      const reach = (h * 2 * 0.85 * F.len + 3) * bell * Math.cos(clamp(phi, 0, 1.45)) * (1 + wob);
      const along = (vn2(vt * sp * 0.8, F.seed + 9, 192) - 0.5) * h * 0.8 * bell;
      base.push([bx, by]);
      free.push([bx - nn[0] * F.side * reach + nn[1] * along, by - nn[1] * F.side * reach - nn[0] * along]);
    }
    return base.length > 2 ? { base, free, phi } : null;
  }
  // (5の7) the breakthrough: the three strips of paper between the four claw marks burst out toward the viewer like
  // shutters thrown open (each swings out to its own side, turning over, growing as it comes), the glyph's ink on them
  function makeStrips(vt, press) {
    const out = [], m = (CLAW_N - 1) / 2;
    for (let i = 0; i + 1 < CLAW_N; i++) {
      const A = claw.gs[i], B = claw.gs[i + 1], poly = [];
      for (let k = 0; k <= CLAW_K; k++) { const h = gashHW(A, k, vt, press), p = A.P[k], nn = A.N[k], hh = h * (1 + A.jl[k]); poly.push([p[0] + nn[0] * hh, p[1] + nn[1] * hh]); }
      for (let k = CLAW_K; k >= 0; k--) { const h = gashHW(B, k, vt, press), p = B.P[k], nn = B.N[k], hh = h * (1 + B.jr[k]); poly.push([p[0] - nn[0] * hh, p[1] - nn[1] * hh]); }
      let cx = 0, cy = 0; for (const q of poly) { cx += q[0]; cy += q[1]; } cx /= poly.length; cy /= poly.length;
      const side = i + 0.5 - m;   // -1, 0, +1 for the three strips
      out.push({ poly, c: [cx, cy], side, spin: (hash01(i, 200) - 0.5) * 2.4 + side * 1.2, tum: 2.2 + 1.2 * hash01(i, 201), vz: 1.15 + 0.4 * hash01(i, 202), lag: 0.02 * Math.abs(side) + 0.015 * hash01(i, 203) });
    }
    return out;
  }
  function stripPath(c, poly) { c.moveTo(poly[0][0], poly[0][1]); for (const q of poly) c.lineTo(q[0], q[1]); c.closePath(); }
  function drawStrips(tt) {
    const C = claw, U = C.U, d = C.d, n = C.n, ang = Math.atan2(d[1], d[0]);
    tf(DPR, 0, 0, DPR, 0, 0);
    for (const S of C.strips) {
      const t = Math.max(0, tt - S.lag);
      // a bulge first (the head shoves the strip toward us), then thrown out to its side and past the lens
      const zz = 1 / Math.max(0.12, 1 - t * S.vz) * (1 + 0.08 * sm(clamp(tt / 0.05)));
      const a = 1 - sm(clamp((t - 0.22) / 0.2)); if (a <= 0.01) continue;
      const out = (S.side === 0 ? 0.25 : S.side) * U * (0.9 * t + 2.2 * t * t) * zz;
      const lift = S.side === 0 ? -U * 0.6 * t * t * zz : 0;
      const x = S.c[0] + n[0] * out, y = S.c[1] + n[1] * out + lift + U * 1.5 * t * t;   // then falling
      ctx.save(); ctx.globalAlpha = a;
      ctx.translate(x, y); ctx.rotate(S.spin * t);
      // turning over about its long axis: squashed across, its back (darker) showing past the half turn
      const cs = Math.cos(S.tum * t);
      ctx.rotate(ang); ctx.scale(zz, zz * Math.max(0.04, Math.abs(cs))); ctx.rotate(-ang);
      ctx.translate(-S.c[0], -S.c[1]);
      ctx.save(); ctx.translate(U * 0.01, U * 0.016); ctx.beginPath(); stripPath(ctx, S.poly); ctx.fillStyle = `rgba(${INK},0.35)`; ctx.fill(); ctx.restore();
      ctx.beginPath(); stripPath(ctx, S.poly); ctx.save(); ctx.clip();
      ctx.drawImage(C.snap, 0, 0, W, H);
      if (cs < 0) { ctx.fillStyle = `rgba(168,158,140,${0.85})`; ctx.fillRect(0, 0, W, H); }   // the back of the paper
      ctx.restore();
      ctx.strokeStyle = 'rgba(252,248,236,0.7)'; ctx.lineWidth = Math.max(0.8, U * 0.0012) / zz; ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  function drawFlaps(vt, tau, press, tt) {
    const C = claw, U = C.U;
    tf(DPR, 0, 0, DPR, 0, 0);
    ctx.save(); ctx.lineJoin = 'round';
    for (const F of C.flaps) {
      if (tt >= 0 && !F.snap) F.snap = flapShape(F, vt, tau, press);   // the flap is torn off as the head breaks through
      const S = tt >= 0 ? F.snap : flapShape(F, vt, tau, press);
      if (!S) continue;
      let a = 1;
      ctx.save();
      if (tt >= 0) {
        // thrown out from the breakthrough toward the viewer: away from the middle, growing (perspective), turning over
        const m = S.base[Math.floor(S.base.length / 2)], dx = m[0] - C.cx, dy = m[1] - C.cy, l = Math.hypot(dx, dy) || 1;
        const zz = 1 / Math.max(0.15, 1 - tt * F.fly.vz), r = F.fly.v * U * tt * zz;
        a = 1 - sm(clamp((tt - 0.25) / 0.35)); if (a <= 0.01) { ctx.restore(); continue; }
        ctx.translate(m[0] + dx / l * r, m[1] + dy / l * r + 0.2 * U * tt * tt); ctx.rotate(F.fly.vr * tt); ctx.scale(zz, zz * (0.3 + 0.7 * Math.abs(Math.cos(F.fly.vr * tt * 0.7)))); ctx.translate(-m[0], -m[1]);
      }
      ctx.globalAlpha = a;
      const poly = () => { ctx.beginPath(); ctx.moveTo(S.base[0][0], S.base[0][1]); for (const q of S.free) ctx.lineTo(q[0], q[1]); for (let k = S.base.length - 1; k >= 0; k--) ctx.lineTo(S.base[k][0], S.base[k][1]); ctx.closePath(); };
      // its shadow falls into the gash
      ctx.save(); ctx.translate(U * 0.004, U * 0.006); ctx.fillStyle = `rgba(${INK},0.4)`; poly(); ctx.fill(); ctx.restore();
      // the back of the paper: lighter as it turns to face the light, a little ink soaked through
      const c = Math.cos(clamp(S.phi, 0, 1.45)), sh = Math.round(176 + 64 * c);
      ctx.fillStyle = `rgb(${sh},${Math.round(sh * 0.965)},${Math.round(sh * 0.9)})`; poly(); ctx.fill();
      ctx.strokeStyle = 'rgba(252,248,236,0.85)'; ctx.lineWidth = Math.max(0.8, U * 0.0012);
      ctx.beginPath(); S.free.forEach((q, k) => k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
      ctx.strokeStyle = `rgba(${INK},0.5)`; ctx.lineWidth = Math.max(1, U * 0.0018);
      ctx.beginPath(); S.base.forEach((q, k) => k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); ctx.stroke();
      ctx.restore();
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  // the paper soaks through from the point where the ink goes in, and opens onto the room's water
  function holeRadius(tau) {
    if (!flow) return 0;
    // (reviewer 2026-12-10 #3, root cause) the darkening follows the area the hole covers (~r^2), not r: easing r over ~1 s
    // packed 90% of the paper-to-water drop into 0.3 s. r = sqrt(ease) makes the covered area grow nearly evenly over ~1.7 s
    const t0 = 0.06, t1 = flow.B + 1.0;
    const u = Math.min(1, Math.max(0, (tau - t0) / (t1 - t0)));
    // the screen is a rectangle, so equal steps of r do not uncover equal areas: r is read back from the sorted distances
    // of a grid of screen points to the aim, so the share of the screen that has turned to water grows ~linearly with u
    const D = flow.covD, c = 0.75 * u + 0.25 * sm(u);
    return Math.min(flow.Rmax, D[Math.min(D.length - 1, Math.floor(c * (D.length - 1)))] / 0.9 + (c >= 1 ? flow.Rmax : 0));
  }
  // soak ring layers (see frame): band width (CSS px) and alpha, outermost first
  const RQ = 0.25;
  const SOAK = Array.from({ length: 11 }, (_, i) => [42 * Math.pow(1 - i / 11, 1.5), 0.03]);
  const THIN = Array.from({ length: 5 }, (_, i) => [9 * (1 - i / 5), 0.15]);
  let rcv = null, rcx = null, ocv = null, ocx = null;
  function holePath(c, cx, cy, r, tt, grow0, keep) {
    // dense enough that the fibre term never shows as facets; the soak band's width wanders around the rim and runs
    // out along fibres, so the edge reads as ink wicking into paper, not a cut-out (reviewer 2026-12-09 #2)
    // the noise is read on a circle (vn2 at cos/sin), so 0 and 2 pi meet: 1D noise along th left a step in the rim on the
    // row through the centre, a square notch (reviewer 2026-12-10 #3; check/scripts/seam.mjs)
    // (reviewer 2026-12-10 #2, root cause) 128 points on a ~900 px rim are ~44 px chords: the vertex count follows the
    // radius (~6 px chords), and a fine fibre term breaks up what is left of the straight runs
    const K = Math.min(1024, Math.max(128, Math.ceil(r)));
    const cn = (th, fq, ox, s) => vn2(Math.cos(th) * fq + ox, Math.sin(th) * fq + 17, s);
    if (!keep) c.beginPath();
    for (let k = 0; k <= K; k++) {
      const th = k / K * Math.PI * 2;
      const n = cn(th, 2.2, 11, 3) * 0.6 + cn(th, 6, tt * 0.8, 4) * 0.4;
      const fb = cn(th, 8, 3, 7), fs = fb * fb * fb * fb;
      // the soak's width wanders at two scales (and nearly stops in places), so it is not one even halo like a drop shadow
      const gw = grow0 * (0.15 + 1.7 * cn(th, 3.3, 5, 8)) * (0.3 + 1.4 * cn(th, 11, 7, 9)) * (1 + 1.6 * fs);
      const jag = (cn(th, 47, 9, 11) - 0.5) * 7 + (cn(th, 113, 2, 13) - 0.5) * 3.5;
      const rr = r * (0.88 + 0.24 * n) * (1 + 0.035 * fs) + gw + jag;
      const x = cx + Math.cos(th) * rr, y = cy + Math.sin(th) * rr;
      k ? c.lineTo(x, y) : c.moveTo(x, y);
    }
    c.closePath();
  }

  // ---------------------------------------------------------------- loop
  let start = performance.now(), last = start, done = false, skips = 0;
  let ev = 0, sealed = false, lifted = false, entered = false, waitFrom = -1;
  const ryuReady = () => !!(window.__ryuReady && window.__ryu && window.__ryu.enter && !window.__ryuFailPending);
  window.__sho = {
    strokes: strokeInfo, events: events.map((e) => ({ t: +e.t.toFixed(3), kind: e.kind, s: e.s + 1 })), T_WRITE, get T_SEAL() { return tSeal; }, get T_GO() { return tGo; },
    get T_RISE() { return tGo; }, get VORTEX() { return VORTEX; }, get head() { return lastHead; }, log, stat, phase: 'write', firstInkAt: null, startAt: +(start / 1000).toFixed(3), seen, pace: PACE,
    strokeFrames, get flow() { return flow ? { enterSim: +flow.enterSim.toFixed(3), B: flow.B, kind: flow.kind, aim: flow.aimS, enterAt: flow.enterAt } : null; },
    get sim() { return sim; }, get parts() { return parts ? parts.length : 0; }, get drawnBox() { return drawnBox; }, fit: () => fit, box,
    get claw() { return claw ? { cx: Math.round(claw.cx), cy: Math.round(claw.cy), eyes: claw.eyes.map((e) => [Math.round(e.x), Math.round(e.y)]), eyeAt: claw.eyeAt, first: !!claw.first, eye1: claw.eye1 ? [Math.round(claw.eye1.x), Math.round(claw.eye1.y), Math.round(claw.eye1.R)] : null } : null; },
    get audio() { return { built: !!A.ctx, on: A.on, state: A.ctx ? A.ctx.state : 'none', peakDb: Math.round(A.peak * 10) / 10, peakMaxDb: Math.round(A.peakMax * 10) / 10, fx: A.fx.slice() }; },
    soundOn: () => sndBtn.click(), skips: () => skips,
  };

  const hint = document.getElementById('sho-hint');
  const gate = document.getElementById('gate');
  if (gate) gate.inert = true;
  let viaKey = false;

  function enterRoom() {
    // the room's own opening starts now; its clock sets when the ink reaches the water
    const r = window.__ryu;
    const aim = r.inkAim();
    const soundWanted = A.on;
    entered = true;
    window.__shoHoldRoom = false;
    cv.style.background = 'transparent';
    // from here the paper only dissolves into particles: drop the backing store to 1x so the 2D composite and the room's
    // WebGL intro fit one frame budget on integrated GPUs (SPEC 15)
    if (DPR > 1.25) { RK = 1 / DPR; cv.width = Math.round(W); cv.height = Math.round(H); }
    try { localStorage.setItem('shoSeen', '1'); } catch (_) { /* private mode */ }
    if (hint) hint.remove();
    sndBtn.remove();
    if (gate) gate.inert = false;
    r.enter(soundWanted, viaKey, 'ink');
    if (A.ctx) { setTimeout(() => { audioOff(); }, 900); }
    const kind = (r.intro && r.intro.kind) || 'full';
    const B = (r.introTimes && r.introTimes.burst[kind === 'short' ? 'short' : 'full']) || 0.8;
    const far = Math.max(Math.hypot(aim.x, aim.y), Math.hypot(W - aim.x, aim.y), Math.hypot(aim.x, H - aim.y), Math.hypot(W - aim.x, H - aim.y));
    flow = { enterSim: sim, B, kind, unit: 0, aimS: [Math.round(aim.x), Math.round(aim.y)], Rmax: far / 0.86 + 20, enterAt: Math.round(performance.now()) };
    aimW = toWorld(aim.x, aim.y);
    flow.covD = [];
    for (let gy = 0; gy < 30; gy++) for (let gx = 0; gx < 48; gx++) flow.covD.push(Math.hypot((gx + 0.5) / 48 * W - aim.x, (gy + 0.5) / 30 * H - aim.y));
    flow.covD.sort((a, b) => a - b);
    flow.unit = Math.max(px(30), aim.unit / frozen.sc * DPR * 1.2);
    // (5の5) the dragon's way: its open mouth is the opening (see headPose); c0 = the share of the screen the head covers now
    flow.mouth = VORTEX > 0.3 && !!vortexC; flow.far = far;
    if (flow.mouth) {
      flow.hu0 = headPose(VORTEX, -1).hu;
      const D = flow.covD; let n = 0; while (n < D.length && D[n] < flow.hu0 * 1.15) n++;
      flow.c0 = Math.min(0.95, n / D.length);
    }
    window.__sho.phase = 'water';
  }

  function frame(nowMs) {
    if (done) return;
    const real = (nowMs - start) / 1000;
    const rdt = Math.min(0.05, (nowMs - last) / 1000); last = nowMs;
    let rate = real < holdUntil ? 0 : real < slowUntil ? slowRate + (1 - slowRate) * sm(1 - (slowUntil - real) / 0.4) : 1;
    rate *= PACE;
    if (fast && sim < T_WRITE) rate = 6;
    const dt = rdt * rate;
    sim += dt;
    const now = sim;
    let upto = cursor; while (upto < S.length && S[upto].t <= now) upto++;
    if (upto > cursor && window.__sho.firstInkAt === null) window.__sho.firstInkAt = +(performance.now() / 1000).toFixed(3);
    advance(upto);
    if (liveG >= 0 && cursor > ST[liveG].ib && cursor < ST[liveG].ie) strokeFrames[liveG]++;
    while (ev < events.length && events[ev].t <= now) fireEvent(events[ev++], real);
    if (!sealed && now >= tSeal) { sealed = true; stampSeal(); punch(5, 0.03, real); sfx('seal'); window.__sho.phase = 'seal'; }
    if (!lifted && now >= tGo) {
      lifted = true;
      for (const d of drops) landDrop(d); drops.length = 0;
      // (5の7) the claw way keeps the glyph on the paper: no particles (a skip from here opens the round hole over it)
      if (VORTEX <= 0.3) buildParts();
      sfx('rise'); window.__sho.phase = 'flow';
    }
    if (bootGo && (now >= bootAt || fast)) { bootGo(); bootGo = null; }
    if (!lifted) window.__shoHoldRoom = warmWins.some((w) => now >= w[0] && now <= w[1]) ? 'warm' : true;
    flyDrops(dt);
    audioFrame(cursor > 0 && cursor < S.length && now < T_WRITE && !S[cursor - 1].lift, rate ? lastV : 0, lastP);

    // camera (frozen once the ink lifts: the paper itself turns into the water)
    let sc, e, f;
    if (!frozen) {
      const tg = camTarget(now);
      const kz = 1 - Math.exp(-dt * 3.2);
      cam.x += (tg.x - cam.x) * kz; cam.y += (tg.y - cam.y) * kz; cam.z += (tg.z - cam.z) * kz;
      let sx = 0, sy = 0, zk = 0;
      if (shakeT >= 0) { const q = real - shakeT; const a = shake * Math.exp(-q * 14); sx = (Math.random() - 0.5) * 2 * a; sy = (Math.random() - 0.5) * 2 * a; }
      if (kickT >= 0) { const q = real - kickT; zk = kick * Math.exp(-q * 9) * Math.sin(Math.min(Math.PI / 2, q * 40)); }
      let s = fit * (cam.z + zk);                                  // CSS px per glyph unit
      // keep everything written >= 16 px inside the screen (condition 19), whatever the zoom, kick and shake do
      const bw = drawnBox.x1 - drawnBox.x0, bh = drawnBox.y1 - drawnBox.y0;
      if (bw > 0) s = Math.min(s, (W - 2 * MARGIN) / bw, (H - 2 * MARGIN) / bh);
      let ox = W / 2 - cam.x * s + sx, oy = H / 2 - cam.y * s + sy;
      if (bw > 0) {
        // clamp(x, lo, hi): lo keeps the left / top edge >= MARGIN, hi keeps the right / bottom edge <= W / H - MARGIN
        // (the scale cap above makes lo <= hi)
        ox = clamp(ox, MARGIN - drawnBox.x0 * s, W - MARGIN - drawnBox.x1 * s);
        oy = clamp(oy, MARGIN - drawnBox.y0 * s, H - MARGIN - drawnBox.y1 * s);
      }
      sc = s * DPR; e = ox * DPR; f = oy * DPR;
      if (lifted) frozen = { sc, e, f };
    } else ({ sc, e, f } = frozen);
    if (lifted && !provW) provW = toWorld(W / 2, H * 0.62);
    // the vortex winds round where the water will open (the room's ink aim, known as soon as the room is up)
    if (lifted && !vortexC) {
      if (ryuReady()) { const a = window.__ryu.inkAim(); vortexC = toWorld(a.x, a.y); }
      else if (now - tGo > 0.3) vortexC = provW;
    }
    const vt = lifted ? now - tGo : -1;
    if (lifted && vortexC && !claw && VORTEX > 0.3) { const c = toScreen(vortexC[0], vortexC[1]); claw = makeClaw(c[0], c[1], 2.25); }   // (w87h) the claw's own pace stays as it was (it was VORTEX / 2 at 4.5)
    const tau0 = flow ? now - flow.enterSim : -1;
    // the claw's moments: the rip, the eyes, the lightning (each once; sound and a jolt of the paper)
    if (claw) {
      const S = claw.sounds, ev1 = (k, on, amp, fx) => { if (!S[k] && on) { S[k] = 1; if (fx) sfx(fx); if (amp) claw.jolts.push([real, amp]); } };
      // (5の7 追記) no lightning and no thunder; the first visit's eye glints (ぎらん) 1.2 s after it starts to stir
      ev1('rip', vt >= claw.gs[0].t0, claw.first ? 10 : 7, claw.first ? 'rip2' : 'rip');
      // (w87) the hit: a second, harder jolt as the four slashes land and the claw's clock holds
      if (claw.first) ev1('hit', vt >= CLAW_HIT, 24, null);
      // (w87e, owner 2026-12-12 "ぴこんって効果音やめろってゆったよな") the eye makes no sound (no ぎらん/きらん chime): only the jolt
      if (claw.first) ev1('eye', vt >= claw.eyeAt + 1.2, 4, null);
    }
    // the head pushing at the paper from behind: 0 until the room is entered, 1 as it breaks through
    const press = claw && flow ? sm(clamp(tau0 / (claw.first ? 1.0 : 1.3))) : 0;
    // the paper trembles as the head pushes, jolts on the rip and the lightning, and hard when the head breaks through
    // (the camera is frozen by now, so the canvas moves)
    {
      let a = 0;
      if (claw && !(flow && flow.tearAt != null)) a = (vt >= claw.gs[0].t0 ? 0.6 : claw.first ? 1.2 * sm(clamp((vt - 0.05) / 0.55)) : 0) + 4 * press;
      if (claw) for (const [t0, amp] of claw.jolts) { const q = real - t0; if (q < 0.8) a = Math.max(a, amp * Math.exp(-q * 8)); }
      if (quakeAt >= 0) { const q = real - quakeAt; a = Math.max(a, q < 0.8 ? 22 * Math.exp(-q * 6) : 0); }
      a *= shakeK;
      // (5の7) the paper bellies toward us where the head shoves it, in the last moment before it gives
      const rT0 = (window.__ryu && window.__ryu.intro && window.__ryu.intro.t) || 0;
      // (5の7 追記) first visit: a long wind-up, the paper swelling for 0.8 s before it bursts
      // (2026-12-10h, reviewer 8) up to 15% (was 8%: the shove did not read)
      const bul = claw && flow && flow.tearAt == null && lastHead ? (claw.first ? 0.15 * sm(clamp((rT0 - 0.2) / 0.8)) : 0.05 * sm(clamp((rT0 - 1.1) / 0.18))) : 0;
      if (bul > 0.001) cv.style.transformOrigin = `${lastHead.cx}px ${lastHead.cy}px`;
      const tr = a > 0.4 ? `translate(${((Math.random() - 0.5) * 2 * a).toFixed(1)}px,${((Math.random() - 0.5) * 2 * a).toFixed(1)}px)` : '';
      // the shake must never pull an edge of the paper into view (dark strips at the sides): grow it by the shake's reach
      // (w87) the hit punches the paper toward us for a moment (a zoom that decays in ~0.25 s)
      const hitQ = claw && claw.first ? vt - CLAW_HIT : -1, hitZ = hitQ > 0 && hitQ < 0.6 ? 0.05 * Math.exp(-hitQ * 11) : 0;
      const cov = tr ? 1 + 2.2 * a / Math.min(W, H) : 1, scl = cov * (1 + bul) * (1 + hitZ);
      cv.style.transform = (tr + (scl > 1.0001 ? ` scale(${scl.toFixed(4)})` : '')).trim();
    }

    // the room: enter once it is up and the vortex has run (the ink keeps swirling until then, at most 6 s, then the plain list)
    if (lifted && !entered) {
      if (ryuReady()) { if (vt >= VORTEX) enterRoom(); }
      else {
        if (waitFrom < 0) waitFrom = real;
        if ((window.__ryuLoading ? real > 22 : real - waitFrom > 6) || (window.__ryuReady && !window.__ryu) || window.__ryuFailPending) { finish(true); return; }
      }
    }
    const tau = flow ? now - flow.enterSim : -1;
    if (flow && window.__ryu) {
      if (tau >= flow.B - 0.05) {
        const sp = window.__ryu.spinePx(3);
        spineW = sp.map((q) => { const w = toWorld(q[0], q[1]); return [w[0], w[1], q[2] * DPR / frozen.sc]; });
      }
    }
    moveParts(now, dt);

    // composite. Once the water opens, the paper is drawn only outside the opening (clipped), so the cost shrinks as it grows
    // (the room's own clock: its head is close by ~1.3; a fallback on ours in case that clock never runs)
    const rT = (window.__ryu && window.__ryu.intro && window.__ryu.intro.t) || 0;
    if (flow && flow.mouth && tau >= 0 && flow.tearAt == null && !(claw && claw.first) && (rT >= (window.__tearRT ?? (claw && claw.first ? 1.0 : 1.28)) || tau > (claw && claw.first ? 1.4 : 1.6))) {
      flow.tearAt = tau; quakeAt = real;
      // (5の7) the strips of paper between the claw marks are what the head bursts out: keep last frame's paper (glyph,
      // claw marks and all) to cut them from
      if (claw) { const sn = document.createElement('canvas'); sn.width = cv.width; sn.height = cv.height; sn.getContext('2d').drawImage(cv, 0, 0); claw.snap = sn; claw.strips = makeStrips(clawClock(vt), press); }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    let holeR = 0, aimS = null;
    // (5の5) the dragon's way: the head and its open mouth instead of the round hole (a skip keeps the round hole)
    const M = lifted && vortexC && VORTEX > 0.3 && (!flow || flow.mouth) ? headPose(vt, tau) : null;
    // (5の6) the head breaks through the paper: the tear opens from the middle of the face as the room comes in and grows
    // with the head (its size follows the share of the screen to cover, as the round hole's did); before that, cracks
    // it waits TEAR_T0 into the room so the 3D head behind is already close when the paper gives (it comes through, not
    // a hole onto a far-off scene)
    const tt = flow && flow.tearAt != null ? tau - flow.tearAt : -1;
    const tear = M && tt >= 0 ? { cx: M.cx, cy: M.cy, R: M.hu * 1.35 * (0.12 + 0.88 * sm(clamp(tt / 0.24))) } : null;
    if (tear && !flow.debris) flow.debris = makeDebris([tear.cx, tear.cy], tear.R);
    lastHead = M ? { cx: Math.round(M.cx), cy: Math.round(M.cy), hu: Math.round(M.hu), turn: +M.turn.toFixed(2), open: +M.open.toFixed(2), tearR: tear ? Math.round(tear.R) : 0 } : null;
    if (flow && !flow.mouth) { holeR = holeRadius(tau); aimS = flow.aimS; }
    const allWater = flow && (flow.mouth ? !!tear && tear.R * 0.7 > flow.far : holeR > 0 && holeR * 0.88 > flow.Rmax * 0.86);
    if (!allWater) {
      ctx.save();
      if (holeR > 0) {
        tf(DPR, 0, 0, DPR, 0, 0);
        ctx.beginPath(); ctx.rect(0, 0, W, H); holePath(ctx, aimS[0], aimS[1], holeR, now, 0, true);
        ctx.clip('evenodd');
      } else if (tear) {
        tf(DPR, 0, 0, DPR, 0, 0);
        ctx.beginPath(); ctx.rect(0, 0, W, H); tearPath(ctx, tear);
        ctx.clip('evenodd');
        if (claw && claw.strips) { ctx.beginPath(); ctx.rect(0, 0, W, H); for (const S of claw.strips) stripPath(ctx, S.poly); ctx.clip('evenodd'); }
      }
      tf(sc, 0, 0, sc, e, f);
      const vx0 = -e / sc, vy0 = -f / sc, vw = W * DPR / sc, vh = H * DPR / sc;
      paperPat.setTransform(new DOMMatrix().scale(1 / (fit * DPR)));
      ctx.fillStyle = paperPat; ctx.fillRect(vx0, vy0, vw, vh);
      // what is left of the glyph after the particles leave goes with them (it never fades as a whole screen)
      const rest = lifted && !claw ? 1 - sm((now - tGo - WIN - 0.05) / 0.25) : 1;
      if (rest > 0) {
        ctx.globalAlpha = rest;
        ctx.drawImage(ink, 0, 0, 1000, 1000);
        ctx.drawImage(spl, VR.x0, VR.y0, VR.x1 - VR.x0, VR.y1 - VR.y0);
        if (sealed) ctx.drawImage(sealCv, SEAL.x, SEAL.y, SEAL.w, SEAL.h);
        ctx.globalAlpha = 1;
      }
      if (liveG >= 0) ctx.drawImage(cur, 0, 0, 1000, 1000);
      drawFlying(ctx);
      if (holeR > 0) {
        // soaked ring just outside the opening: the paper darkens, then gives way to the water
        tf(DPR, 0, 0, DPR, 0, 0);
        // (reviewer 2026-12-10 #3: five stacked bands read as cut paper) the soak is built from many thin bands in a
        // quarter-resolution layer and drawn up to full size, so the upscale melts the steps into one smooth fade; the
        // fibre term of holePath still runs out along the rim. The paper's thinning toward the opening is a second such layer.
        if (!rcv) { rcv = mk(Math.ceil(W * RQ), Math.ceil(H * RQ)); rcx = rcv.getContext('2d'); ocv = mk(rcv.width, rcv.height); ocx = ocv.getContext('2d'); }
        const ring = (g2, list, rgb) => {
          g2.setTransform(1, 0, 0, 1, 0, 0); g2.clearRect(0, 0, rcv.width, rcv.height); g2.setTransform(RQ, 0, 0, RQ, 0, 0);
          g2.fillStyle = `rgb(${rgb})`;
          for (const [g, a] of list) {
            g2.globalAlpha = a;
            g2.beginPath(); holePath(g2, aimS[0], aimS[1], holeR, now, g, true); holePath(g2, aimS[0], aimS[1], holeR, now, 0, true);
            g2.fill('evenodd');
          }
          g2.globalAlpha = 1;
        };
        ring(rcx, SOAK, '34,28,23');
        ring(ocx, THIN, '0,0,0');
        ctx.drawImage(rcv, 0, 0, W, H);
        ctx.globalCompositeOperation = 'destination-out';   // the paper thins toward the opening rather than ending in a hard line
        ctx.drawImage(ocv, 0, 0, W, H);
        ctx.globalCompositeOperation = 'source-over';
      }
      if (claw) drawClaw(clawClock(vt), tau, press);
      // the flaps stay on the paper (inside its clip) until the head tears them off, then fly over everything
      if (claw && tt < 0) drawFlaps(clawClock(vt), tau, press, tt);
      if (tear) drawTearRim(tear);
      ctx.restore();
    }
    if (claw && claw.strips) drawStrips(tt);
    if (claw && tt >= 0) drawFlaps(clawClock(vt), tau, press, tt);
    if (tt >= 0) drawDebris(tt);
    if (claw && claw.first && flow) drawFlood(tau);
    // (5の7) with the claw the letter stays on the paper: no ink is drawn off it into the water (that left a smoke column and grey wedges)
    if (!M && !claw) { tf(sc, 0, 0, sc, e, f); drawParts(ctx, holeR, aimS, dt); }
    log.frames.push([Math.round(nowMs), +now.toFixed(3), cursor, window.__sho.phase]);
    if (log.frames.length > 4000) log.frames.shift();

    // (w87h) once the flood has covered the sheet and the room has its own black up behind, the paper goes at once
    if (claw && claw.first && flow && tau >= FLOOD[1] && window.__ryuInkBlack) { finish(false); return; }
    if (flow && tau >= flow.B + 1.1 + (claw && claw.first ? 1.5 : 0)) { finish(false); return; }
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------- skip / finish
  function skip() {
    if (done) return;
    skips++;
    VORTEX = 0;                                                  // a skip never waits for the vortex
    if (entered) { finish(false); return; }                   // in the water: the room's own skip ends its intro too
    if (sim < T_WRITE) { fast = true; holdUntil = slowUntil = -1; tSeal = Math.min(tSeal, T_WRITE + 0.08); tGo = Math.min(tGo, T_WRITE + 0.2); return; }
    tSeal = Math.min(tSeal, sim); tGo = Math.min(tGo, sim);
  }
  function onKey(e) {
    if (e.key === 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return;
    // the corner button keeps Enter / Space only while it holds the keyboard focus (a mouse press blurs it)
    if (e.target === sndBtn && document.activeElement === sndBtn && (e.key === 'Enter' || e.key === ' ')) return;
    if (e.repeat) { e.preventDefault(); return; }
    e.preventDefault(); viaKey = true; skip();
  }
  addEventListener('keydown', onKey, true);
  cv.addEventListener('pointerdown', skip);
  if (hint) {
    if (coarse) hint.textContent = 'タップで先へ';             // touch screens: no 「キー」 (condition 20)
    setTimeout(() => { if (!entered && !done) hint.classList.add('on'); }, 1200);
  }

  function finish(failed) {
    if (done) return;
    done = true; window.__sho.phase = 'done';
    cv.style.transform = '';
    removeEventListener('keydown', onKey, true);
    window.__shoHoldRoom = false;
    try { localStorage.setItem('shoSeen', '1'); } catch (_) { /* private mode */ }
    if (hint && hint.isConnected) hint.remove();
    if (A.ctx) { audioOff(); setTimeout(() => { try { A.ctx.close(); } catch (_) { /* gone */ } }, 600); }
    if (sndBtn.isConnected) sndBtn.remove();
    if (gate) gate.inert = false;
    if (!entered && !failed && ryuReady()) {
      // reduced motion (or a skip before the ink lifted): the room's plain way in
      window.__ryu.enter(A.on, viaKey, 'ink');
      entered = true;
    }
    if (failed || !window.__ryu) {
      // the room never came up: the plain list
      document.documentElement.classList.add('no-gl');
      cv.classList.add('out');
      setTimeout(() => { cv.remove(); const b = document.querySelector('.fallback a'); if (b && viaKey) b.focus({ preventScroll: true }); }, reduce ? 0 : 650);
      return;
    }
    cv.remove();
  }

  if (reduce) {
    // no motion: the finished character and seal, a hold, then straight into the room (no particles, no swirl)
    advance(S.length); drops.length = 0; stampSeal(); sealed = true;
    cam.x = C0.x; cam.y = C0.y; cam.z = 1;
    ev = events.length; sim = T_WRITE;
    const rframe = (nowMs) => {
      if (done) return;
      const real = (nowMs - start) / 1000;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
      const s = fit; ctx.setTransform(s * DPR, 0, 0, s * DPR, (W / 2 - C0.x * s) * DPR, (H / 2 - C0.y * s) * DPR);
      paperPat.setTransform(new DOMMatrix().scale(1 / (fit * DPR)));
      ctx.fillStyle = paperPat; ctx.fillRect(C0.x - W / 2 / s, C0.y - H / 2 / s, W / s, H / s);
      ctx.drawImage(ink, 0, 0, 1000, 1000);
      ctx.drawImage(spl, VR.x0, VR.y0, VR.x1 - VR.x0, VR.y1 - VR.y0);
      ctx.drawImage(sealCv, SEAL.x, SEAL.y, SEAL.w, SEAL.h);
      if (real > 1.6) {
        if (ryuReady()) { finish(false); return; }
        if (real > (window.__ryuLoading ? 22 : 7.6) || (window.__ryuReady && !window.__ryu) || window.__ryuFailPending) { finish(true); return; }
      }
      requestAnimationFrame(rframe);
    };
    skip = () => { if (!done && ryuReady()) finish(false); };   // eslint-disable-line no-func-assign
    requestAnimationFrame(rframe);
    addEventListener('resize', layout);
    return;
  }
  addEventListener('resize', layout);
  requestAnimationFrame((n) => { last = n; frame(n); });
})();
