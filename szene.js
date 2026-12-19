// 3D-Modelle der Geräte für AR und Vorschau (three.js).
// Plan-Koordinaten: x = Meter nach rechts, y = Meter nach unten (im Plan).
// 3D: X = x, Z = y, Y = Höhe. Ein Meter = eine Einheit.

import { TYPEN, KONTAKT, linienLaenge, anlauf, MASSE, tunnelBiegung } from './erkennung.js?v=2026-12-19.11';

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

// Hürde nach Foto (je Seitenteil: Innensteher mit einem T-Fuß, Aluflügel mit 2 blauen Streifen; Stange weiß/blau), Maße nach Reglement.
export const HUERDE = { ...MASSE.huerde, rohr: 0.03 };
function bauHuerde(THREE, L) {
  const H = HUERDE, g = new THREE.Group();
  const alu = mat(THREE, '#c9ced6'), blau = mat(THREE, '#1565c0'), weiss = mat(THREE, '#ffffff');
  const rohr = (x1, y1, x2, y2, z = 0, m = alu) => {
    const l = Math.hypot(x2 - x1, y2 - y1), b = box(THREE, m, l, H.rohr, H.rohr, (x1 + x2) / 2, (y1 + y2) / 2, z);
    b.rotation.z = Math.atan2(y2 - y1, x2 - x1); return b;
  };
  for (const sg of [-1, 1]) {
    const xi = sg * (L / 2 - H.fluegelB), xa = sg * L / 2, unten = H.unten;
    // Innensteher (Teil des Seitenteils) mit einem T-Fuß darunter
    g.add(box(THREE, alu, H.rohr, H.staenderH, H.rohr, xi, H.staenderH / 2, 0));
    g.add(box(THREE, alu, 0.04, 0.04, H.fussL, xi, 0.02, 0));
    // Flügel hängt am Innensteher: Oberkante fällt nach außen ab, Außensteher bis knapp zum Boden
    g.add(rohr(xi, H.fluegelInnen, xa, H.fluegelAussen), rohr(xa, H.fluegelAussen, xa, 0.01), rohr(xi, unten, xa, unten));
    // zwei blaue Streifen
    for (const t of [0.3, 0.7]) {
      const x = xi + (xa - xi) * t, oben = H.fluegelInnen + (H.fluegelAussen - H.fluegelInnen) * t - 0.04;
      g.add(box(THREE, blau, Math.abs(xa - xi) * 0.24, oben - unten - 0.03, 0.01, x, (oben + unten) / 2 + 0.01, 0));
    }
  }
  // Stange weiß mit zwei blauen Abschnitten
  const sl = L - 2 * H.fluegelB;
  const st = new THREE.Mesh(new THREE.CylinderGeometry(H.stangeD / 2, H.stangeD / 2, sl, 12), weiss);
  st.rotation.z = Math.PI / 2; st.position.set(0, H.stangeH, 0); g.add(st);
  for (const x of [-sl * 0.25, sl * 0.15]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(H.stangeD / 2 + 0.002, H.stangeD / 2 + 0.002, sl * 0.12, 12), blau);
    b.rotation.z = Math.PI / 2; b.position.set(x, H.stangeH, 0); g.add(b);
  }
  return g;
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

// Planke von (x1,y1) nach (x2,y2) im lokalen System, mit Kontaktzonen am Anfang/Ende
function planke(THREE, x1, y1, x2, y2, breite, kzA, kzE, mH, mK) {
  const g = new THREE.Group(), l = Math.hypot(x2 - x1, y2 - y1), w = Math.atan2(y2 - y1, x2 - x1);
  const teile = [[0, kzA, mK], [kzA, l - kzE, mH], [l - kzE, l, mK]].filter(t => t[1] - t[0] > 0.001);
  for (const [a, b, m] of teile) {
    const t = (a + b) / 2, bx = box(THREE, m, b - a, 0.05, breite, x1 + Math.cos(w) * t, y1 + Math.sin(w) * t, 0);
    bx.rotation.z = w; g.add(bx);
  }
  return g;
}
const ROT = '#c62828', GELB = '#fdd835', ALU = '#c9ced6';

// Schatten: Grundriss jedes Bauteils als dunkle, weiche Fläche knapp über dem Boden
let schattenTex = null;
function bauSchatten(THREE, wurzel) {
  if (!schattenTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const ctx = c.getContext('2d');
    const gr = ctx.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64); schattenTex = new THREE.CanvasTexture(c);
  }
  const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ map: schattenTex, transparent: true, depthWrite: false });
  wurzel.updateMatrixWorld(true);
  const q = new THREE.Quaternion(), ecke = new THREE.Vector3();
  wurzel.traverse(n => {
    if (!n.isMesh || n.userData.nummer) return;
    n.geometry.computeBoundingBox(); const bb = n.geometry.boundingBox; n.getWorldQuaternion(q);
    // Achse für die Ausrichtung: lokale x-Achse (oder z, falls x senkrecht steht), auf den Boden projiziert
    let ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    if (Math.hypot(ax.x, ax.z) < 0.3) ax = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const yaw = Math.atan2(ax.z, ax.x), ux = Math.cos(yaw), uz = Math.sin(yaw);
    let t0 = 1e9, t1 = -1e9, w0 = 1e9, w1 = -1e9;
    for (let i = 0; i < 8; i++) {
      ecke.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(n.matrixWorld);
      const t = ecke.x * ux + ecke.z * uz, w = -ecke.x * uz + ecke.z * ux;
      t0 = Math.min(t0, t); t1 = Math.max(t1, t); w0 = Math.min(w0, w); w1 = Math.max(w1, w);
    }
    if ((t1 - t0) * (w1 - w0) < 0.0004) return;
    const tm = (t0 + t1) / 2, wm = (w0 + w1) / 2;
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m);
    sh.scale.set(t1 - t0 + 0.2, 1, w1 - w0 + 0.2); sh.rotation.y = -yaw;
    sh.position.set(tm * ux - wm * uz, 0.006, tm * uz + wm * ux); sh.renderOrder = 1; sh.userData.schatten = true;
    g.add(sh);
  });
  return g;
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
    const r = MASSE.tunnel.d / 2;
    const kurve = new THREE.CatmullRomCurve3(p.map(q => new THREE.Vector3(q[0], r, q[1])));
    const N = Math.max(2, Math.round(kurve.getLength() / 0.5)), op = g.unter ? 0.55 : 0.85;
    const mR = mat(THREE, '#e53935', op), mG = mat(THREE, GELB, op);
    for (let k = 0; k < N; k++) {
      const pts = []; for (let j = 0; j <= 4; j++) pts.push(kurve.getPointAt((k + j / 4) / N));
      wurzel.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 4, r, 16, false), k % 2 ? mG : mR));
    }
    const mp = kurve.getPointAt(0.5); mitte = [mp.x, mp.z]; hoehe = 0.9;
  } else if (typ === 'slalom') {
    const Sl = MASSE.slalom, n = Math.max(2, g.anzahl || 12), weiss = mat(THREE, '#ffffff'), band = mat(THREE, ROT);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), x = p[0][0] + (p[1][0] - p[0][0]) * t, z = p[0][1] + (p[1][1] - p[0][1]) * t;
      const st = new THREE.Mesh(new THREE.CylinderGeometry(Sl.d / 2, Sl.d / 2, Sl.hoehe, 8), weiss); st.position.set(x, Sl.hoehe / 2, z); wurzel.add(st);
      for (const y of [0.25, 0.5]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(Sl.d / 2 + 0.003, Sl.d / 2 + 0.003, 0.08, 8), band); b.position.set(x, y, z); wurzel.add(b); }
    }
    const { g: lg, L } = laengsGruppe(THREE, p[0], p[1]);
    lg.add(box(THREE, mat(THREE, ALU), L + 0.1, 0.03, 0.06, 0, 0.015, 0)); wurzel.add(lg);
  } else {
    const { g: lg, L } = laengsGruppe(THREE, p[0], p[1]);
    if (typ === 'huerde') {
      lg.add(bauHuerde(THREE, L));
    } else if (typ === 'weitsprung') {
      const W = MASSE.weitsprung, n = Math.max(2, g.anzahl || 4);
      for (let i = 0; i < n; i++) {
        const t = n > 1 ? i / (n - 1) : 0, h = W.hoeheVon + (W.hoeheBis - W.hoeheVon) * t, b = W.breiteVon + (W.breiteBis - W.breiteVon) * t;
        lg.add(box(THREE, mat(THREE, i % 2 ? '#ffffff' : '#1565c0'), W.tiefe, h, b, -L / 2 + W.tiefe / 2 + (L - W.tiefe) * t, h / 2, 0));
      }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, W.stangeH, 8), mat(THREE, sz > 0 ? '#ffffff' : ROT));
        st.position.set(sx * L / 2, W.stangeH / 2, sz * (W.breiteBis / 2 + 0.15)); lg.add(st);
      }
    } else if (typ === 'awand') {
      const A = MASSE.awand, a = Math.sqrt(A.rampe ** 2 - A.hoehe ** 2), mH = mat(THREE, ROT), mK = mat(THREE, GELB);
      lg.add(planke(THREE, -a, 0, 0, A.hoehe, A.breite, A.kz, 0, mH, mK));
      lg.add(planke(THREE, 0, A.hoehe, a, 0, A.breite, 0, A.kz, mH, mK));
      hoehe = A.hoehe + 0.4;
    } else if (typ === 'steg') {
      const S = MASSE.steg, hx = Math.sqrt(S.element ** 2 - S.hoehe ** 2), tot = 2 * hx + S.element, e2 = S.element / 2;
      const mH = mat(THREE, ROT), mK = mat(THREE, GELB), alu = mat(THREE, ALU);
      lg.add(planke(THREE, -tot / 2, 0, -e2, S.hoehe, S.breite, S.kz, 0, mH, mK));
      lg.add(planke(THREE, -e2, S.hoehe, e2, S.hoehe, S.breite, 0, 0, mH, mK));
      lg.add(planke(THREE, e2, S.hoehe, tot / 2, 0, S.breite, 0, S.kz, mH, mK));
      for (const x of [-e2 + 0.1, e2 - 0.1]) for (const z of [-0.25, 0.25]) lg.add(box(THREE, alu, 0.04, S.hoehe, 0.04, x, S.hoehe / 2, z));
      hoehe = S.hoehe + 0.4;
    } else if (typ === 'wippe') {
      // pts[0] = Auffahrt (liegt am Boden), pts[1] = hochstehendes Ende
      const Wp = MASSE.wippe, a = Math.sqrt((Wp.laenge / 2) ** 2 - Wp.kipp ** 2);
      lg.add(planke(THREE, -a, 0, a, 2 * Wp.kipp, Wp.breite, Wp.kz, Wp.kz, mat(THREE, ROT), mat(THREE, GELB)));
      lg.add(box(THREE, mat(THREE, ALU), 0.15, Wp.kipp - 0.03, 0.6, 0, (Wp.kipp - 0.03) / 2, 0));
    } else if (typ === 'reifen') {
      const Rf = MASSE.reifen, R = Rf.oeffnung / 2 + Rf.breite / 2;
      const r = new THREE.Mesh(new THREE.TorusGeometry(R, Rf.breite / 2, 10, 32), mat(THREE, '#ff7043')); r.position.set(0, Rf.mitteH, 0); lg.add(r);
      const alu = mat(THREE, ALU);
      for (const sx of [-1, 1]) lg.add(box(THREE, alu, 0.04, Rf.mitteH + R, 0.04, sx * (R + Rf.breite + 0.05), (Rf.mitteH + R) / 2, 0));
      lg.add(box(THREE, alu, Rf.ausleger, 0.04, 0.04, 0, 0.02, 0));
      for (const sx of [-1, 1]) lg.add(box(THREE, alu, 0.04, 0.04, 0.6, sx * Rf.ausleger / 2, 0.02, 0));
      hoehe = Rf.mitteH + R + 0.3;
    } else if (typ === 'mauer') {
      const Mm = MASSE.mauer;
      lg.add(box(THREE, mat(THREE, '#8d6e63'), Mm.breite, Mm.hoehe - 0.08, Mm.dicke, 0, (Mm.hoehe - 0.08) / 2, 0));
      lg.add(box(THREE, mat(THREE, ROT), Mm.breite, 0.08, Mm.dicke, 0, Mm.hoehe - 0.04, 0)); // Ziegel
      for (const sx of [-1, 1]) lg.add(box(THREE, mat(THREE, '#6d4c41'), Mm.turm, Mm.turmH, Mm.turm, sx * (Mm.breite / 2 + Mm.turm / 2 + 0.02), Mm.turmH / 2, 0));
    } else if (typ === 'tisch') {
      lg.add(box(THREE, m, Math.max(0.9, L), 0.35, 0.9, 0, 0.175, 0));
    } else {
      lg.add(box(THREE, m, Math.max(0.2, L), 0.3, 0.15, 0, 0.15, 0));
    }
    wurzel.add(lg);
  }
  // weicher Schatten am Boden: sonst wirken eingeblendete Geräte, als würden sie schweben
  wurzel.add(bauSchatten(THREE, wurzel));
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
      if (!n.isMesh || !n.material || n.userData.schatten) return;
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
  if (g.typ === 'tunnel') {
    const L = linienLaenge(g.pts), b = Math.abs(tunnelBiegung(g.pts));
    return `${Math.round(L)}-m-Tunnel` + (L <= 4.2 && b > 45 ? ' · ⚠ laut Reglement 3–4-m-Tunnel nur gerade oder unter 45° gebogen' : '');
  }
  if (g.typ === 'slalom') return `${g.anzahl || 12} Stangen`;
  return '';
}
