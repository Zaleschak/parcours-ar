import { erkennePlan, TYPEN, KONTAKT, LAENGS, linienLaenge, abstandPunktLinie, anlauf, normiere, tunnelBiegung, tunnelBogen } from './erkennung.js?v=2026-12-19.11';
import { findeRahmen, entzerre, helligkeitAusgleich } from './foto.js?v=2026-12-19.11';
import { bauParcours, markiere, aufbauReihenfolge, hinweis, geraetText } from './szene.js?v=2026-12-19.11';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';
let THREE = null;
async function ladeThree() { if (!THREE) THREE = await import(THREE_URL); return THREE; }

const $ = id => document.getElementById(id);
const fmt = v => (Math.round(v * 10) / 10).toFixed(1).replace('.', ',');
const SPEICHER = 'parcours-ar-v1';

// ---------- Zustand & Speicher ----------
let daten = { plaene: {}, zuletzt: null };
try { daten = JSON.parse(localStorage.getItem(SPEICHER)) || daten; } catch { /* leer */ }
let plan = null, bildEl = null, auswahl = null;
// feste Hallen-Referenzpunkte für alle Pläne
daten.halle = daten.halle || { A: [0, 0], B: [36, 0], textA: '', textB: '' };
function halleSpeichern() { try { localStorage.setItem(SPEICHER, JSON.stringify(daten)); } catch { /* voll */ } }
// gültige Referenzpunkte für den aktuellen Plan
function ref() { return plan && plan.eigeneRef ? { ...plan.ref, textA: '', textB: '' } : daten.halle; }

function speichern() {
  if (!plan) return;
  daten.plaene[plan.name] = plan; daten.zuletzt = plan.name;
  try { localStorage.setItem(SPEICHER, JSON.stringify(daten)); }
  catch { status('Speicher voll – bitte alte Pläne löschen oder exportieren.', true); }
}
function status(t, fehler = false) { const s = $('status'); s.textContent = t; s.className = 'klein ' + (fehler ? 'fehler' : 'ok'); }

function planAuswahlFuellen() {
  const sel = $('planAuswahl'); sel.innerHTML = '';
  const namen = Object.keys(daten.plaene).sort();
  if (!namen.length) sel.add(new Option('– noch kein Plan –', ''));
  for (const n of namen) sel.add(new Option(n, n, false, plan && n === plan.name));
}

function setzePlan(p) {
  plan = p; auswahl = null;
  plan.erledigt = plan.erledigt || [];
  plan.ref = plan.ref || { A: [0, 0], B: [plan.feldB, 0] };
  $('planName').value = plan.name;
  bildEl = null;
  if (plan.bildDaten) { bildEl = new Image(); bildEl.onload = zeichne; bildEl.src = plan.bildDaten; }
  planAuswahlFuellen(); zeichne(); tabelle(); aufbauAnzeigen(); bearbeitenAnzeigen();
}

// ---------- Plan-Bild laden & erkennen ----------
async function bildLaden(datei) {
  status('Erkenne Plan …');
  const url = await new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = err; r.readAsDataURL(datei); });
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
  const bildDaten = url.length < 2.5e6 ? url : c.toDataURL('image/jpeg', 0.85);
  await new Promise(r => setTimeout(r, 30));
  let erg;
  try { erg = erkennePlan(ctx.getImageData(0, 0, c.width, c.height)); }
  catch (e) {
    // kein sauberes Raster: vermutlich ein Kamerafoto → Entzerren anbieten
    status('Kein gerades Raster gefunden – bitte die Ecken des Plans setzen.', true);
    fotoStart(img, datei.name.replace(/\.[^.]+$/, '')); return;
  }
  planAnlegen(datei.name.replace(/\.[^.]+$/, ''), erg, bildDaten, null);
}

function planAnlegen(name, erg, bildDaten, raster) {
  while (daten.plaene[name] && !confirm(`Plan „${name}“ gibt es schon. Überschreiben?`)) name += ' (neu)';
  const p = { name, feldB: erg.feldB, feldH: erg.feldH, bild: erg.bild, bildDaten, geraete: erg.geraete, ref: { A: [0, 0], B: [erg.feldB, 0] }, erledigt: [] };
  if (raster) p.raster = raster;
  setzePlan(p); speichern(); planAuswahlFuellen();
  const offen = p.geraete.filter(g => g.pruefen).length;
  status(`${p.geraete.length} Geräte erkannt, Fläche ${p.feldB} × ${p.feldH} m.` + (offen ? ` ${offen} bitte prüfen (orange).` : ' Alles erkannt.'));
}

// ---------- Kamerafoto: Ecken setzen, entzerren ----------
let foto = null;
async function fotoLaden(datei) {
  const url = await new Promise((ok, err) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = err; r.readAsDataURL(datei); });
  const img = new Image(); img.src = url; await img.decode();
  const d = new Date(), z = n => String(n).padStart(2, '0');
  fotoStart(img, `Foto ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}.${z(d.getMinutes())}`);
}
function fotoStart(img, name) {
  const f = Math.min(1, 2400 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * f); c.height = Math.round(img.naturalHeight * f);
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, c.width, c.height);
  const daten = ctx.getImageData(0, 0, c.width, c.height);
  foto = { c, daten, name, ecken: findeRahmen(daten) };
  $('fotoPanel').hidden = false; zeichneFoto(); $('fotoPanel').scrollIntoView({ behavior: 'smooth' });
}
const fl = $('fotoLeinwand');
function zeichneFoto() {
  if (!foto) return;
  const dpr = window.devicePixelRatio || 1;
  fl.width = Math.round(fl.clientWidth * dpr) || 800; fl.height = Math.round(fl.width * foto.c.height / foto.c.width);
  const k = fl.width / foto.c.width, ctx = fl.getContext('2d');
  ctx.drawImage(foto.c, 0, 0, fl.width, fl.height);
  ctx.strokeStyle = '#fdd835'; ctx.lineWidth = 3 * dpr; ctx.beginPath();
  foto.ecken.forEach((p, i) => i ? ctx.lineTo(p[0] * k, p[1] * k) : ctx.moveTo(p[0] * k, p[1] * k)); ctx.closePath(); ctx.stroke();
  foto.ecken.forEach((p, i) => {
    ctx.fillStyle = '#fdd835'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2 * dpr; ctx.beginPath(); ctx.arc(p[0] * k, p[1] * k, 14 * dpr, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#000'; ctx.font = `bold ${14 * dpr}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), p[0] * k, p[1] * k);
  });
}
let fotoZiehen = -1;
const fotoPos = e => { const r = fl.getBoundingClientRect(), k = foto.c.width / r.width; return [(e.clientX - r.left) * k, (e.clientY - r.top) * k]; };
fl.addEventListener('pointerdown', e => {
  if (!foto) return; const [x, y] = fotoPos(e), r = fl.getBoundingClientRect(), tol = 40 * foto.c.width / r.width;
  let bi = -1, bd = tol; foto.ecken.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; bi = i; } });
  if (bi >= 0) { fotoZiehen = bi; fl.setPointerCapture(e.pointerId); }
});
fl.addEventListener('pointermove', e => { if (fotoZiehen < 0) return; foto.ecken[fotoZiehen] = fotoPos(e); zeichneFoto(); });
fl.addEventListener('pointerup', () => { fotoZiehen = -1; });
window.addEventListener('resize', zeichneFoto);
$('dateiFoto').onchange = e => { const f = e.target.files[0]; if (f) fotoLaden(f); e.target.value = ''; };
$('fotoAbbruch').onclick = () => { foto = null; $('fotoPanel').hidden = true; };
$('fotoLos').onclick = async () => {
  if (!foto) return;
  status('Entzerre und erkenne …'); await new Promise(r => setTimeout(r, 30));
  const B = Math.max(10, +$('fotoB').value || 36), H = Math.max(5, +$('fotoH').value || 17);
  const { bild, raster } = entzerre(foto.daten, foto.ecken, B, H);
  helligkeitAusgleich(bild);
  const c = document.createElement('canvas'); c.width = bild.width; c.height = bild.height; c.getContext('2d').putImageData(bild, 0, 0);
  let erg;
  try { erg = erkennePlan(bild, { rasterErsatz: raster }); }
  catch (e) { status(e.message, true); return; }
  const name = foto.name; foto = null; $('fotoPanel').hidden = true;
  planAnlegen(name, erg, c.toDataURL('image/jpeg', 0.9), raster);
};

async function neuErkennen() {
  if (!plan?.bildDaten) return status('Kein Bild gespeichert.', true);
  if (!confirm('Alle Änderungen an den Geräten gehen verloren. Neu erkennen?')) return;
  const img = new Image(); img.src = plan.bildDaten; await img.decode();
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
  const erg = erkennePlan(ctx.getImageData(0, 0, c.width, c.height), plan.raster ? { rasterErsatz: plan.raster } : {});
  Object.assign(plan, { feldB: erg.feldB, feldH: erg.feldH, bild: erg.bild, geraete: erg.geraete, erledigt: [] });
  setzePlan(plan); speichern(); status(`${plan.geraete.length} Geräte erkannt.`);
}

// ---------- Zeichenfläche ----------
const lw = $('leinwand');
function ansicht() {
  const b = plan?.bild && bildEl ? plan.bild : { x0: 50, y0: 50, sx: 40, sy: 40, w: (plan?.feldB || 36) * 40 + 100, h: (plan?.feldH || 17) * 40 + 100 };
  const k = lw.width / b.w;
  return {
    b, k,
    zuC: p => [(p[0] * b.sx + b.x0) * k, (p[1] * b.sy + b.y0) * k],
    zuM: (x, y) => [(x / k - b.x0) / b.sx, (y / k - b.y0) / b.sy],
  };
}
function zeichne() {
  const dpr = window.devicePixelRatio || 1;
  const v0 = ansicht();
  lw.width = Math.round(lw.clientWidth * dpr) || 800;
  lw.height = Math.round(lw.width * v0.b.h / v0.b.w);
  const v = ansicht(), ctx = lw.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, lw.width, lw.height);
  if (!plan) { ctx.fillStyle = '#888'; ctx.font = `${16 * dpr}px sans-serif`; ctx.fillText('Plan-Bild laden (Screenshot aus SmarterAgility)', 20 * dpr, 40 * dpr); return; }
  if (bildEl && plan.bild) { ctx.globalAlpha = 0.55; ctx.drawImage(bildEl, 0, 0, lw.width, lw.height); ctx.globalAlpha = 1; }
  else {
    ctx.strokeStyle = '#ddd'; ctx.lineWidth = 1;
    for (let x = 0; x <= plan.feldB; x++) { const a = v.zuC([x, 0]), b = v.zuC([x, plan.feldH]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    for (let y = 0; y <= plan.feldH; y++) { const a = v.zuC([0, y]), b = v.zuC([plan.feldB, y]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
  }
  const s = v.k * (plan.bild?.sx || 40);
  // Referenzmarken A/B
  { const R = ref(); for (const [n, p, f] of [['A', R.A, '#d50000'], ['B', R.B, '#2962ff']]) {
    const c = v.zuC(p); ctx.fillStyle = f; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * dpr;
    ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(c[0] - 8 * dpr, c[1] - 16 * dpr); ctx.lineTo(c[0] + 8 * dpr, c[1] - 16 * dpr); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = `bold ${10 * dpr}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n, c[0], c[1] - 10 * dpr);
  } }
  for (const g of plan.geraete) {
    const sel = g.id === auswahl, pts = g.pts.map(v.zuC);
    ctx.strokeStyle = sel ? '#fbc02d' : (TYPEN[g.typ]?.farbe || '#999');
    ctx.globalAlpha = 0.85; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(4, s * (g.typ === 'tunnel' ? 0.5 : (KONTAKT.has(g.typ) ? 0.3 : 0.15)));
    ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke();
    ctx.globalAlpha = 1;
    // Startpunkt markieren
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#333'; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.arc(pts[0][0], pts[0][1], 3 * dpr, 0, 7); ctx.fill(); ctx.stroke();
    // Beschriftung
    const m = pts[Math.floor((pts.length - 1) / 2)], m2 = pts[Math.ceil((pts.length - 1) / 2)];
    const lx = (m[0] + m2[0]) / 2, ly = (m[1] + m2[1]) / 2 - 16 * dpr;
    const txt = geraetText(g);
    ctx.font = `bold ${12 * dpr}px sans-serif`; const tw = ctx.measureText(txt).width + 8 * dpr;
    ctx.fillStyle = g.pruefen ? '#ff9800' : (sel ? '#fbc02d' : 'rgba(0,0,0,.75)');
    ctx.fillRect(lx - tw / 2, ly - 9 * dpr, tw, 18 * dpr);
    ctx.fillStyle = sel && !g.pruefen ? '#000' : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, lx, ly);
    if (sel) {
      if (g.typ === 'tunnel') for (const q of [g.pts[0], g.pts[g.pts.length - 1]]) {
        const c = v.zuC(q); ctx.fillStyle = '#ffeb3b'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(c[0], c[1], 10 * dpr, 0, 7); ctx.fill(); ctx.stroke();
      }
      const dg = v.zuC(drehGriff(g));
      if (g.typ !== 'tunnel') ctx.fillStyle = '#42a5f5'; else ctx.globalAlpha = 0; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(dg[0], dg[1], 10 * dpr, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = `bold ${13 * dpr}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('↻', dg[0], dg[1] + dpr); ctx.globalAlpha = 1;
      for (const n of g.nr) {
        const q = g.nrPos?.[n]; if (!q) continue; const c = v.zuC(q);
        ctx.fillStyle = '#ff9800'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 * dpr; ctx.beginPath(); ctx.arc(c[0], c[1], 11 * dpr, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#000'; ctx.font = `bold ${11 * dpr}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), c[0], c[1]);
      }
    }
  }
}
window.addEventListener('resize', zeichne);

let ziehen = null;
function zeigerPos(e) { const r = lw.getBoundingClientRect(); return [(e.clientX - r.left) * lw.width / r.width, (e.clientY - r.top) * lw.height / r.height]; }
function mitteVon(g) { const a = g.pts[0], b = g.pts[g.pts.length - 1]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
// Drehgriff: 0,6 m hinter dem Ende des Geräts
function drehGriff(g) {
  const b = g.pts[g.pts.length - 1], a = g.pts[g.pts.length - 2], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [b[0] + (b[0] - a[0]) / l * 0.6, b[1] + (b[1] - a[1]) / l * 0.6];
}
const kopie = g => ({ pts: g.pts.map(p => [...p]), nrPos: Object.fromEntries(Object.entries(g.nrPos || {}).map(([k, p]) => [k, [...p]])) });
lw.addEventListener('pointerdown', e => {
  if (!plan) return;
  const v = ansicht(), [x, y] = zeigerPos(e), dpr = window.devicePixelRatio || 1, m = v.zuM(x, y);
  const nah = (q, r = 22) => { const c = v.zuC(q); return Math.hypot(c[0] - x, c[1] - y) < r * dpr; };
  let g = plan.geraete.find(g => g.id === auswahl);
  if (g) {
    // nächstgelegenen Griff nehmen (Nummer, Tunnel-Ende oder Drehgriff)
    const abst = q => { const c = v.zuC(q); return Math.hypot(c[0] - x, c[1] - y); };
    const griffe = g.nr.filter(n => g.nrPos?.[n]).map(n => ({ art: 'nummer', n, d: abst(g.nrPos[n]) }));
    if (g.typ === 'tunnel') { griffe.push({ art: 'tunnelende', ende: 0, d: abst(g.pts[0]) }, { art: 'tunnelende', ende: 1, d: abst(g.pts[g.pts.length - 1]) }); }
    else griffe.push({ art: 'drehen', d: abst(drehGriff(g)) });
    const gr = griffe.filter(h => h.d < 22 * dpr).sort((a, b) => a.d - b.d)[0];
    if (gr) {
      if (gr.art === 'nummer') ziehen = { g, art: 'nummer', n: gr.n };
      else if (gr.art === 'drehen') ziehen = { g, art: 'drehen', start: m, c: mitteVon(g), alt: kopie(g) };
      else {
        const a = g.pts[0], b = g.pts[g.pts.length - 1], mm = g.pts[Math.floor(g.pts.length / 2)];
        const seite = Math.sign((b[0] - a[0]) * (mm[1] - a[1]) - (b[1] - a[1]) * (mm[0] - a[0])) || 1;
        ziehen = { g, art: 'tunnelende', ende: gr.ende, alt: kopie(g), L: linienLaenge(g.pts), seite };
      }
      lw.setPointerCapture(e.pointerId); return;
    }
  }
  let best = null, bd = 0.8;
  for (const g2 of plan.geraete) { const d = abstandPunktLinie(m, g2.pts); if (d < bd) { bd = d; best = g2; } }
  if (!best) { waehle(null); return; }
  if (best.id !== auswahl) waehle(best.id);
  ziehen = { g: best, art: 'schieben', start: m, alt: kopie(best) }; lw.setPointerCapture(e.pointerId);
});
lw.addEventListener('pointermove', e => {
  if (!ziehen) return;
  const v = ansicht(), [x, y] = zeigerPos(e), m = v.zuM(x, y), z = ziehen, g = z.g;
  const rd = q => [Math.round(q[0] * 20) / 20, Math.round(q[1] * 20) / 20];
  if (z.art === 'nummer') g.nrPos[z.n] = rd(m);
  else if (z.art === 'schieben') {
    const dx = m[0] - z.start[0], dy = m[1] - z.start[1];
    g.pts = z.alt.pts.map(p => rd([p[0] + dx, p[1] + dy]));
    for (const k in z.alt.nrPos) g.nrPos[k] = rd([z.alt.nrPos[k][0] + dx, z.alt.nrPos[k][1] + dy]);
  } else if (z.art === 'tunnelende') {
    // anderes Ende bleibt, Länge bleibt; Biegung aus dem Abstand der Enden
    const ap = z.alt.pts, fest = z.ende === 0 ? ap[ap.length - 1] : ap[0], altEnde = z.ende === 0 ? ap[0] : ap[ap.length - 1];
    let P = rd(m), c = Math.hypot(P[0] - fest[0], P[1] - fest[1]);
    if (c > z.L) { P = [fest[0] + (P[0] - fest[0]) / c * z.L, fest[1] + (P[1] - fest[1]) / c * z.L]; c = z.L; }
    const r = Math.max(0.05, c / z.L);
    let lo = 0, hi = 2 * Math.PI - 1e-3; // sin(t/2)/(t/2) = r lösen
    for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2, f = Math.sin(mid / 2) / (mid / 2); if (f > r) lo = mid; else hi = mid; }
    const grad = z.seite * (lo + hi) / 2 * 180 / Math.PI;
    const sehne = z.ende === 0 ? [P, fest] : [fest, P];
    g.pts = tunnelBogen(sehne, grad, z.L);
    // Nummern am gezogenen Ende wandern mit
    const neuEnde = z.ende === 0 ? g.pts[0] : g.pts[g.pts.length - 1];
    for (const k in z.alt.nrPos) {
      const q = z.alt.nrPos[k], amEnde = Math.hypot(q[0] - altEnde[0], q[1] - altEnde[1]) < Math.hypot(q[0] - fest[0], q[1] - fest[1]);
      g.nrPos[k] = amEnde ? [q[0] + neuEnde[0] - altEnde[0], q[1] + neuEnde[1] - altEnde[1]].map(v => Math.round(v * 100) / 100) : [...q];
    }
    $('bearbBiegungW').textContent = `Biegung ${Math.round(Math.abs(grad))}°`;
  } else if (z.art === 'drehen') {
    const w = Math.atan2(m[1] - z.c[1], m[0] - z.c[0]) - Math.atan2(z.start[1] - z.c[1], z.start[0] - z.c[0]);
    const co = Math.cos(w), si = Math.sin(w), dreh = p => [z.c[0] + (p[0] - z.c[0]) * co - (p[1] - z.c[1]) * si, z.c[1] + (p[0] - z.c[0]) * si + (p[1] - z.c[1]) * co];
    g.pts = z.alt.pts.map(p => dreh(p).map(q => Math.round(q * 100) / 100));
    for (const k in z.alt.nrPos) g.nrPos[k] = dreh(z.alt.nrPos[k]).map(q => Math.round(q * 100) / 100);
  }
  zeichne();
});
lw.addEventListener('pointerup', () => { if (ziehen) { const bewegt = ziehen.art !== 'schieben' || JSON.stringify(ziehen.alt.pts) !== JSON.stringify(ziehen.g.pts); if (bewegt) ziehen.g.pruefen = false; ziehen = null; speichern(); tabelle(); } });

function waehle(id) { auswahl = id; zeichne(); tabelle(); bearbeitenAnzeigen(); }

// ---------- Bearbeiten ----------
for (const [k, t] of Object.entries(TYPEN)) $('bearbTyp').add(new Option(t.name, k));
function bearbeitenAnzeigen() {
  const g = plan?.geraete.find(g => g.id === auswahl);
  $('bearbeiten').hidden = !g; if (!g) return;
  $('bearbTitel').textContent = `Gerät ${geraetText(g)}`;
  $('bearbTyp').value = g.typ; $('bearbNr').value = g.nr.join(', ');
  $('bearbAnzahlL').hidden = !(g.typ === 'slalom' || g.typ === 'weitsprung');
  $('bearbAnzahl').value = g.anzahl || (g.typ === 'slalom' ? 12 : 4);
  $('bearbTunnel').hidden = g.typ !== 'tunnel';
  if (g.typ === 'tunnel') {
    $('bearbBiegungW').textContent = `Biegung ${Math.round(Math.abs(tunnelBiegung(g.pts)))}°`;
    $('bearbTunnelL').textContent = `Länge ${fmt(linienLaenge(g.pts))} m`;
  }
}
// Tunnel biegen: Länge bleibt, Nummern wandern mit den Enden mit
function tunnelNeu(g, grad) {
  const L = linienLaenge(g.pts), a0 = g.pts[0], b0 = g.pts[g.pts.length - 1];
  const neu = tunnelBogen(g.pts, grad, L), a1 = neu[0], b1 = neu[neu.length - 1];
  for (const k in g.nrPos || {}) {
    const p = g.nrPos[k], amA = Math.hypot(p[0] - a0[0], p[1] - a0[1]) <= Math.hypot(p[0] - b0[0], p[1] - b0[1]);
    const [o, n] = amA ? [a0, a1] : [b0, b1];
    g.nrPos[k] = [Math.round((p[0] + n[0] - o[0]) * 100) / 100, Math.round((p[1] + n[1] - o[1]) * 100) / 100];
  }
  g.pts = neu;
}
$('bearbSeite').onclick = () => aenderung(g => tunnelNeu(g, -tunnelBiegung(g.pts)));
$('bearbGerade').onclick = () => aenderung(g => tunnelNeu(g, 0));
function aenderung(fn) { const g = plan.geraete.find(g => g.id === auswahl); if (!g) return; fn(g); g.pruefen = false; speichern(); zeichne(); tabelle(); bearbeitenAnzeigen(); }
$('bearbTyp').onchange = e => aenderung(g => { g.typ = e.target.value; normiere(g); });
$('bearbNr').onchange = e => aenderung(g => {
  g.nr = e.target.value.split(/[^0-9]+/).filter(Boolean).map(Number).sort((a, b) => a - b);
  g.nrPos = g.nrPos || {};
  for (const k of Object.keys(g.nrPos)) if (!g.nr.includes(+k)) delete g.nrPos[k];
  const a = g.pts[0], b = g.pts[g.pts.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
  g.nr.forEach((n, i) => {
    if (g.nrPos[n]) return;
    g.nrPos[n] = LAENGS.has(g.typ) ? [a[0] - (b[0] - a[0]) / l * 0.8 + nx * 0.6, a[1] - (b[1] - a[1]) / l * 0.8 + ny * 0.6]
      : [(a[0] + b[0]) / 2 + nx * (i % 2 ? -1 : 1), (a[1] + b[1]) / 2 + ny * (i % 2 ? -1 : 1)];
  });
});
$('bearbAnzahl').onchange = e => aenderung(g => { g.anzahl = Math.max(2, +e.target.value || 2); normiere(g); });
// Richtung umdrehen: Nummern auf die andere Seite bzw. ans andere Ende spiegeln
$('bearbUmdrehen').onclick = () => aenderung(g => {
  const a = g.pts[0], b = g.pts[g.pts.length - 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
  for (const n of Object.keys(g.nrPos || {})) {
    const [px, py] = g.nrPos[n], dx = px - mx, dy = py - my;
    if (LAENGS.has(g.typ)) { const t = dx * ux + dy * uy; g.nrPos[n] = [px - 2 * t * ux, py - 2 * t * uy]; }
    else { const w = -dx * uy + dy * ux; g.nrPos[n] = [px + 2 * w * uy, py - 2 * w * ux]; }
  }
  if (LAENGS.has(g.typ)) g.pts.reverse();
});
$('bearbLoeschen').onclick = () => {
  if (!confirm('Gerät löschen?')) return;
  plan.geraete = plan.geraete.filter(g => g.id !== auswahl);
  plan.geraete.forEach(g => { if (g.unter === auswahl) delete g.unter; });
  speichern(); waehle(null);
};
$('bearbFertig').onclick = () => waehle(null);
$('btnNeu').onclick = () => {
  if (!plan) return;
  const id = Math.max(0, ...plan.geraete.map(g => g.id)) + 1, cx = plan.feldB / 2, cy = plan.feldH / 2;
  plan.geraete.push({ id, typ: 'huerde', pts: [[cx - 1.1, cy], [cx + 1.1, cy]], nr: [], pruefen: true });
  speichern(); waehle(id);
};
$('btnNeuErkennen').onclick = neuErkennen;

// ---------- Tabellen ----------
function lage(g) {
  const a = g.pts[0], b = g.pts[g.pts.length - 1];
  return `${fmt(a[0])} / ${fmt(a[1])} → ${fmt(b[0])} / ${fmt(b[1])}`;
}
function tabelle() {
  const t = $('geraeteTabelle');
  if (!plan) { t.innerHTML = ''; return; }
  const rows = aufbauReihenfolge(plan).map(g => `<tr data-id="${g.id}" class="${g.id === auswahl ? 'gewaehlt' : ''} ${g.pruefen ? 'pruefen' : ''}">
    <td>${g.nr.join('/') || '–'}</td><td>${TYPEN[g.typ]?.name || g.typ}</td><td>${lage(g)}</td><td>${fmt(linienLaenge(g.pts))} m</td><td class="klein">${hinweis(plan, g)}</td></tr>`);
  t.innerHTML = `<tr><th>Nr.</th><th>Gerät</th><th>Lage in m (x / y) Start → Ende</th><th>Länge</th><th>Hinweis</th></tr>${rows.join('')}`;
  t.querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => waehle(+tr.dataset.id));
}

function aufbauAnzeigen() {
  if (!plan) { $('aufbauTabelle').innerHTML = '<tr><td>Zuerst im Tab „Plan“ einen Plan laden.</td></tr>'; return; }
  $('feldInfo').textContent = `${plan.feldB} × ${plan.feldH} m (${plan.name})`;
  $('refAx').value = plan.ref.A[0]; $('refAy').value = plan.ref.A[1]; $('refBx').value = plan.ref.B[0]; $('refBy').value = plan.ref.B[1];
  $('eigeneRef').checked = !!plan.eigeneRef; $('eigeneRefFelder').hidden = !plan.eigeneRef;
  const erl = new Set(plan.erledigt);
  const rows = aufbauReihenfolge(plan).map((g, i) => `<tr class="${erl.has(g.id) ? 'erledigt' : ''}">
    <td><input type="checkbox" data-id="${g.id}" ${erl.has(g.id) ? 'checked' : ''}></td><td>${i + 1}.</td><td><strong>${g.nr.join('/') || '–'}</strong></td>
    <td>${TYPEN[g.typ]?.name || g.typ}</td><td>${lage(g)}</td><td class="klein">${hinweis(plan, g)}</td></tr>`);
  $('aufbauTabelle').innerHTML = `<tr><th>✓</th><th></th><th>Nr.</th><th>Gerät</th><th>Lage in m (x / y) Start → Ende</th><th>Hinweis</th></tr>${rows.join('')}`;
  $('aufbauTabelle').querySelectorAll('input[type=checkbox]').forEach(cb => cb.onchange = () => {
    const id = +cb.dataset.id; plan.erledigt = cb.checked ? [...new Set([...plan.erledigt, id])] : plan.erledigt.filter(x => x !== id);
    speichern(); aufbauAnzeigen();
  });
}
const zahl = v => parseFloat(String(v).replace(',', '.')) || 0;
function halleAnzeigen() {
  const h = daten.halle;
  $('halleAx').value = h.A[0]; $('halleAy').value = h.A[1]; $('halleBx').value = h.B[0]; $('halleBy').value = h.B[1];
  $('halleAtext').value = h.textA || ''; $('halleBtext').value = h.textB || '';
}
for (const [id, k, i] of [['halleAx', 'A', 0], ['halleAy', 'A', 1], ['halleBx', 'B', 0], ['halleBy', 'B', 1]])
  $(id).onchange = e => { daten.halle[k][i] = zahl(e.target.value); halleSpeichern(); zeichne(); };
$('halleAtext').onchange = e => { daten.halle.textA = e.target.value.trim(); halleSpeichern(); };
$('halleBtext').onchange = e => { daten.halle.textB = e.target.value.trim(); halleSpeichern(); };
$('eigeneRef').onchange = e => { if (!plan) return; plan.eigeneRef = e.target.checked; speichern(); aufbauAnzeigen(); zeichne(); };
halleAnzeigen();
for (const [id, k, i] of [['refAx', 'A', 0], ['refAy', 'A', 1], ['refBx', 'B', 0], ['refBy', 'B', 1]])
  $(id).onchange = e => { if (plan) { plan.ref[k][i] = parseFloat(String(e.target.value).replace(',', '.')) || 0; speichern(); } };
$('btnZuruecksetzen').onclick = () => { if (plan && confirm('Alle Haken entfernen?')) { plan.erledigt = []; speichern(); aufbauAnzeigen(); } };

// ---------- Verwaltung ----------
$('dateiBild').onchange = e => { const f = e.target.files[0]; if (f) bildLaden(f); e.target.value = ''; };
$('planAuswahl').onchange = e => { const p = daten.plaene[e.target.value]; if (p) { setzePlan(p); daten.zuletzt = p.name; speichern(); } };
$('planName').onchange = e => {
  if (!plan) return; const neu = e.target.value.trim(); if (!neu || neu === plan.name) return;
  if (daten.plaene[neu]) { alert('Name schon vergeben.'); e.target.value = plan.name; return; }
  delete daten.plaene[plan.name]; plan.name = neu; speichern(); planAuswahlFuellen();
};
$('btnLoeschen').onclick = () => {
  if (!plan || !confirm(`Plan „${plan.name}“ löschen?`)) return;
  delete daten.plaene[plan.name]; plan = null; daten.zuletzt = null;
  localStorage.setItem(SPEICHER, JSON.stringify(daten));
  const rest = Object.values(daten.plaene); if (rest.length) setzePlan(rest[0]); else { planAuswahlFuellen(); zeichne(); tabelle(); aufbauAnzeigen(); $('planName').value = ''; }
};
$('btnExport').onclick = () => {
  if (!plan) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 1)], { type: 'application/json' }));
  a.download = plan.name + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('dateiJson').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const p = JSON.parse(await f.text());
    if (!Array.isArray(p.geraete) || !p.feldB) throw new Error();
    p.name = p.name || f.name.replace(/\.json$/, '');
    setzePlan(p); speichern(); status('Plan importiert.');
  } catch { status('Datei ist kein gültiger Plan.', true); }
};

// ---------- Tabs ----------
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('aktiv', x === b));
  $('tab-plan').hidden = b.dataset.tab !== 'plan'; $('tab-aufbau').hidden = b.dataset.tab !== 'aufbau';
  if (b.dataset.tab === 'plan') zeichne(); else { aufbauAnzeigen(); arPruefen(); }
});

async function arPruefen() {
  const s = $('arStatus');
  if (!window.isSecureContext) { s.textContent = 'AR braucht eine https-Adresse.'; s.className = 'klein fehler'; return false; }
  const ok = !!(navigator.xr && await navigator.xr.isSessionSupported('immersive-ar').catch(() => false));
  s.textContent = ok ? 'AR verfügbar.' : 'Kein AR: Chrome auf einem Android-Handy mit „Google Play-Dienste für AR“ nötig. Die Liste und die 3D-Vorschau gehen trotzdem.';
  s.className = 'klein ' + (ok ? 'ok' : 'fehler');
  return ok;
}

// ---------- 3D-Vorschau ----------
$('btnVorschau').onclick = async () => {
  if (!plan) return;
  const T = await ladeThree();
  const box = $('vorschau'), cv = $('vorschauLeinwand'); box.classList.add('an');
  const r = new T.WebGLRenderer({ canvas: cv, antialias: true }); r.setPixelRatio(window.devicePixelRatio);
  const szene = new T.Scene(); szene.background = new T.Color('#263238');
  const boden = new T.Mesh(new T.PlaneGeometry(plan.feldB, plan.feldH), new T.MeshBasicMaterial({ color: '#4caf50' }));
  boden.rotation.x = -Math.PI / 2; boden.position.set(plan.feldB / 2, -0.01, plan.feldH / 2); szene.add(boden);
  const { gruppe, objekte } = bauParcours(T, plan); szene.add(gruppe);
  markiere(T, objekte, auswahl, new Set(plan.erledigt));
  const kam = new T.PerspectiveCamera(55, 1, 0.1, 200);
  const ziel = new T.Vector3(plan.feldB / 2, 0, plan.feldH / 2);
  let theta = 0, phi = 0.9, radius = Math.max(plan.feldB, plan.feldH) * 1.0, offen = true;
  const zeiger = new Map(); let pinch = 0;
  cv.onpointerdown = e => { zeiger.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = e => {
    if (!zeiger.has(e.pointerId)) return;
    const alt = zeiger.get(e.pointerId); zeiger.set(e.pointerId, [e.clientX, e.clientY]);
    if (zeiger.size === 2) { const [a, b] = [...zeiger.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) radius = Math.min(80, Math.max(3, radius * pinch / d)); pinch = d; return; }
    theta -= (e.clientX - alt[0]) * 0.008; phi = Math.min(1.5, Math.max(0.15, phi - (e.clientY - alt[1]) * 0.008));
  };
  cv.onpointerup = cv.onpointercancel = e => { zeiger.delete(e.pointerId); pinch = 0; };
  cv.onwheel = e => { e.preventDefault(); radius = Math.min(80, Math.max(3, radius * (1 + Math.sign(e.deltaY) * 0.1))); };
  const schleife = () => {
    if (!offen) return;
    const w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * r.getPixelRatio())) { r.setSize(w, h, false); kam.aspect = w / h; kam.updateProjectionMatrix(); }
    kam.position.set(ziel.x + radius * Math.sin(theta) * Math.cos(phi), radius * Math.sin(phi), ziel.z + radius * Math.cos(theta) * Math.cos(phi));
    kam.lookAt(ziel); r.render(szene, kam); requestAnimationFrame(schleife);
  };
  schleife();
  $('vorschauZu').onclick = () => { offen = false; r.dispose(); box.classList.remove('an'); };
};

// ---------- AR ----------
$('btnAR').onclick = async () => {
  if (!plan) return;
  if (!await arPruefen()) { alert($('arStatus').textContent); return; }
  try { await starteAR(); } catch (e) { alert('AR konnte nicht gestartet werden: ' + e.message); }
};

async function starteAR() {
  const T = await ladeThree();
  const overlay = $('arOverlay');
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio); renderer.setSize(innerWidth, innerHeight);
  renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local');
  document.body.appendChild(renderer.domElement);
  const szene = new T.Scene(), kamera = new T.PerspectiveCamera(70, innerWidth / innerHeight, 0.01, 100);

  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test'], optionalFeatures: ['dom-overlay', 'anchors'], domOverlay: { root: overlay },
  });
  await renderer.xr.setSession(session);
  overlay.classList.add('an');
  overlay.addEventListener('beforexrselect', e => e.preventDefault());
  const viewer = await session.requestReferenceSpace('viewer');
  const trefferQuelle = await session.requestHitTestSource({ space: viewer });

  const ring = new T.Mesh(new T.RingGeometry(0.1, 0.15, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffeb3b }));
  ring.matrixAutoUpdate = false; ring.visible = false; szene.add(ring);
  const marke = farbe => { const m = new T.Mesh(new T.ConeGeometry(0.08, 0.3, 16), new T.MeshBasicMaterial({ color: farbe })); m.visible = false; szene.add(m); return m; };
  const markeA = marke(0xff1744), markeB = marke(0x2979ff);

  const { gruppe, objekte, raster } = bauParcours(T, plan);
  gruppe.visible = false; szene.add(gruppe);
  const reihe = aufbauReihenfolge(plan);
  let letzterTreffer = null, ankerA = null, ankerB = null, hoehe = 0, istAusgerichtet = false;
  let phase = 'A', pA = null, idx = Math.max(0, reihe.findIndex(g => !plan.erledigt.includes(g.id)));

  const meldung = t => { $('arMeldung').textContent = t; };
  const knopf = $('arSetzen');
  const phaseAnzeigen = () => {
    knopf.hidden = phase === 'fertig';
    knopf.textContent = phase === 'A' ? 'Punkt A setzen' : 'Punkt B setzen';
    const R = ref(), wo = t => (t ? ` – ${t}` : '');
    if (phase === 'A') meldung(`Ring auf Marke A legen${wo(R.textA)} (Plan ${fmt(R.A[0])} / ${fmt(R.A[1])}), dann „Punkt A setzen“.`);
    if (phase === 'B') meldung(`Jetzt Ring auf Marke B${wo(R.textB)} (Plan ${fmt(R.B[0])} / ${fmt(R.B[1])}).`);
    $('arInfo').style.display = phase === 'fertig' ? 'flex' : 'none';
  };
  const auswaehlen = () => { markiere(T, objekte, reihe[idx]?.id, new Set(plan.erledigt)); };

  // Lage des Parcours aus den Punkten A und B (Welt) berechnen
  const ausrichtung = (pa, pb) => {
    const [ax, ay] = ref().A, [bx, by] = ref().B;
    const th = Math.atan2(pb.z - pa.z, pb.x - pa.x) - Math.atan2(by - ay, bx - ax);
    const c = Math.cos(th), s = Math.sin(th);
    return { th, pos: new T.Vector3(pa.x - (c * ax - s * ay), (pa.y + pb.y) / 2 + hoehe, pa.z - (s * ax + c * ay)) };
  };
  let pB = null;
  const punktSetzen = async () => {
    if (!ring.visible) { meldung('Noch kein Boden erkannt – Handy langsam über den Boden schwenken.'); return; }
    const p = new T.Vector3().setFromMatrixPosition(ring.matrix);
    // AR-Anker: ARCore korrigiert ihn beim Herumgehen mit, die Geräte bleiben am Boden
    let anker = null;
    try { if (letzterTreffer && letzterTreffer.createAnchor) anker = await letzterTreffer.createAnchor(); } catch { anker = null; }
    if (phase === 'A') { pA = p; ankerA = anker; markeA.position.copy(p).setY(p.y + 0.15); markeA.visible = true; phase = 'B'; phaseAnzeigen(); return; }
    pB = p; ankerB = anker; markeB.position.copy(p).setY(p.y + 0.15); markeB.visible = true;
    const z = ausrichtung(pA, pB);
    gruppe.rotation.set(0, -z.th, 0); gruppe.position.copy(z.pos);
    gruppe.visible = true; istAusgerichtet = true; phase = 'fertig'; phaseAnzeigen(); auswaehlen();
    const [ax, ay] = ref().A, [bx, by] = ref().B;
    const gemessen = Math.hypot(pB.x - pA.x, pB.z - pA.z), soll = Math.hypot(bx - ax, by - ay);
    meldung(`Ausgerichtet${ankerA && ankerB ? ' (mit AR-Ankern)' : ''}. A–B gemessen ${fmt(gemessen)} m, laut Plan ${fmt(soll)} m.` + (Math.abs(gemessen - soll) > 0.5 ? ' ⚠ Abweichung groß – Punkte prüfen und neu ausrichten.' : ''));
  };
  knopf.onclick = punktSetzen;
  session.addEventListener('select', () => { if (phase !== 'fertig') punktSetzen(); });
  $('arWeiter').onclick = () => { idx = (idx + 1) % reihe.length; auswaehlen(); };
  $('arZurueck').onclick = () => { idx = (idx - 1 + reihe.length) % reihe.length; auswaehlen(); };
  $('arErledigt').onclick = () => {
    const g = reihe[idx]; if (!g) return;
    plan.erledigt = plan.erledigt.includes(g.id) ? plan.erledigt.filter(x => x !== g.id) : [...plan.erledigt, g.id];
    speichern();
    const naechst = reihe.findIndex((x, i) => i > idx && !plan.erledigt.includes(x.id));
    if (naechst >= 0) idx = naechst;
    auswaehlen();
  };
  $('arRaster').onclick = () => { raster.visible = !raster.visible; };
  $('arNeu').onclick = () => { phase = 'A'; istAusgerichtet = false; ankerA?.delete?.(); ankerB?.delete?.(); ankerA = ankerB = null; gruppe.visible = false; markeA.visible = markeB.visible = false; phaseAnzeigen(); };
  // Bodenhöhe nachjustieren (2-cm-Schritte)
  $('arHoch').onclick = () => { hoehe += 0.02; if (istAusgerichtet) gruppe.position.y += 0.02; meldung(`Boden ${hoehe >= 0 ? '+' : ''}${Math.round(hoehe * 100)} cm`); };
  $('arTief').onclick = () => { hoehe -= 0.02; if (istAusgerichtet) gruppe.position.y -= 0.02; meldung(`Boden ${hoehe >= 0 ? '+' : ''}${Math.round(hoehe * 100)} cm`); };
  $('arEnde').onclick = () => session.end();
  phaseAnzeigen();

  const kamPos = new T.Vector3(), blick = new T.Vector3(), ziel = new T.Vector3();
  renderer.setAnimationLoop((zeit, frame) => {
    if (frame) {
      const raum = renderer.xr.getReferenceSpace();
      const treffer = frame.getHitTestResults(trefferQuelle);
      if (treffer.length) { letzterTreffer = treffer[0]; const pose = treffer[0].getPose(raum); ring.visible = !!pose; if (pose) ring.matrix.fromArray(pose.transform.matrix); }
      else { ring.visible = false; letzterTreffer = null; }
      // Anker nachführen: ARCore verschiebt sie, wenn es die Halle besser erkennt → Parcours weich mitziehen
      if (istAusgerichtet && ankerA && ankerB && frame.trackedAnchors?.has(ankerA) && frame.trackedAnchors?.has(ankerB)) {
        const qa = frame.getPose(ankerA.anchorSpace, raum), qb = frame.getPose(ankerB.anchorSpace, raum);
        if (qa && qb) {
          const va = new T.Vector3(qa.transform.position.x, qa.transform.position.y, qa.transform.position.z);
          const vb = new T.Vector3(qb.transform.position.x, qb.transform.position.y, qb.transform.position.z);
          const z = ausrichtung(va, vb);
          gruppe.position.lerp(z.pos, 0.15);
          let d = -z.th - gruppe.rotation.y; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
          gruppe.rotation.y += d * 0.15;
          markeA.position.copy(va).setY(va.y + 0.15); markeB.position.copy(vb).setY(vb.y + 0.15);
        }
      }
    }
    if (phase === 'fertig' && reihe[idx]) {
      const g = reihe[idx], o = objekte.get(g.id), cam = renderer.xr.getCamera();
      cam.getWorldPosition(kamPos); cam.getWorldDirection(blick);
      ziel.copy(o.userData.mitte); gruppe.localToWorld(ziel);
      const vx = ziel.x - kamPos.x, vz = ziel.z - kamPos.z, d = Math.hypot(vx, vz);
      const winkel = Math.atan2(blick.x * vz - blick.z * vx, blick.x * vx + blick.z * vz) * 180 / Math.PI;
      $('arPfeil').style.transform = `rotate(${winkel.toFixed(0)}deg)`;
      const fertig = plan.erledigt.includes(g.id) ? ' ✓' : '';
      $('arText').textContent = `${idx + 1}/${reihe.length} · ${TYPEN[g.typ].name} ${g.nr.join('/')}${fertig} · ${fmt(d)} m`;
      const h = hinweis(plan, g); if (h && $('arMeldung').dataset.id !== String(g.id)) { meldung(h); $('arMeldung').dataset.id = g.id; }
    }
    renderer.render(szene, kamera);
  });

  session.addEventListener('end', () => {
    renderer.setAnimationLoop(null); trefferQuelle.cancel?.();
    renderer.dispose(); renderer.domElement.remove(); overlay.classList.remove('an');
    aufbauAnzeigen();
  });
}

// ---------- Start ----------
planAuswahlFuellen();
if (daten.zuletzt && daten.plaene[daten.zuletzt]) setzePlan(daten.plaene[daten.zuletzt]); else { zeichne(); tabelle(); aufbauAnzeigen(); }
