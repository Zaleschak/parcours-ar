// Kamerafoto eines Parcoursplans: Rahmen finden, entzerren, Helligkeit ausgleichen.
// Ergebnis ist ein gerades Bild mit bekanntem Raster, das erkennePlan() wie einen Screenshot verarbeitet.

// Ecken des blauen Plan-Rahmens suchen (links oben, rechts oben, rechts unten, links unten).
export function findeRahmen(img) {
  const W = img.width, H = img.height, D = img.data, s = Math.max(1, Math.floor(Math.max(W, H) / 800));
  const w = Math.ceil(W / s), h = Math.ceil(H / s), m = new Uint8Array(w * h);
  // alle Pixel prüfen (dünne Rahmenlinie), auf das kleinere Raster übertragen
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const j = (y * W + x) * 4, r = D[j], g = D[j + 1], b = D[j + 2];
    if (b > 70 && b - r > 45 && b >= g + 5) m[((y / s) | 0) * w + ((x / s) | 0)] = 1;
  }
  // größte zusammenhängende blaue Fläche = Rahmen (Schrift wie „www.smarteragility.com“ fällt weg)
  const lab = new Int32Array(w * h).fill(-1), stack = new Int32Array(w * h);
  // alle langen blauen Linienstücke sammeln (der Rahmen kann durch Nummernkreise unterbrochen sein)
  const rahmen = []; let lang = 0;
  for (let i = 0; i < w * h; i++) {
    if (!m[i] || lab[i] >= 0) continue;
    let sp = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; const pix = []; stack[sp++] = i; lab[i] = i;
    while (sp) {
      const p = stack[--sp], px = p % w, py = (p / w) | 0; pix.push(p);
      if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = px + dx, ny = py + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx; if (m[q] && lab[q] < 0) { lab[q] = i; stack[sp++] = q; }
      }
    }
    if (Math.max(x1 - x0, y1 - y0) > 0.15 * Math.max(w, h)) { rahmen.push(...pix); lang++; }
  }
  if (lang < 2) return [[W * .1, H * .1], [W * .9, H * .1], [W * .9, H * .9], [W * .1, H * .9]];
  const bestPix = rahmen;
  const best = [null, null, null, null], wert = [Infinity, -Infinity, -Infinity, Infinity];
  for (const p of bestPix) {
    const x = (p % w) * s, y = ((p / w) | 0) * s, a = x + y, d = x - y;
    if (a < wert[0]) { wert[0] = a; best[0] = [x, y]; }   // links oben
    if (d > wert[1]) { wert[1] = d; best[1] = [x, y]; }   // rechts oben
    if (a > wert[2]) { wert[2] = a; best[2] = [x, y]; }   // rechts unten
    if (d < wert[3]) { wert[3] = d; best[3] = [x, y]; }   // links unten
  }
  return best;
}

// Homographie: bildet (X,Y) auf (x,y) ab, aus 4 Punktpaaren
function homographie(von, nach) {
  const A = [], bv = [];
  for (let i = 0; i < 4; i++) {
    const [X, Y] = von[i], [x, y] = nach[i];
    A.push([X, Y, 1, 0, 0, 0, -X * x, -Y * x]); bv.push(x);
    A.push([0, 0, 0, X, Y, 1, -X * y, -Y * y]); bv.push(y);
  }
  // Gauß-Elimination
  for (let c = 0; c < 8; c++) {
    let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [bv[c], bv[p]] = [bv[p], bv[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue; const f = A[r][c] / A[c][c];
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; bv[r] -= f * bv[c];
    }
  }
  const h = bv.map((v, i) => v / A[i][i]);
  return (X, Y) => { const w = h[6] * X + h[7] * Y + 1; return [(h[0] * X + h[1] * Y + h[2]) / w, (h[3] * X + h[4] * Y + h[5]) / w]; };
}

// Foto entzerren: Rahmen-Ecken (Pixel im Foto) → gerades Bild mit ppm Pixel pro Meter und Rand.
export function entzerre(img, ecken, feldB, feldH, ppm = 42, rand = { l: 2.5, r: 2.5, o: 1.5, u: 1.2 }) {
  const W = Math.round((feldB + rand.l + rand.r) * ppm), H = Math.round((feldH + rand.o + rand.u) * ppm);
  const abb = homographie([[0, 0], [feldB, 0], [feldB, feldH], [0, feldH]], ecken);
  const out = new ImageData(W, H), S = img.data, O = out.data, sw = img.width, sh = img.height;
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const [x, y] = abb(u / ppm - rand.l, v / ppm - rand.o), j = (v * W + u) * 4;
    if (x < 0 || y < 0 || x >= sw - 1 || y >= sh - 1) { O[j] = O[j + 1] = O[j + 2] = 255; O[j + 3] = 255; continue; }
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = (y0 * sw + x0) * 4;
    for (let k = 0; k < 3; k++) {
      const a = S[i + k], b = S[i + 4 + k], c = S[i + sw * 4 + k], d = S[i + sw * 4 + 4 + k];
      O[j + k] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }
    O[j + 3] = 255;
  }
  return { bild: out, raster: { x0: rand.l * ppm, y0: rand.o * ppm, sx: ppm, sy: ppm, feldB, feldH } };
}

// Ungleichmäßige Beleuchtung ausgleichen: Papierweiß lokal schätzen und auf Weiß ziehen.
export function helligkeitAusgleich(img, block = 48) {
  const W = img.width, H = img.height, D = img.data, bw = Math.ceil(W / block), bh = Math.ceil(H / block);
  const hell = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let m = 0;
    for (let y = by * block; y < Math.min(H, (by + 1) * block); y += 2) for (let x = bx * block; x < Math.min(W, (bx + 1) * block); x += 2) {
      const j = (y * W + x) * 4, l = Math.min(D[j], D[j + 1], D[j + 2]); if (l > m) m = l; // Papierweiß: alle Kanäle hell
    }
    hell[by * bw + bx] = m;
  }
  // glätten (3×3 Blöcke)
  const glatt = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = bx + dx, y = by + dy; if (x >= 0 && y >= 0 && x < bw && y < bh) { s += hell[y * bw + x]; n++; } }
    glatt[by * bw + bx] = Math.max(60, s / n);
  }
  // Weißabgleich je Kanal über die hellsten Blöcke
  const wb = [0, 0, 0]; let n = 0;
  for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) {
    const j = (y * W + x) * 4, bg = glatt[Math.floor(y / block) * bw + Math.floor(x / block)];
    if (Math.min(D[j], D[j + 1], D[j + 2]) > bg * 0.92) { wb[0] += D[j]; wb[1] += D[j + 1]; wb[2] += D[j + 2]; n++; }
  }
  const mw = n ? (wb[0] + wb[1] + wb[2]) / (3 * n) : 1, kf = wb.map(v => (n && v ? mw / (v / n) : 1));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const j = (y * W + x) * 4, bg = glatt[Math.floor(y / block) * bw + Math.floor(x / block)], f = Math.min(3, 250 / bg);
    for (let k = 0; k < 3; k++) {
      let v = D[j + k] * kf[k] * f;
      v = v > 235 ? 255 : v; // Papier sauber weiß
      D[j + k] = Math.max(0, Math.min(255, v));
    }
  }
  return img;
}
