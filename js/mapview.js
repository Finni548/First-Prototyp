/* =========================================================================
   Karten-Weg (Skizze 1A / 2A) – alles im Karten-Panel der Startseite
   overview : kleine Karte links (reagiert auf die Maus)
   map      : Klick → Karte wird gross, der Cube rückt in den Hintergrund.
              Feine Beschriftungen; Gletscher anklicken →
   area     : das Gebiet eines Gletschers gross als 3D-Topografie mit
              Höhenlinien, Eisflächen und Bohrkern-Zylindern; Cube klein unten rechts.
              Bohrkern anklicken →
   probe    : Karte klein oben links, daneben die Kernbohrung (probe.js)
   ========================================================================= */
window.MapView = (function () {
  const D = GLACIER_DATA;
  let stage, dio, labels, area = null, areaId = null, tilt = 0;
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();

  const CAM = {
    overview: { theta: -0.3, phi: 0.9, radius: 17.5, target: [0, 0.35, 0], shift: 0 },
    map:      { theta: 0, phi: 0.84, radius: 17.5, target: [0, -0.1, 0.3], shift: -0.08 },
    area:     { theta: 0.25, phi: 0.92, radius: 24, target: [0, 0.6, 0], shift: -0.08 },
    probe:    { theta: 0.35, phi: 0.88, radius: 23, target: [0, 0.5, 0], shift: 0 }
  };

  // 2D-Ansicht von oben, so gross, dass die Karte das ganze Feld füllt
  function flatCam() {
    const t = Math.tan(stage.camera.fov / 2 * Math.PI / 180), aspect = stage.camera.aspect || 1.5;
    const r = Math.min(dio.W / (2 * t * aspect), dio.DEP / (2 * t)) * 0.97 + 1.3;
    return { theta: 0, phi: 0.0001, radius: r, target: [0, 0, 0] };
  }

  // ---------- Bohrkerne eines Gletscher-Gebiets ----------
  // 3 schematische Punkte auf dem Gletscher + echte Bohrungen, falls sie im Gebiet liegen
  function coresFor(g) {
    const box = boxFor(g);
    // schematische Bohrstellen liegen im Eis von 2023 (aus dem Gletscherinventar berechnet)
    const sites = g.coreSites || [[g.lon, g.lat]];
    const list = sites.map(([lon, lat], i) => ({ id: "k" + (i + 1), name: "Ice core " + (i + 1), lon, lat, real: false }));
    D.realCores.forEach((c) => {
      if (c.lon > box.lon0 && c.lon < box.lon1 && c.lat > box.lat0 && c.lat < box.lat1) list.push({ ...c, real: true });
    });
    return list;
  }
  const boxFor = (g) => D.boxFor(g, 0.16, 0.11);

  function buildArea(g) {
    if (area) stage.scene.remove(area.r.group);
    const box = boxFor(g);
    let minE = 1e9;
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++)
      minE = Math.min(minE, Scene3D.elevAt(box.lon0 + (box.lon1 - box.lon0) * i / 12, box.lat0 + (box.lat1 - box.lat0) * j / 12));
    const r = Scene3D.buildRelief({ ...box, nx: 170, width: 10, vscale: 3.2, floor: minE - 250, base: -0.25,
      glassH: 3.0, glassOpacity: 0.25, glassTint: 0.1, iceExag: 1.25, outsideFade: false, glacierMargin: 0,
      iceAlt: [1900, 2800], iceAltFloor: 0, contours: 100 });
    const cores = coresFor(g).map((c) => {
      const mesh = Scene3D.makeCore(c.real ? 0.7 : 0.5, c.real ? 0.085 : 0.065);
      mesh.position.set(r.lonToX(c.lon), r.heightAt(c.lon, c.lat), r.latToZ(c.lat));
      mesh.userData.core = c.id;
      if (c.real) mesh.children.forEach((m) => m.material && m.material.color && m.material.color.set && m.geometry.type !== "CylinderGeometry" && m.material.color.set("#2a2f37"));
      r.group.add(mesh);
      return { c, mesh };
    });
    stage.scene.add(r.group);
    area = { r, cores, g };
    areaId = g.id;
  }

  // ---------- Beschriftungen ----------
  function setLabels(mode) {
    const v = new THREE.Vector3();
    pinLayer.hidden = mode !== "map";
    if (mode === "map") {
      labels.clear();   // auf der Karte: Pins statt Punkte, Name erst beim Darüberfahren
    } else if (mode === "area" && area) {
      labels.set(area.cores.map(({ c, mesh }) => ({
        id: c.id, name: c.name, rank: c.real ? 100 : 10,
        pos: () => area.r.group.localToWorld(v.copy(mesh.position).add(new THREE.Vector3(0, c.real ? 0.72 : 0.52, 0))).clone(),
        val: () => c.real ? `Real ice core, ${c.length} m` : "Placeholder"
      })));
    } else labels.clear();
  }

  function onRoute(s) {
    const mode = s.mode;
    const own = ["map", "area", "probe"].includes(mode);
    stage.active = mode !== "glacier" && mode !== "overview";
    if ((mode === "area" || mode === "probe") && areaId !== s.glacier) buildArea(App.glacierById(s.glacier));
    const showArea = mode === "area" || mode === "probe";
    dio.group.visible = !showArea;
    // Übersicht (und blass hinter dem Cube): flache 2D-Karte ohne Glaskasten
    const flat = !own;
    if (dio.glass) dio.glass.visible = !flat;
    if (dio.shadow) dio.shadow.visible = !flat;
    if (area) area.r.group.visible = showArea;
    stage.interactive = mode === "map" || mode === "area";
    if (own) stage.flyTo(CAM[mode]); else stage.flyTo({ ...flatCam(), shift: 0 });
    setLabels(mode);
    updateYear();
    setOutlines(null);
  }
  function updateYear() {
    dio.setYear(App.state.year);
    if (area) { area.r.setYear(App.state.year); }
    labels.refresh(App.state.core);
    const inv = App.state.year >= 2023 ? "2023" : App.state.year >= 2016 ? "2016" : "1973";
    if (outlines && outlines.userData.inv !== inv) { setOutlines(); }
    if (outlines) outlines.userData.inv = inv;
    pins.forEach((q) => {
      const a = D.area(q.o.g, App.state.year);
      q.val.textContent = a > 0 ? `${App.fmt(a)} km² in ${App.state.year}` : `gone in ${q.o.g.goneYear}`;
      q.el.classList.toggle("gone", !(a > 0));
    });
  }

  // ---------- Karten-Pins (wie auf der Startseite) ----------
  let pinLayer, pins = [];
  function buildPins() {
    pinLayer = App.$("map-pins");
    const PIN = `<svg viewBox="0 0 16 22" width="16" height="22" aria-hidden="true"><path d="M8 21.5C8 21.5 1 13.2 1 8a7 7 0 0 1 14 0c0 5.2-7 13.5-7 13.5z"/><circle cx="8" cy="8" r="2.6"/></svg>`;
    pinLayer.innerHTML = dio.glaciers.map((o) => `<button class="pin" data-id="${o.g.id}" aria-label="${o.g.name}">${PIN}<span class="pin-tip"><b>${o.g.name}</b><span class="pin-val"></span></span></button>`).join("");
    pins = dio.glaciers.map((o) => {
      const el = pinLayer.querySelector(`.pin[data-id="${o.g.id}"]`);
      el.addEventListener("click", (e) => { e.stopPropagation(); App.go("area/" + o.g.id); });
      el.addEventListener("mouseenter", () => setOutlines(o.g));
      el.addEventListener("mouseleave", () => setOutlines(null));
      return { o, el, val: el.querySelector(".pin-val"), p: new THREE.Vector3() };
    });
  }
  // Umrisse aller Gletscher mit Daten (hellblau), der unter der Maus weiss
  let outlines = null, hoverG = null;
  function setOutlines(hg) {
    hoverG = hg === undefined ? hoverG : hg;
    if (outlines) { dio.group.remove(outlines); outlines.traverse((o) => o.geometry && o.geometry.dispose()); outlines = null; }
    if (App.state.mode !== "map") return;
    outlines = new THREE.Group();
    dio.glaciers.forEach((o) => outlines.add(Scene3D.glacierOutline(dio, o.g, App.state.year, o.g === hoverG ? 0xffffff : 0x7f95e3, o.g === hoverG ? 1 : 0.85)));
    dio.group.add(outlines);
  }

  function placePins() {
    const w = stage.container.clientWidth, h = stage.container.clientHeight, placed = [];
    pins.forEach((q) => {
      q.p.set(dio.lonToX(q.o.g.pinLon), dio.heightAt(q.o.g.pinLon, q.o.g.pinLat) + 0.03, dio.latToZ(q.o.g.pinLat)).applyMatrix4(dio.group.matrixWorld).project(stage.camera);
      let sx = (q.p.x * 0.5 + 0.5) * w;
      const sy = (-q.p.y * 0.5 + 0.5) * h;
      for (let t = 0; t < 4 && placed.some((a) => Math.abs(a[0] - sx) < 12 && Math.abs(a[1] - sy) < 12); t++) sx += 13;
      placed.push([sx, sy]);
      q.el.style.transform = `translate(${sx}px, ${sy}px)`;
      q.el.style.zIndex = q.el.matches(":hover") ? 999 : Math.round(sy);
    });
  }

  function pick(e) {
    if (App.state.mode !== "area" || stage.moved > 5 || !area) return;
    const r = stage.renderer.domElement.getBoundingClientRect();
    mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, stage.camera);
    const hit = ray.intersectObjects(area.cores.map((c) => c.mesh), true)[0];
    if (hit) { let o = hit.object; while (o && !o.userData.core) o = o.parent; if (o) App.openProbe(area.g.id, o.userData.core); }
  }

  function init() {
    stage = Scene3D.createStage(App.$("home-map-stage"), { fov: 28, ...CAM.overview });
    stage.orbit.minPhi = 0.0001;
    // ruhigeres Licht: die Karte soll wie eine Schummerung auf grauem Papier wirken
    stage.scene.children.forEach((l) => { if (l.isLight) l.intensity *= 0.8; });
    dio = Scene3D.buildRelief({ glassH: 2.4, nx: 480, vscale: 0.75 });
    stage.scene.add(dio.group);
    if (dio.glass) dio.glass.visible = false;
    if (dio.shadow) dio.shadow.visible = false;

    labels = Scene3D.createLabels(App.$("map-labels"), stage, {
      avoid: [".home-title h1", "#info-card", "#panel-cube"],
      onClick: (it) => {
        if (App.state.mode === "map") App.go("area/" + it.id);
        else if (App.state.mode === "area") App.openProbe(area.g.id, it.id);
      }
    });

    buildPins();
    const panel = App.$("panel-map");
    stage.onFrame = () => {
      const m = App.state.mode;
      if (!["map", "area", "probe"].includes(m) && !stage.dragging) {
        const c = flatCam();
        stage.goal = { theta: c.theta, phi: c.phi, radius: c.radius, target: new THREE.Vector3(...c.target), shift: 0 };
      }
      if (m === "map" || m === "area") labels.place(App.state.core);
      if (m === "map") placePins();
    };
    stage.renderer.domElement.addEventListener("pointerup", pick);
    panel.addEventListener("click", () => {
      if (App.state.mode === "overview") App.go("map");
      else if (App.state.mode === "cube") App.go("map");
      else if (App.state.mode === "probe") App.go("area/" + App.state.glacier);
    });
    panel.addEventListener("keydown", (e) => { if (e.key === "Enter" && App.state.mode === "overview") App.go("map"); });

    App.onChange((s, what) => { if (what === "route") onRoute(s); else updateYear(); });
    dio.setYear(App.state.year);
  }

  return { init, coresFor };
})();
