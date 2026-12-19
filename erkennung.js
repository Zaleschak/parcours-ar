// Automatische Erkennung von SmarterAgility-Parcoursplänen (Bild → Geräte in Metern).
// Läuft komplett im Browser. Eingabe: ImageData. Ausgabe: Plan-Objekt.

export const TYPEN = {
  huerde:     { name: 'Hürde',      farbe: '#ff8c00' },
  weitsprung: { name: 'Weitsprung', farbe: '#8d6e63' },
  slalom:     { name: 'Slalom',     farbe: '#fdd835' },
  tunnel:     { name: 'Tunnel',     farbe: '#29b6f6' },
  awand:      { name: 'A-Wand',     farbe: '#e53935' },
  steg:       { name: 'Steg',       farbe: '#e53935' },
  wippe:      { name: 'Wippe',      farbe: '#e53935' },
  reifen:     { name: 'Reifen',     farbe: '#ab47bc' },
  mauer:      { name: 'Mauer',      farbe: '#795548' },
  tisch:      { name: 'Tisch',      farbe: '#607d8b' },
  unbekannt:  { name: 'Unbekannt',  farbe: '#9e9e9e' },
};
export const KONTAKT = new Set(['awand', 'steg', 'wippe']);
// Geräte, die entlang ihrer Achse durchlaufen werden (Nummer steht am Einlauf-Ende)
export const LAENGS = new Set(['awand', 'steg', 'wippe', 'tunnel', 'weitsprung', 'slalom', 'tisch']);

// Gerätemaße nach ÖKV-Agility-Reglement 2026, Kap. 6 (Mittelwerte der erlaubten Bereiche, Stand 19.12.2026).
export const MASSE = {
  huerde: { fluegelB: 0.45, fluegelInnen: 0.9, fluegelAussen: 0.6, staenderH: 1.15, stangeH: 0.55, stangeD: 0.04, unten: 0.08, fussL: 0.5 },
  awand: { rampe: 2.7, hoehe: 1.7, breite: 1.0, kz: 1.06 },
  steg: { element: 3.7, hoehe: 1.25, breite: 0.3, kz: 0.9 },
  wippe: { laenge: 3.7, kipp: 0.6, breite: 0.3, kz: 0.9 },
  slalom: { lichte: 0.6, hoehe: 1.1, d: 0.04 },
  tunnel: { d: 0.6, minL: 3, maxL: 6 },
  reifen: { oeffnung: 0.55, breite: 0.1, mitteH: 0.8, ausleger: 1.3 },
  mauer: { breite: 1.25, dicke: 0.2, hoehe: 0.55, turmH: 1.1, turm: 0.3 },
  weitsprung: { tiefe: 0.15, hoeheVon: 0.15, hoeheBis: 0.28, breiteVon: 1.2, breiteBis: 1.5, stangeH: 1.25 },
};
const M_ = MASSE;
// Länge der Grundfläche im Plan (Meter) aus den echten Maßen
export const STANDARD = {
  huerde: 2.2,
  awand: 2 * Math.sqrt(M_.awand.rampe ** 2 - M_.awand.hoehe ** 2),
  steg: 2 * Math.sqrt(M_.steg.element ** 2 - M_.steg.hoehe ** 2) + M_.steg.element,
  wippe: 2 * Math.sqrt((M_.wippe.laenge / 2) ** 2 - M_.wippe.kipp ** 2),
  reifen: M_.reifen.ausleger,
  mauer: M_.mauer.breite + 2 * M_.mauer.turm,
  tisch: 0.9,
};
export const SLALOM_ABSTAND = M_.slalom.lichte + M_.slalom.d; // Mitte zu Mitte
export function standardLaenge(g) {
  if (g.typ === 'slalom') return ((g.anzahl || 12) - 1) * SLALOM_ABSTAND;
  return STANDARD[g.typ];
}
// Gerät auf feste Länge bringen (Mitte und Richtung bleiben)
export function normiere(g) {
  if (g.typ === 'tunnel') return;
  const L = standardLaenge(g); if (!L || !g.pts || g.pts.length < 2) return;
  const a = g.pts[0], b = g.pts[g.pts.length - 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  let ux = b[0] - a[0], uy = b[1] - a[1]; const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
  g.pts = [[r2(mx - ux * L / 2), r2(my - uy * L / 2)], [r2(mx + ux * L / 2), r2(my + uy * L / 2)]];
}
// Tunnel: Biegung (Grad, Summe der Richtungsänderung) aus den Punkten
export function tunnelBiegung(pts) {
  let s = 0;
  for (let i = 2; i < pts.length; i++) {
    const a1 = Math.atan2(pts[i - 1][1] - pts[i - 2][1], pts[i - 1][0] - pts[i - 2][0]);
    const a2 = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
    let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; s += d;
  }
  // Knicke liegen zwischen den Segmenten: auf die ganze Länge hochrechnen
  return pts.length > 2 ? s * 180 / Math.PI * (pts.length - 1) / (pts.length - 2) : 0;
}
// Tunnel als Kreisbogen mit Länge L und Biegung grad neu aufbauen; Mitte der Sehne und Richtung bleiben
export function tunnelBogen(pts, grad, L) {
  const a = pts[0], b = pts[pts.length - 1], M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const rw = Math.atan2(b[1] - a[1], b[0] - a[0]), th = grad * Math.PI / 180, n = 12, out = [];
  const R = Math.abs(th) < 1e-3 ? 0 : L / th, c = R ? 2 * R * Math.sin(th / 2) : L;
  for (let i = 0; i <= n; i++) {
    const t = i / n, phi = -th / 2 + th * t;
    const x = R ? R * (Math.sin(phi) + Math.sin(th / 2)) : L * t;
    const y = R ? R * (-Math.cos(phi) + Math.cos(th / 2)) : 0;
    const lx = x - c / 2, ly = y;
    out.push([r2(M[0] + lx * Math.cos(rw) - ly * Math.sin(rw)), r2(M[1] + lx * Math.sin(rw) + ly * Math.cos(rw))]);
  }
  return out;
}

const RICHTUNG = ['rechts', 'rechts unten', 'unten', 'links unten', 'links', 'links oben', 'oben', 'rechts oben'];
export function richtungsName(vx, vy) {
  const a = Math.atan2(vy, vx); // Plan: y nach unten
  return RICHTUNG[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}
function naechsterPunkt(p, pts) {
  let best = pts[0], bd = 1e9, seg = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
    let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
    const q = [a[0] + t * dx, a[1] + t * dy], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < bd) { bd = d; best = q; seg = i; }
  }
  return { q: best, seg };
}
// Anlauf für Nummer n: von wo kommt der Hund? Liefert Pfeil (von → nach) in Plan-Metern und Text.
export function anlauf(g, n) {
  const pos = g.nrPos && g.nrPos[n];
  if (!pos || !g.pts || g.pts.length < 2) return null;
  const p = g.pts, f = x => (Math.round(x * 10) / 10).toString().replace('.', ',');
  if (LAENGS.has(g.typ)) {
    const a = p[0], b = p[p.length - 1];
    const amAnfang = Math.hypot(pos[0] - a[0], pos[1] - a[1]) <= Math.hypot(pos[0] - b[0], pos[1] - b[1]);
    const e = amAnfang ? a : b, nb = amAnfang ? p[1] : p[p.length - 2];
    let ux = nb[0] - e[0], uy = nb[1] - e[1]; const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
    return { von: [e[0] - ux * 1.6, e[1] - uy * 1.6], nach: [e[0] - ux * 0.15, e[1] - uy * 0.15],
      text: `Nr. ${n}: Einlauf am Ende ${f(e[0])} / ${f(e[1])} (Anlauf von ${richtungsName(-ux, -uy)})` };
  }
  const { q } = naechsterPunkt(pos, p);
  let vx = pos[0] - q[0], vy = pos[1] - q[1], l = Math.hypot(vx, vy);
  if (l < 0.05) { const d = [p[1][0] - p[0][0], p[1][1] - p[0][1]]; vx = -d[1]; vy = d[0]; l = Math.hypot(vx, vy); }
  vx /= l; vy /= l;
  return { von: [q[0] + vx * 1.6, q[1] + vy * 1.6], nach: [q[0] + vx * 0.25, q[1] + vy * 0.25],
    text: `Nr. ${n}: Anlauf von ${richtungsName(vx, vy)}` };
}

// ---------- Hilfsfunktionen ----------
function median(a) { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; }

function linienGruppen(count, schwelle) {
  const out = []; let start = -1, sum = 0, w = 0;
  for (let i = 0; i <= count.length; i++) {
    const on = i < count.length && count[i] > schwelle;
    if (on) { if (start < 0) { start = i; sum = 0; w = 0; } sum += i * count[i]; w += count[i]; }
    else if (start >= 0) { out.push(sum / w); start = -1; }
  }
  return out;
}

function komponenten(mask, W, H, rad, minFlaeche) {
  const N = W * H, lab = new Int32Array(N).fill(-1), stack = new Int32Array(N);
  const comps = [];
  let id = 0;
  for (let i = 0; i < N; i++) {
    if (!mask[i] || lab[i] >= 0) continue;
    let sp = 0; stack[sp++] = i; lab[i] = id; const pix = [];
    while (sp) {
      const p = stack[--sp]; pix.push(p);
      const px = p % W, py = (p / W) | 0;
      for (let dy = -rad; dy <= rad; dy++) {
        const ny = py + dy; if (ny < 0 || ny >= H) continue;
        for (let dx = -rad; dx <= rad; dx++) {
          const nx = px + dx; if (nx < 0 || nx >= W) continue;
          const q = ny * W + nx;
          if (mask[q] && lab[q] < 0) { lab[q] = id; stack[sp++] = q; }
        }
      }
    }
    if (pix.length >= minFlaeche) comps.push({ id, pix });
    id++;
  }
  return { comps, lab };
}

function hauptachse(pix, W) {
  let mx = 0, my = 0; const n = pix.length;
  for (const p of pix) { mx += p % W; my += (p / W) | 0; }
  mx /= n; my /= n;
  let cxx = 0, cyy = 0, cxy = 0;
  for (const p of pix) { const x = p % W - mx, y = ((p / W) | 0) - my; cxx += x * x; cyy += y * y; cxy += x * y; }
  const a = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
  const ux = Math.cos(a), uy = Math.sin(a);
  let tmin = 1e9, tmax = -1e9, wmin = 1e9, wmax = -1e9;
  for (const p of pix) {
    const x = p % W - mx, y = ((p / W) | 0) - my;
    const t = x * ux + y * uy, w = -x * uy + y * ux;
    if (t < tmin) tmin = t; if (t > tmax) tmax = t; if (w < wmin) wmin = w; if (w > wmax) wmax = w;
  }
  return { mx, my, ux, uy, tmin, tmax, wmin, wmax };
}

export function abstandPunktStrecke(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
export function abstandPunktLinie(p, pts) {
  if (pts.length === 1) return Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]);
  let d = 1e9; for (let i = 1; i < pts.length; i++) d = Math.min(d, abstandPunktStrecke(p, pts[i - 1], pts[i]));
  return d;
}
function imRechteck(p, r, rand) {
  const x = p[0] - r.c[0], y = p[1] - r.c[1];
  const t = x * r.u[0] + y * r.u[1], w = -x * r.u[1] + y * r.u[0];
  return Math.abs(t) <= r.halbL + rand && Math.abs(w) <= r.halbB + rand;
}
function streckenSchnitt(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b);
}
export function linienLaenge(pts) { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; }
const r2 = v => Math.round(v * 100) / 100;

// ---------- Ziffernerkennung (Vorlagen werden im Browser gezeichnet) ----------
const ZW = 12, ZH = 16;
let vorlagen = null;
function rasterVektor(get, w, h) {
  const v = new Float32Array(ZW * ZH);
  for (let gy = 0; gy < ZH; gy++) for (let gx = 0; gx < ZW; gx++) {
    const x0 = Math.floor(gx * w / ZW), x1 = Math.max(x0 + 1, Math.floor((gx + 1) * w / ZW));
    const y0 = Math.floor(gy * h / ZH), y1 = Math.max(y0 + 1, Math.floor((gy + 1) * h / ZH));
    let s = 0, n = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += get(x, y); n++; }
    v[gy * ZW + gx] = s / n;
  }
  return v;
}
function ziffernVorlagen() {
  if (vorlagen) return vorlagen;
  vorlagen = [];
  const fonts = ['Arial, "Liberation Sans", Helvetica, sans-serif', 'Roboto, "Noto Sans", "DejaVu Sans", sans-serif'];
  const cv = (typeof OffscreenCanvas !== 'undefined') ? new OffscreenCanvas(80, 80) : Object.assign(document.createElement('canvas'), { width: 80, height: 80 });
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  for (const f of fonts) for (const gew of ['normal', 'bold']) for (let d = 0; d <= 9; d++) {
    ctx.clearRect(0, 0, 80, 80); ctx.fillStyle = '#000'; ctx.font = `${gew} 56px ${f}`; ctx.textBaseline = 'middle';
    ctx.fillText(String(d), 15, 40);
    const id = ctx.getImageData(0, 0, 80, 80).data;
    let x0 = 80, x1 = -1, y0 = 80, y1 = -1;
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) if (id[(y * 80 + x) * 4 + 3] > 110) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (x1 < 0) continue;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    vorlagen.push({ d, aspekt: w / h, v: rasterVektor((x, y) => id[((y0 + y) * 80 + x0 + x) * 4 + 3] > 110 ? 1 : 0, w, h) });
  }
  return vorlagen;
}
function zifferErkennen(get, w, h) {
  if (w / h < 0.5) return { ziffer: 1, fehler: 0 }; // schmale Ziffer = 1
  const v = rasterVektor(get, w, h), aspekt = w / h;
  let best = null, bs = 1e9;
  for (const t of ziffernVorlagen()) {
    let s = 0; for (let i = 0; i < v.length; i++) s += Math.abs(v[i] - t.v[i]);
    s = s / v.length + 1.2 * Math.abs(Math.log(aspekt / t.aspekt));
    if (s < bs) { bs = s; best = t.d; }
  }
  return { ziffer: best, fehler: bs };
}

// ---------- Hauptfunktion ----------
// opt.rasterErsatz: {x0,y0,sx,sy,feldB,feldH} – wird genommen, wenn im Bild kein Raster gefunden wird (z. B. entzerrtes Foto)
export function erkennePlan(img, opt = {}) {
  const W = img.width, H = img.height, D = img.data, N = W * H;
  const R = new Uint8Array(N), G = new Uint8Array(N), B = new Uint8Array(N);
  for (let i = 0, j = 0; i < N; i++, j += 4) { R[i] = D[j]; G[i] = D[j + 1]; B[i] = D[j + 2]; }

  // 1) Raster (hellgraue 1-m-Linien)
  const y1 = Math.floor(H * .15), y2 = Math.floor(H * .85), x1 = Math.floor(W * .1), x2 = Math.floor(W * .9);
  const colC = new Float64Array(W), rowC = new Float64Array(H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, r = R[i], g = G[i], b = B[i];
    if (Math.abs(r - g) < 12 && Math.abs(g - b) < 12 && r >= 185 && r <= 238) {
      if (y >= y1 && y < y2) colC[x]++;
      if (x >= x1 && x < x2) rowC[y]++;
    }
  }
  const gx = linienGruppen(colC, 0.4 * (y2 - y1)), gy = linienGruppen(rowC, 0.4 * (x2 - x1));
  const rasterOk = gx.length >= 5 && gy.length >= 3;
  if (!rasterOk && !opt.rasterErsatz) throw new Error('Kein 1-m-Raster gefunden. Ist das ein SmarterAgility-Plan? Bei einem Kamerafoto bitte „Foto aufnehmen“ verwenden.');
  const dx = (a) => { const d = []; for (let i = 1; i < a.length; i++) d.push(a[i] - a[i - 1]); return median(d); };
  const kette = (a, s) => { // längste Folge mit gleichem Abstand
    let best = [], cur = [a[0]];
    for (let i = 1; i < a.length; i++) {
      const d = a[i] - cur[cur.length - 1];
      if (d > 0.8 * s && d < 1.2 * s) cur.push(a[i]); else if (d >= 1.2 * s) { if (cur.length > best.length) best = cur; cur = [a[i]]; }
    }
    return cur.length > best.length ? cur : best;
  };
  let sx, sy, x0, y0, feldB, feldH;
  const re = opt.rasterErsatz;
  if (rasterOk) {
    const sx0 = dx(gx), sy0 = dx(gy);
    gx.splice(0, gx.length, ...kette(gx, sx0)); gy.splice(0, gy.length, ...kette(gy, sy0));
    sx = dx(gx); sy = dx(gy); x0 = gx[0] - sx; y0 = gy[0] - sy;
    feldB = Math.round((gx[gx.length - 1] - gx[0]) / sx) + 2;
    feldH = Math.round((gy[gy.length - 1] - gy[0]) / sy) + 2;
    // Plausibilität beim entzerrten Foto: Rasterabstand muss zum Ersatzraster passen
    if (re && (Math.abs(sx - re.sx) > re.sx * 0.15 || Math.abs(sy - re.sy) > re.sy * 0.15 || gx.length < 10)) ({ x0, y0, sx, sy, feldB, feldH } = re);
  } else ({ x0, y0, sx, sy, feldB, feldH } = re);
  const ppm = (sx + sy) / 2;
  const zuM = (px, py) => [(px - x0) / sx, (py - y0) / sy];
  const imFeld = (m, rand = 0.3) => m[0] > -2.5 && m[0] < feldB + 2.5 && m[1] > -rand && m[1] < feldH + rand;

  // 2) Farbmasken (bei Fotos sind dünne schwarze Linien durch Unschärfe heller)
  const dunkelGrenze = re ? 150 : 100;
  const mDunkel = new Uint8Array(N), mRot = new Uint8Array(N), mBlau = new Uint8Array(N), mPunkt = new Uint8Array(N), mTinte = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const r = R[i], g = G[i], b = B[i], mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx - mn;
    if (mx < dunkelGrenze && sat < 50) mDunkel[i] = 1;
    if (r > 140 && r - g > 60 && r - b > 50) mRot[i] = 1;
    if ((b > 200 && g > 170 && r < 205 && b - r > 40) || (b > 110 && r < 70 && g > 70 && g < 160 && b - g > 20)) mBlau[i] = 1;
    if (sat >= 25 && mx > 140 && !(r > g + 25)) mPunkt[i] = 1;
    if ((mx < 200 && sat < 50) || (r > 140 && r - g > 40 && r - b > 35)) mTinte[i] = 1;
  }
  // blauen Flächenrahmen entfernen
  {
    const fbPx = (feldB - 2) * sx, fhPx = (feldH - 2) * sy;
    const bc = new Int32Array(W), br = new Int32Array(H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mBlau[y * W + x]) { bc[x]++; br[y]++; }
    for (let x = 0; x < W; x++) if (bc[x] > 0.4 * fhPx) for (let xx = Math.max(0, x - 2); xx <= Math.min(W - 1, x + 2); xx++) for (let y = 0; y < H; y++) mBlau[y * W + xx] = 0;
    for (let y = 0; y < H; y++) if (br[y] > 0.4 * fbPx) for (let yy = Math.max(0, y - 2); yy <= Math.min(H - 1, y + 2); yy++) for (let x = 0; x < W; x++) mBlau[yy * W + x] = 0;
  }

  const geraete = [];
  const neu = (typ, pts, extra = {}) => geraete.push({ typ, pts: pts.map(p => [r2(p[0]), r2(p[1])]), nr: [], ...extra });
  const enden = (a) => [zuM(a.mx + a.ux * a.tmin, a.my + a.uy * a.tmin), zuM(a.mx + a.ux * a.tmax, a.my + a.uy * a.tmax)];

  // 3) Kontaktgeräte (rot)
  const kontaktRechtecke = [];
  {
    const { comps } = komponenten(mRot, W, H, 2, 30);
    for (const c of comps) {
      const a = hauptachse(c.pix, W), L = (a.tmax - a.tmin) / ppm, Bm = (a.wmax - a.wmin) / ppm;
      const mitte = zuM(a.mx, a.my);
      if (L < 1.2 || !imFeld(mitte)) continue;
      let typ = 'unbekannt';
      if (L > 7) typ = 'steg'; else if (Bm >= 1.0) typ = 'awand'; else if (L >= 2.5) typ = 'wippe';
      const pts = enden(a);
      neu(typ, pts, { breite: r2(typ === 'awand' ? Math.min(Bm, 1.3) : 0.4) });
      kontaktRechtecke.push({ c: mitte, u: [a.ux, a.uy], halbL: L / 2, halbB: Bm / 2, idx: geraete.length - 1 });
    }
  }

  // 4) Hürden, Weitsprung, Sonstige (dunkel)
  {
    const { comps } = komponenten(mDunkel, W, H, 2, 40);
    const elemente = [];
    for (const c of comps) {
      const a = hauptachse(c.pix, W), L = (a.tmax - a.tmin) / ppm, Bm = (a.wmax - a.wmin) / ppm;
      const mitte = zuM(a.mx, a.my);
      if (L < 0.6 || !imFeld(mitte)) continue;
      if (Bm / L > 0.5 && L < 1.1) continue; // Nummernkreis o. Ä.
      if (L >= 1.6 && L <= 3.2 && Bm < 0.5) neu('huerde', enden(a));
      else if (L >= 0.8 && L < 1.6 && Bm < 0.45) elemente.push({ mitte, u: [a.ux, a.uy], L });
      else if (L >= 0.6 && L <= 4) neu('unbekannt', enden(a)); // längere dunkle Linien = Kästen/Rahmen
    }
    // Weitsprung-Elemente gruppieren
    const grp = elemente.map((_, i) => i);
    const find = i => grp[i] === i ? i : (grp[i] = find(grp[i]));
    for (let i = 0; i < elemente.length; i++) for (let j = i + 1; j < elemente.length; j++) {
      const a = elemente[i], b = elemente[j];
      if (Math.hypot(a.mitte[0] - b.mitte[0], a.mitte[1] - b.mitte[1]) < 1.0 && Math.abs(a.u[0] * b.u[0] + a.u[1] * b.u[1]) > 0.9) grp[find(i)] = find(j);
    }
    const gruppen = new Map();
    elemente.forEach((e, i) => { const k = find(i); if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(e); });
    for (const g of gruppen.values()) {
      const u = g[0].u, lauf = [-u[1], u[0]];
      const proj = g.map(e => e.mitte[0] * lauf[0] + e.mitte[1] * lauf[1]);
      const iMin = proj.indexOf(Math.min(...proj)), iMax = proj.indexOf(Math.max(...proj));
      const breite = g.reduce((s, e) => s + e.L, 0) / g.length;
      if (g.length >= 2) neu('weitsprung', [g[iMin].mitte, g[iMax].mitte], { anzahl: g.length, breite: r2(breite) });
      else neu('unbekannt', [[g[0].mitte[0] - u[0] * g[0].L / 2, g[0].mitte[1] - u[1] * g[0].L / 2], [g[0].mitte[0] + u[0] * g[0].L / 2, g[0].mitte[1] + u[1] * g[0].L / 2]]);
    }
  }

  // 4b) Nachbearbeitung dunkler Stücke
  {
    let geaendert = true;
    while (geaendert) {
      geaendert = false;
      const unb = geraete.map((g, i) => i).filter(i => geraete[i].typ === 'unbekannt');
      aussen: for (const i of unb) for (const j of unb) {
        if (i >= j) continue;
        const a = geraete[i].pts, b = geraete[j].pts;
        const ua = [a[1][0] - a[0][0], a[1][1] - a[0][1]], ub = [b[1][0] - b[0][0], b[1][1] - b[0][1]];
        const la = Math.hypot(...ua), lb = Math.hypot(...ub);
        if (Math.abs((ua[0] * ub[0] + ua[1] * ub[1]) / la / lb) < 0.9) continue;
        let bd = 1e9; for (const p of a) for (const q of b) bd = Math.min(bd, Math.hypot(p[0] - q[0], p[1] - q[1]));
        if (bd > 0.9) continue;
        const alle = [...a, ...b]; let best = [alle[0], alle[1]], bl = 0;
        for (const p of alle) for (const q of alle) { const l = Math.hypot(p[0] - q[0], p[1] - q[1]); if (l > bl) { bl = l; best = [p, q]; } }
        geraete[i] = { typ: bl >= 1.6 && bl <= 3.2 ? 'huerde' : 'unbekannt', pts: best, nr: [] };
        geraete.splice(j, 1); geaendert = true; break aussen;
      }
    }
    for (let i = geraete.length - 1; i >= 0; i--) {
      const g = geraete[i]; if (g.typ !== 'unbekannt') continue;
      const m = [(g.pts[0][0] + g.pts[1][0]) / 2, (g.pts[0][1] + g.pts[1][1]) / 2];
      if (geraete.some(w => w.typ === 'weitsprung' && abstandPunktLinie(m, w.pts) < 1.0)) geraete.splice(i, 1);
    }
  }

  // 5) Tunnel (blau), auch zerschnitten unter A-Wand / Steg
  {
    const { comps, lab } = komponenten(mBlau, W, H, 1, Math.round((0.35 * ppm) ** 2));
    const dist = new Int32Array(N).fill(-1), queue = new Int32Array(N);
    const bfs = (start, id) => {
      let qh = 0, qt = 0, far = start; queue[qt++] = start; dist[start] = 0; const besucht = [start];
      while (qh < qt) {
        const p = queue[qh++]; if (dist[p] > dist[far]) far = p;
        const px = p % W, py = (p / W) | 0;
        for (let dy = -1; dy <= 1; dy++) for (let dxx = -1; dxx <= 1; dxx++) {
          const nx = px + dxx, ny = py + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const q = ny * W + nx; if (lab[q] !== id || dist[q] >= 0) continue;
          dist[q] = dist[p] + 1; queue[qt++] = q; besucht.push(q);
        }
      }
      return { far, besucht };
    };
    const stuecke = [];
    for (const c of comps) {
      const ha = hauptachse(c.pix, W), m = zuM(ha.mx, ha.my);
      if (!imFeld(m, 1)) continue;
      if ((ha.wmax - ha.wmin) / ppm < 0.3) continue; // zu schmal für einen Tunnel (z. B. Rest der Rahmenlinie)
      let r1 = bfs(c.pix[0], c.id); for (const q of r1.besucht) dist[q] = -1;
      const a = r1.far; const r = bfs(a, c.id);
      const maxd = dist[r.far], nb = Math.max(2, Math.round(maxd / (0.35 * ppm)));
      const sx2 = new Float64Array(nb), sy2 = new Float64Array(nb), sn = new Float64Array(nb);
      for (const q of r.besucht) { const k = Math.min(nb - 1, Math.floor(dist[q] / (maxd + 1) * nb)); sx2[k] += q % W; sy2[k] += (q / W) | 0; sn[k]++; }
      for (const q of r.besucht) dist[q] = -1;
      const pts = []; for (let k = 0; k < nb; k++) if (sn[k]) pts.push(zuM(sx2[k] / sn[k], sy2[k] / sn[k]));
      if (pts.length >= 2) stuecke.push(pts);
    }
    // Stücke verbinden
    const grp = stuecke.map((_, i) => i);
    const find = i => grp[i] === i ? i : (grp[i] = find(grp[i]));
    const endenVon = s => [s[0], s[s.length - 1]];
    for (let i = 0; i < stuecke.length; i++) for (let j = i + 1; j < stuecke.length; j++) {
      let best = 1e9, mid = null;
      for (const e of endenVon(stuecke[i])) for (const f of endenVon(stuecke[j])) {
        const d = Math.hypot(e[0] - f[0], e[1] - f[1]); if (d < best) { best = d; mid = [(e[0] + f[0]) / 2, (e[1] + f[1]) / 2]; }
      }
      if (best < 0.6 || (best < 3.0 && kontaktRechtecke.some(r => imRechteck(mid, r, 0.3)))) grp[find(i)] = find(j);
    }
    const gruppen = new Map();
    stuecke.forEach((s, i) => { const k = find(i); if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(s); });
    for (const g of gruppen.values()) {
      // Startende: das Ende, das am weitesten von allen anderen Stücken weg ist
      let start = null, startS = 0, bestD = -1;
      g.forEach((s, si) => endenVon(s).forEach((e, ei) => {
        let dmin = 1e9; g.forEach((t, ti) => { if (ti !== si) endenVon(t).forEach(f => { dmin = Math.min(dmin, Math.hypot(e[0] - f[0], e[1] - f[1])); }); });
        if (g.length === 1) dmin = ei === 0 ? 1 : 0;
        if (dmin > bestD) { bestD = dmin; start = ei; startS = si; }
      }));
      const genutzt = new Set([startS]);
      let kette = start === 0 ? [...g[startS]] : [...g[startS]].reverse();
      while (genutzt.size < g.length) {
        const e = kette[kette.length - 1]; let bi = -1, brev = false, bd = 1e9;
        g.forEach((s, si) => { if (genutzt.has(si)) return; const [a, b] = endenVon(s);
          const da = Math.hypot(e[0] - a[0], e[1] - a[1]), db = Math.hypot(e[0] - b[0], e[1] - b[1]);
          if (da < bd) { bd = da; bi = si; brev = false; } if (db < bd) { bd = db; bi = si; brev = true; } });
        genutzt.add(bi); kette = kette.concat(brev ? [...g[bi]].reverse() : g[bi]);
      }
      // Punkte ausdünnen (ca. alle 0,5 m)
      const duenn = [kette[0]];
      for (let k = 1; k < kette.length - 1; k++) { const l = duenn[duenn.length - 1]; if (Math.hypot(kette[k][0] - l[0], kette[k][1] - l[1]) >= 0.5) duenn.push(kette[k]); }
      duenn.push(kette[kette.length - 1]);
      if (linienLaenge(duenn) < 1) continue;
      { // auf volle Tunnellänge 3–6 m skalieren (um die Mitte)
        const L0 = linienLaenge(duenn), Lz = Math.min(MASSE.tunnel.maxL, Math.max(MASSE.tunnel.minL, Math.round(L0)));
        const cx = duenn.reduce((a, q) => a + q[0], 0) / duenn.length, cy = duenn.reduce((a, q) => a + q[1], 0) / duenn.length, f = Lz / L0;
        for (const q of duenn) { q[0] = cx + (q[0] - cx) * f; q[1] = cy + (q[1] - cy) * f; }
      }
      const t = { typ: 'tunnel', pts: duenn.map(p => [r2(p[0]), r2(p[1])]), nr: [] };
      // liegt der Tunnel unter einem Kontaktgerät?
      for (const r of kontaktRechtecke) {
        const k = geraete[r.idx];
        for (let i = 1; i < duenn.length; i++) {
          if (streckenSchnitt(duenn[i - 1], duenn[i], k.pts[0], k.pts[1]) || (g.length > 1 && imRechteck(duenn[i], r, 0))) { t.unter = r.idx; break; }
        }
        if (t.unter !== undefined) break;
      }
      // zerschnittener Tunnel ohne Schnittpunkt-Treffer: Lücke liegt im Rechteck
      if (t.unter === undefined && g.length > 1) {
        for (const r of kontaktRechtecke) for (let i = 1; i < duenn.length; i++) {
          const m = [(duenn[i - 1][0] + duenn[i][0]) / 2, (duenn[i - 1][1] + duenn[i][1]) / 2];
          if (imRechteck(m, r, 0.3)) { t.unter = r.idx; break; }
        }
      }
      geraete.push(t);
    }
  }

  // 6) Slalom (Reihe kleiner farbiger Punkte)
  {
    const maxPx = 0.4 * ppm;
    const { comps } = komponenten(mPunkt, W, H, 1, 5);
    const punkte = [];
    for (const c of comps) {
      if (c.pix.length > maxPx * maxPx) continue;
      let xmin = 1e9, xmax = -1, ymin = 1e9, ymax = -1;
      for (const p of c.pix) { const x = p % W, y = (p / W) | 0; xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
      const w = xmax - xmin + 1, h = ymax - ymin + 1;
      if (w > maxPx || h > maxPx || w / h < 0.5 || w / h > 2) continue;
      const m = zuM((xmin + xmax) / 2, (ymin + ymax) / 2); if (imFeld(m)) punkte.push(m);
    }
    const grp = punkte.map((_, i) => i);
    const find = i => grp[i] === i ? i : (grp[i] = find(grp[i]));
    for (let i = 0; i < punkte.length; i++) for (let j = i + 1; j < punkte.length; j++)
      if (Math.hypot(punkte[i][0] - punkte[j][0], punkte[i][1] - punkte[j][1]) < 1.0) grp[find(i)] = find(j);
    const gruppen = new Map();
    punkte.forEach((p, i) => { const k = find(i); if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(p); });
    for (const g of gruppen.values()) {
      if (g.length < 5) continue;
      let mx = 0, my = 0; g.forEach(p => { mx += p[0]; my += p[1]; }); mx /= g.length; my /= g.length;
      let cxx = 0, cyy = 0, cxy = 0; g.forEach(p => { cxx += (p[0] - mx) ** 2; cyy += (p[1] - my) ** 2; cxy += (p[0] - mx) * (p[1] - my); });
      const a = 0.5 * Math.atan2(2 * cxy, cxx - cyy), u = [Math.cos(a), Math.sin(a)];
      const t = g.map(p => (p[0] - mx) * u[0] + (p[1] - my) * u[1]);
      const quer = Math.max(...g.map(p => Math.abs(-(p[0] - mx) * u[1] + (p[1] - my) * u[0])));
      const laenge = Math.max(...t) - Math.min(...t);
      if (quer > 0.3 || laenge / (g.length - 1) < 0.35) continue;
      neu('slalom', [g[t.indexOf(Math.min(...t))], g[t.indexOf(Math.max(...t))]], { anzahl: g.length });
    }
  }

  // 7) Nummernkreise finden und Ziffern lesen
  const kreise = [];
  {
    const r0 = 0.40 * ppm, K = 32;
    const ring = f => { const o = []; for (let k = 0; k < K; k++) { const a = 2 * Math.PI * k / K; o.push([Math.cos(a) * f, Math.sin(a) * f]); } return o; };
    const tinte = (x, y) => { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= 0 && x < W && y < H && mTinte[y * W + x] === 1; };
    const yA = Math.max(2, Math.floor(y0 - 1.2 * sy)), yB = Math.min(H - 2, Math.ceil(y0 + (feldH + 0.2) * sy));
    const kand = [];
    for (const f of [0.85, 0.95, 1.05, 1.15]) {
      const r = r0 * f, ro = ring(r), rIn = ring(r - 1), rOut = ring(r + 1), aussen = ring(r * 1.4), innen = ring(r * 0.82);
      for (let cy = yA; cy < yB; cy += 2) for (let cx = 2; cx < W - 2; cx += 2) {
        let fehl = 0, k = 0;
        for (; k < K; k++) {
          if (!(tinte(cx + ro[k][0], cy + ro[k][1]) || tinte(cx + rIn[k][0], cy + rIn[k][1]) || tinte(cx + rOut[k][0], cy + rOut[k][1]))) { if (++fehl > K * 0.25) break; }
        }
        if (k < K) continue;
        let a = 0, i = 0; for (let k2 = 0; k2 < K; k2++) { if (tinte(cx + aussen[k2][0], cy + aussen[k2][1])) a++; if (tinte(cx + innen[k2][0], cy + innen[k2][1])) i++; }
        if (a > K * 0.35 || i > K * 0.2) continue;
        kand.push({ cx, cy, r, score: 1 - fehl / K - a / K * 0.3 });
      }
    }
    kand.sort((a, b) => b.score - a.score);
    for (const c of kand) if (!kreise.some(k => Math.hypot(k.cx - c.cx, k.cy - c.cy) < r0 * 1.3)) kreise.push(c);
    // Mittelpunkt und Radius genau nachjustieren
    for (const k of kreise) {
      let best = -1, bx = k.cx, by = k.cy, br = k.r;
      for (let ddy = -3; ddy <= 3; ddy++) for (let ddx = -3; ddx <= 3; ddx++) for (let dr = -2; dr <= 2; dr += 0.5) {
        const r = k.r + dr; let h = 0;
        for (let q = 0; q < 64; q++) { const a = Math.PI * q / 32; if (tinte(k.cx + ddx + Math.cos(a) * r, k.cy + ddy + Math.sin(a) * r)) h++; }
        if (h > best) { best = h; bx = k.cx + ddx; by = k.cy + ddy; br = r; }
      }
      k.cx = bx; k.cy = by; k.r = br;
    }
  }
  const nummern = [];
  for (const k of kreise) {
    const rr = Math.floor(k.r - 2), S = 2 * rr + 1, m = new Uint8Array(S * S);
    const val = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const ix = Math.round(k.cx) - rr + x, iy = Math.round(k.cy) - rr + y;
      if ((x - rr) ** 2 + (y - rr) ** 2 > rr * rr || ix < 0 || iy < 0 || ix >= W || iy >= H) continue;
      const i = iy * W + ix, r = R[i], g = G[i], b = B[i], lum = (r + g + b) / 3;
      val[y * S + x] = Math.max(255 - lum, (r - g) * 1.6); // Schwärze oder Rot
    }
    // Schwelle je Kreis aus dem Kontrast (auch für blasse, unscharfe Fotos)
    let vmax = 0, vmin = 1e9;
    for (let q = 0; q < S * S; q++) { if (val[q] > vmax) vmax = val[q]; }
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if ((x - rr) ** 2 + (y - rr) ** 2 <= rr * rr) vmin = Math.min(vmin, val[y * S + x]);
    for (let q = 0; q < S * S; q++) { const v = vmax > vmin + 40 ? (val[q] - vmin) / (vmax - vmin) : 0; val[q] = v; if (v > 0.5) m[q] = 1; }
    const { comps } = komponenten(m, S, S, 1, 4);
    const ziffern = []; let randBeruehrt = false;
    for (const c of comps) {
      if (c.pix.filter(p => ((p % S) - rr) ** 2 + (((p / S) | 0) - rr) ** 2 > (rr - 1.5) ** 2).length > c.pix.length * 0.3) continue; // Ringrest oder Linie
      let xmin = 1e9, xmax = -1, ymin = 1e9, ymax = -1;
      for (const p of c.pix) { const x = p % S, y = (p / S) | 0; xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); }
      const w = xmax - xmin + 1, h = ymax - ymin + 1;
      if (h < k.r * 0.45 || h > k.r * 1.3 || w > k.r * 1.1) continue;
      const z = zifferErkennen((x, y) => val[(ymin + y) * S + xmin + x] > 0.5 ? 1 : 0, w, h);
      ziffern.push({ x: xmin, ...z });
    }
    if (randBeruehrt || !ziffern.length || ziffern.length > 2) continue;
    ziffern.sort((a, b) => a.x - b.x);
    const n = parseInt(ziffern.map(z => z.ziffer).join(''), 10);
    if (n >= 1 && n <= 40) nummern.push({ n, pos: zuM(k.cx, k.cy), unsicher: ziffern.some(z => z.fehler > 0.45) });
  }
  // Nummern den nächsten Geräten zuordnen
  for (const nm of nummern) {
    let best = -1, bd = 1e9;
    geraete.forEach((g, i) => {
      const halb = g.typ === 'tunnel' ? 0.3 : (g.breite || 0.2) / 2;
      const d = abstandPunktLinie(nm.pos, g.pts) - halb;
      if (d < bd) { bd = d; best = i; }
    });
    if (best >= 0 && bd < 2.5) {
      const g = geraete[best]; g.nr.push(nm.n);
      g.nrPos = g.nrPos || {}; g.nrPos[nm.n] = [r2(nm.pos[0]), r2(nm.pos[1])];
      if (nm.unsicher) g.pruefen = true;
    }
  }
  geraete.forEach(g => {
    g.nr.sort((a, b) => a - b);
    // Geräte mit Laufrichtung entlang der Achse: Startpunkt = Ende bei der ersten Nummer (z. B. Auffahrt Wippe)
    if (LAENGS.has(g.typ) && g.nr.length && g.typ !== 'tunnel') {
      const p = g.nrPos[g.nr[0]], a = g.pts[0], b = g.pts[g.pts.length - 1];
      if (Math.hypot(p[0] - b[0], p[1] - b[1]) < Math.hypot(p[0] - a[0], p[1] - a[1])) g.pts.reverse();
    }
    if (!g.nr.length || g.typ === 'unbekannt') g.pruefen = true;
    normiere(g);
  });

  // IDs vergeben, "unter"-Verweise in IDs umwandeln
  geraete.forEach((g, i) => { g.id = i + 1; });
  geraete.forEach(g => { if (g.unter !== undefined) g.unter = geraete[g.unter].id; });

  return {
    feldB, feldH,
    bild: { x0: r2(x0), y0: r2(y0), sx: r2(sx), sy: r2(sy), w: W, h: H },
    geraete,
    kreise: nummern.length,
  };
}
