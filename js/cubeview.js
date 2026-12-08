/* =========================================================================
   Der Cube – derselbe Würfel in drei Zuständen
   overview : Eisblock aller Gletscher dreht sich, Jahres-Ebenen fein sichtbar
   cube     : Klick → er hört auf zu drehen und wird gross.
              Jede Jahres-Ebene liegt übereinander; die gemeinte LEUCHTET
              (Jahr der Zeitleiste, Maus, angeklickte = festgehalten).
              Bohrkern-Zylinder der grössten Gletscher → Klick öffnet den Gletscher
   glacier  : genau derselbe Aufbau, aber nur für EINEN Gletscher
              (Relief um den Gletscher, Eis-Anteil aus seiner Flächenänderung).
              Dahinter: das Berg-Foto mit Cutout-Fenster (glacierview.js)
   ========================================================================= */
window.CubeView = (function () {
  const D = GLACIER_DATA;
  let stage, ice, labels;          // ice = Würfel aller Gletscher
  let gcube = null, gId = null;    // gcube = Würfel eines Gletschers
  let spin = 0, spinTarget = 0, opening = false;   // dreht sich nicht von selbst
  let hoverYear = null;
  const pinned = new Set();
  const cores = [];                // { mesh, g, peak } im grossen Würfel
  let gcores = [];                 // Bohrkerne im Gletscher-Würfel
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();

  const CAM = {
    overview: { theta: 0.6, phi: 1.12, radius: 17, target: [0, 1.9, 0], shift: 0 },
    cube:     { theta: 0.55, phi: 1.12, radius: 13.2, target: [0, 1.3, 0], shift: -0.06 },
    glacier:  { theta: 0.78, phi: 1.12, radius: 47, target: [0, 1.0, 0], shift: 0.04 }   // grösser, ohne Spalte links
  };

  // im Hintergrund / klein dreht sich der Würfel weiter
  const spinning = () => ["overview", "map", "area"].includes(App.state.mode);
  const big = () => App.state.mode === "cube";
  // aktiver Würfel + wie seine Werte beschrieben werden
  const cur = () => (App.state.mode === "glacier" && gcube ? gcube : ice);
  const curG = () => App.glacierById(App.state.glacier);
  function valueText(y) {
    if (App.state.mode === "glacier" && gcube) {
      const g = curG(), a = D.area(g, y);
      return a > 0 ? `${App.fmt(a)} km², ${App.fmt(gcube.frac(y) * 100, 0)} % ice` : "vanished";
    }
    return `${App.fmt(D.vol(y))} km³, ${App.fmt(D.vol(y) / D.V0 * 100, 0)} %`;
  }

  const lit = () => [...pinned, ...(hoverYear ? [hoverYear] : [])];
  function relight() { cur().highlight(lit()); markYears(); }

  function addHitBox(obj) {
    const hb = new THREE.Mesh(new THREE.BoxGeometry(obj.CW || obj.CUBE, obj.CUBE, obj.CD || obj.CUBE), new THREE.MeshBasicMaterial({ visible: false }));
    hb.position.y = obj.CUBE / 2; obj.group.add(hb); obj.hitBox = hb;
  }

  // ---------------- grosser Würfel: Bohrkerne der grössten Gletscher ----------------
  function buildCores() {
    // alle Gletscher mit Daten (wie auf der Karte), am echten Ort
    D.glaciers.slice(0, ice.peaks.length).forEach((g, i) => {
      const mesh = Scene3D.makeCore(0.3, 0.04);
      mesh.visible = false;   // Bohrkern-Symbole nur im Gebiet, auf dem Cube nur Pins
      mesh.userData.glacier = g.id;
      ice.group.add(mesh);
      cores.push({ mesh, g, peak: ice.peaks[i] });
    });
    addHitBox(ice);
  }
  const coreScale = (g) => Math.max(0.12, D.area(g, App.state.year) / g.a1973);

  // ---------------- Gletscher-Würfel (gleicher Aufbau, ein Gletscher) ----------------
  function buildGlacierCube(g) {
    if (gcube) { stage.scene.remove(gcube.group); gcube = null; }
    const a0 = D.area(g, D.FIRST);
    gcube = Scene3D.buildIceCube({
      lon: g.lon, lat: g.lat, span: 26,
      frac: (y) => Math.pow(Math.max(0, D.area(g, y) / a0), 1.36)   // Volumen ~ Fläche^1.36 (Volumen-Flächen-Beziehung)
    });
    addHitBox(gcube);
    gcores = gcube.peaks.slice(0, 3).map((peak, i) => {
      const mesh = Scene3D.makeCore(0.5, 0.06);
      mesh.visible = false;   // keine Bohrkerne mehr
      gcube.group.add(mesh);
      return { mesh, peak, n: i + 1 };
    });
    gcube.group.visible = false;
    stage.scene.add(gcube.group);
    gId = g.id;
  }

  // ---------------- Pins wie auf der Karte ----------------
  let pinLayer, pins = [];
  function buildPins() {
    pinLayer = App.$("cube-pins");
    const PIN = `<svg viewBox="0 0 16 22" width="16" height="22" aria-hidden="true"><path d="M8 21.5C8 21.5 1 13.2 1 8a7 7 0 0 1 14 0c0 5.2-7 13.5-7 13.5z"/><circle cx="8" cy="8" r="2.6"/></svg>`;
    pinLayer.innerHTML = cores.map((c) => `<button class="pin" data-id="${c.g.id}" aria-label="${c.g.name}">${PIN}<span class="pin-tip"><b>${c.g.name}</b><span class="pin-val"></span></span></button>`).join("");
    pins = cores.map((c) => {
      const el = pinLayer.querySelector(`.pin[data-id="${c.g.id}"]`);
      el.addEventListener("click", (e) => { e.stopPropagation(); App.openGlacier(c.g.id); });
      return { c, el, val: el.querySelector(".pin-val"), p: new THREE.Vector3() };
    });
  }
  function refreshPins() {
    pins.forEach((q) => {
      const a = D.area(q.c.g, App.state.year);
      q.val.textContent = a > 0 ? `${App.fmt(a)} km² in ${App.state.year}` : `gone in ${q.c.g.goneYear}`;
      q.el.classList.toggle("gone", !(a > 0));
    });
  }
  function placePins() {
    const w = stage.container.clientWidth, h = stage.container.clientHeight, placed = [];
    pins.forEach((q) => {
      q.p.copy(ice.surfaceAt(q.c.peak)).add(new THREE.Vector3(0, 0.02, 0));
      ice.group.localToWorld(q.p).project(stage.camera);
      let sx = (q.p.x * 0.5 + 0.5) * w;
      const sy = (-q.p.y * 0.5 + 0.5) * h;
      for (let t = 0; t < 4 && placed.some((a) => Math.abs(a[0] - sx) < 12 && Math.abs(a[1] - sy) < 12); t++) sx += 13;
      placed.push([sx, sy]);
      q.el.style.transform = `translate(${sx}px, ${sy}px)`;
      q.el.style.zIndex = q.el.matches(":hover") ? 999 : Math.round(sy);
    });
  }

  // ---------------- Beschriftungen ----------------
  function topLabels() {
    const v = new THREE.Vector3();
    if (App.state.mode === "cube") {
      labels.clear();   // Namen erscheinen erst beim Darüberfahren über die Pins
    } else if (false) {   // (Gletscher-Ansicht hat eigene Beschriftung in glacierview.js)
      labels.set(gcores.map((c) => ({
        id: "core" + c.n, name: "Ice core " + c.n, rank: 10 - c.n,
        pos: () => gcube.group.localToWorld(gcube.surfaceAt(c.peak).add(v.set(0, 0.5 * Math.max(0.12, gcube.frac(App.state.year)), 0))).clone(),
        val: () => `${App.fmt(gcube.frac(App.state.year) * 100, 0)} % of 1970 ice`
      })));
    } else labels.clear();
    yearLabels();
  }

  // Jahre: rechts neben dem Würfel, sauber untereinander, mit feiner Linie zur Ebene
  let yLayer, ySvg, yItems = [];
  function yearLabels() {
    yLayer.querySelectorAll(".ylab").forEach((e) => e.remove());
    ySvg.innerHTML = ""; yItems = [];
    if (!big() || App.state.mode === "cube") return;   // auf der Cube-Seite: Jahre nur in der Timeline
    const yr = App.state.year;
    // nur wenige Jahre (alle 15 Jahre + festgehaltene); das gewählte Jahr steht schon gross in der Timeline
    let years = D.years.filter((y) => y <= yr && ((y - D.FIRST) % 15 === 0 || pinned.has(y) || y === yr));
    years = years.filter((y) => y === yr || pinned.has(y) || Math.abs(y - yr) >= 5);   // keine Jahre direkt nebeneinander
    yItems = years.map((y) => {
      const el = document.createElement("div");
      el.className = "ylab" + (D.hotSummers[y] ? " hot" : "");
      el.innerHTML = `<b>${y}</b>`;   // Werte stehen in der Zahlen-Karte
      el.addEventListener("mouseenter", () => { hoverYear = y; relight(); });
      el.addEventListener("mouseleave", () => { hoverYear = null; relight(); });
      el.addEventListener("click", (e) => { e.stopPropagation(); togglePin(y); });
      yLayer.appendChild(el);
      return { y, el };
    });
    markYears();
  }
  function markYears() {
    const L = lit();
    yItems.forEach(({ y, el }) => el.classList.toggle("lit", L.includes(y) || y === App.state.year));
  }
  function placeYears() {
    if (!yItems.length) return;
    const obj = cur();
    const w = stage.container.clientWidth, h = stage.container.clientHeight, v = new THREE.Vector3();
    let maxX = 0;
    const pts = yItems.map((it) => {
      let best = null;
      obj.rimCorners(it.y).forEach((p) => {
        obj.group.localToWorld(v.copy(p)).project(stage.camera);
        const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
        if (!best || x > best.x) best = { x, y };
      });
      maxX = Math.max(maxX, best.x);
      return { it, ...best };
    });
    const LX = Math.min(maxX + 40, w - 60);
    pts.sort((a, b) => a.y - b.y);
    let last = -Infinity, svg = "";
    pts.forEach((p) => {
      const ly = Math.max(p.y, last + 30); last = ly;
      p.it.el.style.transform = `translate(${LX.toFixed(1)}px, ${(ly - 14).toFixed(1)}px)`;
      const cls = p.it.el.classList.contains("lit") ? "lit" : p.it.el.classList.contains("hot") ? "hot" : "";
      svg += `<path class="${cls}" d="M${p.x.toFixed(1)},${p.y.toFixed(1)} L${(LX - 14).toFixed(1)},${p.y.toFixed(1)} L${(LX - 2).toFixed(1)},${ly.toFixed(1)}"/>`;
    });
    ySvg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    ySvg.innerHTML = svg;
  }

  // ---------------- Zustände ----------------
  let lastMode = null;
  function setMode(mode) {
    if (mode !== lastMode) { pinned.clear(); hoverYear = null; }
    lastMode = mode;
    const showG = mode === "area";                            // kleiner Würfel eines Gletschers
    if (showG) { const g = curG(); if (gId !== g.id) buildGlacierCube(g); }
    if (mode === "glacier") GlacierView.show(curG(), stage); else GlacierView.hide();
    ice.group.visible = mode !== "glacier" && !showG;
    // Explosionszeichnung: fast parallele Projektion (kleiner Blickwinkel)
    stage.camera.fov = mode === "glacier" ? 13 : 30; stage.applyShift();
    stage.orbit.maxR = mode === "glacier" ? 70 : 30;
    if (gcube) gcube.group.visible = showG;
    cores.forEach((c) => (c.mesh.visible = false));
    stage.active = mode !== "probe" && mode !== "overview";
    if (spinning()) spinTarget = 0;
    stage.interactive = mode === "cube" || mode === "glacier";
    if (mode === "glacier") labels.clear();
    stage.flyTo(CAM[CAM[mode] ? mode : "overview"]);
    if (spinning()) stage.goal.theta = null;
    updateYear();
  }

  function updateYear() {
    const yr = App.state.year;
    refreshPins();
    ice.setYear(yr); ice.highlight(App.state.mode === "glacier" ? [] : lit());
    if (gcube) { gcube.setYear(yr); gcube.highlight(App.state.mode === "glacier" ? lit() : []); }
    topLabels();
  }

  // ---------------- Maus: Ebene leuchten / festhalten / Gletscher öffnen ----------------
  function rayFrom(e) {
    const r = stage.renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, stage.camera);
  }
  let lastMove = 0;
  function onMove(e) {
    if (!big() || stage.dragging) return;
    const now = performance.now(); if (now - lastMove < 40) return; lastMove = now;
    rayFrom(e);
    const obj = cur();
    const coreHit = App.state.mode === "cube" && ray.intersectObjects(cores.map((c) => c.mesh), true)[0];
    stage.renderer.domElement.style.cursor = coreHit ? "pointer" : "";
    const hit = ray.intersectObject(obj.hitBox)[0];
    const y = hit ? hit.point.clone().applyMatrix4(new THREE.Matrix4().copy(obj.group.matrixWorld).invert()).y : null;
    const yr = y != null ? obj.yearAtHeight(y) : null;
    if (yr !== hoverYear) { hoverYear = yr; relight(); }
    if (yr) App.showTip(`<b>${yr}</b>, ${valueText(yr)}${D.hotSummers[yr] ? '<br><span class="t-hot">Hot summer</span>' : ""}<br><span class="t-dim">Click to pin this layer</span>`, e);
    else App.hideTip();
  }
  function onLeave() { if (hoverYear) { hoverYear = null; relight(); } App.hideTip(); }
  function onClick(e) {
    if (!big() || stage.moved > 5) return;
    rayFrom(e);
    if (App.state.mode === "cube") {
      const coreHit = ray.intersectObjects(cores.map((c) => c.mesh), true)[0];
      if (coreHit) { let o = coreHit.object; while (o && !o.userData.glacier) o = o.parent; if (o) return App.openGlacier(o.userData.glacier); }
    }
    if (hoverYear) togglePin(hoverYear);
  }
  function togglePin(y) { pinned.has(y) ? pinned.delete(y) : pinned.add(y); relight(); App.emit("pins"); }

  function init() {
    stage = Scene3D.createStage(App.$("cube-stage"), { fov: 30, ...CAM.overview });
    ice = Scene3D.buildIceCube({ swiss: true });   // Grundfläche = ganze Schweiz, oben ihr Relief
    stage.scene.add(ice.group);
    buildCores();
    buildPins();

    yLayer = App.$("cube-years");
    ySvg = yLayer.querySelector("svg");
    labels = Scene3D.createLabels(App.$("cube-labels"), stage, {
      avoid: [".home-title h1", "#info-card", "#pin-bar", "#cube-years .ylab", "#gv-table"],
      onClick: (it) => { if (App.state.mode === "cube") App.openGlacier(it.id); }
    });

    stage.onFrame = (dt) => {
      if (spinning()) { spin += (spinTarget - spin) * Math.min(1, dt * 3); stage.orbit.theta += spin * dt; }
      ice.tick(dt);
      cores.forEach((c) => { c.mesh.position.copy(ice.surfaceAt(c.peak)); c.mesh.scale.y = coreScale(c.g); });
      if (gcube) {
        gcube.tick(dt);
        const s = Math.max(0.12, gcube.frac(App.state.year));
        gcores.forEach((c) => { c.mesh.position.copy(gcube.surfaceAt(c.peak)); c.mesh.scale.y = s; });
      }
      if (big()) { labels.place(); placeYears(); }
      if (App.state.mode === "glacier") GlacierView.place();
      pinLayer.hidden = App.state.mode !== "cube";
      if (App.state.mode === "cube") placePins();
    };
    const el = stage.renderer.domElement;
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointerup", onClick);

    App.$("pin-clear").addEventListener("click", (e) => {
      e.stopPropagation();
      if (App.state.mode === "glacier" && window.GlacierView) return GlacierView.clearPicks();
      pinned.clear(); relight(); App.emit("pins");
    });

    const panel = App.$("panel-cube");
    const open = () => {
      if (App.state.mode === "map") return App.go("cube");
      if (App.state.mode === "area") return App.openGlacier(App.state.glacier);
      if (App.state.mode !== "overview" || opening) return;
      opening = true; spinTarget = 0;
      setTimeout(() => { App.go("cube"); opening = false; }, 650);
    };
    panel.addEventListener("click", open);
    panel.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });

    App.onChange((s, what) => {
      if (what === "route") setMode(s.mode);
      else updateYear();
      const gl = s.mode === "glacier" && window.GlacierView, n = gl ? GlacierView.shown().length : pinned.size;
      App.$("pin-bar").hidden = gl ? n <= 2 : !(big() && n);        // Gletscher: Clear führt auf 2 Ebenen zurück
      App.$("pin-count").textContent = n === 1 ? "1 layer shown" : n + " layers shown";
    });
    updateYear();
  }

  return { init , togglePin, pinnedYears: () => [...pinned] };
})();
