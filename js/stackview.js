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
  const GAP = 1.62, HV = 1.3, NX = 190;
  let cornerLines, cornerTop0 = 1, stage, root, plates = [], labels, glLabels, pins = [], paused = false, focus = -1, backBtn, vol, hoverPlate = -1, built = false;
  const v3 = new THREE.Vector3();
  const C = () => Scene3D.C;

  const CAM = { theta: 0.6, phi: 1.17, radius: 42, target: [0, 3.55, 0], shift: 0.0 };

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
      text: () => `Relief of Switzerland with all glacier ice in ${App.state.year}. Click the layer to open the map, or a pin to open a glacier.`,
      legend: `<span class="lg-sw" style="background:#2341b5"></span>Glacier ice <span class="lg-sw" style="background:#9fc2f0;border-radius:50% 50% 50% 0;transform:rotate(-45deg)"></span>Glacier with data <span class="lg-sw lake"></span>Lakes`,
      update: (y) => map.setYear(y) });
    const W = map.W, DEP = map.DEP;

    // ---------- 02 Sun & shade ----------
    // Sonne aus Süden, 35° hoch: wie direkt trifft sie jeden Hang? (aus dem Höhenmodell gerechnet)
    const sun = new Float32Array(N), north = new Uint8Array(N);
    const sx = 0, sy = Math.sin(35 * Math.PI / 180), sz = -Math.cos(35 * Math.PI / 180);   // z: Norden = negativ
    for (let j = 1; j < G.FY - 1; j++) for (let i = 1; i < G.FN - 1; i++) {
      const k = j * G.FN + i;
      const dx = (G.E[k + 1] - G.E[k - 1]) / (2 * G.cx), dz = (G.E[k + G.FN] - G.E[k - G.FN]) / (2 * G.cy);  // dz: nach Süden
      const nx = -dx, ny = 1, nz = -dz, l = Math.hypot(nx, ny, nz);
      // Sonne steht im Süden → Richtung zur Sonne zeigt nach +z (Süden)
      sun[k] = Math.max(0, (nx * sx + ny * sy + nz * -sz) / l);
      north[k] = dz > 0.02 ? 1 : 0;        // Hang steigt nach Süden an → schaut nach Norden
    }
    const cvS = document.createElement("canvas"); cvS.width = G.FN; cvS.height = G.FY;
    const ctxS = cvS.getContext("2d"), imgS = ctxS.createImageData(G.FN, G.FY);
    const sunPlate = flatPlate(W, DEP, cvS);
    P.push({ r: sunPlate, key: "sun", num: "02", title: "Sun and shade",
      text: () => P[1].stat || "", legend: `<span class="lg-bar" style="background:linear-gradient(90deg,#2a2f37,#8a8f98,#f4f5f6)"></span><span class="lg-ends"><span>Shade</span><span>Sun</span></span><span class="lg-sw" style="background:#2e48cf"></span>Ice`,
      update: () => {} });

    // ---------- 03 Meltwater ----------
    const melt = relief({ nx: 220, vscale: 0.3 });
    paint(melt, (k, c) => { c.set(melt.MK[k] === 1 ? "#3a404a" : melt.MK[k] === 2 ? "#4a5566" : "#5a5f68"); });
    const meltLines = new THREE.LineSegments(new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    melt.group.add(meltLines);
    P.push({ r: melt, key: "melt", num: "03", title: "Meltwater",
      text: () => `The way meltwater runs downhill from the ice of ${App.state.year} into the rivers.`,
      legend: `<span class="lg-sw" style="background:linear-gradient(#3a404a 40%,#fff 40%,#fff 60%,#3a404a 60%)"></span>Water path <span class="lg-sw" style="background:#5f86e0"></span>In the ice`,
      update: () => {} });

    // ---------- 04 Vanished glaciers ----------
    const van = relief({ border: true, nx: 160, vscale: 0.001 });
    paint(van, (k, c) => { c.set(van.MK[k] === 1 ? "#fbfbfc" : van.MK[k] === 2 ? "#e3e8ee" : "#eceef0"); });
    const PTS = window.GLAMOS_POINTS, NP = PTS.length / 4;
    const disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), ring = new THREE.RingGeometry(0.55, 1, 20).rotateX(-Math.PI / 2);
    const nAlive = Array.from({ length: NP }, (_, i) => PTS[i * 4 + 3] === 0).filter(Boolean).length;
    const alive = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color: 0x2e48cf, transparent: true, opacity: 0.7 }), nAlive);
    const gone = new THREE.InstancedMesh(ring, new THREE.MeshBasicMaterial({ color: 0x2a2f37, transparent: true, opacity: 0.55 }), NP - nAlive);
    const mtx = new THREE.Matrix4(); let ia = 0, ig = 0;
    for (let i = 0; i < NP; i++) {
      const lo = PTS[i * 4], la = PTS[i * 4 + 1], a = PTS[i * 4 + 2], st = PTS[i * 4 + 3];
      const r = st ? 0.06 + Math.sqrt(a) * 0.03 : 0.03 + Math.sqrt(a) * 0.016;
      mtx.makeScale(r, 1, r).setPosition(van.lonToX(lo), 0.03 + (st ? 0 : 0.01), van.latToZ(la));
      if (st === 0) alive.setMatrixAt(ia++, mtx); else gone.setMatrixAt(ig++, mtx);
    }
    van.group.add(gone, alive);
    let goneA = 0, smallGone = 0;
    for (let i = 0; i < NP; i++) if (PTS[i * 4 + 3]) { goneA += PTS[i * 4 + 2]; if (PTS[i * 4 + 2] < 0.1) smallGone++; }
    const vanCard = { kicker: "Vanished glaciers, 1973–2016", num: String(D.vanished.count), unit: "glaciers",
      bar: (NP - nAlive) / NP,
      sub: `Every dot is a glacier of the 1973 inventory, sized by its area. ${Math.round(smallGone / (NP - nAlive) * 100)}% of those that vanished were smaller than 0.1 km²: small glaciers go first.`,
      rows: [["Glaciers in 1973", String(NP)], ["Gone by 2016", `${NP - nAlive} (${D.vanished.countAll - D.vanished.count} tiny)`], ["Their area in 1973", App.fmt(goneA, 0) + " km²"]] };
    P.push({ r: van, key: "vanished", num: "04", title: "Vanished glaciers", card: vanCard,
      text: () => `Every glacier of 1973, sized by area. ${D.vanished.count} were gone by 2016.`,
      legend: `<span class="lg-sw" style="background:#2e48cf;border-radius:50%"></span>Still there <span class="lg-sw" style="border:1.5px solid #6d7480;border-radius:50%;background:none"></span>Gone by 2016`,
      update: () => {} });

    // ---------- Jahr: Sonne-Ebene und Schmelzwasser neu ----------
    const SKIP = 4, MAXS = 900;
    P[0].update = (y) => {
      map.setYear(y);
      const f = G.field.at(y);
      // 02: Sonne/Schatten + Eis, Anteil Eis an Nordhängen
      const d = imgS.data; let ice = 0, iceN = 0;
      for (let k = 0; k < N; k++) {
        const v = G.M[k] === 1 ? 42 + sun[k] * 212 : 236, p = k * 4;
        let r = v, g = v + 2, b = v + 6;
        if (G.M[k] === 2) { r = 214; g = 222; b = 232; }
        if (f[k] >= 0.25) { r = 46; g = 72; b = 207; ice++; if (north[k]) iceN++; }
        d[p] = r; d[p + 1] = g; d[p + 2] = b; d[p + 3] = 255;
      }
      ctxS.putImageData(imgS, 0, 0); sunPlate.tex.needsUpdate = true;
      P[1].stat = `${Math.round(iceN / Math.max(1, ice) * 100)}% of the ice in ${y} lies on slopes facing north, in the shade.`;
      P[1].card = { kicker: `Ice in the shade, ${y}`, num: Math.round(iceN / Math.max(1, ice) * 100), unit: "% on north slopes",
        bar: iceN / Math.max(1, ice),
        sub: "Glaciers last longest where the sun reaches them least. Light and shade are modelled from the swisstopo terrain, with the sun in the south.",
        rows: [["Ice on north slopes", App.fmt(D.chArea(y) * iceN / Math.max(1, ice), 0) + " km²"], ["Ice on other slopes", App.fmt(D.chArea(y) * (1 - iceN / Math.max(1, ice)), 0) + " km²"]] };
      // 03: Schmelzwasser-Wege (steilster Abstieg im Gelände)
      const pos = [], col = []; let seeds = 0;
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
          pos.push(melt.lonToX(lo0), melt.heightAt(lo0, la0) + 0.02, melt.latToZ(la0), melt.lonToX(lo1), melt.heightAt(lo1, la1) + 0.02, melt.latToZ(la1));
          const src = f[k] >= 0.25, c = src ? [0.37, 0.53, 0.88] : [0.8, 0.83, 0.88];
          col.push(...c, ...c);
          k = best; x = bx; z = bz;
          if (G.M[k] !== 1 && G.M[k] !== 2) break;      // aus der Schweiz hinaus
        }
      }
      const aY = D.chArea(y), aT = D.chArea(1973);   // Gletscherfläche der Schweiz (GLAMOS)
      P[2].card = { kicker: `Meltwater sources, ${y}`, num: App.fmt(aY, 0), unit: "km² of ice",
        bar: aY / aT,
        sub: "Each line follows the steepest way downhill from the ice into the valleys. Less ice means fewer sources, and less water for the rivers in late summer.",
        rows: [["Ice area in 1973", App.fmt(aT, 0) + " km²"], ["Change since 1973", App.signed((aY / aT - 1) * 100, 0) + "%"], ["Water paths drawn", String(seeds)]] };
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      meltLines.geometry.dispose(); meltLines.geometry = geo;
    };

    // ---------- 05 Ice volume (der Cube) ----------
    vol = buildVolume(W, DEP);
    P.push({ r: { group: vol.group, W, DEP }, key: "volume", num: "05", title: "Ice volume", isVol: true,
      text: () => { const y = App.state.year, v = D.vol(y); return `${App.fmt(v)} km³ in ${y}${y === D.PROVISIONAL ? " (provisional)" : ""}: ${App.fmt(v / D.V0 * 100, 0)}% of 1970. The empty glass above shows what has melted. Click to open the cube.`; },
      legend: `<span class="lg-sw" style="background:#9fc4ec;border:1px solid #2e48cf"></span>Ice left <span class="lg-sw" style="border:1px solid #a9adb3;background:none"></span>Melted since 1970`,
      update: (y) => vol.setYear(y) });
    return P;
  }

  // Der Eisblock: Höhe = Volumen, Jahreslinien rundherum
  function buildVolume(W, DEP) {
    const g = new THREE.Group();
    const hw = W / 2, hd = DEP / 2, ink = C().ink, blue = C().blue;
    // Sockel-Platte + Glas
    const base = new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, DEP), new THREE.MeshLambertMaterial({ color: 0xe4e6ea }));
    base.position.y = -0.06; g.add(base);
    g.add(Scene3D.glassBox(W, HV + 0.1, DEP, 0, 0.35, 0.08));
    // gleiche Eisfarbe wie der Cube auf der Cube-Seite
    const iceMat = new THREE.MeshStandardMaterial({ color: 0x86a8d6, roughness: 0.6, metalness: 0, transparent: true, opacity: 0.9, emissive: 0x2d6fb8, emissiveIntensity: 0.1 });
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
    const top0 = HV + 1.25;
    plates.filter((p) => !p.isVol).forEach((p, i, arr) => { p.y = top0 + (arr.length - 1 - i) * GAP; p.r.group.position.y = p.y; });
    plates.find((p) => p.isVol).y = 0;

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
      p.el.addEventListener("click", () => openPlate(i)); });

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
        q.p.set(map.r.lonToX(q.g.pinLon), map.r.heightAt(q.g.pinLon, q.g.pinLat) + map.y + 0.03, map.r.latToZ(q.g.pinLat)).applyMatrix4(root.matrixWorld).project(stage.camera);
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

  function update(y) {
    plates.forEach((p) => p.update(y));
    if (focus >= 0) fillCard(focus);
    plates.forEach((p) => { p.el.querySelector(".sk-text").textContent = p.text(); p.el.querySelector(".sk-legend").innerHTML = typeof p.legend === "function" ? p.legend() : p.legend; });
    if (glLabels) glLabels.refresh();
  }

  function setHover(i) {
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
    const colX = w - 200;
    let out = "", lastBottom = -1e9;
    plates.forEach((p) => {
      // rechteste Ecke der Ebene auf dem Bildschirm
      let best = null;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
        v3.set(sx * p.r.W / 2, p.y + (p.isVol ? HV * 0.5 : 0), sz * p.r.DEP / 2).project(stage.camera);
        const x = (v3.x * 0.5 + 0.5) * w, y = (-v3.y * 0.5 + 0.5) * h;
        if (!best || x > best.x) best = { x, y };
      });
      const lh = p.el.offsetHeight || 80;
      if (focus >= 0 && plates[focus] !== p) { p.el.style.visibility = "hidden"; return; }
      p.el.style.visibility = "";
      // hineingezoomt: Beschriftung über der Ecke der Ebene, sonst untereinander
      let top = focus >= 0 ? Math.max(90, best.y - lh - 24) : Math.max(best.y - 14, lastBottom + 14);
      p.el.style.transform = `translate(${colX}px, ${top}px)`;
      lastBottom = top + lh;
      const ly = top + 9;
      const mx = Math.max(best.x + 10, colX - 30);
      out += `<path d="M${best.x + 6},${best.y} L${mx},${best.y} L${colX - 2},${ly}" class="${p.el.classList.contains("on") ? "on" : ""}"/><circle cx="${best.x + 3}" cy="${best.y}" r="2.2"/>`;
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
        const hit = ray.intersectObject(plates[i].r.group, true)[0];
        if (hit) return { i, hit };
      }
      return null;
    };
    el.addEventListener("pointermove", (e) => {
      if (stage.dragging) return;
      const p = pick(e);
      setHover(p ? p.i : -1);
      el.style.cursor = p ? "pointer" : "";
      if (p && plates[p.i].isVol) {
        const yr = vol.yearAt(p.hit.point.y - plates[p.i].y);
        App.showTip(`<b>${yr}</b>, ${App.fmt(D.vol(yr))} km³ (${App.fmt(D.vol(yr) / D.V0 * 100, 0)}%)<br><span class="t-dim">Click to open the cube</span>`, e);
      } else App.hideTip();
    });
    el.addEventListener("pointerleave", () => { setHover(-1); App.hideTip(); });
    el.addEventListener("click", (e) => {
      if (stage.moved > 6) return;
      const p = pick(e);
      if (!p) return;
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
      App.$("view-title").innerHTML = `Switzerland’s ice <span class="rotator" aria-live="polite"><span class="rot-word">is melting.</span></span>`;
      App.$("view-lede").textContent = "";
    }
    App.hideTip();
    if (i >= 0) {
      const p = plates[i], yy = p.y + (p.isVol ? HV * 0.45 : 0.1);
      stage.orbit.minR = 12; stage.orbit.maxR = 40; stage.orbit.minPhi = 0.05; stage.orbit.maxPhi = 1.45;
      stage.flyTo({ theta: 0, phi: 0.58, radius: 27, target: [0, yy, 0], shift: 0 });   // Norden oben, mittig
    } else {
      stage.orbit.minR = 26; stage.orbit.maxR = CAM.radius; stage.orbit.minPhi = 0.7; stage.orbit.maxPhi = 1.3;
      stage.flyTo({ phi: CAM.phi, radius: CAM.radius, target: CAM.target, shift: CAM.shift });
    }
  }

  function onRoute(s) {
    const on = s.mode === "overview";
    stage.active = on;
    if (on && !built) build();
    if (!on && built && focus >= 0) focusPlate(-1);
    if (on) { stage.resize(); }
  }

  function init() {
    const box = App.$("stack-stage");
    labels = App.$("stack-labels");
    backBtn = App.$("stack-back");
    backBtn.addEventListener("click", () => focusPlate(-1));
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && focus >= 0 && App.state.mode === "overview") focusPlate(-1); });
    stage = Scene3D.createStage(box, { fov: 17, ...CAM, interactive: false, zoomable: true, minR: 26, maxR: CAM.radius, near: 2, far: 120 });
    stage.orbit.minPhi = 0.7; stage.orbit.maxPhi = 1.3;
    root = new THREE.Group(); stage.scene.add(root);
    // dreht sich langsam von allein; nicht zoom- oder ziehbar, nur anklickbar
    stage.onFrame = (dt) => { if (built) { if (!paused && focus < 0) { stage.orbit.theta += (dt || 0.016) * 0.05; applySpread(); } placeLabels(); glLabels.place(); } };
    bindPointer();
    App.onChange((s, what) => {
      if (what === "route") onRoute(s);
      else if (what === "year" && built) update(s.year);
    });
    onRoute(App.state);
  }

  return { init, isFocused: () => focus >= 0, unfocus: () => { if (focus >= 0) focusPlate(-1); } };
})();
