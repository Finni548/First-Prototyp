/* =========================================================================
   Startseite: EIN Block – Karte und Cube verbunden
   Ein rechteckiger Glas-Block der ganzen Schweiz, in Ebenen auseinandergezogen:
     01 Karte      – Relief, Seen, Grenze, Eis im gewählten Jahr, Gletscher anklickbar
     02 Eisfläche  – wo 1973 Eis lag und wo heute noch (SGI 1973 / 2016 / 2023)
     03 Höhe       – Höhenstufen des Geländes
     04 Eisvolumen – der Cube: Eisblock, so hoch wie das Volumen; jede Linie ein Jahr
   Gestrichelte Linien an den Ecken verbinden die Ebenen, rechts die Beschriftung.
   Die Zeitleiste wechselt das Jahr auf allen Ebenen.
   ========================================================================= */
window.StackView = (function () {
  const D = GLACIER_DATA;
  const GAP = 1.62, HV = 0.85, NX = 190;   // HV: Höhe des Eisblocks (etwas flacher, passt zu den anderen Ebenen)
  let cornerLines, cornerTop0 = 1, stage, root, plates = [], labels, glLabels, pins = [], paused = false, focus = -1, backBtn, vol, hoverPlate = -1, built = false;
  const v3 = new THREE.Vector3();
  const C = () => Scene3D.C;

  const CAM = { theta: 0.6, phi: 1.17, radius: 48, target: [0, 3.75, 0], shift: 0.045 };

  // ---------------- Ebenen ----------------
  function relief(extra = {}) {
    return Scene3D.buildRelief({ nx: NX, width: 10, vscale: 0.38, base: -0.16, glass: false, shadow: false, ...extra });
  }

  function paint(r, fn) {
    const c = new THREE.Color();
    for (let k = 0; k < r.EL.length; k++) {
      fn(k, c);
      r.col.setXYZ(k, c.r, c.g, c.b);
    }
    r.col.needsUpdate = true;
  }

  const outside = (r, k) => r.MK[k] !== 1;
  const fadeOut = (r, k, c) => { if (outside(r, k)) c.lerp(new THREE.Color("#e6e8eb"), r.MK[k] === 2 ? 0.2 : 0.75); };

  // ===================================================================
  // Jede Ebene hat eine eigene Aufgabe und ein eigenes Aussehen:
  //   01 Map        – Relief, plastisch, Eis im Jahr          (Fläche)
  //   02 Sun        – Sonne/Schatten aus dem Gelände, flach   (Raster-Analyse)
  //   03 Meltwater  – Wege des Schmelzwassers, dunkle Platte  (Linien)
  //   04 Vanished   – alle Gletscher von 1973 als Punkte      (Punkte)
  //   05 Volume     – der Eisblock                            (Körper)
  // ===================================================================
  const T = window.SWISS_TERRAIN;
  const lonOf = (i, n) => T.lon0 + (T.lon1 - T.lon0) * i / (n - 1);
  const latOf = (j, n) => T.lat1 - (T.lat1 - T.lat0) * j / (n - 1);

  // feines Raster für die ganze Schweiz: Höhe, Maske, echtes Eis (SGI)
  function fineGrid() {
    const FN = 1000;
    const kmX = (T.lon1 - T.lon0) * 111.32 * Math.cos(46.8 * Math.PI / 180), kmY = (T.lat1 - T.lat0) * 110.57;
    const FY = Math.round(FN * kmY / kmX);
    const E = new Float32Array(FN * FY), M = new Uint8Array(FN * FY);
    for (let j = 0; j < FY; j++) for (let i = 0; i < FN; i++) {
      const lo = lonOf(i, FN), la = latOf(j, FY);
      E[j * FN + i] = Scene3D.elevAt(lo, la); M[j * FN + i] = Scene3D.maskAt(lo, la);
    }
    const field = Scene3D.makeIceField(T.lon0, T.lon1, T.lat0, T.lat1, FN, FY);
    return { FN, FY, E, M, field, F: fillPits(E, FN, FY), cx: kmX * 1000 / (FN - 1), cy: kmY * 1000 / (FY - 1) };
  }

  // Senken im Gelände auffüllen (Priority-Flood), damit Wasser immer einen Weg nach unten findet
  function fillPits(E, W, H) {
    const F = Float32Array.from(E), done = new Uint8Array(W * H);
    const hk = new Int32Array(W * H), hv = new Float32Array(W * H); let n = 0;
    const push = (k, v) => { let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (hv[p] <= v) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p; } hk[i] = k; hv[i] = v; };
    const pop = () => {
      const top = hk[0], lk = hk[--n], lv = hv[n]; let i = 0;
      while (true) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && hv[c + 1] < hv[c]) c++; if (hv[c] >= lv) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c; }
      hk[i] = lk; hv[i] = lv; return top;
    };
    for (let i = 0; i < W; i++) for (const j of [0, H - 1]) { const k = j * W + i; done[k] = 1; push(k, F[k]); }
    for (let j = 1; j < H - 1; j++) for (const i of [0, W - 1]) { const k = j * W + i; done[k] = 1; push(k, F[k]); }
    while (n > 0) {
      const k = pop(), x = k % W, y = (k / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const kk = yy * W + xx; if (done[kk]) continue;
        done[kk] = 1; if (F[kk] <= F[k]) F[kk] = F[k] + 0.01; push(kk, F[kk]);
      }
    }
    return F;
  }

  // flache Platte mit Bild (für Analyse-Ebenen)
  function flatPlate(W, DEP, cv, thick = 0.06) {
    const g = new THREE.Group();
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const top = new THREE.Mesh(new THREE.PlaneGeometry(W, DEP), new THREE.MeshBasicMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    top.rotation.x = -Math.PI / 2; g.add(top);
    const side = new THREE.Mesh(new THREE.BoxGeometry(W, thick, DEP), new THREE.MeshLambertMaterial({ color: 0xdfe1e5 }));
    side.position.y = -thick / 2 - 0.025; g.add(side);
    return { group: g, tex, W, DEP };
  }

  function buildPlates() {
    const G = fineGrid(), N = G.FN * G.FY;
    const P = [];

    // ---------- 01 Map ----------
    const map = relief({ border: true, nx: 260, vscale: 0.45 });
    P.push({ r: map, key: "map", num: "01", title: "Map",
      text: () => `All glacier ice in ${App.state.year}.`,
      legend: LG([[SW("background:#2e48cf"), "Glacier ice"], [SW("background:#7f95e3", "pin"), "Glacier with data"], [SW("", "lake"), "Lakes"]]),
      update: (y) => map.setYear(y) });
    const W = map.W, DEP = map.DEP;

    // ---------- 02 Sun & shade ----------
    // Sonne aus Süden, 35° hoch: wie direkt trifft sie jeden Hang? (aus dem Höhenmodell gerechnet)
    const sun = new Float32Array(N), north = new Uint8Array(N);
    const NXa = new Float32Array(N), NYa = new Float32Array(N), NZa = new Float32Array(N);   // Hang-Normalen für den Tageslauf
    const sx = 0, sy = Math.sin(35 * Math.PI / 180), sz = -Math.cos(35 * Math.PI / 180);   // z: Norden = negativ
    for (let j = 1; j < G.FY - 1; j++) for (let i = 1; i < G.FN - 1; i++) {
      const k = j * G.FN + i;
      const dx = (G.E[k + 1] - G.E[k - 1]) / (2 * G.cx), dz = (G.E[k + G.FN] - G.E[k - G.FN]) / (2 * G.cy);  // dz: nach Süden
      const nx = -dx, ny = 1, nz = -dz, l = Math.hypot(nx, ny, nz);
      // Sonne steht im Süden → Richtung zur Sonne zeigt nach +z (Süden)
      sun[k] = Math.max(0, (nx * sx + ny * sy + nz * -sz) / l);
      NXa[k] = nx / l; NYa[k] = ny / l; NZa[k] = nz / l;
      north[k] = dz > 0.02 ? 1 : 0;        // Hang steigt nach Süden an → schaut nach Norden
    }
    const cvS = document.createElement("canvas"); cvS.width = G.FN; cvS.height = G.FY;
    const ctxS = cvS.getContext("2d"), imgS = ctxS.createImageData(G.FN, G.FY);
    const sunPlate = flatPlate(W, DEP, cvS);
    P.push({ r: sunPlate, key: "sun", num: "02", title: "Sun and shade",
      text: () => P[1].stat || "", legend: LG([[SW("background:linear-gradient(90deg,#2a2f37,#f4f5f6)", "wide"), "Shade to sun"], [SW("background:#2e48cf"), "Ice"]]),
      update: () => {} });

    // ---------- 03 Meltwater ----------
    const melt = relief({ nx: 220, vscale: 0.3 });
    paint(melt, (k, c) => { c.set(melt.MK[k] === 1 ? "#3a404a" : melt.MK[k] === 2 ? "#4a5566" : "#5a5f68"); });
    const meltLines = new THREE.LineSegments(new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    melt.group.add(meltLines);
    let meltSteps = [], meltT = 1;
    // Scroll-Geschichte: t = 0 nur die Quellen im Eis … 1 alle Wege bis ins Tal
    const flow = (tt) => {
      meltT = tt;
      const maxS = meltSteps.length ? meltSteps[meltSteps.length - 1] : 0, lim = tt * maxS;
      let lo = 0, hi = meltSteps.length;
      while (lo < hi) { const m = (lo + hi) >> 1; if (meltSteps[m] <= lim) lo = m + 1; else hi = m; }
      meltLines.geometry.setDrawRange(0, tt >= 1 ? Infinity : lo * 2);
    };
    P.push({ r: melt, key: "melt", num: "03", title: "Meltwater",
      text: () => `Where the water of the ice runs downhill.`,
      legend: LG([[SW("background:#ffffff;border:1px solid #3a404a"), "Water path"], [SW("background:#7f95e3"), "Water from the ice"]]),
      update: () => {} });
    P[2].flow = flow;

    // ---------- 04 Vanished glaciers ----------
    // Echte Gletscherflächen aus dem Inventar: grau = Eis von 1973, blau = Eis im gezeigten Jahr.
    // Was grau bleibt, ist seit 1973 verschwunden. Play blendet 1973 → 2016 → 2023 (nur echte Inventare).
    const CWv = 3000, CHv = Math.round(CWv * G.FY / G.FN);
    const cvV = document.createElement("canvas"); cvV.width = CWv; cvV.height = CHv;
    const ctxV = cvV.getContext("2d");
    const baseV = document.createElement("canvas"); baseV.width = G.FN; baseV.height = G.FY;
    { const bx = baseV.getContext("2d"), im = bx.createImageData(G.FN, G.FY);
      for (let k = 0; k < N; k++) { const m = G.M[k], p = k * 4;
        const c = m === 1 ? [251, 251, 252] : m === 2 ? [214, 222, 232] : [236, 238, 240];
        im.data[p] = c[0]; im.data[p + 1] = c[1]; im.data[p + 2] = c[2]; im.data[p + 3] = 255; }
      bx.putImageData(im, 0, 0); }
    const vx = (lon) => (lon - T.lon0) / (T.lon1 - T.lon0) * CWv, vy = (lat) => (T.lat1 - lat) / (T.lat1 - T.lat0) * CHv;
    const paths = {};
    ["1973", "2016", "2023"].forEach((yr) => {
      const P2 = new Path2D();
      Scene3D.rings(yr).forEach((R) => { const n = R.xs.length; if (n < 3) return;
        P2.moveTo(vx(R.xs[0]), vy(R.ys[0])); for (let i = 1; i < n; i++) P2.lineTo(vx(R.xs[i]), vy(R.ys[i])); P2.closePath(); });
      paths[yr] = P2;
    });
    const van = flatPlate(W, DEP, cvV);
    // u: 0 = 1973 · 0.5 = 2016 · 1 = 2023 (dazwischen weich überblendet)
    const drawVan = (u) => {
      ctxV.imageSmoothingEnabled = true;
      ctxV.drawImage(baseV, 0, 0, CWv, CHv);
      ctxV.fillStyle = "#000000"; ctxV.fill(paths["1973"], "evenodd");                 // Eis 1973 (schwarz)
      ctxV.strokeStyle = "#000000"; ctxV.lineWidth = 2.4; ctxV.stroke(paths["1973"]);   // auch kleine Gletscher sichtbar
      const blue = "#2e48cf";
      const pair = u <= 0.5 ? ["1973", "2016", u / 0.5] : ["2016", "2023", (u - 0.5) / 0.5];
      ctxV.fillStyle = blue;
      ctxV.globalAlpha = 1 - pair[2]; ctxV.fill(paths[pair[0]], "evenodd");
      ctxV.globalAlpha = pair[2]; ctxV.fill(paths[pair[1]], "evenodd");

      ctxV.globalAlpha = 1;
      van.tex.needsUpdate = true;
    };
    drawVan(1);
    const aV = { 1973: D.chArea(1973), 2016: D.chArea(2016), 2023: D.chArea(2023) };
    const vanCard = { kicker: "Vanished ice, 1973–2023", num: App.fmt(aV[1973] - aV[2023], 0), unit: "km² gone",
      bar: 1 - aV[2023] / aV[1973],
      sub: `Black is the ice of 1973, blue the ice of 2023, from the Swiss Glacier Inventory. ${D.vanished.countAll} glaciers disappeared completely between 1973 and 2016.`,
      rows: [["Ice in 1973", App.fmt(aV[1973], 0) + " km²"], ["Ice in 2016", App.fmt(aV[2016], 0) + " km²"], ["Ice in 2023", App.fmt(aV[2023], 0) + " km²"]] };
    P.push({ r: van, key: "vanished", num: "04", title: "Vanished glaciers", card: vanCard,
      text: () => `Ice of 1973 in black, ice of 2023 in blue: ${App.fmt(aV[1973] - aV[2023], 0)} km² are gone.`,
      legend: LG([[SW("background:#000"), "Ice in 1973, now gone"], [SW("background:#2e48cf"), "Ice still there"]]),
      update: () => {} });
    P[3].show = (u) => { drawVan(u); const yr = u <= 0.25 ? 1973 : u <= 0.75 ? 2016 : 2023; return yr; };
    P[3].areas = aV;

    // ---------- Jahr: Sonne-Ebene und Schmelzwasser neu ----------
    const SKIP = 4, MAXS = 900;
    let lastF = null, sunNow = sun;
    // Tageslauf für die Scroll-Geschichte: a = 0 Morgen (Osten) … 1 Abend (Westen)
    const sunDay = new Float32Array(N);
    P[1].day = (a) => {
      const al = (a * 2 - 1) * Math.PI / 2, el = (8 + 47 * Math.sin(a * Math.PI)) * Math.PI / 180;
      const dx = -Math.sin(al) * Math.cos(el), dy = Math.sin(el), dz = Math.cos(al) * Math.cos(el);
      for (let k = 0; k < N; k++) sunDay[k] = Math.max(0, NXa[k] * dx + NYa[k] * dy + NZa[k] * dz);
      sunNow = sunDay;
      const f = lastF || G.field.at(App.state.year), d = imgS.data; let ice = 0, dark = 0;
      for (let k = 0; k < N; k++) {
        const v = G.M[k] === 1 ? 42 + sunDay[k] * 212 : 236, p = k * 4;
        let r = v, g = v + 2, b = v + 6;
        if (G.M[k] === 2) { r = 214; g = 222; b = 232; }
        if (f[k] >= 0.25) { ice++; if (sunDay[k] < 0.45) dark++; const s = 0.55 + sunDay[k] * 0.45; r = 46 * s; g = 72 * s; b = 207 * s + 30 * (1 - s); }
        d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 255;
      }
      ctxS.putImageData(imgS, 0, 0); sunPlate.tex.needsUpdate = true;
      sunNow = sun;
      return Math.round(dark / Math.max(1, ice) * 100);
    };
    P[0].update = (y) => {
      map.setYear(y);
      const f = G.field.at(y);
      // 02: Sonne/Schatten + Eis, Anteil Eis an Nordhängen
      lastF = f;
      const d = imgS.data; let ice = 0, iceN = 0;
      for (let k = 0; k < N; k++) {
        const v = G.M[k] === 1 ? 42 + sunNow[k] * 212 : 236, p = k * 4;
        let r = v, g = v + 2, b = v + 6;
        if (G.M[k] === 2) { r = 214; g = 222; b = 232; }
        if (f[k] >= 0.25) { r = 46; g = 72; b = 207; ice++; if (north[k]) iceN++; }
        d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 255;
      }
      ctxS.putImageData(imgS, 0, 0); sunPlate.tex.needsUpdate = true;
      P[1].stat = `${Math.round(iceN / Math.max(1, ice) * 100)}% of the ice lies on shady north-facing slopes.`;
      P[1].card = { kicker: `Ice in the shade, ${y}`, num: Math.round(iceN / Math.max(1, ice) * 100), unit: "% on north slopes",
        bar: iceN / Math.max(1, ice),
        sub: "Glaciers last longest where the sun reaches them least. Light and shade are modelled from the swisstopo terrain, with the sun in the south.",
        rows: [["Ice on north slopes", App.fmt(D.chArea(y) * iceN / Math.max(1, ice), 0) + " km²"], ["Ice on other slopes", App.fmt(D.chArea(y) * (1 - iceN / Math.max(1, ice)), 0) + " km²"]] };
      // 03: Schmelzwasser-Wege (steilster Abstieg im Gelände)
      const pos = [], col = [], segs = []; let seeds = 0;
      for (let j = 1; j < G.FY - 1; j += SKIP) for (let i = 1; i < G.FN - 1; i += SKIP) {
        let k = j * G.FN + i;
        if (f[k] < 0.25) continue;
        seeds++;
        let x = i, z = j;
        for (let s = 0; s < MAXS; s++) {
          let best = -1, be = G.F[k];
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dz) continue;
            const xx = x + dx, zz = z + dz; if (xx < 1 || zz < 1 || xx >= G.FN - 1 || zz >= G.FY - 1) continue;
            const kk = zz * G.FN + xx, e = G.F[kk];
            if (e < be) { be = e; best = kk; }
          }
          if (best < 0) break;
          const bx = best % G.FN, bz = (best / G.FN) | 0;
          const lo0 = lonOf(x, G.FN), la0 = latOf(z, G.FY), lo1 = lonOf(bx, G.FN), la1 = latOf(bz, G.FY);
          const src = f[k] >= 0.25, c = src ? [0.37, 0.53, 0.88] : [0.8, 0.83, 0.88];
          segs.push([s, melt.lonToX(lo0), melt.heightAt(lo0, la0) + 0.02, melt.latToZ(la0), melt.lonToX(lo1), melt.heightAt(lo1, la1) + 0.02, melt.latToZ(la1), ...c]);
          k = best; x = bx; z = bz;
          if (G.M[k] !== 1 && G.M[k] !== 2) break;      // aus der Schweiz hinaus
        }
      }
      segs.sort((p, q) => p[0] - q[0]);
      segs.forEach((q) => { pos.push(q[1], q[2], q[3], q[4], q[5], q[6]); col.push(q[7], q[8], q[9], q[7], q[8], q[9]); });
      meltSteps = segs.map((q) => q[0]);
      P[2].seeds = seeds;
      const aY = D.chArea(y), aT = D.chArea(1973);   // Gletscherfläche der Schweiz (GLAMOS)
      P[2].card = { kicker: `Meltwater sources, ${y}`, num: App.fmt(aY, 0), unit: "km² of ice",
        bar: aY / aT,
        sub: "Each line follows the steepest way downhill from the ice into the valleys. Less ice means fewer sources, and less water for the rivers in late summer.",
        rows: [["Ice area in 1973", App.fmt(aT, 0) + " km²"], ["Change since 1973", App.signed((aY / aT - 1) * 100, 0) + "%"], ["Water paths drawn", String(seeds)]] };
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      meltLines.geometry.dispose(); meltLines.geometry = geo;
      if (meltT < 1) P[2].flow(meltT);
    };

    // ---------- 05 Ice volume (der Cube) ----------
    vol = buildVolume(W, DEP);
    P.push({ r: { group: vol.group, W, DEP }, key: "volume", num: "05", title: "Ice volume", isVol: true,
      text: () => { const y = App.state.year, v = D.vol(y); return `${App.fmt(v)} km³ in ${y}${y === D.PROVISIONAL ? " (provisional)" : ""}: ${App.fmt(v / D.V0 * 100, 0)}% of 1970.`; },
      legend: LG([[SW("background:#7f95e3;border:1px solid #2e48cf"), "Ice left"]]),
      update: (y) => { vol.setYear(y); glac.setYear(y); } });
    // Ice volume in der Geschichte: hier steht derselbe Cube wie auf der Cube-Seite
    const glac = Scene3D.buildIceCube({ swiss: true });
    // nur der blaue Eiskörper mit Relief und Landesgrenze oben: kein Glaskasten, keine Jahreslinien, kein Schatten
    glac.group.children.forEach((o, n) => { if (n > 0) o.visible = false; });
    const FWc = glac.CW - 0.5;                       // Breite des Eiskörpers selbst (ohne Kasten-Rand)
    glac.sx = W / FWc; glac.sy = HV / glac.CUBE;     // so gross wie der Eisblock im Überblick
    glac.group.scale.set(glac.sx, glac.sy, glac.sx);
    // gleiches Blau wie der Eisblock im Überblick
    const volMat = new THREE.MeshStandardMaterial({ color: 0x7f95e3, roughness: 0.6, metalness: 0, transparent: true, opacity: 0.92, emissive: 0x2e48cf, emissiveIntensity: 0.1, side: THREE.DoubleSide });
    glac.group.children[0].traverse((o) => { if (o.isMesh) o.material = volMat; });
    glac.setYear(App.state.year);
    glac.group.visible = false;
    P[4].glacier = glac;
    return P;
  }

  // Der Eisblock: Höhe = Volumen, Jahreslinien rundherum
  function buildVolume(W, DEP) {
    const g = new THREE.Group();
    const hw = W / 2, hd = DEP / 2, ink = C().ink, blue = C().blue;
    // Sockel-Platte + Glas
    const base = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, DEP), new THREE.MeshLambertMaterial({ color: 0xe4e6ea }));
    // ohne Sockel und ohne hellgraue Glas-Linien: nur das Eis
    // gleiche Eisfarbe wie der Cube auf der Cube-Seite
    const iceMat = new THREE.MeshStandardMaterial({ color: 0x7f95e3, roughness: 0.6, metalness: 0, transparent: true, opacity: 0.9, emissive: 0x2e48cf, emissiveIntensity: 0.1 });
    const ice = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, 1, DEP - 0.02), iceMat);
    g.add(ice);
    const top = Scene3D.ringLine(hw, hd, 0, blue, 1); g.add(top);
    const lvl = (y) => D.vol(y) / D.V0 * HV;
    const rings = D.years.map((y) => {
      const major = y % 5 === 0;
      const l = Scene3D.ringLine(hw + 0.004, hd + 0.004, lvl(y), ink, major ? 0.3 : 0.07);
      l.userData.year = y; g.add(l);
      const d = Scene3D.ringLine(hw + 0.004, hd + 0.004, lvl(y), ink, 0.22, true);
      d.visible = false; g.add(d);
      return { y, l, d, major };
    });
    function setYear(year) {
      const h = Math.max(0.01, lvl(year));
      ice.scale.y = h; ice.position.y = h / 2;
      top.position.y = h + 0.004;
      rings.forEach((r) => {
        const past = r.y <= year;
        r.l.visible = false;            // keine grauen Linien über dem Eis
        r.d.visible = false;
      });
    }
    return { group: g, ice, setYear, lvl, yearAt: (yLocal) => {
      let best = null, bd = 1e9;
      D.years.forEach((y) => { const d = Math.abs(lvl(y) - yLocal); if (d < bd) { bd = d; best = y; } });
      return best;
    } };
  }

  // ---------------- Aufbau ----------------
  function build() {
    plates = buildPlates();
    const n = plates.length;
    plates.forEach((p, i) => {
      p.y = (n - 1 - i) * GAP + (p.isVol ? 0 : HV - GAP + 0.55 + (n - 2 - i) * 0);
      p.r.group.position.y = p.y;
      root.add(p.r.group);
      // Rahmen um jede Ebene (leuchtet beim Darüberfahren)
      const hw = p.r.W / 2 + 0.02, hd = p.r.DEP / 2 + 0.02;
      p.ring = Scene3D.ringLine(hw, hd, p.isVol ? 0 : (p.r.EL ? -0.16 : -0.06), C().ink, 0.0);
      p.r.group.add(p.ring);
    });
    // Abstand: Volumen unten, darüber gleichmässig die Karten-Ebenen
    const top0 = HV + 0.1 + GAP - 0.15;   // gleicher Abstand wie zwischen den anderen Ebenen
    plates.filter((p) => !p.isVol).forEach((p, i, arr) => { p.y = top0 + (arr.length - 1 - i) * GAP; p.r.group.position.y = p.y; });
    plates.find((p) => p.isVol).y = 0;
    const gv = plates.find((p) => p.isVol); root.add(gv.glacier.group);

    // gestrichelte Verbindungen an den Ecken
    const W = plates[0].r.W, DEP = plates[0].r.DEP, yTop = plates[0].y + 0.3;
    const pts = [];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => pts.push(new THREE.Vector3(sx * W / 2, 0, sz * DEP / 2), new THREE.Vector3(sx * W / 2, yTop, sz * DEP / 2)));
    const lg = new THREE.BufferGeometry().setFromPoints(pts);
    const lines = new THREE.LineSegments(lg, new THREE.LineDashedMaterial({ color: C().ink, transparent: true, opacity: 0.35, dashSize: 0.07, gapSize: 0.09 }));
    lines.computeLineDistances(); root.add(lines); cornerLines = lines; cornerTop0 = yTop;

    // Beschriftung rechts
    labels.innerHTML = plates.map((p, i) => `
      <div class="sk-label" data-i="${i}">
        <span class="sk-num">${p.num}</span>
        <div class="sk-body"><b class="sk-title">${p.title}</b><p class="sk-text"></p><div class="sk-legend"></div></div>
      </div>`).join("") + `<svg class="sk-lines"></svg>`;
    plates.forEach((p, i) => { p.el = labels.querySelector(`.sk-label[data-i="${i}"]`); p.el.addEventListener("mouseenter", () => setHover(i)); p.el.addEventListener("mouseleave", () => setHover(-1));
      p.el.addEventListener("click", () => { if (story.section() <= 1) jumpFrom(i); else openPlate(i); }); });

    // Karten-Pins: einer für jeden Gletscher mit Daten. Name erst beim Darüberfahren, Klick öffnet ihn.
    const map = plates[0], layer = App.$("stack-glabels");
    const PIN = `<svg viewBox="0 0 16 22" width="16" height="22" aria-hidden="true"><path d="M8 21.5C8 21.5 1 13.2 1 8a7 7 0 0 1 14 0c0 5.2-7 13.5-7 13.5z"/><circle cx="8" cy="8" r="2.6"/></svg>`;
    layer.innerHTML = D.glaciers.map((g) => `<button class="pin" data-id="${g.id}" aria-label="${g.name}">${PIN}<span class="pin-tip"><b>${g.name}</b><span class="pin-val"></span></span></button>`).join("");
    pins = D.glaciers.map((g) => {
      const el = layer.querySelector(`.pin[data-id="${g.id}"]`);
      el.addEventListener("click", (e) => { e.stopPropagation(); App.openGlacier(g.id); });
      el.addEventListener("mouseenter", () => { setHover(0); showOutline(g); });
      el.addEventListener("mouseleave", () => { setHover(-1); showOutline(null); });
      return { g, el, val: el.querySelector(".pin-val"), p: new THREE.Vector3() };
    });
    glLabels = { refresh() {
      pins.forEach((q) => {
        const a = D.area(q.g, App.state.year);
        q.val.textContent = a > 0 ? `${App.fmt(a)} km² in ${App.state.year}` : `gone in ${App.state.year}`;
        q.el.classList.toggle("gone", !(a > 0));
      });
    }, place() {
      const w = stage.container.clientWidth, h = stage.container.clientHeight;
      const placed = [];
      pins.forEach((q) => {
        q.p.set(map.r.lonToX(q.g.pinLon), map.r.heightAt(q.g.pinLon, q.g.pinLat) + 0.03, map.r.latToZ(q.g.pinLat)).applyMatrix4(map.r.group.matrixWorld).project(stage.camera);
        let sx = (q.p.x * 0.5 + 0.5) * w;
        const sy = (-q.p.y * 0.5 + 0.5) * h;
        // Pins, die fast auf dem gleichen Punkt stehen, leicht zur Seite schieben, damit jeder anklickbar bleibt
        for (let tries = 0; tries < 4 && placed.some((o) => Math.abs(o[0] - sx) < 12 && Math.abs(o[1] - sy) < 12); tries++) sx += 13;
        placed.push([sx, sy]);
        q.el.style.transform = `translate(${sx}px, ${sy}px)`;
        q.el.style.zIndex = q.el.matches(":hover") ? 999 : Math.round(sy);   // weiter vorne = darüber
      });
    } };
    built = true;
    update(App.state.year);
  }

  // Hineinzoomen (Mausrad) zieht die Ebenen auseinander; ganz herausgezoomt = Grundzustand
  let spreadNow = -1;
  function applySpread() {
    const R0 = CAM.radius, R1 = 26;
    const s = Math.max(0, Math.min(1, (R0 - stage.orbit.radius) / (R0 - R1)));
    if (Math.abs(s - spreadNow) < 1e-4) return;
    spreadNow = s;
    const k = 1 + 1.1 * s, top0 = HV + 1.25 * k, flat = plates.filter((p) => !p.isVol);
    flat.forEach((p, i) => { p.y = top0 + (flat.length - 1 - i) * GAP * k; p.r.group.position.y = p.y; });
    const yTop = plates[0].y + 0.3;
    cornerLines.scale.y = yTop / cornerTop0;
    if (!stage.goal) stage.orbit.target.y = CAM.target[1] + (yTop - cornerTop0) * 0.5;
  }

  let heavyDirty = false;
  function update(y) {
    // beim Zeit-Scrollen in der Geschichte nur Karte und Eisblock neu, der Rest später
    if (story.scrubbing()) { plates[0].r.setYear(y); vol.setYear(y); plates[4].glacier.setYear(y); heavyDirty = true; if (glLabels) glLabels.refresh(); return; }
    heavyDirty = false;
    plates.forEach((p) => p.update(y));
    if (focus >= 0) fillCard(focus);
    plates.forEach((p) => { p.el.querySelector(".sk-text").textContent = p.text(); p.el.querySelector(".sk-legend").innerHTML = typeof p.legend === "function" ? p.legend() : p.legend; });
    if (glLabels) glLabels.refresh();
  }

  function setHover(i) {
    i = -1;                 // kein Hover-Effekt mehr: Navigation nur per Scrollen
    hoverPlate = i;
    plates.forEach((p, j) => {
      p.el.classList.toggle("on", j === i);
      p.ring.material.opacity = j === i ? 0.9 : 0;
      p.ring.material.color.copy(j === i ? C().blue : C().ink);
    });
  }

  // Beschriftung rechts an die Ebenen heften
  function placeLabels() {
    const w = stage.container.clientWidth, h = stage.container.clientHeight;
    const svg = labels.querySelector(".sk-lines");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const colX = 49, colR = 49 + 160;   // Ebenen-Beschriftung links
    let out = "", lastBottom = -1e9;
    plates.forEach((p) => {
      // linkeste Ecke der Ebene auf dem Bildschirm
      let best = null;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
        v3.set(sx * p.r.W / 2, p.r.group.position.y + (p.isVol ? HV * 0.5 : 0), sz * p.r.DEP / 2).project(stage.camera);
        const x = (v3.x * 0.5 + 0.5) * w, y = (-v3.y * 0.5 + 0.5) * h;
        if (!best || x < best.x) best = { x, y };
      });
      const lh = p.el.offsetHeight || 80;
      if (focus >= 0) { p.el.style.visibility = "hidden"; return; }   // hineingezoomt: Titel steht oben, Infos rechts
      p.el.style.visibility = "";
      // hineingezoomt: Beschriftung über der Ecke der Ebene, sonst untereinander
      let top = focus >= 0 ? Math.max(190, best.y - lh - 24) : Math.max(best.y - 9, lastBottom + 6, 228)   // Titel auf Höhe der Ecke;
      p.el.style.transform = `translate(${colX}px, ${top}px)`;
      lastBottom = top + lh;
      const ly = top + 9;
      // gepunktete Linie: waagrecht von der Titelzeile zur Ecke der Ebene
      const tx = colX + 30 + (p.el.querySelector(".sk-title").offsetWidth || 60) + 8;
      out += `<path d="M${tx},${ly} L${best.x - 14},${ly} L${best.x - 4},${best.y}" class="${p.el.classList.contains("on") ? "on" : ""}"/><circle cx="${best.x - 3}" cy="${best.y}" r="2.2"/>`;
    });
    svg.innerHTML = out;
  }

  // ---------------- Maus ----------------
  function bindPointer() {
    const ray = new THREE.Raycaster(), m = new THREE.Vector2(), el = stage.renderer.domElement;
    const pick = (e) => {
      const r = el.getBoundingClientRect();
      m.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(m, stage.camera);
      for (let i = 0; i < plates.length; i++) {
        if (!plates[i].r.group.visible || (plates[i].alpha ?? 1) < 0.5) continue;   // ausgeblendete Ebenen nicht treffen
        const hit = ray.intersectObject(plates[i].r.group, true)[0];
        if (hit) return { i, hit };
      }
      return null;
    };
    const onIce = (e) => {
      const r = el.getBoundingClientRect();
      m.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(m, stage.camera);
      return ray.intersectObject(plates[4].glacier.group.children[0], true).length > 0;
    };
    el.addEventListener("pointermove", (e) => {
      if (stage.dragging) return;
      if (focus >= 0) return;
      el.style.cursor = ""; App.hideTip();   // keine Hervorhebung und kein Hinweis beim Darüberfahren
    });
    el.addEventListener("pointerleave", () => { setHover(-1); App.hideTip(); });
    el.addEventListener("click", (e) => {
      if (stage.moved > 6) return;
      const p = pick(e);
      // Ice volume in der Geschichte: die blaue Fläche öffnet den Cube
      if (story.section() === 6 && onIce(e)) { App.go("cube"); return; }
      if (!p) return;
      if (story.section() === 0) { story.go(1); return; }       // Vollbild: Klick öffnet den Block
      if (story.section() === 1) { jumpFrom(p.i); return; }      // Überblick: 01 → Map-Seite, 05 → Cube-Seite, sonst zur Ebene
      openPlate(p.i);
      if (focus !== p.i) return;
      if (plates[p.i].isVol) { Timeline.stop(); App.setYear(vol.yearAt(p.hit.point.y - plates[p.i].y)); }
      else if (plates[p.i].key === "map") {
        const map = plates[p.i].r, x = p.hit.point.x, z = p.hit.point.z;
        let best = null, bd = 1e9;
        D.glaciers.forEach((g) => { const d = Math.hypot(map.lonToX(g.lon) - x, map.latToZ(g.lat) - z); if (d < bd) { bd = d; best = g; } });
        if (best && bd < 0.45) App.openGlacier(best.id);
      }
    });
  }

  // Umriss des Gletschers unter dem Pin hervorheben
  let outline = null;
  function showOutline(g) {
    const map = plates[0];
    if (outline) { map.r.group.remove(outline); outline = null; }
    if (!g) return;
    outline = Scene3D.glacierOutline(map.r, g, App.state.year, 0xffffff, 1);
    map.r.group.add(outline);
  }

  // ---------------- Hineinzoomen auf eine Ebene ----------------
  function fadePlate(p, on) {
    p.r.group.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      mats.forEach((m) => {
        if (m.userData.op0 == null) { m.userData.op0 = m.opacity; m.userData.tr0 = m.transparent; m.userData.dw0 = m.depthWrite; }
        m.transparent = on ? true : m.userData.tr0;
        m.opacity = on ? m.userData.op0 * 0.14 : m.userData.op0;
        m.depthWrite = on ? false : m.userData.dw0;
        m.needsUpdate = true;
      });
    });
  }
  // Navigation über die Ebenen: oberste = Karten-Weg, unterste = Cube-Weg, dazwischen hineinzoomen
  // Klick im Überblick: oberste Ebene direkt zur Karte, unterste direkt zum Cube, die anderen zur Ebene
  function jumpFrom(i) {
    if (plates[i].key === "map") { App.go("map"); return; }
    if (plates[i].isVol) { App.go("cube"); return; }
    story.go(i + 2);
  }
  function openPlate(i) {
    const p = plates[i];
    if (p.key === "map") { App.go("map"); return; }
    if (p.isVol) { App.go("cube"); return; }
    if (focus !== i) focusPlate(i);
  }

  function fillCard(i) {
    const c = i >= 0 && plates[i].card;
    App.$("page-home").classList.toggle("layer-card-on", !!c);
    if (!c) return;
    App.$("lc-kicker").textContent = c.kicker;
    App.$("lc-num").textContent = c.num;
    App.$("lc-unit").textContent = c.unit;
    App.$("lc-bar").style.width = Math.max(0, Math.min(1, c.bar)) * 100 + "%";
    App.$("lc-sub").textContent = c.sub;
    App.$("lc-rows").innerHTML = c.rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("");
  }

  function focusPlate(i) {
    focus = i;
    plates.forEach((p) => { p.alpha = -1; });   // Deckkraft danach neu setzen
    plates.forEach((p, j) => { p.r.group.visible = !(i >= 0 && j !== i); p.el.classList.toggle("dim", i >= 0 && j !== i); });
    stage.interactive = i >= 0;            // nur auf einer einzelnen Ebene mit der Maus drehbar
    cornerLines.visible = i < 0;
    App.$("stack-glabels").classList.toggle("faded", i >= 0 && plates[i].key !== "map");
    App.$("stack").classList.toggle("is-focus", i >= 0);
    backBtn.hidden = true;
    fillCard(i);
    // Kopf wie auf den Unterseiten: Zurück-Pfeil + Pfad „Overview / Ebene“
    App.$("page-home").classList.toggle("layer-focus", i >= 0);
    if (i >= 0) {
      App.$("crumbs").innerHTML = `<li><a href="#home" data-route="home">Overview</a></li><li aria-current="page">${plates[i].title}</li>`;
      App.$("view-title").textContent = plates[i].title;
      App.$("view-lede").textContent = plates[i].text();
    } else if (App.state.mode === "overview") {
      App.$("crumbs").innerHTML = `<li aria-current="page">Overview</li>`;
      App.$("view-title").innerHTML = `Switzerland’s ice <span class="rotator" aria-live="polite"><span class="rot-word">is melting.</span></span>`;
      App.$("view-lede").textContent = "";
    }
    App.hideTip();
    if (i >= 0) {
      const p = plates[i], yy = p.y + (p.isVol ? HV * 0.45 : 0.1);
      stage.orbit.minR = 12; stage.orbit.maxR = 40; stage.orbit.minPhi = 0.05; stage.orbit.maxPhi = 1.45;
      stage.flyTo({ theta: 0, phi: 0.58, radius: 27, target: [0, yy, 0], shift: 0 });   // Norden oben, mittig
    } else {
      stage.goal = null;     // zurück: die Scroll-Geschichte führt die Kamera wieder weich
    }
  }

  function onRoute(s) {
    const on = s.mode === "overview";
    stage.active = on;
    if (on && !built) build();
    if (!on && built && focus >= 0) focusPlate(-1);
    if (on) { stage.resize(); }
  }

  // Legende einheitlich: jede Zeile = Farbfeld vor der Beschriftung
  const LG = (items) => items.map(([sw, label]) => `<span class="lg-it">${sw}<span>${label}</span></span>`).join("");
  const SW = (style, cls) => `<i class="lg-sw${cls ? " " + cls : ""}" style="${style || ""}"></i>`;
  // =================== Overview als Abfolge von Abschnitten ===================
  // 0  Vollbild: der geschlossene Block füllt die ganze Fläche (wie ein Titelbild)
  // 1  Überblick: der Block öffnet sich, die Ebenen schweben leicht schräg auseinander
  // 2–6 eine Ebene nach der anderen, von links bis rechts; ihre Animation startet man mit „Play“
  // Ein Scroll-Schritt = ein Abschnitt. Nach der letzten Ebene geht es zurück zum Überblick.
  const story = (function () {
    const LAST = 6, DUR = [8, 7, 6, 7, 8];          // Dauer der Animation pro Ebene (s)
    let cur = 0, prev = 0, tr = 1, lock = 0, el, hint, bar, playBtn, backBtn2, time = 0;
    let anim = { i: -1, t: 1, run: false };          // Animation der aktuellen Ebene: t 0 … 1
    const ease = (x) => x <= 0 ? 0 : x >= 1 ? 1 : x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    const clamp = (x) => Math.max(0, Math.min(1, x));
    const fit = (wHalf, ext, phi, fill) => {      // Abstand, damit Breite (und Höhe) passen
      const w = stage.w || 1200, h = stage.h || 800, vf = stage.camera.fov * Math.PI / 360, half = Math.atan(Math.tan(vf) * (w / h));
      return Math.max(wHalf / Math.tan(half) / fill, (ext / 2) / Math.tan(vf) / 0.8);
    };
    // Kamera je Abschnitt
    function cam(sec) {
      const W = plates[0].r.W, DEP = plates[0].r.DEP;
      if (sec === 0) {                               // Vollbild: der ganze Block, von Rand zu Rand
        const th = 0.62, phi = 1.02, topY = heroY(0) + 0.3;
        const wHalf = (W * Math.cos(th) + DEP * Math.sin(th)) / 2;          // gedrehter Block auf dem Bildschirm
        const ext = topY * Math.sin(phi) + (W * Math.sin(th) + DEP * Math.cos(th)) * Math.cos(phi);
        return { theta: th, phi, radius: fit(wHalf, ext, phi, 0.97), ty: topY * 0.42, shift: 0 };
      }
      if (sec === 1) return { theta: CAM.theta, phi: CAM.phi, radius: CAM.radius, ty: CAM.target[1] + 0.8, shift: CAM.shift };
      const p = plates[sec - 2], phi = p.isVol ? 0.78 : 0.62;
      const ext = p.r.DEP * Math.cos(phi) + (p.isVol ? HV * Math.sin(phi) : 0.3);
      const R = fit(p.r.W / 2 + p.r.DEP / 2 * Math.sin(phi) * 0.45, ext, phi, 1) * (p.isVol ? 1.04 : 1);
      const y = p.isVol ? p.y + HV * 0.5 : p.y;
      return { theta: 0, phi, radius: R, ty: y - (p.isVol ? 0.55 : 0.2) - p.r.DEP * 0.06, shift: 0 };
    }
    // geschlossener Block: Ebenen dicht aufeinander über dem Eisblock
    const heroY = (j) => { const flat = plates.length - 1; return HV + 0.25 + (flat - 1 - j) * 0.42; };
    const TILT = [[0.05, -0.03], [-0.04, 0.035], [0.045, 0.02], [-0.035, -0.04], [0, 0]];
    // Lage jeder Ebene je Abschnitt: Höhe, Neigung, Deckkraft
    function pose(sec, j) {
      const p = plates[j];
      if (sec === 0) return { y: p.isVol ? 0 : heroY(j), rx: 0, rz: 0, a: 1, bob: 0 };
      const base = { y: p.y, rx: 0, rz: 0, a: 1, bob: 0 };   // gerade, gleichmässige Abstände wie früher
      if (sec === 1) return base;
      const k = sec - 2;
      if (j < k) return { ...base, y: base.y + 5, a: 0, bob: 0 };
      if (j === k) return { y: p.y, rx: 0, rz: 0, a: p.isVol ? 0 : 1, bob: 0 };
      return { ...base, y: base.y - 0.6, a: 0.05, bob: 0 };
    }
    const mixN = (a, b, k) => a + (b - a) * k;
    function setAlpha(p, a) {
      p.r.group.visible = a > 0.01;
      p.r.group.traverse((o) => {
        const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
        mats.forEach((m) => {
          if (m.userData.op0 == null) { m.userData.op0 = m.opacity; m.userData.tr0 = m.transparent; m.userData.dw0 = m.depthWrite; }
          const want = a < 0.999;
          if (m.transparent !== (want || m.userData.tr0)) { m.transparent = want || m.userData.tr0; m.needsUpdate = true; }
          m.opacity = m.userData.op0 * a; m.depthWrite = want ? false : m.userData.dw0;
        });
      });
    }
    const TEXT = [
      { t: "Map", s: () => `Glacier ice across Switzerland. Pick any year from 1970 to today in the timeline.`,
        live: (r) => `<b>${r.year}</b> · ${r.year > 2025 ? "≈ " : ""}${App.fmt(D.chArea(r.year), 0)} km² of ice${r.year > 2025 ? " (estimate)" : ""}`, cta: "Click the map to explore it" },
      { t: "Sun and shade", s: () => `Ice lasts longest where the sun reaches it least. Light and shade are modelled from the terrain, with the sun in the south.`,
        live: (r) => r.clock ? `<b>${r.clock}</b> · ${r.dark}% of the ice in the shade` : `Sun from the south, at noon`, cta: "Click the layer to look closer" },
      { t: "Meltwater", s: () => `From every patch of ice the water finds the steepest way down into the valleys and rivers.`,
        live: (r) => `<b>${plates[2].seeds || 0}</b> water paths from the ice of ${App.state.year}`, cta: "Click the layer to look closer" },
      { t: "Vanished glaciers", s: () => `The real outlines from the Swiss Glacier Inventory. Black is the ice of 1973. Press play to see what was left in 2016 and 2023. ${D.vanished.countAll} glaciers disappeared completely.`,
        live: (r) => `<b>${r.vyr}</b> · ${App.fmt(plates[3].areas[r.vyr], 0)} km² of ice${r.vyr > 1973 ? ` · ${App.fmt(plates[3].areas[1973] - plates[3].areas[r.vyr], 0)} km² gone` : ""}`, cta: "Click the layer to look closer" },
      { t: "Ice volume", s: () => `All Swiss ice in one block, with the relief of the country on top. Pick a year in the timeline to see how much was left.`,
        live: (r) => `<b>${r.year}</b> · all Swiss ice: ${App.fmt(D.vol(r.year))} km³, ${App.fmt(D.vol(r.year) / D.V0 * 100, 0)}% of 1970`, cta: "Click the layer to open the cube" }
    ];
    let lastYear = null, lastDay = -1, lastFlow = -1, lastFade = -1, darkNow = 0, goneNow = 0, clock = "", vyr = 2023;
    // Animation einer Ebene auf Stand tt zeichnen
    function draw(i, tt) {
      const r = { tt, year: App.state.year, clock: "", dark: darkNow, gone: goneNow };
      if ((i === 0 || i === 4) && (anim.run || tt < 1)) {
        const y = Math.round(D.FIRST + tt * (D.LAST - D.FIRST));
        if (y !== lastYear) { lastYear = y; App.setYear(y); }
        r.year = y;
      }
      if (i === 1) {
        if (tt >= 1 && !anim.run) { if (lastDay !== -1) { lastDay = -1; plates[0].update(App.state.year); } }
        else { const a = Math.round(tt * 60) / 60; if (a !== lastDay) { lastDay = a; darkNow = plates[1].day(a); }
          const hh = 6 + a * 12; clock = `${String(Math.floor(hh)).padStart(2, "0")}:${String(Math.round((hh % 1) * 60)).padStart(2, "0")}`; r.clock = clock; r.dark = darkNow; }
      }
      if (i === 2 && Math.abs(tt - lastFlow) > 0.002) { lastFlow = tt; plates[2].flow(Math.max(0.02, tt)); }
      if (i === 3) { if (Math.abs(tt - lastFade) > 0.01 || (tt >= 1 && lastFade !== 1)) { lastFade = tt; vyr = plates[3].show(tt); } r.vyr = vyr; }
      return r;
    }
    // alles in den Ruhezustand (heute, ganz fertig)
    function settle() {
      if (lastDay !== -1) { lastDay = -1; plates[0].update(App.state.year); }
      if (lastFlow !== -1) { lastFlow = -1; plates[2].flow(1); }
      if (lastFade !== -1) { lastFade = -1; vyr = plates[3].show(1); }
      if (lastYear != null) { lastYear = null; if (App.state.year !== D.LAST) App.setYear(D.LAST); }
      if (heavyDirty) update(App.state.year);
    }
    function go(sec) {
      sec = Math.max(0, Math.min(LAST, sec));
      if (sec === cur) return;
      anim = { i: -1, t: 1, run: false }; settle();
      prev = cur; cur = sec; tr = 0; lock = 0.85;
      if (sec >= 2) { anim = { i: sec - 2, t: 1, run: false, played: false }; }
      fillText();
    }
    function crumbs() {
      if (focus >= 0 || App.state.mode !== "overview") return;
      App.$("crumbs").innerHTML = cur >= 2
        ? `<li><a href="#home" data-route="home">Overview</a></li><li aria-current="page">${plates[cur - 2].title}</li>`
        : `<li aria-current="page">Overview</li>`;
    }
    function fillText() {
      crumbs();
      const i = cur - 2;
      if (i < 0) return;
      const T = TEXT[i];
      el.querySelector(".st-num").textContent = plates[i].num;
      el.querySelector(".st-title").textContent = T.t;
      el.querySelector(".st-text").textContent = T.s();
      el.querySelector(".st-cta").textContent = T.cta;
      el.querySelector(".st-legend").innerHTML = typeof plates[i].legend === "function" ? plates[i].legend() : plates[i].legend;
      el.querySelector(".st-ctrl").hidden = i !== 3;      // Play gibt es nur auf Vanished glaciers
      el.querySelector(".st-next").textContent = cur === LAST ? "Scroll on to go back to the overview" : `Scroll on: ${TEXT[i + 1].t}`;
    }
    function togglePlay() {
      if (anim.i !== 3) return;
      if (anim.run) { anim.run = false; }
      else { if (anim.t >= 1) anim.t = 0; anim.run = true; Timeline.stop(); }
    }
    function frame(dt) {
      time += dt;
      tr = Math.min(1, tr + dt / 1.25); lock = Math.max(0, lock - dt);
      const k = ease(tr);
      // Kamera
      if (focus < 0 && !stage.goal && !stage.dragging) {
        const A = cam(prev), B = cam(cur), o = stage.orbit;
        // vom Ende zurück zum Überblick: kein Umweg über die anderen Ebenen
        o.minR = 1; o.maxR = 200; o.minPhi = 0.05; o.maxPhi = 1.45;
        const c = { theta: mixN(A.theta, B.theta, k), phi: mixN(A.phi, B.phi, k), radius: mixN(A.radius, B.radius, k), ty: mixN(A.ty, B.ty, k), shift: mixN(A.shift, B.shift, k) };
        const q = 1 - Math.pow(0.002, Math.min(0.1, dt));
        o.theta += (c.theta - o.theta) * q; o.phi += (c.phi - o.phi) * q; o.radius += (c.radius - o.radius) * q;
        o.target.x += -o.target.x * q; o.target.y += (c.ty - o.target.y) * q; o.target.z += -o.target.z * q;
        const sh = stage.shift + (c.shift - stage.shift) * q;
        if (Math.abs(stage.shift - sh) > 1e-5) { stage.shift = sh; stage.applyShift(); }
      }
      // Ebenen: Lage weich von Abschnitt zu Abschnitt, im Überblick leicht schwebend
      if (focus < 0) plates.forEach((p, j) => {
        const A = pose(prev, j), B = pose(cur, j);
        const bob = mixN(A.bob, B.bob, k) * Math.sin(time * 0.8 + j * 1.3) * 0.12;
        const hover = cur === 1 && j === hoverPlate && !p.isVol ? 0.4 : 0;
        p.lift = (p.lift || 0) + (hover - (p.lift || 0)) * (1 - Math.pow(0.001, Math.min(0.1, dt)));
        const g = p.r.group;
        g.position.y = mixN(A.y, B.y, k) + bob + p.lift;
        g.rotation.x = mixN(A.rx, B.rx, k); g.rotation.z = mixN(A.rz, B.rz, k);
        const a = mixN(A.a, B.a, k);
        if (Math.abs((p.alpha ?? 1) - a) > 0.003) { p.alpha = a; setAlpha(p, a); }
      });
      cornerLines.visible = false;
      // Ice volume: aus dem Block wächst das Gelände mit dem Gletscher
      { const g6 = (prev === 6 ? 1 - k : 0) + (cur === 6 ? k : 0), gl = plates[4].glacier;
        gl.group.visible = g6 > 0.01 && focus < 0;
        gl.group.position.y = plates[4].y;
        if (gl.group.visible) gl.tick(dt); }
      // was wo zu sehen ist
      const w = (sec) => (prev === sec ? 1 - k : 0) + (cur === sec ? k : 0);
      const ovA = w(1), heroA = w(0);
      labels.style.opacity = ovA; labels.style.pointerEvents = ovA > 0.5 ? "" : "none";
      const pinA = Math.max(heroA, ovA, w(2));
      App.$("stack-glabels").style.opacity = pinA; App.$("stack-glabels").style.pointerEvents = pinA > 0.5 ? "" : "none";
      const inLayer = cur >= 2;
      App.$("page-home").classList.toggle("story-on", inLayer);
      App.$("page-home").classList.toggle("hero-on", cur === 0);
      document.body.classList.toggle("story-on", inLayer && focus < 0 && App.state.mode === "overview");
      if (focus >= 0) { el.classList.remove("on"); bar.classList.remove("on"); hint.style.opacity = 0; return; }
      // Animation der aktuellen Ebene (nur mit Play)
      if (inLayer) {
        const i = cur - 2;
        if (anim.run) { anim.t = Math.min(1, anim.t + dt / DUR[i]); if (anim.t >= 1) { anim.run = false; anim.played = true; } }
        const r = draw(i, anim.t);
        el.querySelector(".st-live").innerHTML = TEXT[i].live(r);
        el.querySelector(".st-bar i").style.width = (anim.t * 100).toFixed(1) + "%";
        playBtn.textContent = anim.run ? "Pause" : anim.t > 0 && anim.t < 1 ? "Play" : anim.played ? "Replay" : "Play";
        playBtn.classList.toggle("is-playing", anim.run);
      }
      el.classList.toggle("on", inLayer && tr > 0.45);
      backBtn2.hidden = cur !== LAST;
      bar.querySelectorAll("button").forEach((b) => b.classList.toggle("on", +b.dataset.s === cur));
      bar.classList.toggle("on", cur >= 1);
      // Hinweis unten: im Vollbild „Block öffnen“, im Überblick „durch die Ebenen scrollen“
      hint.style.opacity = cur <= 1 ? (tr > 0.6 ? 1 : 0) : 0;
      hint.style.pointerEvents = cur <= 1 ? "" : "none";
      const ht = cur === 0 ? "Scroll to open the block" : "Scroll through the layers";
      if (hint.querySelector("span").textContent !== ht) hint.querySelector("span").textContent = ht;
    }
    function step(dir) {
      if (lock > 0) return;
      if (dir > 0) go(cur === LAST ? 1 : cur + 1);     // nach der letzten Ebene: zurück zum Überblick
      else go(cur - 1);
    }
    function init() {
      el = App.$("ov-story"); hint = App.$("ov-hint"); bar = App.$("ov-dots");
      playBtn = el.querySelector(".st-play"); backBtn2 = el.querySelector(".st-back");
      playBtn.addEventListener("click", togglePlay);
      backBtn2.addEventListener("click", () => go(1));
      bar.innerHTML = `<button type="button" data-s="1" class="dot-ov">Overview</button>` + ["01", "02", "03", "04", "05"].map((n, i) => `<button type="button" data-s="${i + 2}">${n}</button>`).join("");
      bar.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(+b.dataset.s); });
      hint.addEventListener("click", () => go(cur === 0 ? 1 : 2));
      const on = () => App.state.mode === "overview" && focus < 0;
      let acc = 0, accT = 0;
      window.addEventListener("wheel", (e) => {
        if (!on() || e.clientX > App.$("stack").getBoundingClientRect().right) return;
        e.preventDefault();
        const now = performance.now();
        if (now - accT > 220) acc = 0;
        accT = now; acc += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY;
        if (Math.abs(acc) > 40) { step(Math.sign(acc)); acc = 0; }
      }, { passive: false });
      let ty = null;
      window.addEventListener("touchstart", (e) => { ty = e.touches[0].clientY; }, { passive: true });
      window.addEventListener("touchend", (e) => { if (!on() || ty == null) return; const d = ty - e.changedTouches[0].clientY; if (Math.abs(d) > 40) step(Math.sign(d)); ty = null; }, { passive: true });
      document.addEventListener("keydown", (e) => {
        if (!on() || e.target.closest("input, button")) return;
        if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); lock = 0; step(1); }
        if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); lock = 0; step(-1); }
        if (e.key === " " && cur === 5) { e.preventDefault(); togglePlay(); }
        if (e.key === "Home") go(0);
      });
    }
    return { init, frame, go, scrubbing: () => cur === 2 || cur === 6, active: () => cur >= 2, section: () => cur };
  })();

  function init() {
    const box = App.$("stack-stage");
    labels = App.$("stack-labels");
    backBtn = App.$("stack-back");
    backBtn.addEventListener("click", () => focusPlate(-1));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && focus >= 0 && App.state.mode === "overview") focusPlate(-1); });
    stage = Scene3D.createStage(box, { fov: 17, ...CAM, interactive: false, zoomable: false, minR: 1, maxR: 200, near: 1, far: 160 });
    stage.orbit.minPhi = 0.7; stage.orbit.maxPhi = 1.3;
    root = new THREE.Group(); stage.scene.add(root);
    // dreht sich langsam von allein; nicht zoom- oder ziehbar, nur anklickbar
    stage.onFrame = (dt) => {
      if (!built) return;
      story.frame(dt || 0.016);
      placeLabels(); glLabels.place();
    };
    bindPointer();
    story.init();
    App.onChange((s, what) => {
      if (what === "route") onRoute(s);
      else if (what === "year" && built) update(s.year);
    });
    onRoute(App.state);
  }

  return { init, isFocused: () => focus >= 0 || story.section() >= 2,
    unfocus: () => { if (focus >= 0) focusPlate(-1); story.go(1); } };   // Overview links = Overview rechts: zurück zum ganzen Block
})();
