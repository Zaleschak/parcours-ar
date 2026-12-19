// 3D-Modelle der Geräte für AR und Vorschau (three.js).
// Plan-Koordinaten: x = Meter nach rechts, y = Meter nach unten (im Plan).
// 3D: X = x, Z = y, Y = Höhe. Ein Meter = eine Einheit.

import { TYPEN, KONTAKT, linienLaenge, anlauf } from './erkennung.js?v=2026-12-19.5';

function mat(THREE, farbe, opacity = 0.9) {
  return new THREE.MeshBasicMaterial({ color: farbe, transparent: true, opacity, depthWrite: opacity >= 0.9 });
}

function beschriftung(THREE, text, farbe = '#ffffff') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.beginPath(); ctx.roundRect(4, 4, 248, 120, 28); ctx.fill();
  ctx.fillStyle = farbe; ctx.font = 'bold 76px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 68);
  const tex = new THREE.CanvasTexture(c);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(0.9, 0.45, 1); sp.renderOrder = 10;
  return sp;
}

// lokales Koordinatensystem entlang Strecke p0→p1 (x längs, z quer)
function laengsGruppe(THREE, p0, p1) {
  const g = new THREE.Group();
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1];
  g.position.set((p0[0] + p1[0]) / 2, 0, (p0[1] + p1[1]) / 2);
  g.rotation.y = -Math.atan2(dy, dx);
  return { g, L: Math.hypot(dx, dy) };
}

function box(THREE, m, sx, sy, sz, x, y, z) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); return b;
}

// Nummernscheibe am Boden: 0,8 m vor dem Gerät, Oberkante der Schrift zeigt zum Gerät
function bauBodenNummer(THREE, n, von, nach) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(128, 128, 120, 0, 7); ctx.fill();
  ctx.lineWidth = 14; ctx.strokeStyle = '#111111'; ctx.stroke();
  ctx.fillStyle = '#111111'; ctx.font = `bold ${n > 9 ? 130 : 160}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(n), 128, 140);
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
  const geo = new THREE.PlaneGeometry(0.7, 0.7); geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  const dx = nach[0] - von[0], dz = nach[1] - von[1], l = Math.hypot(dx, dz) || 1;
  // Mittelpunkt 0,8 m vor dem Gerät (nach = 0,15–0,25 m vor dem Gerät)
  m.position.set(nach[0] - dx / l * 0.55, 0.02, nach[1] - dz / l * 0.55);
  m.rotation.y = Math.atan2(-dx, -dz);
  m.renderOrder = 5; m.userData.nummer = true;
  return m;
}

export function geraetText(g) {
  return g.nr && g.nr.length ? g.nr.join('/') : TYPEN[g.typ]?.name || '?';
}

export function bauGeraet(THREE, g) {
  const typ = g.typ, farbe = TYPEN[typ]?.farbe || '#999999';
  const m = mat(THREE, farbe), wurzel = new THREE.Group();
  const p = g.pts;
  let mitte = [(p[0][0] + p[p.length - 1][0]) / 2, (p[0][1] + p[p.length - 1][1]) / 2];
  let hoehe = 1.2;

  if (typ === 'tunnel') {
    const kurve = new THREE.CatmullRomCurve3(p.map(q => new THREE.Vector3(q[0], 0.3, q[1])));
    const rohr = new THREE.Mesh(new THREE.TubeGeometry(kurve, Math.max(16, p.length * 8), 0.3, 14, false), mat(THREE, farbe, g.unter ? 0.45 : 0.6));
    wurzel.add(rohr);
    const mp = kurve.getPointAt(0.5); mitte = [mp.x, mp.z]; hoehe = 0.9;
  } else if (typ === 'slalom') {
    const n = Math.max(2, g.anzahl || 12);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), x = p[0][0] + (p[1][0] - p[0][0]) * t, z = p[0][1] + (p[1][1] - p[0][1]) * t;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 8), m); st.position.set(x, 0.5, z); wurzel.add(st);
    }
  } else {
    const { g: lg, L } = laengsGruppe(THREE, p[0], p[1]);
    if (typ === 'huerde') {
      lg.add(box(THREE, m, 0.1, 0.9, 0.45, -L / 2 + 0.05, 0.45, 0));
      lg.add(box(THREE, m, 0.1, 0.9, 0.45, L / 2 - 0.05, 0.45, 0));
      lg.add(box(THREE, mat(THREE, '#ffffff'), Math.max(0.2, L - 0.2), 0.04, 0.04, 0, 0.55, 0));
      lg.add(box(THREE, m, L, 0.01, 0.06, 0, 0.005, 0));
    } else if (typ === 'weitsprung') {
      const n = Math.max(2, g.anzahl || 4), br = g.breite || 1.2;
      for (let i = 0; i < n; i++) lg.add(box(THREE, m, 0.15, 0.12 + 0.04 * i, br, -L / 2 + L * i / (n - 1), 0.08, 0));
    } else if (typ === 'awand') {
      const br = g.breite || 1.1, h = 1.6, halb = L / 2, s = Math.hypot(halb, h), w = Math.atan2(h, halb);
      const a = box(THREE, m, s, 0.05, br, -halb / 2, h / 2, 0); a.rotation.z = w; lg.add(a);
      const b = box(THREE, m, s, 0.05, br, halb / 2, h / 2, 0); b.rotation.z = -w; lg.add(b);
      lg.add(box(THREE, m, L, 0.01, br, 0, 0.005, 0));
      hoehe = 2.1;
    } else if (typ === 'steg') {
      const t = L / 3, h = 1.25, s = Math.hypot(t, h), w = Math.atan2(h, t);
      const a = box(THREE, m, s, 0.05, 0.3, -t, h / 2, 0); a.rotation.z = w; lg.add(a);
      lg.add(box(THREE, m, t, 0.05, 0.3, 0, h, 0));
      const c = box(THREE, m, s, 0.05, 0.3, t, h / 2, 0); c.rotation.z = -w; lg.add(c);
      lg.add(box(THREE, m, L, 0.01, 0.3, 0, 0.005, 0));
      hoehe = 1.8;
    } else if (typ === 'wippe') {
      // pts[0] = Auffahrt (unten), pts[1] = oben
      const w = Math.atan2(0.6, L);
      const b = box(THREE, m, L, 0.05, 0.3, 0, 0.3, 0); b.rotation.z = w; lg.add(b);
      lg.add(box(THREE, mat(THREE, '#ffffff'), 0.2, 0.3, 0.4, 0, 0.15, 0));
      lg.add(box(THREE, m, L, 0.01, 0.3, 0, 0.005, 0));
    } else if (typ === 'reifen') {
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.05, 8, 24), m); r.position.set(0, 0.9, 0); lg.add(r);
      lg.add(box(THREE, m, L, 0.01, 0.06, 0, 0.005, 0));
    } else if (typ === 'mauer') {
      lg.add(box(THREE, m, L, 0.6, 0.25, 0, 0.3, 0));
    } else if (typ === 'tisch') {
      lg.add(box(THREE, m, Math.max(0.9, L), 0.35, 0.9, 0, 0.175, 0));
    } else {
      lg.add(box(THREE, m, Math.max(0.2, L), 0.3, 0.15, 0, 0.15, 0));
    }
    wurzel.add(lg);
  }
  // Nummern flach am Boden vor dem Gerät, auf der Anlaufseite (lesbar von dort, wo der Hund anläuft)
  let bodenNummern = 0;
  for (const n of g.nr || []) {
    const a = anlauf(g, n); if (!a) continue;
    wurzel.add(bauBodenNummer(THREE, n, a.von, a.nach)); bodenNummern++;
  }
  // Schild über dem Gerät nur, wenn es keine Bodennummer gibt (z. B. Gerät ohne Nummer)
  let label = null;
  if (!bodenNummern) { label = beschriftung(THREE, geraetText(g)); label.position.set(mitte[0], hoehe + 0.6, mitte[1]); wurzel.add(label); }
  wurzel.userData = { id: g.id, mitte: new THREE.Vector3(mitte[0], 0, mitte[1]), label };
  return wurzel;
}

export function bauRaster(THREE, plan) {
  const g = new THREE.Group();
  const fein = [], grob = [];
  for (let x = 0; x <= plan.feldB; x++) (x % 5 === 0 || x === plan.feldB ? grob : fein).push(x, 0.01, 0, x, 0.01, plan.feldH);
  for (let y = 0; y <= plan.feldH; y++) (y % 5 === 0 || y === plan.feldH ? grob : fein).push(0, 0.01, y, plan.feldB, 0.01, y);
  const linien = (arr, farbe, op) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: farbe, transparent: true, opacity: op }));
  };
  const f = linien(fein, '#ffffff', 0.25); f.userData.fein = true; g.add(f);
  g.add(linien(grob, '#ffffff', 0.8));
  return g;
}

export function bauParcours(THREE, plan) {
  const gruppe = new THREE.Group();
  const objekte = new Map();
  for (const g of plan.geraete) { const o = bauGeraet(THREE, g); objekte.set(g.id, o); gruppe.add(o); }
  const raster = bauRaster(THREE, plan); gruppe.add(raster);
  return { gruppe, objekte, raster };
}

// Hervorheben: ausgewählt gelb, erledigt grün/blass
export function markiere(THREE, objekte, auswahlId, erledigt) {
  for (const [id, o] of objekte) {
    o.traverse(n => {
      if (!n.isMesh || !n.material) return;
      if (n.userData.orig === undefined) n.userData.orig = { c: n.material.color.getHex(), o: n.material.opacity };
      const { c, o: op } = n.userData.orig;
      if (id === auswahlId) { n.material.color.set('#ffeb3b'); n.material.opacity = Math.max(op, 0.85); }
      else if (erledigt.has(id)) { n.material.color.set('#66bb6a'); n.material.opacity = 0.35; }
      else { n.material.color.setHex(c); n.material.opacity = op; }
    });
    if (o.userData.label) o.userData.label.material.opacity = (erledigt.has(id) && id !== auswahlId) ? 0.4 : 1;
  }
}

// Reihenfolge für den Aufbau: nach niedrigster Nummer; Tunnel unter Kontaktgerät direkt davor
export function aufbauReihenfolge(plan) {
  const key = g => (g.nr && g.nr.length ? Math.min(...g.nr) : 999);
  const liste = [...plan.geraete].sort((a, b) => key(a) - key(b));
  for (const t of plan.geraete.filter(g => g.typ === 'tunnel' && g.unter)) {
    const iT = liste.indexOf(t), iK = liste.findIndex(g => g.id === t.unter);
    if (iK >= 0 && iT > iK) { liste.splice(iT, 1); liste.splice(iK, 0, t); }
  }
  return liste;
}

export function hinweis(plan, g) {
  const teile = [hinweisGeraet(plan, g), ...(g.nr || []).map(n => anlauf(g, n)?.text).filter(Boolean)].filter(Boolean);
  return teile.join(' · ');
}
function hinweisGeraet(plan, g) {
  if (g.typ === 'tunnel' && g.unter) {
    const k = plan.geraete.find(x => x.id === g.unter);
    return k ? `liegt unter ${TYPEN[k.typ].name} ${geraetText(k)} – zuerst legen` : '';
  }
  if (KONTAKT.has(g.typ)) {
    const t = plan.geraete.filter(x => x.typ === 'tunnel' && x.unter === g.id);
    if (t.length) return `zuerst Tunnel ${t.map(geraetText).join(', ')} darunter legen`;
    if (g.typ === 'wippe' && !(g.nr || []).length) return 'Auffahrt = Startpunkt (weißer Punkt im Plan) – Richtung prüfen';
  }
  if (g.typ === 'tunnel') return `Länge ca. ${linienLaenge(g.pts).toFixed(1).replace('.', ',')} m`;
  if (g.typ === 'slalom') return `${g.anzahl || 12} Stangen`;
  return '';
}
