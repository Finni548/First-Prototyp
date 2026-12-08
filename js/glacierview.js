/* =========================================================================
   Gletscher-Ansicht – Jahres-Ebenen als schwebende Platten (Referenz 4)
   - jedes Jahr = eine dünne Platte, darauf das Gelände nur als feine Linien
     (Profillinien quer durchs Gebiet), Eis in Blau
   - die Eisoberfläche liegt um die (modellierte) Eisdicke über dem Fels:
     von Platte zu Platte sinkt sie sichtbar ab, die Eisfläche schrumpft
   - Eckwinkel an jeder Ebene, oben eine leere Deckplatte
   - links Beschriftung mit Leitlinie, rechts Höhenkarten je Jahr
   Werte: Flächen = Näherung, Eisdicke modelliert (Prototyp)
   ========================================================================= */
window.GlacierView = (function () {
  const D = GLACIER_DATA;
  const YEARS = [1970, 1985, 2000, 2015];          // + gewähltes Jahr oben
  const GAP = 1.75, ROWS = 84, ICE_T = 0.22;       // Abstand, Anzahl Linien, Eisdicke (Welt-Einheiten, überhöht)
  let stage = null, root, g = null, built = null, hover = null;
  const pinned = new Set();   // zusätzlich hervorgehobene Jahre (das gewählte Jahr bleibt)
  const picks = new Set();    // in der Timeline angeklickte Jahre: werden als eigene Ebenen gestapelt (wie beim Cube)
  const v3 = new THREE.Vector3();
  const INK = new THREE.Color("#2a2f37"), BLUE = new THREE.Color("#2e48cf"), ICE = new THREE.Color("#2e48cf");

  const boxFor = (g) => D.boxFor(g, 0.14, 0.095);
  const yearsShown = () => {
    if (picks.size) return [...new Set([...yearsDefault(), ...picks])].sort((a, b) => a - b);   // wie beim Cube: zu den Grundebenen dazu
    return yearsDefault();
  };
  // nach „Clear layers“: nur noch zwei Ebenen, 1970 und das gewählte Jahr
  let minimal = false;
  const yearsDefault = () => { const y = App.state.year; if (minimal) return [...new Set([D.FIRST, y])].sort((a, b) => a - b); return YEARS.includes(y) || y < YEARS[YEARS.length - 1] ? [...YEARS.filter((x) => x !== y), y].sort((a, b) => a - b) : [...YEARS, y]; };

  // ---------- eine Ebene: Relief wie im Gebiet der Karte (Höhenlinien alle 100 m, Eis dunkelblau) ----------
  function reliefFor(year) {
    // pro Platz im Stapel ein eigenes Relief (wird wiederverwendet, nur das Jahr wechselt)
    const key = "n" + (reliefFor.slot++);
    let r = built.rel[key];
    if (!r) {
      r = Scene3D.buildRelief({ ...built.box, nx: 110, width: 5.4, vscale: 1.1, floor: built.minE - 80, base: -0.12, glass: false, shadow: false,
        border: false, iceExag: 1.25, outsideFade: false, glacierMargin: 0, iceAlt: [1900, 2800], iceAltFloor: 0, contours: 100 });
      built.rel[key] = r;
    }
    if (r.year !== year) { r.setYear(year); r.year = year; }
    return r;
  }

  // ---------- (alt) eine Ebene: Profillinien des Geländes + Eis ----------
  function lineLayer(ref, year, active) {
    ref.setYear(year);
    const ice = ref.iceField();
    const pos = [], col = [];
    const step = Math.max(1, Math.round(ref.ny / ROWS));
    const yAt = (k) => ref.Y(k) + Math.min(1, (ice.get(k) || 0) * 1.5) * ICE_T;
    for (let j = 0; j < ref.ny; j += step) {
      for (let i = 0; i < ref.nx - 1; i++) {
        const a = j * ref.nx + i, b = a + 1;
        const fa = ice.get(a) || 0, fb = ice.get(b) || 0;
        const c = (fa + fb) / 2 > 0.15 ? ICE : INK;
        pos.push(ref.X(a), yAt(a), ref.Z(a), ref.X(b), yAt(b), ref.Z(b));
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: active ? 0.9 : 0.5 }));
    const grp = new THREE.Group();
    grp.add(lines);
    // deckende Platte darunter: Eisfläche blau eingefärbt, verdeckt die Ebenen dahinter
    const hw = ref.W / 2, hd = ref.DEP / 2;
    const pg = new THREE.PlaneGeometry(ref.W, ref.DEP, ref.nx - 1, ref.ny - 1);
    pg.rotateX(-Math.PI / 2);
    const paper = new THREE.Color(active ? "#eef1fb" : "#f5f6f7"), iceC = new THREE.Color(active ? "#7f95e3" : "#c8d3f4"), tc = new THREE.Color();
    const pc = new Float32Array(ref.nx * ref.ny * 3);
    for (let k = 0; k < ref.nx * ref.ny; k++) {
      tc.copy(paper).lerp(iceC, Math.min(1, (ice.get(k) || 0) * 2.2));
      pc[k * 3] = tc.r; pc[k * 3 + 1] = tc.g; pc[k * 3 + 2] = tc.b;
    }
    pg.setAttribute("color", new THREE.BufferAttribute(pc, 3));
    const plate = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    plate.position.y = -0.03;
    grp.add(plate);
    // dünne Kante der Platte
    const edge = new THREE.Mesh(new THREE.BoxGeometry(ref.W, 0.06, ref.DEP), new THREE.MeshBasicMaterial({ color: active ? 0xc8d3f4 : 0xd9dbdf }));
    edge.position.y = -0.1; grp.add(edge);
    grp.add(Scene3D.ringLine(hw, hd, -0.02, active ? BLUE : INK, active ? 0.9 : 0.3));
    grp.add(brackets(hw, hd, -0.02, active));
    return { grp, lines };
  }

  // Eckwinkel wie in der Referenz: kurze L-Linien etwas ausserhalb der Ecken
  function brackets(hw, hd, y, active) {
    const o = 0.22, l = 0.55, p = [];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => {
      const x = sx * (hw + o), z = sz * (hd + o);
      p.push(x, y, z, x - sx * l, y, z, x, y, z, x, y, z - sz * l);
      p.push(x, y, z, x, y + 0.35, z);                      // kleine senkrechte Marke
    });
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: active ? BLUE : INK, transparent: true, opacity: active ? 0.9 : 0.45 }));
  }

  // Höhenkarte als Bild (für die Spalte rechts)
  function heightmapCanvas(ref, year, size = 128) {
    const cv = document.createElement("canvas"); cv.width = cv.height = size;
    const ctx = cv.getContext("2d"), img = ctx.createImageData(size, size);
    const [lo, hi] = ref.eRange();
    ref.setYear(year);
    const ice = ref.iceField();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = Math.min(ref.nx - 1, Math.round(x / (size - 1) * (ref.nx - 1)));
      const j = Math.min(ref.ny - 1, Math.round(y / (size - 1) * (ref.ny - 1)));
      const k = j * ref.nx + i, t = (ref.EL[k] - lo) / (hi - lo);
      let c = [40 + 205 * t, 42 + 205 * t, 46 + 205 * t];
      const f = Math.min(1, (ice.get(k) || 0) * 1.6);
      if (f > 0) c = c.map((v, n) => v * (1 - f * 0.7) + [95, 134, 224][n] * f * 0.7);
      const p = (y * size + x) * 4; img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  }

  function build(glacier) {
    if (built) { stage.scene.remove(built.group); }
    g = glacier; pinned.clear(); picks.clear(); minimal = false;
    const box = boxFor(g);
    let minE = 1e9;
    for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++)
      minE = Math.min(minE, Scene3D.elevAt(box.lon0 + (box.lon1 - box.lon0) * i / 10, box.lat0 + (box.lat1 - box.lat0) * j / 10));
    const ref = Scene3D.buildRelief({ ...box, nx: 120, width: 5.4, vscale: 0.8, floor: minE - 60, base: -0.04, glass: false, shadow: false,
      border: false, iceExag: 1.4, outsideFade: false, glacierMargin: 0, iceAlt: [1900, 2800], iceAltFloor: 0 });
    built = { group: new THREE.Group(), ref, box, minE, rel: {}, hw: ref.W / 2, hd: ref.DEP / 2, layers: [] };
    stage.scene.add(built.group);
    layout();
  }

  // Ebenen (neu) aufbauen – bei Jahreswechsel
  function layout() {
    const { ref } = built;
    built.group.clear();
    const yr = App.state.year;
    const ys = yearsShown();
    reliefFor.slot = 0;
    // viele Ebenen: Abstand verkleinern, damit der Stapel gleich hoch bleibt
    const gap = ys.length > 5 ? Math.max(1.2, GAP * 4 / (ys.length - 1)) : GAP;
    built.gap = gap;
    built.layers = ys.map((y, n) => {
      const active = y === yr;
      const R = reliefFor(y);
      const L = { grp: new THREE.Group() };
      L.grp.add(R.group);
      L.grp.add(Scene3D.ringLine(ref.W / 2 + 0.02, ref.DEP / 2 + 0.02, -0.12, active ? BLUE : INK, active ? 0.9 : 0.3));
      L.grp.add(brackets(ref.W / 2, ref.DEP / 2, -0.12, active));
      L.grp.position.y = n * gap;
      L.grp.userData.year = y;
      built.group.add(L.grp);
      // leichtes Leuchten beim Darüberfahren (Beschriftung oder Bild rechts)
      const glow = new THREE.Group();
      const tint = new THREE.Mesh(new THREE.PlaneGeometry(ref.W, ref.DEP), new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
      tint.rotation.x = -Math.PI / 2; tint.position.y = 0.01;
      glow.add(tint, Scene3D.ringLine(ref.W / 2 + 0.05, ref.DEP / 2 + 0.05, -0.02, BLUE, 0.9), brackets(ref.W / 2, ref.DEP / 2, -0.02, true));
      glow.visible = false; L.grp.add(glow);
      return { key: "y" + y, year: y, y: n * gap, active, glow, grp: L.grp };
    });
    // leere Deckplatte oben (wie in der Referenz)
    const topY = ys.length * gap;
    const lid = new THREE.Mesh(new THREE.PlaneGeometry(ref.W, ref.DEP), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    lid.rotation.x = -Math.PI / 2; lid.position.y = topY;
    // Rahmen (Deckplatte, Kanten) in eigener Gruppe: wird beim Hineinzoomen mit auseinandergezogen
    const frame = new THREE.Group(); built.frame = frame; built.topY = topY; built.group.add(frame);
    frame.add(lid, Scene3D.ringLine(built.hw, built.hd, topY, INK, 0.35), brackets(built.hw, built.hd, topY, false));
    // feine senkrechte Linien an den Ecken
    const p = [];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => p.push(sx * built.hw, -0.02, sz * built.hd, sx * built.hw, topY, sz * built.hd));
    const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    frame.add(new THREE.LineSegments(fg, new THREE.LineBasicMaterial({ color: INK, transparent: true, opacity: 0.18 })));
    built.group.position.y = -topY / 2 + 1.5;
    built.k = 1;
    labelsHtml(); thumbs();
  }

  // ---------- Beschriftung links ----------
  function labelsHtml() {
    const wrap = App.$("ex-labels");
    const yr = App.state.year;
    const a0 = D.area(g, D.FIRST);
    // eine aufgeräumte Zeile pro Ebene: kleines Bild · Jahr · Eisfläche · Veränderung seit 1970
    wrap.innerHTML = built.layers.map((L) => {
      const a = D.area(g, L.year);
      const ch = L.year === D.FIRST || a <= 0 ? "" : `<i>${App.signed(a - a0)} km² since 1970</i>`;
      return `<div class="ex-label ex-row${L.active ? " on" : ""}" data-key="${L.key}" role="button" tabindex="0" aria-label="Highlight ${L.year}"><span class="ex-pic"></span><span class="ex-txt"><b>${L.year}${L.year === D.LAST ? " (today)" : ""}</b>${a > 0 ? App.fmt(a) + " km² of ice" : "gone"}${ch}</span></div>`;
    }).join("");
    built.layers.forEach((L) => { const el = wrap.querySelector(`[data-key="${L.key}"] .ex-pic`); if (el) el.appendChild(heightmapCanvas(built.ref, L.year)); });
    wrap.querySelectorAll(".ex-label").forEach((el) => el.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); togglePin(el.dataset.key); } }));
    wrap.querySelectorAll(".ex-label").forEach((el) => {
      el.addEventListener("mouseenter", () => { hover = el.dataset.key; mark(); });
      el.addEventListener("mouseleave", () => { hover = null; mark(); });
      el.addEventListener("click", () => togglePin(el.dataset.key));
    });
    mark();
  }
  // Klick auf Bild oder Jahreszahl: Ebene zusätzlich hervorheben, das gewählte Jahr bleibt
  function togglePin(key) { pinned.has(key) ? pinned.delete(key) : pinned.add(key); mark(); }
  const isOn = (key) => key === "y" + App.state.year || key === hover || pinned.has(key);
  function mark() {
    document.querySelectorAll("#ex-labels .ex-label").forEach((el) => el.classList.toggle("on", isOn(el.dataset.key)));
    document.querySelectorAll("#ex-side .ex-thumb").forEach((el) => el.classList.toggle("on", isOn(el.dataset.key)));
    if (built) built.layers.forEach((L) => { if (L.glow) L.glow.visible = (L.key === hover || pinned.has(L.key)) && !L.active; });
  }

  function place() {
    if (!built || root.hidden) return;
    // Hineinzoomen = Ebenen gehen auseinander (je näher, desto mehr Abstand)
    const R0 = 47, rr = stage.orbit.radius, s = Math.max(0, Math.min(1, (R0 - rr) / (R0 * 0.5)));
    const k = 1 + s * 1.5;
    if (Math.abs(k - (built.k || 1)) > 1e-3) {
      built.k = k;
      built.layers.forEach((L, n) => { L.y = n * built.gap * k; L.grp.position.y = L.y; });
      if (built.frame) built.frame.scale.y = k;
      built.group.position.y = -built.topY * k / 2 + 1.5;
    }
    const w = stage.container.clientWidth, h = stage.container.clientHeight;
    const svg = App.$("ex-lines");
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const paths = [], rows = [];
    built.layers.forEach((L) => {
      let best = null, right = null;
      [[-built.hw, -built.hd], [built.hw, -built.hd], [built.hw, built.hd], [-built.hw, built.hd]].forEach(([x, z]) => {
        v3.set(x, L.y - 0.02, z); built.group.localToWorld(v3); v3.project(stage.camera);
        const sx = (v3.x * 0.5 + 0.5) * w, sy = (-v3.y * 0.5 + 0.5) * h;
        if (!best || sx < best.x) best = { x: sx, y: sy };
        if (!right || sx > right.x) right = { x: sx, y: sy };
      });
      rows.push({ L, x: best.x, y: best.y, rx: right.x, ry: right.y });
    });
    // Zeilen von oben nach unten, mindestens ROW px Abstand, damit sich nichts überlappt
    const compact = rows.length > 5, ROW = compact ? 40 : 62, COL = 214;
    App.$("ex-labels").classList.toggle("compact", compact);
    rows.sort((a, b) => a.y - b.y);
    let prev = -1e9;
    rows.forEach((r) => { r.ty = Math.max(r.y, prev + ROW); prev = r.ty; });
    rows.forEach((r) => {
      const el = document.querySelector(`#ex-labels .ex-label[data-key="${r.L.key}"]`);
      if (!el) return;
      el.style.transform = `translate(0px, ${(r.ty - (compact ? 16 : 26)).toFixed(1)}px)`;
      paths.push(`<path class="${isOn(r.L.key) ? "on" : ""}" d="M${COL},${r.ty} H${COL + 14} L${COL + 26},${r.y} H${r.x - 6}"/><circle class="${isOn(r.L.key) ? "on" : ""}" cx="${r.x - 6}" cy="${r.y}" r="2"/>`);
    });
    svg.innerHTML = paths.join("");
    // kleine Jahreszahl rechts neben jeder Platte
    let yl = stage.container.querySelector(".gv-years");
    if (!yl) { yl = document.createElement("div"); yl.className = "gv-years"; stage.container.appendChild(yl); }
    const html = rows.map((r) => `<span class="gv-yr${r.L.year === App.state.year ? " now" : ""}${isOn(r.L.key) ? " on" : ""}" style="transform:translate(${(r.rx + 12).toFixed(0)}px,${(r.ry - 7).toFixed(0)}px)">${r.L.year}</span>`).join("");
    if (yl.innerHTML !== html) yl.innerHTML = html;
  }

  // ---------- Höhenkarten rechts ----------
  function thumbs() {
    const side = App.$("ex-side");
    side.innerHTML = "";
    const yr = App.state.year, a = D.area(g, yr), a0 = D.area(g, D.FIRST);
    const p = document.createElement("p"); p.className = "ex-note";
    p.textContent = a > 0 ? `Outlines from the Swiss Glacier Inventory 1973, 2016 and 2023, years in between interpolated. Ice thickness is modelled.` : `${g.goneText}.`;
    side.appendChild(p);
    mark();
  }

  function show(glacier, st) {
    stage = st; root.hidden = false;
    if (!built || g.id !== glacier.id) build(glacier); else layout();
    built.group.visible = true;
  }
  function hide() { root.hidden = true; if (built) built.group.visible = false; clearYears(); }

  // Maus: Ebene leuchtet beim Darüberfahren, Klick führt ins Gebiet mit den Bohrkernen
  function bindPointer() {
    const ray = new THREE.Raycaster(), m = new THREE.Vector2();
    const pick = (e) => {
      if (!built || root.hidden || !stage) return null;
      const el = stage.renderer.domElement, r = el.getBoundingClientRect();
      m.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(m, stage.camera);
      // nur sichtbare Flächen zählen (Linien haben einen grossen Trefferbereich)
      const hits = ray.intersectObjects(built.layers.map((L) => L.grp), true).filter((h) => h.object.isMesh && h.object.visible && h.object.parent.visible);
      if (!hits.length) return null;
      let o = hits[0].object; while (o && o.userData.year == null) o = o.parent;
      return o ? built.layers.find((L) => L.grp === o) : null;
    };
    document.addEventListener("pointermove", (e) => {
      if (!built || root.hidden || App.state.mode !== "glacier") return;
      if (e.target !== stage.renderer.domElement) return;
      const L = pick(e), key = L ? L.key : null;
      stage.renderer.domElement.style.cursor = L ? "pointer" : "";
      if (key !== hover) { hover = key; mark(); }
      if (L) App.showTip(`<b>${L.year}</b><br><span class="t-dim">Click to open the area with its ice cores</span>`, e); else App.hideTip();
    });
    document.addEventListener("click", (e) => {
      if (!built || root.hidden || App.state.mode !== "glacier" || e.target !== stage.renderer.domElement) return;
      if (stage.moved > 6) return;
      const L = pick(e);
      if (!L) return;
      App.hideTip(); Timeline.stop(); App.setYear(L.year); App.go("area/" + g.id);
    });
  }

  let pending = 0;
  function init() {
    root = App.$("gview");
    bindPointer();
    App.onChange((s, what) => {
      if (what === "route" || !built || root.hidden) return;
      cancelAnimationFrame(pending); pending = requestAnimationFrame(layout);   // höchstens einmal pro Frame neu aufbauen
    });
  }
  function clearYears() { const yl = stage && stage.container.querySelector(".gv-years"); if (yl) yl.innerHTML = ""; }
  function togglePick(y) { picks.has(y) ? picks.delete(y) : picks.add(y); App.emit("pins"); }
  function clearPicks() { picks.clear(); pinned.clear(); minimal = true; App.emit("pins"); }
  return { init, show, hide, place, togglePick, clearPicks, picks: () => [...picks], shown: () => (built && !root.hidden ? yearsShown() : []), isOn: () => !!built && !root.hidden };
})();
